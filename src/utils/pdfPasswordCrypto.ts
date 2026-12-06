import {
  PDFArray,
  PDFContext,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
} from 'pdf-lib';

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function getCrypto(): Crypto {
  const c = globalThis.crypto;
  if (!c || !c.subtle) {
    throw new Error('Web Crypto API is unavailable in this environment.');
  }
  return c;
}

function toArrayBuffer(view: Uint8Array): ArrayBuffer {
  return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer;
}

/**
 * Finds the byte offset of the "%PDF-" magic header within the first 4096 bytes.
 * Returns -1 if not found.
 */
function findPdfHeaderOffset(bytes: Uint8Array): number {
  const limit = Math.min(bytes.length - 5, 4096);
  for (let i = 0; i <= limit; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return i;
    }
  }
  return -1;
}

/**
 * Strips any leading garbage bytes / BOM before "%PDF-" so pdf-lib can load real-world PDFs cleanly.
 */
function normalizePdfHeaderBytes(rawBytes: Uint8Array): Uint8Array {
  const offset = findPdfHeaderOffset(rawBytes);
  if (offset < 0) {
    throw new Error('This file does not contain valid PDF bytes (%PDF- header missing).');
  }
  return offset > 0 ? rawBytes.subarray(offset) : rawBytes;
}

/**
 * Checks whether a Blob starts with (or contains near byte 0) a genuine "%PDF-" magic header.
 */
export async function hasPdfMagicHeader(blob: Blob | null | undefined): Promise<boolean> {
  if (!blob || blob.size < 16) return false;
  try {
    const head = new Uint8Array(await blob.slice(0, Math.min(blob.size, 4096)).arrayBuffer());
    return findPdfHeaderOffset(head) >= 0;
  } catch {
    return false;
  }
}

/**
 * Encodes a UTF-8 password truncated to at most 127 bytes per ISO 32000-2 §7.6.4.3.3.
 */
function encodeUtf8Password127(rawPassword: string): Uint8Array {
  const utf8 = new TextEncoder().encode(rawPassword.trim());
  return utf8.length > 127 ? utf8.subarray(0, 127) : utf8;
}

async function shaDigest(alg: 'SHA-256' | 'SHA-384' | 'SHA-512', data: Uint8Array): Promise<Uint8Array> {
  const buf = await getCrypto().subtle.digest(alg, toArrayBuffer(data));
  return new Uint8Array(buf);
}

/**
 * Encrypts data with AES-CBC and returns raw ciphertext (truncated to exact input length when noPad=true,
 * or full PKCS#7 padded ciphertext when noPad=false).
 */
async function aesCbcEncrypt(
  keyBytes: Uint8Array,
  ivBytes: Uint8Array,
  plainBytes: Uint8Array,
  noPad = false
): Promise<Uint8Array> {
  const webCrypto = getCrypto();
  const key = await webCrypto.subtle.importKey(
    'raw',
    toArrayBuffer(keyBytes),
    { name: 'AES-CBC' },
    false,
    ['encrypt']
  );
  const encrypted = new Uint8Array(
    await webCrypto.subtle.encrypt(
      { name: 'AES-CBC', iv: toArrayBuffer(ivBytes) },
      key,
      toArrayBuffer(plainBytes)
    )
  );
  return noPad ? encrypted.subarray(0, plainBytes.length) : encrypted;
}

/**
 * ISO 32000-2 §7.6.4.3.4 Algorithm 2.B — Key derivation for PDF 2.0 (V=5, R=6) AES-256.
 */
async function computeHashAlgorithm2B(
  passwordBytes: Uint8Array,
  salt8: Uint8Array,
  udata48: Uint8Array
): Promise<Uint8Array> {
  const initialInput = new Uint8Array(passwordBytes.length + salt8.length + udata48.length);
  initialInput.set(passwordBytes, 0);
  initialInput.set(salt8, passwordBytes.length);
  initialInput.set(udata48, passwordBytes.length + salt8.length);

  let k = (await shaDigest('SHA-256', initialInput)).subarray(0, 32);
  let lastByte = 0;
  let round = 0;

  while (round < 64 || lastByte > round - 32) {
    const unitLen = passwordBytes.length + k.length + udata48.length;
    const unit = new Uint8Array(unitLen);
    unit.set(passwordBytes, 0);
    unit.set(k, passwordBytes.length);
    unit.set(udata48, passwordBytes.length + k.length);

    const k1 = new Uint8Array(unitLen * 64);
    for (let j = 0, pos = 0; j < 64; j++, pos += unitLen) {
      k1.set(unit, pos);
    }

    const e = await aesCbcEncrypt(k.subarray(0, 16), k.subarray(16, 32), k1, true);
    lastByte = e[e.length - 1];

    // 128-bit big-endian integer mod 3 equals sum of its 16 bytes mod 3 because 256 ≡ 1 (mod 3)
    let mod3 = 0;
    for (let i = 0; i < 16; i++) {
      mod3 = (mod3 + e[i]) % 3;
    }

    if (mod3 === 0) {
      k = await shaDigest('SHA-256', e);
    } else if (mod3 === 1) {
      k = await shaDigest('SHA-384', e);
    } else {
      k = await shaDigest('SHA-512', e);
    }
    round++;
  }

  return k.subarray(0, 32);
}

async function encryptPdfStringOrStreamAes256(
  plainBytes: Uint8Array,
  fileEncryptionKey: Uint8Array
): Promise<Uint8Array> {
  const iv = getCrypto().getRandomValues(new Uint8Array(16));
  const encrypted = await aesCbcEncrypt(fileEncryptionKey, iv, plainBytes, false);
  const out = new Uint8Array(16 + encrypted.length);
  out.set(iv, 0);
  out.set(encrypted, 16);
  return out;
}

function isSignatureDict(dict: PDFDict): boolean {
  const type = dict.get(PDFName.of('Type'));
  const typeName = type && typeof (type as any).asString === 'function' ? (type as any).asString() : null;
  if (typeName === '/Sig' || typeName === '/DocTimeStamp') return true;
  if (typeName !== null) return false;
  const byteRange = dict.get(PDFName.of('ByteRange'));
  return byteRange instanceof PDFArray && byteRange.size() === 4 && dict.has(PDFName.of('Contents'));
}

function shouldSkipDictKey(keyName: string, isSigDict: boolean): boolean {
  if (keyName === '/Length' || keyName === '/Filter' || keyName === '/DecodeParms') return true;
  return isSigDict && keyName === '/Contents';
}

async function encryptStringsInObjectAes256(
  obj: unknown,
  fileEncryptionKey: Uint8Array,
  seen: WeakSet<object>,
  topLevelRef?: PDFRef,
  context?: PDFContext
): Promise<void> {
  if (!obj || typeof obj !== 'object' || seen.has(obj)) return;

  if (obj instanceof PDFString) {
    seen.add(obj);
    const encrypted = await encryptPdfStringOrStreamAes256(obj.asBytes(), fileEncryptionKey);
    const hexString = PDFHexString.of(bytesToHex(encrypted));
    if (topLevelRef && context) {
      context.assign(topLevelRef, hexString);
    }
    return;
  }

  if (obj instanceof PDFHexString) {
    seen.add(obj);
    const encrypted = await encryptPdfStringOrStreamAes256(obj.asBytes(), fileEncryptionKey);
    (obj as unknown as { value: string }).value = bytesToHex(encrypted);
    return;
  }

  if (obj instanceof PDFDict) {
    seen.add(obj);
    const isSig = isSignatureDict(obj);
    const entries = Array.from(obj.entries());
    for (const [key, value] of entries) {
      const kStr = key.asString();
      if (shouldSkipDictKey(kStr, isSig)) continue;
      if (value instanceof PDFString) {
        const encrypted = await encryptPdfStringOrStreamAes256(value.asBytes(), fileEncryptionKey);
        obj.set(key, PDFHexString.of(bytesToHex(encrypted)));
      } else {
        await encryptStringsInObjectAes256(value, fileEncryptionKey, seen);
      }
    }
    return;
  }

  if (obj instanceof PDFArray) {
    seen.add(obj);
    const arr = obj.asArray();
    for (let idx = 0; idx < arr.length; idx++) {
      const el = arr[idx];
      if (el instanceof PDFString) {
        const encrypted = await encryptPdfStringOrStreamAes256(el.asBytes(), fileEncryptionKey);
        obj.set(idx, PDFHexString.of(bytesToHex(encrypted)));
      } else {
        await encryptStringsInObjectAes256(el, fileEncryptionKey, seen);
      }
    }
  }
}

/**
 * Fallback rebuild for permissions-only (owner-locked with empty user password) or malformed PDFs
 * that pdf-lib cannot cleanly parse/save directly. Uses pdfjs-dist in browser/WebView to render
 * each page cleanly into a fresh unencrypted PDFDocument before applying AES-256 encryption.
 */
async function rebuildCleanPdfViaPdfJs(rawBytes: Uint8Array): Promise<PDFDocument | null> {
  if (typeof document === 'undefined') return null;
  try {
    const pdfjsLib = await import('pdfjs-dist');
    const loadingTask = pdfjsLib.getDocument({
      data: rawBytes.slice(),
      password: '',
      disableRange: true,
      disableStream: true,
    });
    const jsPdf = await loadingTask.promise;
    try {
      const rebuilt = await PDFDocument.create();
      const totalPages = jsPdf.numPages;
      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        const page = await jsPdf.getPage(pageNum);
        const baseViewport = page.getViewport({ scale: 1 });
        // Render at high-DPI 1.75x (capped at 2200px) so text stays crisp without excessive memory usage
        const maxDim = Math.max(baseViewport.width, baseViewport.height, 1);
        const scale = Math.min(1.75, 2200 / maxDim);
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport, canvas } as any).promise;
        const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.9);
        const base64 = jpegDataUrl.split(',')[1] || '';
        const binStr = atob(base64);
        const jpgBytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) {
          jpgBytes[i] = binStr.charCodeAt(i);
        }
        const embedded = await rebuilt.embedJpg(jpgBytes);
        const outPage = rebuilt.addPage([baseViewport.width, baseViewport.height]);
        outPage.drawImage(embedded, {
          x: 0,
          y: 0,
          width: baseViewport.width,
          height: baseViewport.height,
        });
        canvas.width = 0;
        canvas.height = 0;
      }
      if (rebuilt.getPageCount() === 0) return null;
      return rebuilt;
    } finally {
      try {
        await loadingTask.destroy();
      } catch {}
    }
  } catch {
    return null;
  }
}

/**
 * Loads and normalizes any real-world PDF into a clean flat PDFDocument (no object streams,
 * no XRef streams, all streams materialized as PDFRawStream with standard cross-reference tables).
 */
async function loadAndNormalizePdfForEncryption(rawInputBytes: Uint8Array): Promise<PDFDocument> {
  const normalizedBytes = normalizePdfHeaderBytes(rawInputBytes);

  let loadedDoc: PDFDocument | null = null;
  try {
    loadedDoc = await PDFDocument.load(normalizedBytes, {
      ignoreEncryption: true,
      updateMetadata: false,
      throwOnInvalidObject: false,
    });
  } catch {
    loadedDoc = null;
  }

  // Handle permissions-only (owner-locked with empty user password) OR malformed PDFs via clean rebuild
  if (!loadedDoc || loadedDoc.isEncrypted) {
    const rebuilt = await rebuildCleanPdfViaPdfJs(normalizedBytes);
    if (rebuilt) {
      const flatRebuiltBytes = await rebuilt.save({
        useObjectStreams: false,
        updateFieldAppearances: false,
      });
      return await PDFDocument.load(flatRebuiltBytes, {
        ignoreEncryption: true,
        updateMetadata: false,
        throwOnInvalidObject: false,
      });
    }
    if (loadedDoc?.isEncrypted) {
      throw new Error('This PDF is already password-protected.');
    }
    throw new Error('Could not parse this PDF structure for encryption.');
  }

  // Always flatten via save({ useObjectStreams: false }) so /ObjStm, /XRef streams, indirect /Length refs,
  // and non-PDFRawStream subclasses are normalized before AES-256 stream encryption.
  try {
    const flatBytes = await loadedDoc.save({
      useObjectStreams: false,
      updateFieldAppearances: false,
    });
    return await PDFDocument.load(flatBytes, {
      ignoreEncryption: true,
      updateMetadata: false,
      throwOnInvalidObject: false,
    });
  } catch {
    // Fallback 1: rebuild clean pages via copyPages
    try {
      const cleanCopy = await PDFDocument.create();
      const copiedPages = await cleanCopy.copyPages(loadedDoc, loadedDoc.getPageIndices());
      copiedPages.forEach((p) => cleanCopy.addPage(p));
      const flatCopyBytes = await cleanCopy.save({
        useObjectStreams: false,
        updateFieldAppearances: false,
      });
      return await PDFDocument.load(flatCopyBytes, {
        ignoreEncryption: true,
        updateMetadata: false,
        throwOnInvalidObject: false,
      });
    } catch {
      // Fallback 2: render clean pages via pdfjs-dist
      const rebuilt = await rebuildCleanPdfViaPdfJs(normalizedBytes);
      if (rebuilt) {
        const flatRebuiltBytes = await rebuilt.save({
          useObjectStreams: false,
          updateFieldAppearances: false,
        });
        return await PDFDocument.load(flatRebuiltBytes, {
          ignoreEncryption: true,
          updateMetadata: false,
          throwOnInvalidObject: false,
        });
      }
      throw new Error('Could not normalize this PDF for AES-256 encryption.');
    }
  }
}

/**
 * Encrypts a PDF Blob using ISO 32000-2 Standard Security Handler AES-256 (V=5, R=6, AESV3).
 * Produces a strictly encrypted .pdf file that prompts for a password in Apple Preview,
 * iOS Files, Adobe Acrobat, Chrome, Safari, Edge, and LeafFuse PDF Pro.
 */
export async function encryptPdfBlobWithPassword(
  pdfBlob: Blob,
  userPassword: string,
  ownerPassword?: string
): Promise<Blob> {
  const userPassStr = userPassword.trim();
  if (!userPassStr) {
    throw new Error('A non-empty password is required to encrypt the PDF.');
  }
  if (!pdfBlob || pdfBlob.size === 0) {
    throw new Error('PDF file is empty.');
  }
  const ownerPassStr = (ownerPassword || userPassStr).trim() || userPassStr;
  const userPwdBytes = encodeUtf8Password127(userPassStr);
  const ownerPwdBytes = encodeUtf8Password127(ownerPassStr);

  const rawBytes = new Uint8Array(await pdfBlob.arrayBuffer());
  const pdfDoc = await loadAndNormalizePdfForEncryption(rawBytes);

  const context = pdfDoc.context;
  const trailer = context.trailerInfo;
  if (!trailer.ID) {
    const idBytes = getCrypto().getRandomValues(new Uint8Array(16));
    const idHex = PDFHexString.of(bytesToHex(idBytes));
    trailer.ID = context.obj([idHex, idHex]);
  }

  // Signed 32-bit PDF permission flags: allow print, modify, copy, annotate, fill forms, extract, assemble
  const permissions = (0xfffff000 | 0x000000c0 | 0x00000f3c) | 0;

  const webCrypto = getCrypto();
  const fileEncryptionKey = webCrypto.getRandomValues(new Uint8Array(32));
  const zeroIv = new Uint8Array(16);

  // Algorithm 8: Compute U (48 bytes) & UE (32 bytes)
  const uValidationSalt = webCrypto.getRandomValues(new Uint8Array(8));
  const uKeySalt = webCrypto.getRandomValues(new Uint8Array(8));
  const uHash = await computeHashAlgorithm2B(userPwdBytes, uValidationSalt, new Uint8Array(0));
  const uBytes = new Uint8Array(48);
  uBytes.set(uHash, 0);
  uBytes.set(uValidationSalt, 32);
  uBytes.set(uKeySalt, 40);

  const ueDerivedKey = await computeHashAlgorithm2B(userPwdBytes, uKeySalt, new Uint8Array(0));
  const ueBytes = await aesCbcEncrypt(ueDerivedKey, zeroIv, fileEncryptionKey, true);

  // Algorithm 9: Compute O (48 bytes) & OE (32 bytes)
  const oValidationSalt = webCrypto.getRandomValues(new Uint8Array(8));
  const oKeySalt = webCrypto.getRandomValues(new Uint8Array(8));
  const oHash = await computeHashAlgorithm2B(ownerPwdBytes, oValidationSalt, uBytes);
  const oBytes = new Uint8Array(48);
  oBytes.set(oHash, 0);
  oBytes.set(oValidationSalt, 32);
  oBytes.set(oKeySalt, 40);

  const oeDerivedKey = await computeHashAlgorithm2B(ownerPwdBytes, oKeySalt, uBytes);
  const oeBytes = await aesCbcEncrypt(oeDerivedKey, zeroIv, fileEncryptionKey, true);

  // Algorithm 10: Compute Perms (16 bytes) encrypted with AES-256-ECB (single 16B block == CBC with 0 IV)
  const permsBlock = new Uint8Array(16);
  permsBlock[0] = permissions & 0xff;
  permsBlock[1] = (permissions >> 8) & 0xff;
  permsBlock[2] = (permissions >> 16) & 0xff;
  permsBlock[3] = (permissions >> 24) & 0xff;
  permsBlock[4] = 0xff;
  permsBlock[5] = 0xff;
  permsBlock[6] = 0xff;
  permsBlock[7] = 0xff;
  permsBlock[8] = 0x54; // 'T' (EncryptMetadata = true)
  permsBlock[9] = 0x61; // 'a'
  permsBlock[10] = 0x64; // 'd'
  permsBlock[11] = 0x62; // 'b'
  const rand4 = webCrypto.getRandomValues(new Uint8Array(4));
  permsBlock.set(rand4, 12);
  const permsBytes = await aesCbcEncrypt(fileEncryptionKey, zeroIv, permsBlock, true);

  // Encrypt all indirect strings and streams using the 256-bit File Encryption Key (AES-256-CBC + random 16B IV)
  const indirectObjects = context.enumerateIndirectObjects();
  const seen = new WeakSet<object>();

  for (const [ref, obj] of indirectObjects) {
    if (obj instanceof PDFDict) {
      const filter = obj.get(PDFName.of('Filter'));
      if (filter instanceof PDFName && filter.asString() === '/Standard') {
        continue;
      }
    }

    if (obj instanceof PDFRawStream) {
      const type = obj.dict?.get(PDFName.of('Type'));
      const typeStr = type ? type.toString() : '';
      if (typeStr === '/XRef' || typeStr === '/Sig' || typeStr === '/ObjStm') {
        continue;
      }
      const encryptedStreamBytes = await encryptPdfStringOrStreamAes256(obj.contents, fileEncryptionKey);
      (obj as unknown as { contents: Uint8Array }).contents = encryptedStreamBytes;
      if (obj.dict) {
        obj.dict.set(PDFName.of('Length'), PDFNumber.of(encryptedStreamBytes.length));
        await encryptStringsInObjectAes256(obj.dict, fileEncryptionKey, seen);
      }
      continue;
    }

    if (obj instanceof PDFStream) {
      const type = obj.dict?.get(PDFName.of('Type'));
      const typeStr = type ? type.toString() : '';
      if (typeStr === '/XRef' || typeStr === '/Sig' || typeStr === '/ObjStm') {
        continue;
      }
      const streamPlain = obj.getContents();
      const encryptedStreamBytes = await encryptPdfStringOrStreamAes256(streamPlain, fileEncryptionKey);
      if (obj.dict) {
        obj.dict.set(PDFName.of('Length'), PDFNumber.of(encryptedStreamBytes.length));
        await encryptStringsInObjectAes256(obj.dict, fileEncryptionKey, seen);
      }
      context.assign(ref, PDFRawStream.of(obj.dict, encryptedStreamBytes));
      continue;
    }

    await encryptStringsInObjectAes256(obj, fileEncryptionKey, seen, ref, context);
  }

  // Also encrypt any direct (non-indirect) Info dictionary attached to the trailer
  if (trailer.Info instanceof PDFDict) {
    await encryptStringsInObjectAes256(trailer.Info, fileEncryptionKey, seen);
  }

  // Register ISO 32000-2 V=5 R=6 AESV3 Standard Security Dictionary
  const cfDict = context.obj({
    StdCF: context.obj({
      AuthEvent: PDFName.of('DocOpen'),
      CFM: PDFName.of('AESV3'),
      Length: PDFNumber.of(32),
    }),
  });

  const encryptDict = context.obj({
    Filter: PDFName.of('Standard'),
    V: PDFNumber.of(5),
    R: PDFNumber.of(6),
    Length: PDFNumber.of(256),
    P: PDFNumber.of(permissions),
    O: PDFHexString.of(bytesToHex(oBytes)),
    U: PDFHexString.of(bytesToHex(uBytes)),
    OE: PDFHexString.of(bytesToHex(oeBytes)),
    UE: PDFHexString.of(bytesToHex(ueBytes)),
    Perms: PDFHexString.of(bytesToHex(permsBytes)),
    EncryptMetadata: true,
    StmF: PDFName.of('StdCF'),
    StrF: PDFName.of('StdCF'),
    CF: cfDict,
  });

  const encryptRef = context.register(encryptDict);
  trailer.Encrypt = encryptRef;

  const encryptedBytes = await pdfDoc.save({
    useObjectStreams: false,
    updateFieldAppearances: false,
  });

  const ownedCopy = new Uint8Array(encryptedBytes.byteLength);
  ownedCopy.set(encryptedBytes);
  return new Blob([ownedCopy], { type: 'application/pdf' });
}

/**
 * Verifies that a PDF Blob actually carries a PDF encryption dictionary (/Encrypt + /Standard).
 */
export async function isEncryptedPdfBlob(blob: Blob | null | undefined): Promise<boolean> {
  if (!blob || blob.size < 64) return false;
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await blob.arrayBuffer());
  } catch {
    return false;
  }
  const offset = findPdfHeaderOffset(bytes);
  if (offset < 0) return false;
  const sliced = offset > 0 ? bytes.subarray(offset) : bytes;

  try {
    const doc = await PDFDocument.load(sliced, {
      ignoreEncryption: true,
      updateMetadata: false,
      throwOnInvalidObject: false,
    });
    if (doc.isEncrypted) return true;
  } catch {
    // Fall through to byte-level trailer/Encrypt dictionary inspection for PDFs with minor parser quirks
  }

  try {
    // Inspect the last 64KB (where the trailer and /Encrypt dictionary live in linearized/standard PDFs)
    const tailStart = Math.max(0, sliced.length - 65536);
    const tailText = new TextDecoder('latin1').decode(sliced.subarray(tailStart));
    const hasTrailerEncrypt = /\/Encrypt\s+\d+\s+\d+\s+R/.test(tailText) || /\/Encrypt\s*<</.test(tailText);
    const hasStandardFilter = /\/Filter\s*\/Standard\b/.test(tailText) || /\/CFM\s*\/AESV[23]\b/.test(tailText);
    return hasTrailerEncrypt && hasStandardFilter;
  } catch {
    return false;
  }
}

/**
 * Builds a clean filename for an exported password-protected PDF or encrypted vault file.
 */
export function buildEncryptedExportFilename(
  originalName: string,
  isStandardProtectedPdf: boolean
): string {
  const clean = (originalName || 'document').trim().replace(/[<>:"/\\|?*]+/g, '_');
  if (isStandardProtectedPdf) {
    if (/\.pdf$/i.test(clean)) {
      return clean;
    }
    return `${clean}.pdf`;
  }
  if (/\.vault$/i.test(clean)) {
    return clean;
  }
  return `${clean}.vault`;
}
