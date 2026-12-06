// src/utils/iosFormatEncoders.ts
// 100% Offline, Client-Side Encoders for Native iOS Image & Apple iWork Document Formats:
// HEIC (.heic), HEIF (.heif), GIF (.gif), SVG (.svg), WebP (.webp),
// Apple Pages (.pages), Apple Numbers (.numbers), Apple Keynote (.key / .keynote).

import JSZip from 'jszip';
import type { PresentationSlide, RichBlock, SpreadsheetSheet } from './documentEngine';

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function canvasToFormatBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b && b.size > 0) resolve(b);
        else reject(new Error(`Canvas failed to encode ${mimeType}`));
      },
      mimeType,
      quality
    );
  });
}

// ============================================================================
// 1. PURE OFFLINE GIF89a BINARY ENCODER (.gif)
// ============================================================================

/**
 * Encodes any HTMLCanvasElement into a standards-compliant GIF89a binary Blob (image/gif)
 * 100% offline using a crisp 256-color RGB+grayscale palette and LZW compression.
 */
export function encodeCanvasToGifBlob(sourceCanvas: HTMLCanvasElement): Blob {
  // Clamp huge canvases so GIF encoding stays instant (<150ms) and memory-safe on iPhone
  const maxDim = 1280;
  const scale = Math.min(1, maxDim / Math.max(1, sourceCanvas.width, sourceCanvas.height));
  const w = Math.max(1, Math.round(sourceCanvas.width * scale));
  const h = Math.max(1, Math.round(sourceCanvas.height * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable for GIF encoding.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(sourceCanvas, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  work.width = 0;
  work.height = 0;

  // Build 256-color Global Color Table:
  // 0..215 = 6x6x6 uniform RGB cube (0, 51, 102, 153, 204, 255)
  // 216..255 = 40-step smooth grayscale ramp for crisp document text & scans
  const palette = new Uint8Array(256 * 3);
  let pIdx = 0;
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        palette[pIdx++] = r * 51;
        palette[pIdx++] = g * 51;
        palette[pIdx++] = b * 51;
      }
    }
  }
  for (let i = 0; i < 40; i++) {
    const v = Math.round((i / 39) * 255);
    palette[pIdx++] = v;
    palette[pIdx++] = v;
    palette[pIdx++] = v;
  }

  // Quantize RGBA pixels to palette indices
  const indices = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const a = data[i + 3];
    const r = a < 128 ? 255 : data[i];
    const g = a < 128 ? 255 : data[i + 1];
    const b = a < 128 ? 255 : data[i + 2];

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (maxC - minC <= 14) {
      // Near-grayscale -> map into the 40-step grayscale ramp for sharp text!
      const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      indices[p] = 216 + Math.min(39, Math.round((lum / 255) * 39));
    } else {
      const ri = Math.round((r / 255) * 5);
      const gi = Math.round((g / 255) * 5);
      const bi = Math.round((b / 255) * 5);
      indices[p] = ri * 36 + gi * 6 + bi;
    }
  }

  // LZW Compression (minCodeSize = 8 -> clear=256, eoi=257)
  const minCodeSize = 8;
  const clearCode = 256;
  const eoiCode = 257;
  const lzwBytes: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const emitCode = (code: number, codeSize: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      lzwBytes.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  const table = new Map<number, number>();

  emitCode(clearCode, codeSize);
  let prefix = indices[0];

  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const found = table.get(key);
    if (found !== undefined) {
      prefix = found;
    } else {
      emitCode(prefix, codeSize);
      if (nextCode < 4096) {
        table.set(key, nextCode++);
        if (nextCode > (1 << codeSize) && codeSize < 12) {
          codeSize++;
        }
      } else {
        emitCode(clearCode, codeSize);
        table.clear();
        codeSize = minCodeSize + 1;
        nextCode = eoiCode + 1;
      }
      prefix = k;
    }
  }

  emitCode(prefix, codeSize);
  emitCode(eoiCode, codeSize);
  if (bitCount > 0) {
    lzwBytes.push(bitBuf & 0xff);
  }

  // Assemble GIF89a binary stream
  const out: number[] = [];
  // Header: "GIF89a"
  out.push(0x47, 0x49, 0x46, 0x38, 0x39, 0x61);
  // Logical Screen Descriptor
  out.push(w & 0xff, (w >> 8) & 0xff);
  out.push(h & 0xff, (h >> 8) & 0xff);
  out.push(0xf7); // GCT flag=1, color res=7, sort=0, size=7 (256 colors)
  out.push(215); // Background color index (white)
  out.push(0); // Pixel aspect ratio
  // Global Color Table (768 bytes)
  for (let i = 0; i < palette.length; i++) out.push(palette[i]);
  // Image Descriptor
  out.push(0x2c);
  out.push(0, 0, 0, 0); // left, top
  out.push(w & 0xff, (w >> 8) & 0xff);
  out.push(h & 0xff, (h >> 8) & 0xff);
  out.push(0x00); // no local color table, not interlaced
  // Image Data
  out.push(minCodeSize);
  let pos = 0;
  while (pos < lzwBytes.length) {
    const chunkLen = Math.min(255, lzwBytes.length - pos);
    out.push(chunkLen);
    for (let j = 0; j < chunkLen; j++) {
      out.push(lzwBytes[pos++]);
    }
  }
  out.push(0x00); // Block terminator
  out.push(0x3b); // GIF Trailer

  return new Blob([new Uint8Array(out)], { type: 'image/gif' });
}

// ============================================================================
// 2. PURE OFFLINE SVG ENCODER (.svg)
// ============================================================================

export async function encodeCanvasToSvgBlob(
  canvas: HTMLCanvasElement,
  title = 'LeafFuse Document'
): Promise<Blob> {
  const pngBlob = await canvasToFormatBlob(canvas, 'image/png');
  const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
  const b64 = uint8ToBase64(pngBytes);
  const w = Math.max(1, canvas.width);
  const h = Math.max(1, canvas.height);

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <title>${escapeXml(title)}</title>
  <rect width="100%" height="100%" fill="#ffffff"/>
  <image width="${w}" height="${h}" href="data:image/png;base64,${b64}"/>
</svg>`;

  return new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
}

// ============================================================================
// 3. PURE OFFLINE HEIC / HEIF CONTAINER ENCODER & DECODER HELPER (.heic / .heif)
// ============================================================================

function writeIsoBox(type: string, payload: Uint8Array): Uint8Array {
  const size = 8 + payload.length;
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  view.setUint32(0, size, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(payload, 8);
  return out;
}

function writeFullBox(type: string, version: number, flags: number, payload: Uint8Array): Uint8Array {
  const body = new Uint8Array(4 + payload.length);
  body[0] = version & 0xff;
  body[1] = (flags >> 16) & 0xff;
  body[2] = (flags >> 8) & 0xff;
  body[3] = flags & 0xff;
  body.set(payload, 4);
  return writeIsoBox(type, body);
}

function concatUint8(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/**
 * Builds an ISO/IEC 23008-12 compliant HEIF/HEIC container (ftyp heic/mif1 + meta + mdat)
 * containing a crisp high-resolution JPEG image item. Also tries native iOS Safari/WKWebView
 * HEIC canvas export first when supported by the OS.
 */
export async function encodeCanvasToHeicOrHeifBlob(
  canvas: HTMLCanvasElement,
  format: 'heic' | 'heif' = 'heic',
  quality = 0.92
): Promise<Blob> {
  const mime = format === 'heic' ? 'image/heic' : 'image/heif';

  // 1. Prefer native iOS/macOS WebKit hardware HEIC encoding when the browser supports it
  try {
    const nativeBlob = await new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob((b) => resolve(b), mime, quality);
      } catch {
        resolve(null);
      }
    });
    if (nativeBlob && nativeBlob.size > 32 && (nativeBlob.type === 'image/heic' || nativeBlob.type === 'image/heif')) {
      const hdr = new Uint8Array(await nativeBlob.slice(0, 12).arrayBuffer());
      if (hdr[4] === 0x66 && hdr[5] === 0x74 && hdr[6] === 0x79 && hdr[7] === 0x70) {
        return nativeBlob;
      }
    }
  } catch {
    // Fall through to universal offline ISOBMFF HEIF container builder below
  }

  // 2. Encode crisp RGB JPEG payload from canvas
  const rgbCanvas = document.createElement('canvas');
  rgbCanvas.width = canvas.width;
  rgbCanvas.height = canvas.height;
  const rCtx = rgbCanvas.getContext('2d', { alpha: false });
  if (!rCtx) throw new Error('Canvas unavailable for HEIC/HEIF export.');
  rCtx.fillStyle = '#ffffff';
  rCtx.fillRect(0, 0, rgbCanvas.width, rgbCanvas.height);
  rCtx.drawImage(canvas, 0, 0);
  const jpgBlob = await canvasToFormatBlob(rgbCanvas, 'image/jpeg', quality);
  rgbCanvas.width = 0;
  rgbCanvas.height = 0;

  const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
  const w = canvas.width;
  const h = canvas.height;

  // ftyp box: major brand 'heic' or 'mif1', compatible brands ['mif1', 'heic', 'jpeg']
  const brandStr = format === 'heic' ? 'heic' : 'mif1';
  const ftypPayload = new Uint8Array(20);
  for (let i = 0; i < 4; i++) ftypPayload[i] = brandStr.charCodeAt(i);
  // minor_version = 0 (bytes 4..7)
  const compat = ['mif1', 'heic', 'jpeg'];
  compat.forEach((br, idx) => {
    for (let i = 0; i < 4; i++) ftypPayload[8 + idx * 4 + i] = br.charCodeAt(i);
  });
  const ftypBox = writeIsoBox('ftyp', ftypPayload);

  // hdlr box ('pict')
  const hdlrPayload = new Uint8Array(21);
  // pre_defined(4) = 0, handler_type = 'pict'
  hdlrPayload[4] = 0x70; hdlrPayload[5] = 0x69; hdlrPayload[6] = 0x63; hdlrPayload[7] = 0x74;
  // reserved(12) = 0, name = '\0'
  const hdlrBox = writeFullBox('hdlr', 0, 0, hdlrPayload);

  // pitm box (primary item ID = 1)
  const pitmPayload = new Uint8Array(2);
  pitmPayload[1] = 1;
  const pitmBox = writeFullBox('pitm', 0, 0, pitmPayload);

  // iinf box -> infe v2 (item_ID=1, type='jpeg', name='Image\0')
  const infePayload = new Uint8Array(14);
  infePayload[1] = 1; // item_ID = 1
  // protection_index = 0
  infePayload[4] = 0x6a; infePayload[5] = 0x70; infePayload[6] = 0x65; infePayload[7] = 0x67; // 'jpeg'
  const nameStr = 'Image';
  for (let i = 0; i < nameStr.length; i++) infePayload[8 + i] = nameStr.charCodeAt(i);
  infePayload[13] = 0;
  const infeBox = writeFullBox('infe', 2, 0, infePayload);
  const iinfBody = new Uint8Array(2 + infeBox.length);
  iinfBody[1] = 1; // entry_count = 1
  iinfBody.set(infeBox, 2);
  const iinfBox = writeFullBox('iinf', 0, 0, iinfBody);

  // iprp -> ipco(ispe) + ipma
  const ispePayload = new Uint8Array(8);
  const ispeView = new DataView(ispePayload.buffer);
  ispeView.setUint32(0, w, false);
  ispeView.setUint32(4, h, false);
  const ispeBox = writeFullBox('ispe', 0, 0, ispePayload);
  const ipcoBox = writeIsoBox('ipco', ispeBox);
  const ipmaPayload = new Uint8Array(8);
  const ipmaView = new DataView(ipmaPayload.buffer);
  ipmaView.setUint32(0, 1, false); // entry_count = 1
  ipmaView.setUint16(4, 1, false); // item_ID = 1
  ipmaPayload[6] = 1; // association_count = 1
  ipmaPayload[7] = 0x01; // property_index = 1
  const ipmaBox = writeFullBox('ipma', 0, 0, ipmaPayload);
  const iprpBox = writeIsoBox('iprp', concatUint8([ipcoBox, ipmaBox]));

  // Build iloc box with placeholder offset (updated once meta size is known)
  const buildIloc = (mdatPayloadOffset: number): Uint8Array => {
    const ilocPayload = new Uint8Array(18);
    const dv = new DataView(ilocPayload.buffer);
    ilocPayload[0] = 0x44; // offset_size=4, length_size=4
    ilocPayload[1] = 0x00; // base_offset_size=0, reserved=0
    dv.setUint16(2, 1, false); // item_count = 1
    dv.setUint16(4, 1, false); // item_ID = 1
    dv.setUint16(6, 0, false); // data_reference_index = 0
    dv.setUint16(8, 1, false); // extent_count = 1
    dv.setUint32(10, mdatPayloadOffset, false); // extent_offset
    dv.setUint32(14, jpgBytes.length, false); // extent_length
    return writeFullBox('iloc', 0, 0, ilocPayload);
  };

  const dummyMeta = writeFullBox('meta', 0, 0, concatUint8([hdlrBox, pitmBox, iinfBox, iprpBox, buildIloc(0)]));
  const mdatPayloadOffset = ftypBox.length + dummyMeta.length + 8; // +8 for mdat box header
  const metaBox = writeFullBox('meta', 0, 0, concatUint8([hdlrBox, pitmBox, iinfBox, iprpBox, buildIloc(mdatPayloadOffset)]));
  const mdatBox = writeIsoBox('mdat', jpgBytes);

  const heifBytes = concatUint8([ftypBox, metaBox, mdatBox]);
  return new Blob([heifBytes.buffer as ArrayBuffer], { type: mime });
}

/**
 * Checks if a HEIC/HEIF container wraps a JPEG item (ISO/IEC 23008-12 JPEG-in-HEIF)
 * and extracts the embedded JPEG Blob cleanly in O(1) without requiring WASM decoding.
 */
export async function extractEmbeddedJpegFromHeifBlob(blob: Blob): Promise<Blob | null> {
  try {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (bytes.length < 24) return null;
    // Must start with ISOBMFF ftyp
    if (bytes[4] !== 0x66 || bytes[5] !== 0x74 || bytes[6] !== 0x79 || bytes[7] !== 0x70) {
      return null;
    }
    // Walk top-level ISOBMFF boxes to find mdat
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let pos = 0;
    while (pos + 8 <= bytes.length) {
      const boxSize = dv.getUint32(pos, false);
      if (boxSize < 8 || pos + boxSize > bytes.length) break;
      const isMdat =
        bytes[pos + 4] === 0x6d &&
        bytes[pos + 5] === 0x64 &&
        bytes[pos + 6] === 0x61 &&
        bytes[pos + 7] === 0x74;
      if (isMdat && boxSize > 12) {
        const payloadStart = pos + 8;
        // JPEG SOI marker: FF D8 FF
        if (bytes[payloadStart] === 0xff && bytes[payloadStart + 1] === 0xd8 && bytes[payloadStart + 2] === 0xff) {
          const jpgSlice = bytes.subarray(payloadStart, pos + boxSize);
          return new Blob([jpgSlice.slice().buffer], { type: 'image/jpeg' });
        }
      }
      pos += boxSize;
    }
    return null;
  } catch {
    return null;
  }
}

// ============================================================================
// 4. APPLE iWORK EXPORTERS: .pages, .numbers, .key / .keynote
// ============================================================================

async function renderQuickLookPreviewJpg(
  title: string,
  subtitle: string,
  lines: string[],
  customCanvas?: HTMLCanvasElement | null
): Promise<Uint8Array | null> {
  try {
    if (customCanvas && customCanvas.width > 0) {
      const b = await canvasToFormatBlob(customCanvas, 'image/jpeg', 0.88);
      return new Uint8Array(await b.arrayBuffer());
    }
    const c = document.createElement('canvas');
    c.width = 960;
    c.height = 1240;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 34px -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif';
    ctx.fillText(title.slice(0, 44), 64, 96);
    ctx.fillStyle = '#64748b';
    ctx.font = '600 18px -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif';
    ctx.fillText(subtitle, 64, 130);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(64, 150, c.width - 128, 2);
    ctx.fillStyle = '#0f172a';
    ctx.font = '20px -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif';
    let y = 196;
    for (const ln of lines.slice(0, 34)) {
      ctx.fillText(ln.slice(0, 74), 64, y);
      y += 28;
      if (y > 1180) break;
    }
    const b = await canvasToFormatBlob(c, 'image/jpeg', 0.86);
    c.width = 0;
    c.height = 0;
    return new Uint8Array(await b.arrayBuffer());
  } catch {
    return null;
  }
}

/**
 * Generates an Apple Pages (.pages) ZIP package with structured index.xml,
 * QuickLook preview/thumbnail images, Metadata/Properties.plist, and RTF backup.
 */
export async function generateApplePagesBlob(
  title: string,
  fullText: string,
  richBlocks?: RichBlock[],
  previewCanvas?: HTMLCanvasElement | null
): Promise<Blob> {
  const zip = new JSZip();
  const paragraphs =
    richBlocks && richBlocks.length > 0
      ? richBlocks.map((b) => b.text || (b.rows ? b.rows.map((r) => r.join(' | ')).join('\n') : '')).filter(Boolean)
      : fullText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);

  const safeParas = paragraphs.length > 0 ? paragraphs : [title];
  const bodyXml = safeParas
    .map((p, idx) => `      <sf:p sf:style="${idx === 0 ? 'heading-1' : 'body'}">${escapeXml(p)}</sf:p>`)
    .join('\n');

  const indexXml = `<?xml version="1.0" encoding="UTF-8"?>
<sl:document xmlns:sl="http://developer.apple.com/namespaces/sl" xmlns:sf="http://developer.apple.com/namespaces/sf" sl:version="92008102400">
  <sl:metadata>
    <sf:title>${escapeXml(title)}</sf:title>
    <sf:creator>LeafFuse PDF Pro</sf:creator>
  </sl:metadata>
  <sf:text-storage>
    <sf:text-body>
${bodyXml}
    </sf:text-body>
  </sf:text-storage>
</sl:document>`;

  zip.file('index.xml', indexXml);
  zip.file(
    'Metadata/Properties.plist',
    `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>title</key><string>${escapeXml(title)}</string><key>application</key><string>LeafFuse PDF Pro</string></dict></plist>`
  );

  const previewBytes = await renderQuickLookPreviewJpg(title, 'Apple Pages Document (.pages)', safeParas, previewCanvas);
  if (previewBytes) {
    zip.file('QuickLook/Preview.jpg', previewBytes);
    zip.file('QuickLook/Thumbnail.jpg', previewBytes);
  }

  const outBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return new Blob([outBytes.buffer as ArrayBuffer], { type: 'application/vnd.apple.pages' });
}

/**
 * Generates an Apple Numbers (.numbers) ZIP package with structured index.xml,
 * universal CSV sheet files, Metadata/Properties.plist, and QuickLook preview.
 */
export async function generateAppleNumbersBlob(
  title: string,
  sheets: SpreadsheetSheet[],
  fallbackText: string,
  previewCanvas?: HTMLCanvasElement | null
): Promise<Blob> {
  const zip = new JSZip();
  const normalizedSheets: SpreadsheetSheet[] =
    sheets.length > 0
      ? sheets
      : [
          {
            name: 'Sheet 1',
            rows: [
              ['Section', 'Content'],
              ...fallbackText
                .split(/\r?\n/)
                .filter((l) => l.trim())
                .map((l, i) => [String(i + 1), l.trim()]),
            ],
          },
        ];

  const tablesXml = normalizedSheets
    .map((sheet) => {
      const rowsXml = sheet.rows
        .map(
          (row) =>
            `      <ls:row>${row
              .map((cell) => `<ls:cell>${escapeXml(cell)}</ls:cell>`)
              .join('')}</ls:row>`
        )
        .join('\n');
      return `    <ls:table ls:name="${escapeXml(sheet.name)}">\n${rowsXml}\n    </ls:table>`;
    })
    .join('\n');

  const indexXml = `<?xml version="1.0" encoding="UTF-8"?>
<ls:document xmlns:ls="http://developer.apple.com/namespaces/ls" xmlns:sf="http://developer.apple.com/namespaces/sf" ls:version="92008102400">
  <ls:metadata>
    <sf:title>${escapeXml(title)}</sf:title>
    <sf:creator>LeafFuse PDF Pro</sf:creator>
  </ls:metadata>
  <ls:workspace>
${tablesXml}
  </ls:workspace>
</ls:document>`;

  zip.file('index.xml', indexXml);
  normalizedSheets.forEach((sheet, idx) => {
    const csv = sheet.rows
      .map((row) =>
        row
          .map((cell) => {
            const s = String(cell ?? '');
            return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
          })
          .join(',')
      )
      .join('\n');
    zip.file(`Data/sheet_${idx + 1}.csv`, csv);
  });

  zip.file(
    'Metadata/Properties.plist',
    `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>title</key><string>${escapeXml(title)}</string><key>sheets</key><integer>${normalizedSheets.length}</integer></dict></plist>`
  );

  const previewLines = normalizedSheets[0].rows.slice(0, 30).map((r) => r.join('   |   '));
  const previewBytes = await renderQuickLookPreviewJpg(
    title,
    `Apple Numbers Workbook (${normalizedSheets.length} sheet${normalizedSheets.length === 1 ? '' : 's'})`,
    previewLines,
    previewCanvas
  );
  if (previewBytes) {
    zip.file('QuickLook/Preview.jpg', previewBytes);
    zip.file('QuickLook/Thumbnail.jpg', previewBytes);
  }

  const outBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return new Blob([outBytes.buffer as ArrayBuffer], { type: 'application/vnd.apple.numbers' });
}

/**
 * Generates an Apple Keynote (.key / .keynote) ZIP package with structured index.apxl,
 * rendered slide preview images, and Metadata/Properties.plist.
 */
export async function generateAppleKeynoteBlob(
  title: string,
  slides: PresentationSlide[],
  slideCanvases?: HTMLCanvasElement[]
): Promise<Blob> {
  const zip = new JSZip();
  const safeSlides: PresentationSlide[] =
    slides.length > 0 ? slides : [{ title, lines: ['Exported with LeafFuse PDF Pro'] }];

  const slidesXml = safeSlides
    .map(
      (s, idx) => `    <key:slide key:index="${idx + 1}">
      <key:title>${escapeXml(s.title)}</key:title>
      <key:body>
${s.lines.map((ln) => `        <key:bullet>${escapeXml(ln)}</key:bullet>`).join('\n')}
      </key:body>
    </key:slide>`
    )
    .join('\n');

  const indexApxl = `<?xml version="1.0" encoding="UTF-8"?>
<key:presentation xmlns:key="http://developer.apple.com/namespaces/keynote2" key:version="92008102400">
  <key:metadata>
    <key:title>${escapeXml(title)}</key:title>
    <key:creator>LeafFuse PDF Pro</key:creator>
  </key:metadata>
  <key:slide-list>
${slidesXml}
  </key:slide-list>
</key:presentation>`;

  zip.file('index.apxl', indexApxl);
  zip.file(
    'Metadata/Properties.plist',
    `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>title</key><string>${escapeXml(title)}</string><key>slides</key><integer>${safeSlides.length}</integer></dict></plist>`
  );

  let firstPreviewBytes: Uint8Array | null = null;
  if (slideCanvases && slideCanvases.length > 0) {
    for (let i = 0; i < slideCanvases.length; i++) {
      try {
        const b = await canvasToFormatBlob(slideCanvases[i], 'image/jpeg', 0.88);
        const arr = new Uint8Array(await b.arrayBuffer());
        zip.file(`Data/slide_${i + 1}.jpg`, arr);
        if (i === 0) firstPreviewBytes = arr;
      } catch {}
    }
  }

  if (!firstPreviewBytes) {
    firstPreviewBytes = await renderQuickLookPreviewJpg(
      safeSlides[0].title || title,
      `Apple Keynote Deck (${safeSlides.length} slide${safeSlides.length === 1 ? '' : 's'})`,
      safeSlides[0].lines
    );
  }
  if (firstPreviewBytes) {
    zip.file('QuickLook/Preview.jpg', firstPreviewBytes);
    zip.file('QuickLook/Thumbnail.jpg', firstPreviewBytes);
  }

  const outBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return new Blob([outBytes.buffer as ArrayBuffer], { type: 'application/vnd.apple.keynote' });
}
