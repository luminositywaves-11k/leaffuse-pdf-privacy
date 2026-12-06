/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import JSZip from 'jszip';

const DB_NAME = 'LeafFuseStorageDB';
const STORE_NAME = 'documentBlobs';
const CATALOG_STORE_NAME = 'documentCatalog';
const META_STORE_NAME = 'appMeta';
const DB_VERSION = 2;
const OPFS_CATALOG_FILENAME = 'leaffuse-catalog-backup.json';

const MAX_MEMORY_BLOBS = 4;
const memoryBlobCache = new Map<string, Blob>();
let dbPromise: Promise<IDBDatabase> | null = null;

// 8-byte magic header identifying a LeafFuse AES-256-GCM encrypted vault envelope ("LFVLT001")
const VAULT_MAGIC = new Uint8Array([0x4c, 0x46, 0x56, 0x4c, 0x54, 0x30, 0x30, 0x31]);
// Backwards-compatible v0 magic header bytes so previously encrypted local vault blobs continue to decrypt seamlessly
const LEGACY_VAULT_MAGIC = new Uint8Array([0x4f, 0x4d, 0x4e, 0x49, 0x56, 0x4c, 0x54, 0x31]);
const PBKDF2_ITERATIONS = 100_000;
const SALT_LENGTH = 16;
const IV_LENGTH = 12;

function getWebCrypto(): Crypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle) {
    throw new Error('Web Crypto API is unavailable in this environment.');
  }
  return c;
}

function toArrayBuffer(view: Uint8Array): ArrayBuffer {
  return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer;
}

function matchesMagic(bytes: Uint8Array, magic: Uint8Array): boolean {
  for (let i = 0; i < magic.byteLength; i++) {
    if (bytes[i] !== magic[i]) return false;
  }
  return true;
}

function hasVaultMagic(bytes: Uint8Array): boolean {
  if (bytes.byteLength < VAULT_MAGIC.byteLength + 2 + SALT_LENGTH + IV_LENGTH + 16) {
    return false;
  }
  return matchesMagic(bytes, VAULT_MAGIC) || matchesMagic(bytes, LEGACY_VAULT_MAGIC);
}

export async function isEncryptedVaultBlob(blob: Blob | null | undefined): Promise<boolean> {
  if (!blob || blob.size < VAULT_MAGIC.byteLength + 2 + SALT_LENGTH + IV_LENGTH + 16) {
    return false;
  }
  const head = new Uint8Array(await blob.slice(0, VAULT_MAGIC.byteLength).arrayBuffer());
  return matchesMagic(head, VAULT_MAGIC) || matchesMagic(head, LEGACY_VAULT_MAGIC);
}

async function deriveAesGcmKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const webCrypto = getWebCrypto();
  const enc = new TextEncoder();
  const keyMaterial = await webCrypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return webCrypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts raw file bytes using native Web Crypto AES-256-GCM with a PBKDF2-SHA-256 derived key
 * and random 16-byte salt + 12-byte IV. Zero external APIs or API keys required.
 */
export async function encryptBlob(blob: Blob, password: string): Promise<Blob> {
  if (!password || !password.trim()) {
    throw new Error('A non-empty passkey is required for vault encryption.');
  }
  const webCrypto = getWebCrypto();
  const plainBuffer = await blob.arrayBuffer();
  const mimeBytes = new TextEncoder().encode((blob.type || 'application/octet-stream').slice(0, 255));
  const salt = webCrypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const iv = webCrypto.getRandomValues(new Uint8Array(IV_LENGTH));

  const headerLen = VAULT_MAGIC.byteLength + 2 + mimeBytes.byteLength + SALT_LENGTH + IV_LENGTH;
  const header = new Uint8Array(headerLen);
  let offset = 0;
  header.set(VAULT_MAGIC, offset);
  offset += VAULT_MAGIC.byteLength;
  header[offset++] = (mimeBytes.byteLength >> 8) & 0xff;
  header[offset++] = mimeBytes.byteLength & 0xff;
  header.set(mimeBytes, offset);
  offset += mimeBytes.byteLength;
  header.set(salt, offset);
  offset += SALT_LENGTH;
  header.set(iv, offset);

  const key = await deriveAesGcmKey(password, salt);
  const encryptedContent = await webCrypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(header),
    },
    key,
    plainBuffer
  );

  const combined = new Uint8Array(header.byteLength + encryptedContent.byteLength);
  combined.set(header, 0);
  combined.set(new Uint8Array(encryptedContent), header.byteLength);

  return new Blob([combined], { type: 'application/x-leaffuse-vault' });
}

/**
 * Decrypts an AES-256-GCM vault envelope back into the original file bytes and MIME type.
 * Throws a cryptographic OperationError if the passkey is wrong or bytes were tampered with.
 */
export async function decryptBlob(encryptedBlob: Blob, password: string): Promise<Blob> {
  if (!password || !password.trim()) {
    throw new Error('Passkey required to decrypt vault document.');
  }
  const webCrypto = getWebCrypto();
  const bytes = new Uint8Array(await encryptedBlob.arrayBuffer());
  if (!hasVaultMagic(bytes)) {
    throw new Error('Invalid encrypted vault record or unencrypted payload.');
  }

  let offset = VAULT_MAGIC.byteLength;
  const mimeLen = (bytes[offset] << 8) | bytes[offset + 1];
  offset += 2;
  const headerLen = VAULT_MAGIC.byteLength + 2 + mimeLen + SALT_LENGTH + IV_LENGTH;
  if (bytes.byteLength < headerLen + 16) {
    throw new Error('Corrupted encrypted vault record.');
  }

  const mimeType = new TextDecoder().decode(bytes.subarray(offset, offset + mimeLen)) || 'application/octet-stream';
  offset += mimeLen;
  const salt = bytes.subarray(offset, offset + SALT_LENGTH);
  offset += SALT_LENGTH;
  const iv = bytes.subarray(offset, offset + IV_LENGTH);
  const header = bytes.subarray(0, headerLen);
  const ciphertext = bytes.subarray(headerLen);

  const key = await deriveAesGcmKey(password, salt);
  const decryptedContent = await webCrypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(header),
    },
    key,
    toArrayBuffer(ciphertext)
  );

  return new Blob([decryptedContent], { type: mimeType });
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * Derives a salted PBKDF2-SHA-256 verifier hash for independent document edit password protection
 * so no plaintext passwords are ever saved to localStorage.
 */
export async function hashSecretWithSalt(secret: string): Promise<string> {
  const webCrypto = getWebCrypto();
  const salt = webCrypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const keyMaterial = await webCrypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derivedBits = await webCrypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `pbkdf2_v1$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(derivedBits))}`;
}

export async function verifySecretWithSalt(secret: string, storedHash: string): Promise<boolean> {
  try {
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'pbkdf2_v1') return false;
    const salt = hexToBytes(parts[1]);
    const expected = hexToBytes(parts[2]);
    const webCrypto = getWebCrypto();
    const keyMaterial = await webCrypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    const derivedBits = await webCrypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: toArrayBuffer(salt),
        iterations: PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    const actual = new Uint8Array(derivedBits);
    if (actual.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i++) {
      diff |= actual[i] ^ expected[i];
    }
    return diff === 0;
  } catch {
    return false;
  }
}

function rememberBlob(id: string, blob: Blob) {
  if (memoryBlobCache.has(id)) {
    memoryBlobCache.delete(id);
  }
  memoryBlobCache.set(id, blob);
  while (memoryBlobCache.size > MAX_MEMORY_BLOBS) {
    const oldest = memoryBlobCache.keys().next().value;
    if (!oldest) break;
    memoryBlobCache.delete(oldest);
  }
}

interface StoredByteRecord {
  __leaffuseBytes: true;
  data: ArrayBuffer;
  type: string;
}

function isStoredByteRecord(value: unknown): value is StoredByteRecord {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as StoredByteRecord).__leaffuseBytes === true &&
    (value as StoredByteRecord).data instanceof ArrayBuffer
  );
}

let persistenceRequested = false;
let persistentGrantedCached: boolean | null = null;

export async function requestDurableStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  try {
    const storage = navigator.storage as StorageManager | undefined;
    if (!storage) return false;
    if (typeof storage.persisted === 'function') {
      const already = await storage.persisted().catch(() => false);
      if (already) {
        persistentGrantedCached = true;
        return true;
      }
    }
    if (!persistenceRequested && typeof storage.persist === 'function') {
      persistenceRequested = true;
      const granted = await storage.persist().catch(() => false);
      persistentGrantedCached = granted;
      return granted;
    }
    return persistentGrantedCached ?? false;
  } catch {
    return false;
  }
}

function requestPersistentStorageOnce() {
  if (persistenceRequested) return;
  void requestDurableStorage();
}

export async function getStorageHealthInfo(): Promise<{
  persisted: boolean;
  usageBytes: number;
  quotaBytes: number;
}> {
  const persisted = await requestDurableStorage();
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      return {
        persisted,
        usageBytes: est.usage || 0,
        quotaBytes: est.quota || 0,
      };
    }
  } catch {}
  return { persisted, usageBytes: 0, quotaBytes: 0 };
}

export function openDocumentDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  requestPersistentStorageOnce();
  dbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      dbPromise = null;
      return reject(new Error('IndexedDB not supported'));
    }
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onerror = () => {
        dbPromise = null;
        reject(request.error);
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onclose = () => {
          dbPromise = null;
        };
        resolve(db);
      };
      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
        if (!db.objectStoreNames.contains(CATALOG_STORE_NAME)) {
          db.createObjectStore(CATALOG_STORE_NAME);
        }
        if (!db.objectStoreNames.contains(META_STORE_NAME)) {
          db.createObjectStore(META_STORE_NAME);
        }
      };
    } catch (err) {
      dbPromise = null;
      reject(err);
    }
  });
  return dbPromise;
}

async function materializeBlobBytes(blob: Blob): Promise<StoredByteRecord> {
  const data = await blob.arrayBuffer();
  return {
    __leaffuseBytes: true,
    data,
    type: blob.type || 'application/octet-stream',
  };
}

function recordToBlob(raw: unknown): Blob | null {
  if (!raw) return null;
  if (isStoredByteRecord(raw)) {
    return new Blob([raw.data], { type: raw.type || 'application/octet-stream' });
  }
  if (raw instanceof Blob) {
    return raw;
  }
  if (raw instanceof ArrayBuffer) {
    return new Blob([raw], { type: 'application/octet-stream' });
  }
  return null;
}

export async function saveDocBlob(id: string, blob: Blob, password?: string): Promise<void> {
  let storedBlob = blob;
  if (password && password.trim()) {
    // Encrypt file bytes with AES-256-GCM BEFORE writing to IndexedDB.
    // Never silently swallow encryption errors — abort instead of storing plaintext.
    storedBlob = await encryptBlob(blob, password);
    // Do not keep decrypted plaintext in memory cache; overwrite/evict with ciphertext only.
    memoryBlobCache.delete(id);
  }

  // Always copy into an owned in-memory ArrayBuffer before storing in IndexedDB.
  // This prevents Firefox Android / mobile WebView from storing ephemeral OS File handles
  // that become unreadable after reload or app restart.
  let byteRecord: StoredByteRecord;
  try {
    byteRecord = await materializeBlobBytes(storedBlob);
  } catch (err) {
    if (password && password.trim()) {
      throw err;
    }
    return;
  }

  const ownedBlob = new Blob([byteRecord.data], { type: byteRecord.type });
  rememberBlob(id, ownedBlob);

  try {
    const db = await openDocumentDb();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.put(byteRecord, id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || request.error);
      transaction.onabort = () => reject(transaction.error || new Error('IndexedDB transaction aborted'));
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    if (password && password.trim()) {
      throw err;
    }
    // Retry once if the DB connection was stale/closed
    try {
      dbPromise = null;
      const db = await openDocumentDb();
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.put(byteRecord, id);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error || request.error);
        transaction.onabort = () => reject(transaction.error || new Error('IndexedDB transaction aborted'));
        request.onerror = () => reject(request.error);
      });
    } catch {
      // Fallback gracefully without throwing in private browsing modes for standard unencrypted docs
    }
  }
}

async function readRawRecordFromIdb(id: string): Promise<unknown> {
  const runOnce = async () => {
    const db = await openDocumentDb();
    return await new Promise<unknown>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
      transaction.onerror = () => reject(transaction.error || request.error);
      transaction.onabort = () => reject(transaction.error || new Error('IndexedDB transaction aborted'));
    });
  };
  try {
    return await runOnce();
  } catch {
    dbPromise = null;
    return await runOnce();
  }
}

export async function getDocBlob(id: string, password?: string): Promise<Blob | null> {
  let storedBlob: Blob | null = null;
  if (memoryBlobCache.has(id)) {
    const hit = memoryBlobCache.get(id)!;
    rememberBlob(id, hit);
    storedBlob = hit;
  } else {
    try {
      const raw = await readRawRecordFromIdb(id);
      storedBlob = recordToBlob(raw);
      // Verify legacy Blob handles are actually readable; if not, treat as missing instead of throwing
      if (storedBlob && raw instanceof Blob) {
        try {
          const checkBuf = await storedBlob.arrayBuffer();
          if (checkBuf.byteLength === 0 && storedBlob.size > 0) {
            storedBlob = null;
          } else {
            storedBlob = new Blob([checkBuf], { type: storedBlob.type || 'application/octet-stream' });
          }
        } catch {
          storedBlob = null;
        }
      }
      if (storedBlob) {
        rememberBlob(id, storedBlob);
      }
    } catch {
      storedBlob = null;
    }
  }

  if (!storedBlob) return null;

  const isVaultEncrypted = await isEncryptedVaultBlob(storedBlob);
  if (isVaultEncrypted) {
    if (!password || !password.trim()) {
      // Original file bytes are cryptographically locked and inaccessible without the passkey
      return null;
    }
    try {
      return await decryptBlob(storedBlob, password);
    } catch {
      throw new Error('Incorrect passkey — AES-256-GCM decryption failed.');
    }
  }

  return storedBlob;
}

/**
 * Retrieves the exact raw stored Blob from memory cache or IndexedDB without decrypting.
 * Used to download or share encrypted vault files and standard password-protected PDFs
 * while keeping their encryption fully intact.
 */
export async function getRawDocBlob(id: string): Promise<Blob | null> {
  if (memoryBlobCache.has(id)) {
    const hit = memoryBlobCache.get(id)!;
    rememberBlob(id, hit);
    return hit;
  }
  try {
    const raw = await readRawRecordFromIdb(id);
    const storedBlob = recordToBlob(raw);
    if (storedBlob) {
      rememberBlob(id, storedBlob);
    }
    return storedBlob;
  } catch {
    return null;
  }
}

export async function removeDocBlob(id: string): Promise<void> {
  memoryBlobCache.delete(id);
  try {
    const db = await openDocumentDb();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction([STORE_NAME, CATALOG_STORE_NAME], 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const catalogStore = transaction.objectStore(CATALOG_STORE_NAME);
      const request = store.delete(id);
      try {
        catalogStore.delete(`doc_item::${id}`);
      } catch {}
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || request.error);
      request.onerror = () => reject(request.error);
    });
  } catch {}
}

export async function saveCachedTranslationText(key: string, text: string): Promise<void> {
  if (!key || !text) return;
  try {
    const db = await openDocumentDb();
    const payload = new Blob([text], { type: 'text/plain;charset=utf-8' });
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.put(payload, `tr_v7::${key}`);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch {}
}

export async function getCachedTranslationText(key: string): Promise<string | null> {
  if (!key) return null;
  try {
    const db = await openDocumentDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(`tr_v7::${key}`);
      request.onsuccess = () => resolve((request.result as Blob) || null);
      request.onerror = () => reject(request.error);
    });
    if (!blob) return null;
    const text = await blob.text();
    return text && text.trim() ? text : null;
  } catch {
    return null;
  }
}

export async function saveCachedExtractedPages(key: string, pages: string[]): Promise<void> {
  if (!key || !Array.isArray(pages) || pages.length === 0) return;
  try {
    const db = await openDocumentDb();
    const payload = new Blob([JSON.stringify(pages)], { type: 'application/json;charset=utf-8' });
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.put(payload, `ext_v1::${key}`);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch {}
}

export async function getCachedExtractedPages(key: string): Promise<string[] | null> {
  if (!key) return null;
  try {
    const db = await openDocumentDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(`ext_v1::${key}`);
      request.onsuccess = () => resolve((request.result as Blob) || null);
      request.onerror = () => reject(request.error);
    });
    if (!blob) return null;
    const raw = await blob.text();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export interface PersistedLibrarySnapshot {
  documents: any[];
  subLibraries?: string[];
  defaultUploadFolder?: string;
  updatedAt: number;
}

async function writeOpfsCatalogMirror(snapshot: PersistedLibrarySnapshot): Promise<void> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return;
    const root = await navigator.storage.getDirectory();
    const fileHandle = await root.getFileHandle(OPFS_CATALOG_FILENAME, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(JSON.stringify(snapshot));
    await writable.close();
  } catch {
    // OPFS may be unavailable in private browsing or older WebViews
  }
}

async function readOpfsCatalogMirror(): Promise<PersistedLibrarySnapshot | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return null;
    const root = await navigator.storage.getDirectory();
    const fileHandle = await root.getFileHandle(OPFS_CATALOG_FILENAME, { create: false });
    const file = await fileHandle.getFile();
    const text = await file.text();
    if (!text) return null;
    const parsed = JSON.parse(text) as PersistedLibrarySnapshot;
    if (parsed && Array.isArray(parsed.documents)) {
      return parsed;
    }
  } catch {
    // No OPFS backup file exists yet
  }
  return null;
}

/**
 * Persists full library metadata (including compact thumbnails, excluding volatile Blobs/blob: URLs/passkeys)
 * into IndexedDB documentCatalog + per-document records + OPFS mirror so library items never drop.
 * By default allowEmptyWrite is false so an empty array can never accidentally overwrite saved library documents.
 */
export async function saveCatalogSnapshotToDb(
  serializableDocs: any[],
  meta?: { subLibraries?: string[]; defaultUploadFolder?: string },
  allowEmptyWrite = false
): Promise<void> {
  if (serializableDocs.length === 0 && !allowEmptyWrite) {
    return;
  }

  const snapshot: PersistedLibrarySnapshot = {
    documents: serializableDocs,
    subLibraries: meta?.subLibraries,
    defaultUploadFolder: meta?.defaultUploadFolder,
    updatedAt: Date.now(),
  };

  try {
    const db = await openDocumentDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([CATALOG_STORE_NAME, META_STORE_NAME], 'readwrite');
      const catalogStore = tx.objectStore(CATALOG_STORE_NAME);
      catalogStore.put(snapshot, 'primary_catalog');
      for (const doc of serializableDocs) {
        if (doc && typeof doc.id === 'string' && doc.id.trim()) {
          catalogStore.put(doc, `doc_item::${doc.id}`);
        }
      }
      if (meta?.subLibraries) {
        tx.objectStore(META_STORE_NAME).put(meta.subLibraries, 'sub_libraries');
      }
      if (meta?.defaultUploadFolder) {
        tx.objectStore(META_STORE_NAME).put(meta.defaultUploadFolder, 'default_upload_folder');
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('IndexedDB catalog transaction aborted'));
    });
  } catch {
    // Fall through to OPFS mirror
  }

  void writeOpfsCatalogMirror(snapshot);
}

export async function loadCatalogSnapshotFromDb(): Promise<PersistedLibrarySnapshot | null> {
  try {
    const db = await openDocumentDb();
    const loaded = await new Promise<PersistedLibrarySnapshot | null>((resolve, reject) => {
      const tx = db.transaction([CATALOG_STORE_NAME, META_STORE_NAME], 'readonly');
      const catalogStore = tx.objectStore(CATALOG_STORE_NAME);
      const catReq = catalogStore.get('primary_catalog');
      const allKeysReq = typeof catalogStore.getAllKeys === 'function' ? catalogStore.getAllKeys() : null;
      const allValsReq = typeof catalogStore.getAll === 'function' ? catalogStore.getAll() : null;
      const subReq = tx.objectStore(META_STORE_NAME).get('sub_libraries');
      const defReq = tx.objectStore(META_STORE_NAME).get('default_upload_folder');
      tx.oncomplete = () => {
        const snap = catReq.result as PersistedLibrarySnapshot | undefined;
        const primaryDocs = snap && Array.isArray(snap.documents) ? snap.documents : [];
        const docMap = new Map<string, any>();
        for (const d of primaryDocs) {
          if (d && typeof d.id === 'string') {
            docMap.set(d.id, d);
          }
        }
        if (allKeysReq && allValsReq && Array.isArray(allKeysReq.result) && Array.isArray(allValsReq.result)) {
          for (let i = 0; i < allKeysReq.result.length; i++) {
            const k = String(allKeysReq.result[i] || '');
            const val = allValsReq.result[i];
            if (k.startsWith('doc_item::') && val && typeof val.id === 'string') {
              if (!docMap.has(val.id)) {
                docMap.set(val.id, val);
              }
            }
          }
        }
        const mergedDocs = Array.from(docMap.values());
        if (mergedDocs.length > 0 || snap) {
          resolve({
            documents: mergedDocs,
            updatedAt: snap?.updatedAt || Date.now(),
            subLibraries: snap?.subLibraries || (Array.isArray(subReq.result) ? subReq.result : undefined),
            defaultUploadFolder:
              snap?.defaultUploadFolder || (typeof defReq.result === 'string' ? defReq.result : undefined),
          });
        } else {
          resolve(null);
        }
      };
      tx.onerror = () => reject(tx.error);
    });
    const opfsBackup = await readOpfsCatalogMirror();
    if (loaded && loaded.documents.length > 0) {
      if (opfsBackup && Array.isArray(opfsBackup.documents) && opfsBackup.documents.length > 0) {
        const seen = new Set(loaded.documents.map((d: any) => d?.id).filter(Boolean));
        const extraFromOpfs = opfsBackup.documents.filter((d: any) => d && d.id && !seen.has(d.id));
        if (extraFromOpfs.length > 0) {
          return {
            ...loaded,
            documents: [...loaded.documents, ...extraFromOpfs],
          };
        }
      }
      return loaded;
    }
    if (opfsBackup && opfsBackup.documents.length > 0) {
      return opfsBackup;
    }
    return loaded;
  } catch {
    return readOpfsCatalogMirror();
  }
}

async function detectRecoveredBlobMeta(blob: Blob, id: string, index: number): Promise<{
  ext: string;
  mime: string;
  encrypted: boolean;
}> {
  try {
    const encrypted = await isEncryptedVaultBlob(blob);
    if (encrypted) {
      return { ext: '.vault', mime: 'application/x-leaffuse-vault', encrypted: true };
    }
    const head = new Uint8Array(await blob.slice(0, 64).arrayBuffer());
    const ascii = new TextDecoder('latin1').decode(head);
    if (ascii.startsWith('%PDF-')) {
      return { ext: '.pdf', mime: 'application/pdf', encrypted: false };
    }
    if (head.length >= 4 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) {
      return { ext: '.png', mime: 'image/png', encrypted: false };
    }
    if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
      return { ext: '.jpg', mime: 'image/jpeg', encrypted: false };
    }
    if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') {
      return { ext: '.webp', mime: 'image/webp', encrypted: false };
    }
    if (ascii.startsWith('GIF8')) {
      return { ext: '.gif', mime: 'image/gif', encrypted: false };
    }
    if (head.length >= 2 && head[0] === 0x50 && head[1] === 0x4b) {
      // ZIP-based container: distinguish EPUB / DOCX / XLSX / PPTX vs generic ZIP
      if (ascii.includes('application/epub+zip')) {
        return { ext: '.epub', mime: 'application/epub+zip', encrypted: false };
      }
      try {
        const zip = await JSZip.loadAsync(blob);
        if (zip.file('META-INF/container.xml') || zip.file('mimetype')) {
          return { ext: '.epub', mime: 'application/epub+zip', encrypted: false };
        }
        if (zip.file('word/document.xml')) {
          return { ext: '.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', encrypted: false };
        }
        if (zip.file('xl/workbook.xml')) {
          return { ext: '.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', encrypted: false };
        }
        if (zip.file('ppt/presentation.xml')) {
          return { ext: '.pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', encrypted: false };
        }
        return { ext: '.zip', mime: 'application/zip', encrypted: false };
      } catch {
        return { ext: '.zip', mime: 'application/zip', encrypted: false };
      }
    }
    if (ascii.startsWith('{\\rtf')) {
      return { ext: '.rtf', mime: 'application/rtf', encrypted: false };
    }
    if (/^\s*<(\?xml|!doctype|html|FictionBook)/i.test(ascii)) {
      return ascii.toLowerCase().includes('fictionbook')
        ? { ext: '.fb2', mime: 'application/x-fictionbook+xml', encrypted: false }
        : { ext: '.html', mime: 'text/html', encrypted: false };
    }
    if (blob.type && blob.type !== 'application/octet-stream') {
      const m = blob.type.toLowerCase();
      if (m.includes('pdf')) return { ext: '.pdf', mime: blob.type, encrypted: false };
      if (m.includes('epub')) return { ext: '.epub', mime: blob.type, encrypted: false };
      if (m.includes('png')) return { ext: '.png', mime: blob.type, encrypted: false };
      if (m.includes('jpeg') || m.includes('jpg')) return { ext: '.jpg', mime: blob.type, encrypted: false };
      if (m.includes('text/plain')) return { ext: '.txt', mime: blob.type, encrypted: false };
    }
  } catch {}
  return {
    ext: '.pdf',
    mime: blob.type || 'application/octet-stream',
    encrypted: id.includes('vault'),
  };
}

/**
 * Scans IndexedDB documentBlobs for orphaned uploaded files that are missing from the catalog
 * (e.g. if localStorage was wiped by browser cleanup) and reconstructs Library items automatically.
 */
export async function recoverOrphanedDocumentsFromDb(knownIds: Set<string>): Promise<any[]> {
  try {
    const db = await openDocumentDb();
    const keys = await new Promise<string[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAllKeys();
      req.onsuccess = () => resolve((req.result || []).map((k) => String(k)));
      req.onerror = () => reject(req.error);
    });

    const candidateKeys = keys.filter(
      (k) =>
        k.startsWith('doc-') &&
        !k.endsWith('__orig') &&
        !knownIds.has(k)
    );
    if (candidateKeys.length === 0) return [];

    const recovered: any[] = [];
    for (let i = 0; i < candidateKeys.length; i++) {
      const id = candidateKeys[i];
      const raw = await new Promise<unknown>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
      const blob = recordToBlob(raw);
      if (!blob || blob.size === 0) continue;

      const meta = await detectRecoveredBlobMeta(blob, id, i);
      const tsMatch = id.match(/^doc-(\d+)/);
      const savedDate = tsMatch ? new Date(Number(tsMatch[1])) : new Date();
      const timeStr = isNaN(savedDate.getTime()) ? new Date().toLocaleString() : savedDate.toLocaleString();
      const kb = blob.size / 1024;
      const sizeStr = kb < 1024 ? `${Math.max(1, Math.round(kb))} KB` : `${(kb / 1024).toFixed(2)} MB`;

      recovered.push({
        id,
        name: `Recovered_Document_${i + 1}${meta.ext}`,
        type: meta.mime,
        size: sizeStr,
        updatedAt: timeStr,
        createdAt: timeStr,
        isOfflineAvailable: true,
        encrypted: meta.encrypted,
        subfolder: 'Main Library',
        tags: ['Main Library', 'Recovered'],
        pageCount: 1,
        summary: meta.encrypted
          ? 'Recovered encrypted vault file from IndexedDB. Passkey required to unlock.'
          : 'Automatically recovered from offline IndexedDB storage.',
      });
    }
    return recovered;
  } catch {
    return [];
  }
}

export async function getRawStoredBlob(id: string): Promise<Blob | null> {
  try {
    const raw = await readRawRecordFromIdb(id);
    return recordToBlob(raw);
  } catch {
    return null;
  }
}

export async function putRawStoredBlob(id: string, blob: Blob): Promise<void> {
  const byteRecord = await materializeBlobBytes(blob);
  const ownedBlob = new Blob([byteRecord.data], { type: byteRecord.type });
  rememberBlob(id, ownedBlob);
  const db = await openDocumentDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(byteRecord, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function exportLibraryBackupZip(
  serializableDocs: any[],
  subLibraries: string[],
  defaultUploadFolder: string
): Promise<{ blob: Blob; filename: string; docCount: number }> {
  const zip = new JSZip();
  const includedDocs: any[] = [];

  for (const doc of serializableDocs) {
    const cleanDoc = { ...doc, fileBlob: undefined, url: undefined, fileDataUrl: undefined };
    const rawBlob = doc.fileBlob instanceof Blob ? doc.fileBlob : await getRawStoredBlob(doc.id);
    if (rawBlob && rawBlob.size > 0) {
      const buf = await rawBlob.arrayBuffer();
      zip.file(`blobs/${doc.id}.bin`, buf);
      cleanDoc.__blobMime = rawBlob.type || doc.type || 'application/octet-stream';
    }
    includedDocs.push(cleanDoc);
  }

  zip.file(
    'catalog.json',
    JSON.stringify(
      {
        version: 1,
        exportedAt: new Date().toISOString(),
        subLibraries,
        defaultUploadFolder,
        documents: includedDocs,
      },
      null,
      2
    )
  );

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 3 } });
  const stamp = new Date().toISOString().slice(0, 10);
  return {
    blob,
    filename: `LeafFuse_PDF_Library_Backup_${stamp}.zip`,
    docCount: includedDocs.length,
  };
}

export async function importLibraryBackupZip(zipFile: Blob): Promise<{
  documents: any[];
  subLibraries: string[];
  defaultUploadFolder?: string;
}> {
  const zip = await JSZip.loadAsync(zipFile);
  const catalogEntry = zip.file('catalog.json');
  if (!catalogEntry) {
    throw new Error('Invalid backup archive: missing catalog.json.');
  }
  const parsed = JSON.parse(await catalogEntry.async('text')) as {
    documents?: any[];
    subLibraries?: string[];
    defaultUploadFolder?: string;
  };
  const docs = Array.isArray(parsed.documents) ? parsed.documents : [];
  const restoredDocs: any[] = [];

  for (const doc of docs) {
    if (!doc || !doc.id || !doc.name) continue;
    const blobEntry = zip.file(`blobs/${doc.id}.bin`);
    if (blobEntry) {
      const ab = await blobEntry.async('arraybuffer');
      const mime = doc.__blobMime || doc.type || 'application/octet-stream';
      const restoredBlob = new Blob([ab], { type: mime });
      await putRawStoredBlob(doc.id, restoredBlob);
    }
    const { __blobMime: _ignore, ...cleanDoc } = doc;
    restoredDocs.push(cleanDoc);
  }

  return {
    documents: restoredDocs,
    subLibraries: Array.isArray(parsed.subLibraries) ? parsed.subLibraries : [],
    defaultUploadFolder: parsed.defaultUploadFolder,
  };
}

const ACTIVE_COMPOSER_DRAFT_KEY = 'active_composer_draft';

export async function saveActiveComposerDraftToDb(draft: unknown | null): Promise<void> {
  try {
    const db = await openDocumentDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(META_STORE_NAME, 'readwrite');
      const store = tx.objectStore(META_STORE_NAME);
      if (draft) {
        store.put(draft, ACTIVE_COMPOSER_DRAFT_KEY);
      } else {
        store.delete(ACTIVE_COMPOSER_DRAFT_KEY);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('IndexedDB composer draft save failed:', err);
  }
}

export async function loadActiveComposerDraftFromDb<T = any>(): Promise<T | null> {
  try {
    const db = await openDocumentDb();
    return await new Promise<T | null>((resolve) => {
      const tx = db.transaction(META_STORE_NAME, 'readonly');
      const req = tx.objectStore(META_STORE_NAME).get(ACTIVE_COMPOSER_DRAFT_KEY);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

