// src/utils/extendedFormatParsers.ts
// 100% Offline, Client-Side Decoders & Parsers for Extended Document, Image, Email,
// Calendar, Contact, Presentation, Subtitle, Outline, Academic, and eBook Formats.

import JSZip from 'jszip';
import UTIF from 'utif';
import type { PresentationSlide, RichBlock, SpreadsheetSheet } from './documentEngine';

// ============================================================================
// UNIFIED FILE PICKER ACCEPT CONSTANTS
// ============================================================================

export const EXTENDED_IMAGE_ACCEPT = [
  'image/*',
  'image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence',
  'image/gif', 'image/webp', 'image/svg+xml', 'image/png', 'image/jpeg', 'image/tiff', 'image/avif',
  '.heic', '.heif', '.heics', '.heifs', '.hif', '.dng',
  '.jpg', '.jpeg', '.jfif', '.png', '.apng', '.webp', '.gif', '.bmp',
  '.svg', '.svgz', '.avif', '.ico', '.cur',
  '.tif', '.tiff', '.tga', '.ppm', '.pgm', '.pbm', '.xbm',
  '.jp2', '.j2k', '.jxl',
].join(',');

export const UNIVERSAL_DOCUMENT_ACCEPT = [
  // PDF & Fixed Layout
  'application/pdf', '.pdf', '.xps', '.oxps', '.djvu', '.djv', '.ps', '.eps',
  // Word, Apple Pages & Rich Text
  'application/vnd.apple.pages', 'application/x-iwork-pages-sffpages',
  'application/rtf', 'text/rtf',
  '.docx', '.doc', '.docm', '.dotx', '.dotm', '.dot',
  '.odt', '.ott', '.fodt', '.sxw', '.rtf', '.rtfd', '.pages', '.wpd', '.wps', '.abw',
  // Spreadsheets & Apple Numbers
  'application/vnd.apple.numbers', 'application/x-iwork-numbers-sffnumbers',
  '.xlsx', '.xls', '.xlsm', '.xlsb', '.xltx', '.xlt', '.xltm', '.xla', '.xlam',
  '.ods', '.ots', '.fods', '.sxc', '.numbers',
  '.csv', '.tsv', '.dif', '.slk', '.sylk', '.prn', '.dbf', '.wks', '.wk1',
  // Presentations & Apple Keynote
  'application/vnd.apple.keynote', 'application/x-iwork-keynote-sffkey',
  '.pptx', '.ppt', '.pptm', '.ppsx', '.pps', '.ppsm', '.potx', '.pot', '.potm',
  '.odp', '.otp', '.fodp', '.sxi', '.key', '.keynote',
  // E-Books & Comics
  '.epub', '.kepub', '.ibooks', '.mobi', '.azw', '.azw1', '.azw3', '.azw4',
  '.kfx', '.tpz', '.prc', '.pdb', '.lit', '.lrf', '.lrx', '.lrs', '.tcr',
  '.oeb', '.opf', '.chm', '.hlp', '.fb2', '.fb3', '.fbz', '.fb2.zip',
  '.cbz', '.cbr', '.cb7', '.cbt', '.cba', '.cbg',
  '.acsm', '.pml', '.pmlz', '.rb', '.snb', '.imp', '.tr2', '.tr3', '.dnl', '.zvr', '.han', '.bkk',
  // Email, Calendar, Contacts
  '.eml', '.msg', '.ics', '.vcs', '.ical', '.ifb', '.vcf', '.vcard',
  // Subtitles & Outlines
  '.srt', '.vtt', '.sub', '.sbv', '.ass', '.ssa', '.opml',
  // Notes, Markup, Web, Academic, Config & Code
  '.txt', '.text', '.md', '.markdown', '.mdx', '.note', '.notes',
  '.rst', '.adoc', '.asciidoc', '.org', '.nfo', '.log',
  '.html', '.htm', '.xhtml', '.mhtml', '.mht', '.webarchive', '.xml', '.sgml',
  '.json', '.yaml', '.yml', '.toml', '.ini', '.cfg', '.conf', '.properties',
  '.tex', '.latex', '.bib', '.ris', '.sql',
  // Native iPhone / iOS Images & Scans
  EXTENDED_IMAGE_ACCEPT,
  // Archives containing documents/books
  '.zip',
].join(',');

// ============================================================================
// SAFE XML / HTML HELPERS (Works in Browser DOM & Node/Test Environments)
// ============================================================================

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    });
}

function stripXmlTags(xml: string): string {
  return decodeXmlEntities(
    xml
      .replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6]|section|blockquote|text:p|text:h)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

// ============================================================================
// PURE RGBA -> PNG ENCODER FALLBACK (Canvas in Browser, Pure PNG in Headless)
// ============================================================================

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  const MOD = 65521;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % MOD;
    b = (b + a) % MOD;
  }
  return ((b << 16) | a) >>> 0;
}

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return chunk;
}

/**
 * Pure uncompressed-deflate PNG encoder for RGBA pixel buffers.
 * Used as fallback when HTMLCanvasElement is unavailable (e.g., headless environments / Web Workers).
 */
export function encodeRgbaToPngBytes(rgba: Uint8Array, width: number, height: number): Uint8Array {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter type 0 (None)
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }

  // Wrap raw scanlines in valid stored zlib blocks (no compression needed for fallback)
  const maxBlock = 65535;
  const blockCount = Math.max(1, Math.ceil(raw.length / maxBlock));
  const zlibOut = new Uint8Array(2 + raw.length + blockCount * 5 + 4);
  let pos = 0;
  zlibOut[pos++] = 0x78; // CMF
  zlibOut[pos++] = 0x01; // FLG
  let offset = 0;
  while (offset < raw.length || offset === 0) {
    const len = Math.min(maxBlock, raw.length - offset);
    const isFinal = offset + len >= raw.length ? 1 : 0;
    zlibOut[pos++] = isFinal;
    zlibOut[pos++] = len & 0xff;
    zlibOut[pos++] = (len >>> 8) & 0xff;
    const nlen = ~len & 0xffff;
    zlibOut[pos++] = nlen & 0xff;
    zlibOut[pos++] = (nlen >>> 8) & 0xff;
    zlibOut.set(raw.subarray(offset, offset + len), pos);
    pos += len;
    offset += len;
    if (raw.length === 0) break;
  }
  const adler = adler32(raw);
  zlibOut[pos++] = (adler >>> 24) & 0xff;
  zlibOut[pos++] = (adler >>> 16) & 0xff;
  zlibOut[pos++] = (adler >>> 8) & 0xff;
  zlibOut[pos++] = adler & 0xff;

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrData = new Uint8Array(13);
  const ihdrView = new DataView(ihdrData.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 6; // RGBA
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;

  const ihdr = makePngChunk('IHDR', ihdrData);
  const idat = makePngChunk('IDAT', zlibOut.subarray(0, pos));
  const iend = makePngChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(sig.length + ihdr.length + idat.length + iend.length);
  let p = 0;
  out.set(sig, p); p += sig.length;
  out.set(ihdr, p); p += ihdr.length;
  out.set(idat, p); p += idat.length;
  out.set(iend, p);
  return out;
}

export async function rgbaToPngBlob(rgba: Uint8Array, width: number, height: number): Promise<Blob> {
  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const clamped = new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, width * height * 4);
        const imageData = new ImageData(new Uint8ClampedArray(clamped), width, height);
        ctx.putImageData(imageData, 0, 0);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/png')
        );
        canvas.width = 0;
        canvas.height = 0;
        if (blob && blob.size > 0) return blob;
      }
    } catch {
      // Fall back to pure-JS PNG encoder below
    }
  }
  const pngBytes = encodeRgbaToPngBytes(rgba, width, height);
  return new Blob([pngBytes.buffer as ArrayBuffer], { type: 'image/png' });
}

// ============================================================================
// EXTENDED RASTER IMAGE DECODERS (TIFF/Multi-Page TIFF, TGA, PPM/PGM/PBM, XBM, SVGZ)
// ============================================================================

export function isTiffFile(name = '', type = ''): boolean {
  const lowerType = (type || '').toLowerCase();
  return /\.(tiff?)$/i.test(name || '') || lowerType === 'image/tiff' || lowerType === 'image/x-tiff';
}

export function isNetpbmFile(name = '', type = ''): boolean {
  const lowerType = (type || '').toLowerCase();
  return /\.(ppm|pgm|pbm)$/i.test(name || '') || /image\/x-portable-(pixmap|graymap|bitmap|anymap)/i.test(lowerType);
}

export function isTgaFile(name = '', type = ''): boolean {
  const lowerType = (type || '').toLowerCase();
  return /\.tga$/i.test(name || '') || lowerType === 'image/x-tga' || lowerType === 'image/tga';
}

export function isXbmFile(name = '', type = ''): boolean {
  const lowerType = (type || '').toLowerCase();
  return /\.xbm$/i.test(name || '') || lowerType === 'image/x-xbitmap';
}

export function isSvgzFile(name = ''): boolean {
  return /\.svgz$/i.test(name || '');
}

export function hasTiffMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  // Little-endian "II*\0" or Big-endian "MM\0*" (or BigTIFF 43)
  const le = bytes[0] === 0x49 && bytes[1] === 0x49 && (bytes[2] === 42 || bytes[2] === 43) && bytes[3] === 0;
  const be = bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0 && (bytes[3] === 42 || bytes[3] === 43);
  return le || be;
}

export interface DecodedRasterPage {
  blob: Blob;
  width: number;
  height: number;
}

/**
 * Decodes single-page OR multi-page .tif / .tiff files 100% offline using UTIF.
 */
export async function decodeTiffToPngPages(blob: Blob): Promise<DecodedRasterPage[]> {
  const buf = await blob.arrayBuffer();
  const ifds = UTIF.decode(buf);
  if (!ifds || ifds.length === 0) {
    throw new Error('No readable image frames found in TIFF file.');
  }

  const pages: DecodedRasterPage[] = [];
  for (const ifd of ifds) {
    UTIF.decodeImage(buf, ifd);
    const width = Number(ifd.width || 0);
    const height = Number(ifd.height || 0);
    if (width <= 0 || height <= 0) continue;
    const rgba = UTIF.toRGBA8(ifd);
    if (!rgba || rgba.length < width * height * 4) continue;
    const pngBlob = await rgbaToPngBlob(rgba, width, height);
    pages.push({ blob: pngBlob, width, height });
  }

  if (pages.length === 0) {
    throw new Error('Unable to decode TIFF pixel data.');
  }
  return pages;
}

/**
 * Decodes Netpbm (.pbm P1/P4, .pgm P2/P5, .ppm P3/P6) 100% offline to PNG.
 */
export async function decodeNetpbmToPngBlob(blob: Blob): Promise<DecodedRasterPage> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let idx = 0;

  const readToken = (): string => {
    while (idx < bytes.length) {
      const ch = bytes[idx];
      if (ch === 0x23) {
        // '#' comment until newline
        while (idx < bytes.length && bytes[idx] !== 0x0a) idx++;
      } else if (ch <= 0x20) {
        idx++;
      } else {
        break;
      }
    }
    const start = idx;
    while (idx < bytes.length && bytes[idx] > 0x20 && bytes[idx] !== 0x23) idx++;
    return String.fromCharCode(...bytes.subarray(start, idx));
  };

  const magic = readToken();
  if (!/^P[1-6]$/.test(magic)) {
    throw new Error('Invalid Netpbm header.');
  }
  const width = parseInt(readToken(), 10);
  const height = parseInt(readToken(), 10);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 || width * height > 64_000_000) {
    throw new Error('Invalid Netpbm dimensions.');
  }

  const hasMaxVal = magic === 'P2' || magic === 'P3' || magic === 'P5' || magic === 'P6';
  const maxVal = hasMaxVal ? Math.max(1, parseInt(readToken(), 10) || 255) : 1;

  // Binary formats consume a single whitespace byte after header
  if (magic === 'P4' || magic === 'P5' || magic === 'P6') {
    if (idx < bytes.length && bytes[idx] <= 0x20) idx++;
  }

  const rgba = new Uint8Array(width * height * 4);
  const scale = (v: number) => Math.min(255, Math.max(0, Math.round((v * 255) / maxVal)));

  if (magic === 'P1') {
    for (let i = 0; i < width * height; i++) {
      const bit = parseInt(readToken(), 10) || 0;
      const g = bit ? 0 : 255;
      rgba[i * 4] = g;
      rgba[i * 4 + 1] = g;
      rgba[i * 4 + 2] = g;
      rgba[i * 4 + 3] = 255;
    }
  } else if (magic === 'P2') {
    for (let i = 0; i < width * height; i++) {
      const g = scale(parseInt(readToken(), 10) || 0);
      rgba[i * 4] = g;
      rgba[i * 4 + 1] = g;
      rgba[i * 4 + 2] = g;
      rgba[i * 4 + 3] = 255;
    }
  } else if (magic === 'P3') {
    for (let i = 0; i < width * height; i++) {
      rgba[i * 4] = scale(parseInt(readToken(), 10) || 0);
      rgba[i * 4 + 1] = scale(parseInt(readToken(), 10) || 0);
      rgba[i * 4 + 2] = scale(parseInt(readToken(), 10) || 0);
      rgba[i * 4 + 3] = 255;
    }
  } else if (magic === 'P4') {
    const rowBytes = Math.ceil(width / 8);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const byteVal = bytes[idx + y * rowBytes + (x >> 3)] || 0;
        const bit = (byteVal >> (7 - (x & 7))) & 1;
        const g = bit ? 0 : 255;
        const p = (y * width + x) * 4;
        rgba[p] = g;
        rgba[p + 1] = g;
        rgba[p + 2] = g;
        rgba[p + 3] = 255;
      }
    }
  } else if (magic === 'P5') {
    const twoByte = maxVal > 255;
    for (let i = 0; i < width * height; i++) {
      const rawVal = twoByte
        ? ((bytes[idx++] || 0) << 8) | (bytes[idx++] || 0)
        : bytes[idx++] || 0;
      const g = scale(rawVal);
      rgba[i * 4] = g;
      rgba[i * 4 + 1] = g;
      rgba[i * 4 + 2] = g;
      rgba[i * 4 + 3] = 255;
    }
  } else if (magic === 'P6') {
    const twoByte = maxVal > 255;
    for (let i = 0; i < width * height; i++) {
      const r = twoByte ? ((bytes[idx++] || 0) << 8) | (bytes[idx++] || 0) : bytes[idx++] || 0;
      const g = twoByte ? ((bytes[idx++] || 0) << 8) | (bytes[idx++] || 0) : bytes[idx++] || 0;
      const b = twoByte ? ((bytes[idx++] || 0) << 8) | (bytes[idx++] || 0) : bytes[idx++] || 0;
      rgba[i * 4] = scale(r);
      rgba[i * 4 + 1] = scale(g);
      rgba[i * 4 + 2] = scale(b);
      rgba[i * 4 + 3] = 255;
    }
  }

  return { blob: await rgbaToPngBlob(rgba, width, height), width, height };
}

/**
 * Decodes Targa (.tga) images (uncompressed & RLE, 8/16/24/32-bit) 100% offline to PNG.
 */
export async function decodeTgaToPngBlob(blob: Blob): Promise<DecodedRasterPage> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.length < 18) throw new Error('Invalid TGA header.');

  const idLength = bytes[0];
  const colorMapType = bytes[1];
  const imageType = bytes[2];
  const colorMapLength = bytes[5] | (bytes[6] << 8);
  const colorMapDepth = bytes[7];
  const width = bytes[12] | (bytes[13] << 8);
  const height = bytes[14] | (bytes[15] << 8);
  const pixelDepth = bytes[16];
  const descriptor = bytes[17];

  if (width <= 0 || height <= 0 || width * height > 64_000_000) {
    throw new Error('Invalid TGA dimensions.');
  }

  const isRle = imageType === 9 || imageType === 10 || imageType === 11;
  const isGrayscale = imageType === 3 || imageType === 11;
  const isTrueColor = imageType === 2 || imageType === 10;
  if (!isGrayscale && !isTrueColor) {
    throw new Error(`Unsupported TGA image type (${imageType}).`);
  }

  const bytesPerPixel = Math.max(1, pixelDepth >> 3);
  const colorMapSize = colorMapType ? colorMapLength * Math.ceil(colorMapDepth / 8) : 0;
  let offset = 18 + idLength + colorMapSize;

  const pixelCount = width * height;
  const rawPixels = new Uint8Array(pixelCount * bytesPerPixel);

  if (isRle) {
    let outIdx = 0;
    while (outIdx < rawPixels.length && offset < bytes.length) {
      const header = bytes[offset++];
      const count = (header & 0x7f) + 1;
      if (header & 0x80) {
        const px = bytes.subarray(offset, offset + bytesPerPixel);
        offset += bytesPerPixel;
        for (let k = 0; k < count && outIdx < rawPixels.length; k++) {
          rawPixels.set(px, outIdx);
          outIdx += bytesPerPixel;
        }
      } else {
        const runLen = Math.min(count * bytesPerPixel, rawPixels.length - outIdx);
        rawPixels.set(bytes.subarray(offset, offset + runLen), outIdx);
        offset += count * bytesPerPixel;
        outIdx += runLen;
      }
    }
  } else {
    rawPixels.set(bytes.subarray(offset, offset + Math.min(rawPixels.length, bytes.length - offset)));
  }

  const topOrigin = (descriptor & 0x20) !== 0;
  const rgba = new Uint8Array(pixelCount * 4);

  for (let y = 0; y < height; y++) {
    const destY = topOrigin ? y : height - 1 - y;
    for (let x = 0; x < width; x++) {
      const srcIdx = (y * width + x) * bytesPerPixel;
      const dstIdx = (destY * width + x) * 4;
      if (isGrayscale) {
        const g = rawPixels[srcIdx] || 0;
        rgba[dstIdx] = g;
        rgba[dstIdx + 1] = g;
        rgba[dstIdx + 2] = g;
        rgba[dstIdx + 3] = bytesPerPixel === 2 ? rawPixels[srcIdx + 1] : 255;
      } else if (bytesPerPixel === 4) {
        rgba[dstIdx] = rawPixels[srcIdx + 2];
        rgba[dstIdx + 1] = rawPixels[srcIdx + 1];
        rgba[dstIdx + 2] = rawPixels[srcIdx];
        rgba[dstIdx + 3] = rawPixels[srcIdx + 3];
      } else if (bytesPerPixel === 3) {
        rgba[dstIdx] = rawPixels[srcIdx + 2];
        rgba[dstIdx + 1] = rawPixels[srcIdx + 1];
        rgba[dstIdx + 2] = rawPixels[srcIdx];
        rgba[dstIdx + 3] = 255;
      } else if (bytesPerPixel === 2) {
        const val = rawPixels[srcIdx] | (rawPixels[srcIdx + 1] << 8);
        rgba[dstIdx] = ((val >> 10) & 0x1f) << 3;
        rgba[dstIdx + 1] = ((val >> 5) & 0x1f) << 3;
        rgba[dstIdx + 2] = (val & 0x1f) << 3;
        rgba[dstIdx + 3] = 255;
      }
    }
  }

  return { blob: await rgbaToPngBlob(rgba, width, height), width, height };
}

/**
 * Decodes X11 Bitmap (.xbm) files 100% offline to PNG.
 */
export async function decodeXbmToPngBlob(blob: Blob): Promise<DecodedRasterPage> {
  const text = await blob.text();
  const wMatch = text.match(/#define\s+\S+_width\s+(\d+)/i);
  const hMatch = text.match(/#define\s+\S+_height\s+(\d+)/i);
  const bodyMatch = text.match(/\{([\s\S]*?)\}/);
  if (!wMatch || !hMatch || !bodyMatch) {
    throw new Error('Invalid XBM bitmap file.');
  }
  const width = parseInt(wMatch[1], 10);
  const height = parseInt(hMatch[1], 10);
  const values = bodyMatch[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => (s.startsWith('0x') || s.startsWith('0X') ? parseInt(s, 16) : parseInt(s, 10)));

  const rowBytes = Math.ceil(width / 8);
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const byteVal = values[y * rowBytes + (x >> 3)] || 0;
      const bit = (byteVal >> (x & 7)) & 1; // XBM is LSB-first
      const g = bit ? 0 : 255;
      const p = (y * width + x) * 4;
      rgba[p] = g;
      rgba[p + 1] = g;
      rgba[p + 2] = g;
      rgba[p + 3] = 255;
    }
  }
  return { blob: await rgbaToPngBlob(rgba, width, height), width, height };
}

/**
 * Decompresses GZIP-compressed .svgz into browser-renderable image/svg+xml Blob.
 */
export async function decodeSvgzToSvgBlob(blob: Blob): Promise<Blob> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  // Check GZIP magic bytes 0x1f 0x8b
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const decompressed = await new Response(blob.stream().pipeThrough(ds)).text();
    return new Blob([decompressed], { type: 'image/svg+xml;charset=utf-8' });
  }
  return new Blob([bytes], { type: 'image/svg+xml;charset=utf-8' });
}

// ============================================================================
// EMAIL PARSERS (.eml RFC-822 & .msg Outlook OLE)
// ============================================================================

function decodeQuotedPrintable(input: string): string {
  const unfolded = input.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < unfolded.length; i++) {
    if (unfolded[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(unfolded.slice(i + 1, i + 3))) {
      bytes.push(parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(unfolded.charCodeAt(i) & 0xff);
    }
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(bytes));
}

function decodeRfc2047Header(val: string): string {
  return val.replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, _charset, enc, payload) => {
    try {
      if (enc.toUpperCase() === 'B') {
        const bin = typeof atob === 'function' ? atob(payload) : Buffer.from(payload, 'base64').toString('binary');
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      }
      return decodeQuotedPrintable(payload.replace(/_/g, ' '));
    } catch {
      return payload;
    }
  });
}

function parseMimeHeaders(headerBlock: string): Record<string, string> {
  const unfolded = headerBlock.replace(/\r?\n[ \t]+/g, ' ');
  const headers: Record<string, string> = {};
  for (const line of unfolded.split(/\r?\n/)) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = decodeRfc2047Header(line.slice(colon + 1).trim());
    headers[key] = headers[key] ? `${headers[key]}, ${value}` : value;
  }
  return headers;
}

export function parseEmlEmail(raw: string): {
  blocks: RichBlock[];
  textContent: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  images: string[];
} {
  const splitIdx = raw.search(/\r?\n\r?\n/);
  const headerPart = splitIdx >= 0 ? raw.slice(0, splitIdx) : raw;
  const bodyPart = splitIdx >= 0 ? raw.slice(splitIdx).replace(/^\r?\n\r?\n/, '') : '';
  const headers = parseMimeHeaders(headerPart);

  const subject = headers['subject'] || 'Email Message';
  const from = headers['from'] || '';
  const to = headers['to'] || '';
  const cc = headers['cc'] || '';
  const date = headers['date'] || '';

  const plainParts: string[] = [];
  const htmlParts: string[] = [];
  const images: string[] = [];

  const processPart = (partHeaders: Record<string, string>, partBody: string) => {
    const ct = (partHeaders['content-type'] || 'text/plain').toLowerCase();
    const cte = (partHeaders['content-transfer-encoding'] || '').toLowerCase().trim();

    if (ct.startsWith('multipart/')) {
      const bMatch = (partHeaders['content-type'] || '').match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
      const boundary = bMatch?.[1] || bMatch?.[2];
      if (boundary) {
        const escaped = boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const sections = partBody.split(new RegExp(`--${escaped}(?:--)?\\r?\\n?`));
        for (let i = 1; i < sections.length; i++) {
          const sec = sections[i].trim();
          if (!sec || sec === '--') continue;
          const idx = sec.search(/\r?\n\r?\n/);
          if (idx < 0) continue;
          const subHeaders = parseMimeHeaders(sec.slice(0, idx));
          const subBody = sec.slice(idx).replace(/^\r?\n\r?\n/, '').replace(/\r?\n--$/, '');
          processPart(subHeaders, subBody);
        }
        return;
      }
    }

    if (ct.startsWith('image/')) {
      const mime = ct.split(';')[0].trim();
      const cleanB64 = partBody.replace(/\s+/g, '');
      if (cte === 'base64' && cleanB64.length > 16) {
        images.push(`data:${mime};base64,${cleanB64}`);
      }
      return;
    }

    let decoded = partBody;
    if (cte === 'quoted-printable') {
      decoded = decodeQuotedPrintable(partBody);
    } else if (cte === 'base64') {
      try {
        const cleanB64 = partBody.replace(/\s+/g, '');
        const bin = typeof atob === 'function' ? atob(cleanB64) : Buffer.from(cleanB64, 'base64').toString('binary');
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      } catch {
        decoded = partBody;
      }
    }

    if (ct.includes('text/html')) {
      htmlParts.push(decoded);
    } else if (ct.includes('text/plain') || !ct) {
      plainParts.push(decoded.trim());
    }
  };

  processPart(headers, bodyPart);

  const bodyText =
    plainParts.filter(Boolean).join('\n\n') ||
    htmlParts.map((h) => stripXmlTags(h)).filter(Boolean).join('\n\n') ||
    bodyPart.trim();

  const blocks: RichBlock[] = [{ type: 'heading', level: 1, text: subject }];
  const metaRows: string[][] = [];
  if (from) metaRows.push(['From', from]);
  if (to) metaRows.push(['To', to]);
  if (cc) metaRows.push(['CC', cc]);
  if (date) metaRows.push(['Date', date]);
  if (metaRows.length > 0) {
    blocks.push({ type: 'table', rows: metaRows });
  }

  for (const para of bodyText.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)) {
    blocks.push({ type: 'paragraph', text: para });
  }
  for (const imgUrl of images) {
    blocks.push({ type: 'image', imageDataUrl: imgUrl });
  }

  const headerSummary = metaRows.map(([k, v]) => `${k}: ${v}`).join('\n');
  const textContent = [subject, headerSummary, bodyText].filter(Boolean).join('\n\n');
  return { blocks, textContent, subject, from, to, date, images };
}

/**
 * Extracts readable Subject, Sender, Recipients, and Body from Microsoft Outlook .msg binary files.
 */
export function parseOutlookMsgBuffer(buffer: ArrayBuffer): {
  blocks: RichBlock[];
  textContent: string;
} {
  const bytes = new Uint8Array(buffer);
  // Extract UTF-16LE readable strings (Outlook .msg stores MAPI string properties in UTF-16LE)
  const utf16Chunks: string[] = [];
  let cur = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const lo = bytes[i];
    const hi = bytes[i + 1];
    if (hi === 0 && (lo === 0x0a || lo === 0x0d || lo === 0x09 || (lo >= 0x20 && lo <= 0x7e))) {
      cur += String.fromCharCode(lo);
    } else {
      if (cur.trim().length >= 8) utf16Chunks.push(cur.trim());
      cur = '';
    }
  }
  if (cur.trim().length >= 8) utf16Chunks.push(cur.trim());

  const noiseRegex = /^(__substg1\.0_|__properties_version|__nameid_version|Root Entry|IPM\.Note|SMTP$|EX$)/i;
  const uniqueLines = Array.from(
    new Set(
      utf16Chunks
        .map((s) => s.replace(/\r\n?/g, '\n').trim())
        .filter((s) => s.length >= 4 && !noiseRegex.test(s) && /[A-Za-z0-9]/.test(s))
    )
  );

  // Also check ASCII strings if UTF-16LE had very little content (e.g., ANSI .msg)
  if (uniqueLines.length === 0) {
    const ascii = new TextDecoder('latin1').decode(bytes);
    const matches = ascii.match(/[A-Za-z0-9@._:,;!?'"()\-/\n\t ]{14,}/g) || [];
    for (const m of matches) {
      const t = m.trim();
      if (t && !noiseRegex.test(t)) uniqueLines.push(t);
    }
  }

  const textContent =
    uniqueLines.join('\n\n').slice(0, 80000) ||
    'Outlook .msg email file imported. Convert to PDF or TXT for sharing.';
  const blocks: RichBlock[] = textContent
    .split(/\n{2,}/)
    .filter(Boolean)
    .map((text, idx) => (idx === 0 ? { type: 'heading', level: 1, text } : { type: 'paragraph', text }));
  return { blocks, textContent };
}

// ============================================================================
// CALENDAR (.ics, .vcs) & CONTACTS (.vcf, .vcard) PARSERS
// ============================================================================

function formatIcsDate(raw: string): string {
  const m = raw.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/);
  if (!m) return raw;
  const [, y, mo, d, hh, mm, , z] = m;
  if (hh && mm) return `${y}-${mo}-${d} ${hh}:${mm}${z ? ' UTC' : ''}`;
  return `${y}-${mo}-${d}`;
}

export function parseIcsCalendar(raw: string): {
  blocks: RichBlock[];
  textContent: string;
} {
  // Unfold RFC 5545 folded lines
  const unfolded = raw.replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);

  interface CalItem {
    kind: string;
    summary: string;
    start: string;
    end: string;
    location: string;
    organizer: string;
    description: string;
    status: string;
  }

  const items: CalItem[] = [];
  let current: CalItem | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === 'BEGIN:VEVENT' || trimmed === 'BEGIN:VTODO' || trimmed === 'BEGIN:VJOURNAL') {
      current = {
        kind: trimmed.replace('BEGIN:V', ''),
        summary: '',
        start: '',
        end: '',
        location: '',
        organizer: '',
        description: '',
        status: '',
      };
      continue;
    }
    if (trimmed === 'END:VEVENT' || trimmed === 'END:VTODO' || trimmed === 'END:VJOURNAL') {
      if (current) items.push(current);
      current = null;
      continue;
    }
    if (!current) continue;
    const colon = trimmed.indexOf(':');
    if (colon <= 0) continue;
    const propName = trimmed.slice(0, colon).split(';')[0].toUpperCase();
    const val = trimmed
      .slice(colon + 1)
      .replace(/\\n/gi, '\n')
      .replace(/\\,/g, ',')
      .replace(/\\;/g, ';')
      .trim();

    if (propName === 'SUMMARY') current.summary = val;
    else if (propName === 'DTSTART') current.start = formatIcsDate(val);
    else if (propName === 'DTEND' || propName === 'DUE') current.end = formatIcsDate(val);
    else if (propName === 'LOCATION') current.location = val;
    else if (propName === 'ORGANIZER') current.organizer = val.replace(/^mailto:/i, '');
    else if (propName === 'DESCRIPTION') current.description = val;
    else if (propName === 'STATUS') current.status = val;
  }

  const blocks: RichBlock[] = [];
  const textParts: string[] = [];

  if (items.length === 0) {
    const clean = raw.trim();
    return { blocks: [{ type: 'paragraph', text: clean }], textContent: clean };
  }

  for (const item of items) {
    const heading = `${item.summary || `Calendar ${item.kind}`}`;
    blocks.push({ type: 'heading', level: 2, text: heading });
    const rows: string[][] = [];
    if (item.start) rows.push(['Start', item.start]);
    if (item.end) rows.push(['End', item.end]);
    if (item.location) rows.push(['Location', item.location]);
    if (item.organizer) rows.push(['Organizer', item.organizer]);
    if (item.status) rows.push(['Status', item.status]);
    if (rows.length > 0) blocks.push({ type: 'table', rows });
    if (item.description) blocks.push({ type: 'paragraph', text: item.description });

    textParts.push(
      [
        heading,
        ...rows.map(([k, v]) => `${k}: ${v}`),
        item.description,
      ]
        .filter(Boolean)
        .join('\n')
    );
  }

  return { blocks, textContent: textParts.join('\n\n') };
}

export function parseVcfContacts(raw: string): {
  blocks: RichBlock[];
  textContent: string;
  images: string[];
} {
  const unfolded = raw.replace(/\r?\n[ \t]/g, '');
  const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
  const blocks: RichBlock[] = [];
  const textParts: string[] = [];
  const images: string[] = [];

  for (const card of cards) {
    const endIdx = card.search(/END:VCARD/i);
    const body = endIdx >= 0 ? card.slice(0, endIdx) : card;
    const lines = body.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

    let fullName = '';
    const rows: string[][] = [];
    const notes: string[] = [];

    for (const line of lines) {
      const colon = line.indexOf(':');
      if (colon <= 0) continue;
      const left = line.slice(0, colon);
      const prop = left.split(';')[0].replace(/^item\d+\./i, '').toUpperCase();
      const val = line.slice(colon + 1).replace(/\\n/gi, '\n').replace(/\\,/g, ',').trim();
      if (!val) continue;

      if (prop === 'FN') fullName = val;
      else if (prop === 'N' && !fullName) fullName = val.split(';').filter(Boolean).reverse().join(' ');
      else if (prop === 'ORG') rows.push(['Organization', val.replace(/;/g, ' — ')]);
      else if (prop === 'TITLE') rows.push(['Title', val]);
      else if (prop === 'TEL') rows.push(['Phone', val]);
      else if (prop === 'EMAIL') rows.push(['Email', val]);
      else if (prop === 'ADR') rows.push(['Address', val.split(';').filter(Boolean).join(', ')]);
      else if (prop === 'URL') rows.push(['Website', val]);
      else if (prop === 'BDAY') rows.push(['Birthday', val]);
      else if (prop === 'NOTE') notes.push(val);
      else if (prop === 'PHOTO') {
        const mimeMatch = left.match(/TYPE=([^;:\s]+)/i);
        const rawType = (mimeMatch?.[1] || 'jpeg').toLowerCase().replace(/^image\//, '');
        const mime = rawType === 'png' ? 'image/png' : rawType === 'gif' ? 'image/gif' : 'image/jpeg';
        const dataUrl = val.startsWith('data:image/')
          ? val
          : `data:${mime};base64,${val.replace(/\s+/g, '')}`;
        if (dataUrl.length > 30) {
          images.push(dataUrl);
          blocks.push({ type: 'image', imageDataUrl: dataUrl });
        }
      }
    }

    const heading = fullName || 'Contact Card';
    blocks.push({ type: 'heading', level: 2, text: heading });
    if (rows.length > 0) blocks.push({ type: 'table', rows });
    for (const n of notes) blocks.push({ type: 'paragraph', text: n });

    textParts.push([heading, ...rows.map(([k, v]) => `${k}: ${v}`), ...notes].filter(Boolean).join('\n'));
  }

  if (blocks.length === 0) {
    const clean = raw.trim();
    return { blocks: [{ type: 'paragraph', text: clean }], textContent: clean, images };
  }
  return { blocks, textContent: textParts.join('\n\n'), images };
}

// ============================================================================
// SUBTITLES (.srt, .vtt, .sub, .sbv, .ass, .ssa), OPML (.opml), POSTSCRIPT (.ps/.eps)
// ============================================================================

export function parseSubtitleTranscript(raw: string, ext: string): {
  blocks: RichBlock[];
  textContent: string;
} {
  const lower = ext.toLowerCase();
  const lines: string[] = [];

  if (lower === '.ass' || lower === '.ssa') {
    for (const line of raw.split(/\r?\n/)) {
      if (/^Dialogue:/i.test(line)) {
        const parts = line.split(',');
        if (parts.length >= 10) {
          const start = parts[1].trim();
          const end = parts[2].trim();
          const spoken = parts
            .slice(9)
            .join(',')
            .replace(/\{[^}]*\}/g, '')
            .replace(/\\N|\\n/g, ' ')
            .trim();
          if (spoken) lines.push(`[${start} → ${end}] ${spoken}`);
        }
      }
    }
  } else {
    const cleaned = raw.replace(/^\uFEFF/, '').replace(/^WEBVTT[^\n]*\n*/i, '');
    const cues = cleaned.split(/\r?\n\r?\n+/);
    for (const cue of cues) {
      const cueLines = cue
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (cueLines.length === 0) continue;
      if (/^(NOTE|STYLE|REGION)\b/i.test(cueLines[0])) continue;
      // Drop pure numeric cue index
      const startIdx = /^\d+$/.test(cueLines[0]) ? 1 : 0;
      const body = cueLines.slice(startIdx);
      if (body.length === 0) continue;
      const first = body[0];
      const isTimestamp = /-->|^\d+:\d{2}:\d{2}|^\{\d+\}\{\d+\}/.test(first);
      if (isTimestamp && body.length > 1) {
        const spoken = body
          .slice(1)
          .join(' ')
          .replace(/<[^>]+>/g, '')
          .trim();
        if (spoken) lines.push(`[${first}] ${spoken}`);
      } else {
        const spoken = body.join(' ').replace(/<[^>]+>/g, '').trim();
        if (spoken) lines.push(spoken);
      }
    }
  }

  const finalLines = lines.length > 0 ? lines : [raw.trim()].filter(Boolean);
  const blocks: RichBlock[] = finalLines.map((text) => ({ type: 'paragraph', text }));
  return { blocks, textContent: finalLines.join('\n') };
}

export function parseOpmlOutline(raw: string): {
  blocks: RichBlock[];
  textContent: string;
} {
  const titleMatch = raw.match(/<title>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeXmlEntities(titleMatch[1].trim()) : 'OPML Outline';
  const blocks: RichBlock[] = [{ type: 'heading', level: 1, text: title }];
  const textLines: string[] = [title];

  const outlineRegex = /<outline\b([^>]*?)(\/?)>/gi;
  let match: RegExpExecArray | null;
  while ((match = outlineRegex.exec(raw)) !== null) {
    const attrs = match[1];
    const textAttr =
      attrs.match(/\btext="([^"]*)"/i)?.[1] ||
      attrs.match(/\btitle="([^"]*)"/i)?.[1] ||
      attrs.match(/\btext='([^']*)'/i)?.[1] ||
      '';
    const urlAttr = attrs.match(/\b(?:xmlUrl|htmlUrl|url)="([^"]*)"/i)?.[1] || '';
    const decodedText = decodeXmlEntities(textAttr).trim();
    if (!decodedText) continue;
    const isSelfClosing = match[2] === '/';
    const line = urlAttr ? `${decodedText} (${decodeXmlEntities(urlAttr)})` : decodedText;
    if (!isSelfClosing && !urlAttr) {
      blocks.push({ type: 'heading', level: 2, text: decodedText });
      textLines.push(`\n## ${decodedText}`);
    } else {
      blocks.push({ type: 'list-item', text: line });
      textLines.push(`• ${line}`);
    }
  }

  return { blocks, textContent: textLines.join('\n').trim() };
}

export function parsePostScriptText(raw: string): {
  blocks: RichBlock[];
  textContent: string;
} {
  const meta: string[] = [];
  const titleM = raw.match(/^%%Title:\s*(.+)$/m);
  const creatorM = raw.match(/^%%Creator:\s*(.+)$/m);
  const pagesM = raw.match(/^%%Pages:\s*(\d+)/m);
  if (titleM) meta.push(`Title: ${titleM[1].trim()}`);
  if (creatorM) meta.push(`Creator: ${creatorM[1].trim()}`);
  if (pagesM) meta.push(`Pages: ${pagesM[1].trim()}`);

  // Extract PostScript string literals passed to show / Tj / kshow operators
  const extracted: string[] = [];
  const strRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*(?:show|ashow|widthshow|awidthshow|kshow|xshow|xyshow|yshow|Tj|TJ)/g;
  let m: RegExpExecArray | null;
  while ((m = strRegex.exec(raw)) !== null) {
    const decoded = m[1]
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '')
      .replace(/\\t/g, ' ')
      .replace(/\\\(/g, '(')
      .replace(/\\\)/g, ')')
      .replace(/\\\\/g, '\\')
      .trim();
    if (decoded) extracted.push(decoded);
  }

  // Fallback: any readable parenthesized text strings if show ops were aliased
  if (extracted.length === 0) {
    const loose = raw.match(/\([A-Za-z0-9 ,.;:!?'"\-]{4,}\)/g) || [];
    for (const s of loose) {
      extracted.push(s.slice(1, -1).trim());
    }
  }

  const body = extracted.join(' ').replace(/\s+/g, ' ').trim();
  const blocks: RichBlock[] = [];
  if (meta.length > 0) {
    blocks.push({ type: 'heading', level: 1, text: titleM?.[1]?.trim() || 'PostScript Document' });
    blocks.push({ type: 'paragraph', text: meta.join(' • ') });
  }
  if (body) {
    blocks.push({ type: 'paragraph', text: body });
  } else {
    blocks.push({ type: 'paragraph', text: 'PostScript (.ps / .eps) vector file imported.' });
  }

  const textContent = [...meta, body].filter(Boolean).join('\n\n') || 'PostScript document';
  return { blocks, textContent };
}

// ============================================================================
// OPENDOCUMENT PRESENTATION (.odp / .otp / .fodp / .sxi) & ABIWORD (.abw) & ODF TABLES
// ============================================================================

export async function parseOdpPresentationZip(zip: JSZip): Promise<{
  slides: PresentationSlide[];
  textContent: string;
  extractedPages: string[];
}> {
  const contentFile = zip.file('content.xml');
  if (!contentFile) {
    throw new Error('Missing content.xml in OpenDocument Presentation.');
  }
  const xmlStr = await contentFile.async('string');

  const pictureMap = new Map<string, string>();
  for (const name of Object.keys(zip.files)) {
    if (/^Pictures\/.+\.(png|jpe?g|gif|webp|bmp)$/i.test(name) && !zip.files[name].dir) {
      const bytes = await zip.files[name].async('uint8array');
      const ext = name.split('.').pop()?.toLowerCase() || 'png';
      const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/png';
      pictureMap.set(name, `data:${mime};base64,${uint8ToBase64(bytes)}`);
    }
  }

  return parseOdpPresentationXml(xmlStr, pictureMap);
}

export function parseOdpPresentationXml(
  xmlStr: string,
  pictureMap?: Map<string, string>
): {
  slides: PresentationSlide[];
  textContent: string;
  extractedPages: string[];
} {
  const slides: PresentationSlide[] = [];
  const pageRegex = /<draw:page\b([^>]*)>([\s\S]*?)<\/draw:page>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pageRegex.exec(xmlStr)) !== null) {
    idx++;
    const attrs = match[1];
    const body = match[2];
    const pageName = decodeXmlEntities(attrs.match(/draw:name="([^"]*)"/i)?.[1] || '');

    const paraLines: string[] = [];
    const pRegex = /<text:(?:p|h)\b[^>]*>([\s\S]*?)<\/text:(?:p|h)>/gi;
    let pm: RegExpExecArray | null;
    while ((pm = pRegex.exec(body)) !== null) {
      const clean = stripXmlTags(pm[1]).trim();
      if (clean) paraLines.push(clean);
    }

    const slideImages: string[] = [];
    if (pictureMap && pictureMap.size > 0) {
      const imgRegex = /<draw:image\b[^>]*xlink:href="([^"]+)"[^>]*\/?>/gi;
      let im: RegExpExecArray | null;
      while ((im = imgRegex.exec(body)) !== null) {
        const ref = im[1];
        const found = pictureMap.get(ref) || pictureMap.get(ref.replace(/^\.\//, ''));
        if (found && !slideImages.includes(found)) slideImages.push(found);
      }
    }

    const title = paraLines[0] || pageName || `Slide ${idx}`;
    const lines = paraLines.length > 0 ? paraLines.slice(1) : [];
    slides.push({ title, lines, ...(slideImages.length > 0 ? { images: slideImages } : {}) });
  }

  if (slides.length === 0) {
    const fallback = stripXmlTags(xmlStr);
    slides.push({
      title: 'Slide 1',
      lines: fallback ? fallback.split('\n').filter(Boolean) : ['(Empty presentation)'],
    });
  }

  const extractedPages = slides.map(
    (s, i) => `Slide ${i + 1}: ${s.title}${s.lines.length ? `\n${s.lines.join('\n')}` : ''}`
  );
  return { slides, textContent: extractedPages.join('\n\n'), extractedPages };
}

export async function parseOdfWordZip(zip: JSZip): Promise<{
  blocks: RichBlock[];
  textContent: string;
  thumbnailUrl?: string;
}> {
  const contentFile = zip.file('content.xml');
  if (!contentFile) {
    throw new Error('Missing content.xml in OpenDocument file.');
  }
  const xmlStr = await contentFile.async('string');
  const blocks: RichBlock[] = [];
  let firstImage: string | undefined;

  // Resolve embedded Pictures/* images
  const pictureMap = new Map<string, string>();
  for (const name of Object.keys(zip.files)) {
    if (/^Pictures\/.+\.(png|jpe?g|gif|webp|bmp)$/i.test(name) && !zip.files[name].dir) {
      const bytes = await zip.files[name].async('uint8array');
      const ext = name.split('.').pop()?.toLowerCase() || 'png';
      const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/png';
      const dataUrl = `data:${mime};base64,${uint8ToBase64(bytes)}`;
      pictureMap.set(name, dataUrl);
      if (!firstImage) firstImage = dataUrl;
    }
  }

  // Parse headings, paragraphs, list items, images, and tables in document order
  const tokenRegex =
    /<text:h\b([^>]*)>([\s\S]*?)<\/text:h>|<text:p\b[^>]*>([\s\S]*?)<\/text:p>|<draw:image\b[^>]*xlink:href="([^"]+)"[^>]*\/?>/gi;
  let m: RegExpExecArray | null;
  const addedImgs = new Set<string>();
  while ((m = tokenRegex.exec(xmlStr)) !== null) {
    if (m[2] !== undefined) {
      const levelM = (m[1] || '').match(/outline-level="(\d+)"/i);
      const level = Math.min(3, Math.max(1, parseInt(levelM?.[1] || '2', 10) || 2));
      const txt = stripXmlTags(m[2]).trim();
      if (txt) blocks.push({ type: 'heading', level, text: txt });
    } else if (m[3] !== undefined) {
      // Check if paragraph contains an embedded draw:image
      const imgMatch = m[3].match(/xlink:href="([^"]+)"/i);
      if (imgMatch && pictureMap.has(imgMatch[1]) && !addedImgs.has(imgMatch[1])) {
        addedImgs.add(imgMatch[1]);
        blocks.push({ type: 'image', imageDataUrl: pictureMap.get(imgMatch[1])! });
      }
      const txt = stripXmlTags(m[3]).trim();
      if (txt) blocks.push({ type: 'paragraph', text: txt });
    } else if (m[4]) {
      if (pictureMap.has(m[4]) && !addedImgs.has(m[4])) {
        addedImgs.add(m[4]);
        blocks.push({ type: 'image', imageDataUrl: pictureMap.get(m[4])! });
      }
    }
  }

  const textContent = blocks
    .map((b) => b.text || '')
    .filter(Boolean)
    .join('\n\n');
  return { blocks, textContent, thumbnailUrl: firstImage };
}

export function parseOdfSpreadsheetXml(xmlStr: string): {
  sheets: SpreadsheetSheet[];
  textContent: string;
  extractedPages: string[];
} {
  const sheets: SpreadsheetSheet[] = [];
  const extractedPages: string[] = [];
  const tableRegex = /<table:table\b([^>]*)>([\s\S]*?)<\/table:table>/gi;
  let tm: RegExpExecArray | null;
  let sheetIndex = 0;

  while ((tm = tableRegex.exec(xmlStr)) !== null) {
    sheetIndex++;
    const name = decodeXmlEntities(tm[1].match(/table:name="([^"]*)"/i)?.[1] || `Sheet${sheetIndex}`);
    const body = tm[2];
    const rows: string[][] = [];
    const rowRegex = /<table:table-row\b[^>]*>([\s\S]*?)<\/table:table-row>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = rowRegex.exec(body)) !== null) {
      const cells: string[] = [];
      const cellRegex = /<table:table-cell\b([^>]*)(?:\/>|>([\s\S]*?)<\/table:table-cell>)/gi;
      let cm: RegExpExecArray | null;
      while ((cm = cellRegex.exec(rm[1])) !== null) {
        const repeat = Math.min(50, parseInt(cm[1].match(/number-columns-repeated="(\d+)"/i)?.[1] || '1', 10) || 1);
        const val = cm[2] ? stripXmlTags(cm[2]).trim() : '';
        if (val || repeat <= 5) {
          for (let r = 0; r < repeat; r++) cells.push(val);
        }
      }
      if (cells.some((c) => c !== '')) rows.push(cells);
    }
    const maxCols = rows.reduce((max, r) => Math.max(max, r.length), 0);
    const normalized = rows.map((r) => (r.length >= maxCols ? r : [...r, ...Array(maxCols - r.length).fill('')]));
    if (normalized.length > 0) {
      sheets.push({ name, rows: normalized });
      extractedPages.push(`[Sheet: ${name}]\n${normalized.map((r) => r.join(' | ')).join('\n')}`);
    }
  }

  return { sheets, textContent: extractedPages.join('\n\n'), extractedPages };
}

export function parseAbiWordXml(xmlStr: string): {
  blocks: RichBlock[];
  textContent: string;
  thumbnailUrl?: string;
} {
  const blocks: RichBlock[] = [];
  let firstImage: string | undefined;

  // Extract embedded base64 images inside <d name="..." mime-type="image/png" base64="yes">...</d>
  const imgMap = new Map<string, string>();
  const dataRegex = /<d\b([^>]*)>([\s\S]*?)<\/d>/gi;
  let dm: RegExpExecArray | null;
  while ((dm = dataRegex.exec(xmlStr)) !== null) {
    const attrs = dm[1];
    const name = attrs.match(/name="([^"]+)"/i)?.[1] || '';
    const mime = attrs.match(/mime-type="([^"]+)"/i)?.[1] || 'image/png';
    const b64 = dm[2].replace(/\s+/g, '');
    if (mime.startsWith('image/') && b64.length > 16) {
      const dataUrl = `data:${mime};base64,${b64}`;
      imgMap.set(name, dataUrl);
      if (!firstImage) firstImage = dataUrl;
    }
  }

  const pRegex = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
  let pm: RegExpExecArray | null;
  while ((pm = pRegex.exec(xmlStr)) !== null) {
    const style = pm[1].match(/style="([^"]*)"/i)?.[1] || '';
    const inner = pm[2];
    const imgRef = inner.match(/<image\b[^>]*dataid="([^"]+)"/i)?.[1];
    if (imgRef && imgMap.has(imgRef)) {
      blocks.push({ type: 'image', imageDataUrl: imgMap.get(imgRef)! });
    }
    const text = stripXmlTags(inner).trim();
    if (!text) continue;
    if (/heading\s*1|title/i.test(style)) blocks.push({ type: 'heading', level: 1, text });
    else if (/heading\s*[2-6]/i.test(style)) blocks.push({ type: 'heading', level: 2, text });
    else blocks.push({ type: 'paragraph', text });
  }

  if (blocks.length === 0) {
    const fallback = stripXmlTags(xmlStr);
    if (fallback) blocks.push({ type: 'paragraph', text: fallback });
  }

  const textContent = blocks.map((b) => b.text || '').filter(Boolean).join('\n\n');
  return { blocks, textContent, thumbnailUrl: firstImage };
}

// ============================================================================
// EXTENDED EBOOK PARSERS (.acsm, .pml / .pmlz, .lrs, .rb)
// ============================================================================

export function parseAcsmFulfillmentXml(xmlStr: string): {
  title: string;
  author: string;
  blocks: RichBlock[];
  textContent: string;
  metadata: Record<string, string>;
} {
  const grab = (tag: string): string => {
    const m = xmlStr.match(new RegExp(`<(?:[a-z0-9]+:)?${tag}\\b[^>]*>([\\s\\S]*?)<\\/(?:[a-z0-9]+:)?${tag}>`, 'i'));
    return m ? decodeXmlEntities(m[1].trim()) : '';
  };

  const title = grab('title') || 'Adobe Digital Editions Link (.acsm)';
  const creator = grab('creator') || 'Adobe Content Server';
  const publisher = grab('publisher');
  const format = grab('format');
  const language = grab('language');
  const identifier = grab('identifier');
  const expiration = grab('expiration');

  const rows: string[][] = [];
  if (title) rows.push(['Title', title]);
  if (creator) rows.push(['Author / Creator', creator]);
  if (publisher) rows.push(['Publisher', publisher]);
  if (format) rows.push(['Fulfillment Format', format]);
  if (language) rows.push(['Language', language]);
  if (identifier) rows.push(['Identifier', identifier]);
  if (expiration) rows.push(['Link Expiration', expiration]);

  const notice =
    'This .acsm file is an Adobe Content Server fulfillment token (not the full eBook text). To read the book offline here, fulfill the .acsm token in Adobe Digital Editions or your library app to download the EPUB/PDF file, then open that EPUB/PDF directly.';

  const blocks: RichBlock[] = [
    { type: 'heading', level: 1, text: title },
    ...(rows.length > 0 ? [{ type: 'table' as const, rows }] : []),
    { type: 'paragraph', text: notice },
  ];

  const textContent = [
    title,
    ...rows.map(([k, v]) => `${k}: ${v}`),
    '',
    notice,
  ].join('\n');

  return {
    title,
    author: creator,
    blocks,
    textContent,
    metadata: Object.fromEntries(rows),
  };
}

export function parsePmlMarkup(
  rawPml: string,
  imageMap?: Map<string, string>
): {
  title: string;
  blocks: RichBlock[];
  textContent: string;
} {
  const titleM = rawPml.match(/\\v\s*TITLE="([^"]+)"/i);
  const title = titleM?.[1]?.trim() || 'Palm Markup Book';
  const blocks: RichBlock[] = [];
  const textParts: string[] = [];

  // Strip comments \v...\v
  const withoutMeta = rawPml.replace(/\\v[\s\S]*?\\v/g, '');
  const rawParas = withoutMeta.split(/\r?\n\r?\n+|\\p\b|\\w\b/);

  for (const para of rawParas) {
    // Check for inline image \m="filename.png"
    const imgMatch = para.match(/\\m="([^"]+)"/i);
    if (imgMatch && imageMap) {
      const ref = imgMatch[1].trim().toLowerCase();
      const found =
        imageMap.get(ref) ||
        Array.from(imageMap.entries()).find(([k]) => k.toLowerCase().endsWith(ref))?.[1];
      if (found) {
        blocks.push({ type: 'image', imageDataUrl: found });
      }
    }

    const isHeading = /\\X[0-4]|\\x|\\c\b/.test(para);
    const cleaned = para
      .replace(/\\m="[^"]+"/gi, '')
      .replace(/\\a(\d{3})/g, (_, d) => String.fromCharCode(parseInt(d, 10)))
      .replace(/\\U([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\(?:X[0-4]|x|c|i|b|u|B|l|s|n|t|r|d|o|k|q|Q="[^"]*"|Fn="[^"]*"|Cn="[^"]*"|Sp|Sd|Sb|Sd)/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleaned) continue;
    if (isHeading && cleaned.length < 160) {
      blocks.push({ type: 'heading', level: 2, text: cleaned });
    } else {
      blocks.push({ type: 'paragraph', text: cleaned });
    }
    textParts.push(cleaned);
  }

  return { title, blocks, textContent: textParts.join('\n\n') };
}

export function parseLrsBookXml(xmlStr: string): {
  title: string;
  author: string;
  blocks: RichBlock[];
  textContent: string;
} {
  const title = decodeXmlEntities(xmlStr.match(/<Title[^>]*>([\s\S]*?)<\/Title>/i)?.[1]?.trim() || 'Sony BBeB Book');
  const author = decodeXmlEntities(xmlStr.match(/<Author[^>]*>([\s\S]*?)<\/Author>/i)?.[1]?.trim() || 'Sony BBeB');
  const blocks: RichBlock[] = [{ type: 'heading', level: 1, text: title }];
  const textParts: string[] = [title];

  const pRegex = /<(?:P|Paragraph|Span)\b[^>]*>([\s\S]*?)<\/(?:P|Paragraph|Span)>/gi;
  let m: RegExpExecArray | null;
  while ((m = pRegex.exec(xmlStr)) !== null) {
    const txt = stripXmlTags(m[1]).trim();
    if (txt) {
      blocks.push({ type: 'paragraph', text: txt });
      textParts.push(txt);
    }
  }

  if (blocks.length === 1) {
    const plain = stripXmlTags(xmlStr);
    if (plain) {
      blocks.push({ type: 'paragraph', text: plain });
      textParts.push(plain);
    }
  }

  return { title, author, blocks, textContent: textParts.join('\n\n') };
}
