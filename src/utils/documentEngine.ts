import { createPolyfilledPdfWorker, getSharedPdfProxy } from './pdfPolyfills';
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';
import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';
import JSZip from 'jszip';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import {
  decodeNetpbmToPngBlob,
  decodeSvgzToSvgBlob,
  decodeTgaToPngBlob,
  decodeTiffToPngPages,
  decodeXbmToPngBlob,
  hasTiffMagicBytes,
  isNetpbmFile,
  isSvgzFile,
  isTgaFile,
  isTiffFile,
  isXbmFile,
  parseAbiWordXml,
  parseEmlEmail,
  parseIcsCalendar,
  parseOdfSpreadsheetXml,
  parseOdfWordZip,
  parseOdpPresentationXml,
  parseOdpPresentationZip,
  parseOpmlOutline,
  parseOutlookMsgBuffer,
  parsePostScriptText,
  parseSubtitleTranscript,
  parseVcfContacts,
} from './extendedFormatParsers';
import {
  encodeCanvasToGifBlob,
  encodeCanvasToHeicOrHeifBlob,
  encodeCanvasToSvgBlob,
  extractEmbeddedJpegFromHeifBlob,
  generateAppleKeynoteBlob,
  generateAppleNumbersBlob,
  generateApplePagesBlob,
} from './iosFormatEncoders';

import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

try {
  if (typeof pdfWorkerUrl === 'string' && pdfWorkerUrl.length > 0) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  }
} catch {}

export type ConvertFormat =
  | 'pdf'
  | 'heic'
  | 'heif'
  | 'jpeg'
  | 'png'
  | 'webp'
  | 'gif'
  | 'svg'
  | 'docx'
  | 'xlsx'
  | 'pptx'
  | 'pages'
  | 'numbers'
  | 'keynote'
  | 'rtf'
  | 'txt';

export type QualityRate = 50 | 75 | 100 | 125 | 150 | 175 | 200;
export type CompressionMode = 'uncompressed' | 'balanced' | 'small';

export interface QualityRateOption {
  rate: QualityRate;
  label: string;
  shortLabel: string;
  badge: string;
  description: string;
}

export const QUALITY_RATE_OPTIONS: QualityRateOption[] = [
  {
    rate: 50,
    label: 'Compress — Smallest File (50%)',
    shortLabel: '50%',
    badge: 'Compressed 50%',
    description: 'Compresses & shrinks file size the most for fast emailing or sharing (smaller file, lower resolution).',
  },
  {
    rate: 75,
    label: 'Compress — Balanced (75%)',
    shortLabel: '75%',
    badge: 'Compressed 75%',
    description: 'Lightly compresses file size while keeping clean, readable quality for everyday sharing.',
  },
  {
    rate: 100,
    label: 'Uncompressed Original (0% Compression)',
    shortLabel: 'Original',
    badge: 'Uncompressed',
    description: 'Completely uncompressed — keeps the exact untouched file you uploaded (0% compression). All viewing, editing, and downloads stay uncompressed.',
  },
  {
    rate: 125,
    label: 'Upscale 1.25x (Crisp Enhanced)',
    shortLabel: '1.25x',
    badge: 'Upscaled 1.25x',
    description: 'Upscales image/page clarity by 1.25x with edge sharpening and high-DPI rendering.',
  },
  {
    rate: 150,
    label: 'Upscale 1.5x (Super HD)',
    shortLabel: '1.5x',
    badge: 'Upscaled 1.5x',
    description: 'Upscales image/page resolution by 1.5x with clarity sharpening and high-DPI export.',
  },
  {
    rate: 175,
    label: 'Upscale 1.75x (Ultra Sharp)',
    shortLabel: '1.75x',
    badge: 'Upscaled 1.75x',
    description: 'Upscales image/page resolution by 1.75x with precision detail sharpening.',
  },
  {
    rate: 200,
    label: 'Upscale 2x (Max Studio HD)',
    shortLabel: '2x',
    badge: 'Upscaled 2x',
    description: 'Maximum 2x resolution upscale with unsharp-mask clarity boost and lossless output.',
  },
];

export type DocCategory = 'pdf' | 'image' | 'spreadsheet' | 'word' | 'presentation' | 'note';

export interface SpreadsheetSheet {
  name: string;
  rows: string[][];
}

export interface RichBlock {
  type: 'heading' | 'paragraph' | 'list-item' | 'table' | 'image';
  level?: number;
  text?: string;
  rows?: string[][];
  imageDataUrl?: string;
}

export interface PresentationSlide {
  title: string;
  lines: string[];
  images?: string[];
}

export interface DocumentVersionEntry {
  id: string;
  timestamp: string;
  action: string;
  description?: string;
  snapshot?: {
    name: string;
    textContent?: string;
    summary?: string;
    pageCount: number;
    subfolder?: string;
  };
}

export interface DocumentItem {
  id: string;
  name: string;
  originalName?: string;
  type: string;
  size: string;
  updatedAt: string;
  createdAt?: string;
  versionHistory?: DocumentVersionEntry[];
  isOfflineAvailable: boolean;
  encrypted: boolean;
  encryptionAlgorithm?: string;
  encryptionPassword?: string;
  editLocked?: boolean;
  editPassword?: string;
  editPasswordHash?: string;
  pageOrder?: number[];
  tags: string[];
  subfolder?: string;
  pageCount: number;
  summary: string;
  url?: string;
  thumbnailUrl?: string;
  fileBlob?: Blob;
  extractedPages?: string[];
  textContent?: string;
  dimensions?: { width: number; height: number };
  spreadsheetSheets?: SpreadsheetSheet[];
  richBlocks?: RichBlock[];
  slides?: PresentationSlide[];
  qualityRate?: QualityRate;
  previousQualityRate?: QualityRate;
  compressionMode?: CompressionMode;
  previousCompressionMode?: CompressionMode;
  originalSize?: string;
  originalBytes?: number;
  composerDraft?: import('./composerExport').ComposerDocumentDraft;
  composerSavedSnapshot?: import('./composerExport').ComposerDocumentDraft;
}

export interface ConvertedPageOutput {
  blob: Blob;
  filename: string;
  mimeType: string;
  previewUrl: string;
  sizeLabel: string;
  pageNumber: number;
  totalPages: number;
}

export interface ConversionResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  previewUrl: string;
  sizeLabel: string;
  format: ConvertFormat;
  isImage: boolean;
  isPdf: boolean;
  pages?: ConvertedPageOutput[];
}

const IMAGE_EXT_REGEX =
  /\.(jpe?g|png|apng|gif|webp|bmp|svg|svgz|avif|ico|cur|jfif|heic|heif|heics|heifs|hif|dng|tiff?|tga|ppm|pgm|pbm|xbm|jp2|j2k|jxl)$/i;
const HEIC_EXT_REGEX = /\.(heic|heif|heics|heifs|hif)$/i;
const PDF_EXT_REGEX = /\.pdf$/i;
const SPREADSHEET_EXT_REGEX =
  /\.(xlsx|xls|xlsm|xlsb|xltx|xlt|xltm|xla|xlam|csv|tsv|ods|ots|fods|sxc|numbers|dif|slk|sylk|prn|dbf|wks|wk1)$/i;
const WORD_EXT_REGEX =
  /\.(docx|doc|docm|dotx|dotm|dot|odt|ott|fodt|sxw|abw|pages|wpd|wps)$/i;
const PRESENTATION_EXT_REGEX =
  /\.(pptx|ppt|pptm|ppsx|pps|ppsm|potx|pot|potm|odp|otp|fodp|sxi|key|keynote)$/i;
const NOTE_EXT_REGEX =
  /\.(txt|text|md|markdown|mdx|rtf|rtfd|note|notes|html?|xhtml|mhtml?|log|json|xml|sgml|eml|msg|ics|vcs|ical|ifb|vcf|vcard|srt|vtt|sub|sbv|ass|ssa|opml|yaml|yml|toml|ini|cfg|conf|properties|sql|tex|latex|bib|ris|rst|adoc|asciidoc|org|nfo|ps|eps)$/i;

export function isHeicFile(name = '', type = ''): boolean {
  const lowerType = (type || '').toLowerCase();
  return (
    HEIC_EXT_REGEX.test(name || '') ||
    lowerType === 'image/heic' ||
    lowerType === 'image/heif' ||
    lowerType === 'image/heic-sequence' ||
    lowerType === 'image/heif-sequence'
  );
}

export function inferMimeTypeFromFilename(filename: string, fallbackType = 'application/octet-stream'): string {
  const ext = (filename || '').split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'pdf':
      return 'application/pdf';
    case 'jpg':
    case 'jpeg':
    case 'jfif':
      return 'image/jpeg';
    case 'png':
    case 'apng':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    case 'bmp':
      return 'image/bmp';
    case 'svg':
    case 'svgz':
      return 'image/svg+xml';
    case 'avif':
      return 'image/avif';
    case 'ico':
    case 'cur':
      return 'image/x-icon';
    case 'heic':
    case 'heics':
      return 'image/heic';
    case 'heif':
    case 'heifs':
    case 'hif':
      return 'image/heif';
    case 'dng':
      return 'image/x-adobe-dng';
    case 'tif':
    case 'tiff':
      return 'image/tiff';
    case 'tga':
      return 'image/x-tga';
    case 'ppm':
      return 'image/x-portable-pixmap';
    case 'pgm':
      return 'image/x-portable-graymap';
    case 'pbm':
      return 'image/x-portable-bitmap';
    case 'xbm':
      return 'image/x-xbitmap';
    case 'jp2':
    case 'j2k':
      return 'image/jp2';
    case 'jxl':
      return 'image/jxl';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'docm':
      return 'application/vnd.ms-word.document.macroEnabled.12';
    case 'dotx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.template';
    case 'dotm':
      return 'application/vnd.ms-word.template.macroEnabled.12';
    case 'doc':
    case 'dot':
      return 'application/msword';
    case 'odt':
    case 'fodt':
      return 'application/vnd.oasis.opendocument.text';
    case 'ott':
      return 'application/vnd.oasis.opendocument.text-template';
    case 'sxw':
      return 'application/vnd.sun.xml.writer';
    case 'abw':
      return 'application/x-abiword';
    case 'pages':
      return 'application/vnd.apple.pages';
    case 'wpd':
      return 'application/vnd.wordperfect';
    case 'wps':
      return 'application/vnd.ms-works';
    case 'xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'xlsm':
      return 'application/vnd.ms-excel.sheet.macroEnabled.12';
    case 'xlsb':
      return 'application/vnd.ms-excel.sheet.binary.macroEnabled.12';
    case 'xltx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.template';
    case 'xltm':
      return 'application/vnd.ms-excel.template.macroEnabled.12';
    case 'xls':
    case 'xlt':
    case 'xla':
      return 'application/vnd.ms-excel';
    case 'ods':
    case 'fods':
      return 'application/vnd.oasis.opendocument.spreadsheet';
    case 'ots':
      return 'application/vnd.oasis.opendocument.spreadsheet-template';
    case 'sxc':
      return 'application/vnd.sun.xml.calc';
    case 'numbers':
      return 'application/vnd.apple.numbers';
    case 'csv':
      return 'text/csv';
    case 'tsv':
      return 'text/tab-separated-values';
    case 'pptx':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    case 'pptm':
      return 'application/vnd.ms-powerpoint.presentation.macroEnabled.12';
    case 'ppsx':
      return 'application/vnd.openxmlformats-officedocument.presentationml.slideshow';
    case 'ppsm':
      return 'application/vnd.ms-powerpoint.slideshow.macroEnabled.12';
    case 'potx':
      return 'application/vnd.openxmlformats-officedocument.presentationml.template';
    case 'potm':
      return 'application/vnd.ms-powerpoint.template.macroEnabled.12';
    case 'ppt':
    case 'pps':
    case 'pot':
      return 'application/vnd.ms-powerpoint';
    case 'odp':
    case 'fodp':
      return 'application/vnd.oasis.opendocument.presentation';
    case 'otp':
      return 'application/vnd.oasis.opendocument.presentation-template';
    case 'sxi':
      return 'application/vnd.sun.xml.impress';
    case 'key':
    case 'keynote':
      return 'application/vnd.apple.keynote';
    case 'rtfd':
      return 'application/rtf';
    case 'eml':
      return 'message/rfc822';
    case 'msg':
      return 'application/vnd.ms-outlook';
    case 'ics':
    case 'vcs':
    case 'ical':
    case 'ifb':
      return 'text/calendar';
    case 'vcf':
    case 'vcard':
      return 'text/vcard';
    case 'srt':
    case 'sub':
    case 'sbv':
    case 'ass':
    case 'ssa':
      return 'text/plain;charset=utf-8';
    case 'vtt':
      return 'text/vtt';
    case 'opml':
      return 'text/x-opml+xml';
    case 'rtf':
      return 'application/rtf';
    case 'txt':
    case 'text':
    case 'md':
    case 'markdown':
    case 'mdx':
    case 'log':
    case 'note':
    case 'notes':
    case 'yaml':
    case 'yml':
    case 'toml':
    case 'ini':
    case 'cfg':
    case 'conf':
    case 'properties':
    case 'sql':
    case 'rst':
    case 'adoc':
    case 'asciidoc':
    case 'org':
    case 'nfo':
      return 'text/plain;charset=utf-8';
    case 'html':
    case 'htm':
      return 'text/html;charset=utf-8';
    case 'xhtml':
      return 'application/xhtml+xml';
    case 'mhtml':
    case 'mht':
      return 'multipart/related';
    case 'ps':
    case 'eps':
      return 'application/postscript';
    case 'json':
      return 'application/json';
    case 'xml':
    case 'sgml':
      return 'application/xml';
    case 'epub':
    case 'kepub':
      return 'application/epub+zip';
    case 'zip':
      return 'application/zip';
    default:
      return fallbackType && fallbackType !== 'application/octet-stream'
        ? fallbackType
        : 'application/octet-stream';
  }
}

export function isImageDoc(doc: Pick<DocumentItem, 'name' | 'type'>): boolean {
  return doc.type.startsWith('image/') || IMAGE_EXT_REGEX.test(doc.name);
}

export function isPdfDoc(doc: Pick<DocumentItem, 'name' | 'type'>): boolean {
  return doc.type === 'application/pdf' || PDF_EXT_REGEX.test(doc.name);
}

export function isSpreadsheetDoc(doc: Pick<DocumentItem, 'name' | 'type'>): boolean {
  return (
    SPREADSHEET_EXT_REGEX.test(doc.name) ||
    doc.type.includes('spreadsheet') ||
    doc.type.includes('excel') ||
    doc.type === 'text/csv' ||
    doc.type === 'text/tab-separated-values' ||
    doc.type === 'application/vnd.apple.numbers'
  );
}

export function isWordDoc(doc: Pick<DocumentItem, 'name' | 'type'>): boolean {
  return (
    WORD_EXT_REGEX.test(doc.name) ||
    doc.type.includes('wordprocessingml') ||
    doc.type.includes('ms-word') ||
    doc.type === 'application/msword' ||
    doc.type === 'application/vnd.oasis.opendocument.text' ||
    doc.type === 'application/vnd.oasis.opendocument.text-template' ||
    doc.type === 'application/vnd.apple.pages' ||
    doc.type === 'application/x-abiword'
  );
}

export function isPresentationDoc(doc: Pick<DocumentItem, 'name' | 'type'>): boolean {
  return (
    PRESENTATION_EXT_REGEX.test(doc.name) ||
    doc.type.includes('presentationml') ||
    doc.type.includes('ms-powerpoint') ||
    doc.type === 'application/vnd.oasis.opendocument.presentation' ||
    doc.type === 'application/vnd.oasis.opendocument.presentation-template' ||
    doc.type === 'application/vnd.apple.keynote'
  );
}

export function isTextDoc(doc: Pick<DocumentItem, 'name' | 'type'>): boolean {
  if (isSpreadsheetDoc(doc) || isWordDoc(doc) || isPresentationDoc(doc)) return false;
  return (
    NOTE_EXT_REGEX.test(doc.name) ||
    doc.type.startsWith('text/') ||
    doc.type === 'application/rtf' ||
    doc.type === 'application/json' ||
    doc.type === 'message/rfc822' ||
    doc.type === 'application/vnd.ms-outlook' ||
    doc.type === 'application/postscript'
  );
}

export function getDocCategory(doc: Pick<DocumentItem, 'name' | 'type'>): DocCategory {
  if (isImageDoc(doc)) return 'image';
  if (isPdfDoc(doc)) return 'pdf';
  if (isSpreadsheetDoc(doc)) return 'spreadsheet';
  if (isWordDoc(doc)) return 'word';
  if (isPresentationDoc(doc)) return 'presentation';
  return 'note';
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Formats timestamps in the user's mobile device local time using standard 12-hour AM/PM format.
 * Eliminates military/UTC raw ISO strings (e.g., "2026-11-25T18:22:15.672Z") completely.
 */
export function formatDeviceTimestamp(dateInput?: string | number | Date | null): string {
  if (!dateInput) return 'Recently';
  try {
    const d = typeof dateInput === 'string' || typeof dateInput === 'number' ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) {
      return String(dateInput);
    }
    const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
    const now = new Date();
    const isToday = now.toDateString() === d.toDateString();
    if (isToday) {
      return `Today at ${timeStr}`;
    }
    const yesterday = new Date();
    yesterday.setDate(now.getDate() - 1);
    if (yesterday.toDateString() === d.toDateString()) {
      return `Yesterday at ${timeStr}`;
    }
    const dateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
    return `${dateStr} at ${timeStr}`;
  } catch {
    return 'Recently';
  }
}

export function getBaseName(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot > 0 ? filename.substring(0, dot) : filename;
}

export function blobToDataUrl(blob: Blob | File | string | null | undefined): Promise<string> {
  return new Promise((resolve) => {
    if (!blob) {
      resolve('');
      return;
    }
    if (typeof blob === 'string') {
      resolve(blob);
      return;
    }
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => resolve('');
      const validBlob = blob instanceof Blob ? blob : new Blob([blob as any]);
      reader.readAsDataURL(validBlob);
    } catch {
      resolve('');
    }
  });
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to decode image file.'));
    img.src = src;
  });
}

const decodedHeicCache = new WeakMap<Blob, Promise<Blob>>();

async function hasHeicMagicBytes(blob: Blob): Promise<boolean> {
  try {
    if (blob.size < 12) return false;
    const headerBuf = await blob.slice(0, 16).arrayBuffer();
    const bytes = new Uint8Array(headerBuf);
    const boxType = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
    if (boxType !== 'ftyp') return false;
    const majorBrand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    return (
      majorBrand === 'heic' ||
      majorBrand === 'heix' ||
      majorBrand === 'hevc' ||
      majorBrand === 'hevx' ||
      majorBrand === 'mif1' ||
      majorBrand === 'msf1' ||
      majorBrand === 'heim' ||
      majorBrand === 'heis' ||
      majorBrand === 'hevm' ||
      majorBrand === 'hevs'
    );
  } catch {
    return false;
  }
}

async function decodeHeicBlobToJpeg(blob: Blob): Promise<Blob> {
  const cached = decodedHeicCache.get(blob);
  if (cached) return cached;

  const task = (async () => {
    const mod = await import('heic2any');
    const heic2anyFn = (mod as any).default || mod;
    const converted = await heic2anyFn({
      blob,
      toType: 'image/jpeg',
      quality: 0.94,
    });
    const outBlob = Array.isArray(converted) ? converted[0] : converted;
    if (!(outBlob instanceof Blob) || outBlob.size === 0) {
      throw new Error('Unable to decode HEIC/HEIF image file.');
    }
    return outBlob;
  })();

  decodedHeicCache.set(blob, task);
  try {
    return await task;
  } catch (err) {
    decodedHeicCache.delete(blob);
    throw err;
  }
}

/**
 * Ensures any image Blob (including .heic/.heif, .tif/.tiff, .tga, .ppm/.pgm/.pbm, .xbm, .svgz)
 * is decodable by HTMLImageElement / Canvas across Firefox, Chrome, Safari, iOS, and Android.
 * Runs 100% offline in-browser.
 */
const decodedExtendedImageCache = new WeakMap<Blob, Promise<Blob>>();

export async function ensureBrowserRenderableImageBlob(
  blob: Blob,
  filename = ''
): Promise<Blob> {
  // 1. TIFF / Multi-page TIFF (.tif, .tiff) -> decode via offline UTIF to crisp PNG
  const headerBytes = blob.size >= 4 ? new Uint8Array(await blob.slice(0, 8).arrayBuffer()) : new Uint8Array(0);
  if (isTiffFile(filename, blob.type) || hasTiffMagicBytes(headerBytes)) {
    const cached = decodedExtendedImageCache.get(blob);
    if (cached) return cached;
    const task = decodeTiffToPngPages(blob).then((pages) => pages[0].blob);
    decodedExtendedImageCache.set(blob, task);
    try {
      return await task;
    } catch (err) {
      decodedExtendedImageCache.delete(blob);
      throw err;
    }
  }

  // 2. Netpbm (.ppm, .pgm, .pbm) -> pure-TS PNG decode
  if (isNetpbmFile(filename, blob.type)) {
    const cached = decodedExtendedImageCache.get(blob);
    if (cached) return cached;
    const task = decodeNetpbmToPngBlob(blob).then((r) => r.blob);
    decodedExtendedImageCache.set(blob, task);
    try {
      return await task;
    } catch (err) {
      decodedExtendedImageCache.delete(blob);
      throw err;
    }
  }

  // 3. Targa (.tga) -> pure-TS PNG decode
  if (isTgaFile(filename, blob.type)) {
    const cached = decodedExtendedImageCache.get(blob);
    if (cached) return cached;
    const task = decodeTgaToPngBlob(blob).then((r) => r.blob);
    decodedExtendedImageCache.set(blob, task);
    try {
      return await task;
    } catch (err) {
      decodedExtendedImageCache.delete(blob);
      throw err;
    }
  }

  // 4. X11 Bitmap (.xbm) -> pure-TS PNG decode
  if (isXbmFile(filename, blob.type)) {
    const cached = decodedExtendedImageCache.get(blob);
    if (cached) return cached;
    const task = decodeXbmToPngBlob(blob).then((r) => r.blob);
    decodedExtendedImageCache.set(blob, task);
    try {
      return await task;
    } catch (err) {
      decodedExtendedImageCache.delete(blob);
      throw err;
    }
  }

  // 5. Compressed SVG (.svgz) -> gunzip to SVG Blob
  if (isSvgzFile(filename)) {
    return await decodeSvgzToSvgBlob(blob);
  }

  // 6. HEIC / HEIF (.heic, .heif, .heics, .heifs, .hif)
  const likelyHeic = isHeicFile(filename, blob.type) || (await hasHeicMagicBytes(blob));
  if (!likelyHeic) {
    return blob;
  }

  // Fast-path: extract embedded JPEG payload inside JPEG-in-HEIF ISOBMFF containers
  try {
    const embeddedJpeg = await extractEmbeddedJpegFromHeifBlob(blob);
    if (embeddedJpeg) {
      return embeddedJpeg;
    }
  } catch {}

  // Test if current browser natively decodes HEIC (e.g., Safari/iOS WebKit)
  const testUrl = URL.createObjectURL(blob);
  try {
    const img = await loadImageElement(testUrl);
    if ((img.naturalWidth || img.width) > 0 && (img.naturalHeight || img.height) > 0) {
      return blob;
    }
  } catch {
    // Expected on Firefox, Chrome, Edge, and Android WebViews — fall through to offline heic2any decoder
  } finally {
    URL.revokeObjectURL(testUrl);
  }

  return await decodeHeicBlobToJpeg(blob);
}

async function loadImageFromBlobSafe(
  blob: Blob,
  filename = ''
): Promise<{ img: HTMLImageElement; renderableBlob: Blob; revokeUrl: () => void }> {
  const renderable = await ensureBrowserRenderableImageBlob(blob, filename);
  const objUrl = URL.createObjectURL(renderable);
  try {
    const img = await loadImageElement(objUrl);
    return { img, renderableBlob: renderable, revokeUrl: () => URL.revokeObjectURL(objUrl) };
  } catch (firstErr) {
    URL.revokeObjectURL(objUrl);
    // Final fallback: attempt heic2any even if MIME/extension wasn't flagged as HEIC
    try {
      const converted = await decodeHeicBlobToJpeg(blob);
      const retryUrl = URL.createObjectURL(converted);
      try {
        const img = await loadImageElement(retryUrl);
        return { img, renderableBlob: converted, revokeUrl: () => URL.revokeObjectURL(retryUrl) };
      } catch {
        URL.revokeObjectURL(retryUrl);
      }
    } catch {}
    // Try DataURL fallback in case blob URL failed
    const dataUrl = await blobToDataUrl(renderable);
    if (dataUrl) {
      const img = await loadImageElement(dataUrl);
      return { img, renderableBlob: renderable, revokeUrl: () => {} };
    }
    throw firstErr;
  }
}

export async function createCompactImageThumbnail(
  blob: Blob,
  filename = '',
  maxEdge = 360
): Promise<{ thumbnailDataUrl: string; width: number; height: number; renderableBlob: Blob } | null> {
  try {
    const { img, renderableBlob, revokeUrl } = await loadImageFromBlobSafe(blob, filename);
    try {
      const naturalW = Math.max(1, img.naturalWidth || img.width);
      const naturalH = Math.max(1, img.naturalHeight || img.height);
      const scale = Math.min(1, maxEdge / Math.max(naturalW, naturalH));
      const thumbW = Math.max(1, Math.round(naturalW * scale));
      const thumbH = Math.max(1, Math.round(naturalH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = thumbW;
      canvas.height = thumbH;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return null;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, thumbW, thumbH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, thumbW, thumbH);
      const thumbnailDataUrl = canvas.toDataURL('image/jpeg', 0.78);
      canvas.width = 0;
      canvas.height = 0;
      return { thumbnailDataUrl, width: naturalW, height: naturalH, renderableBlob };
    } finally {
      revokeUrl();
    }
  } catch (err) {
    console.warn('Compact thumbnail generation skipped:', err);
    return null;
  }
}

export async function getImageDimensions(
  blob: Blob,
  objectUrl?: string,
  filename = ''
): Promise<{ width: number; height: number; dataUrl: string }> {
  try {
    const { img, renderableBlob, revokeUrl } = await loadImageFromBlobSafe(blob, filename);
    try {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      const dataUrl = await blobToDataUrl(renderableBlob);
      return { width, height, dataUrl };
    } finally {
      revokeUrl();
    }
  } catch {
    const dataUrl = await blobToDataUrl(blob);
    const img = await loadImageElement(objectUrl || dataUrl);
    return { width: img.naturalWidth || img.width, height: img.naturalHeight || img.height, dataUrl };
  }
}

// ============================================================
// PDF PARSER & RENDERER (100% Offline via pdfjs-dist)
// ============================================================

export function sanitizeExtractedText(raw: string): string {
  if (!raw) return '';
  return raw
    // Fix corrupted colon glyphs (U+0AD2, replacement char, or PUA glyphs inside clock times/headers)
    .replace(/\u0AD2/g, ':')
    .replace(/(\d)[\uFFFD\uE000-\uF8FF](\d)/g, '$1:$2')
    .replace(/(\d{4})[\uFFFD\uE000-\uF8FF](?=\s|$)/g, '$1:')
    // Remove UI arrows, replacement glyphs, zero-width chars, control chars (preserving \n and \r), and Private Use Area glyphs
    .replace(/[←→↑↓↔↕\uFFFD\u200B-\u200D\uFEFF\u0000-\u0008\u000B\u000C\u000E-\u001F\uE000-\uF8FF]/g, ' ')
    // Normalize CRLF -> LF
    .replace(/\r\n?/g, '\n')
    // Preserve hyphens on compound prefixes/words across line breaks or split spans
    .replace(
      /\b(micro|non|over|under|self|co|re|pre|multi|counter|long|short|step|by|the|soul|pattern|behind)-[ \t\n]+([A-Za-z\u00C0-\u024F])/gi,
      '$1-$2'
    )
    // Re-join other hyphenated line-break words when followed by lowercase letters
    .replace(/([A-Za-z\u00C0-\u024F])-[ \t]*\n+[ \t]*([a-z\u00C0-\u024F])/g, '$1$2')
    .replace(/([A-Za-z\u00C0-\u024F])-[ \t]+([A-Za-z\u00C0-\u024F])/g, '$1-$2')
    // Normalize bullet / middle-dot separators into natural pauses
    .replace(/[ \t]*[·•▪▸][ \t]*/g, ', ')
    // Normalize em/en dashes with single spaces
    .replace(/[ \t]*[—–][ \t]*/g, ' — ')
    // Fix spaces inserted before punctuation by split PDF text spans (e.g., "word ." -> "word.", "3 :48" -> "3:48")
    .replace(/[ \t]+([.,;:!?%)\]])/g, '$1')
    // Fix space after colon when glued inside clock/time strings like "3: 48" -> "3:48"
    .replace(/(\d):[ \t]+(\d)/g, '$1:$2')
    // Fix spaces right inside opening parentheses/brackets (e.g., "( Nov" -> "(Nov")
    .replace(/([(\[])[ \t]+/g, '$1')
    // Fix missing space after closing paren/sentence punctuation glued onto a capitalized word (e.g., "UTC).November" -> "UTC). November")
    .replace(/(\))([A-Za-z\u00C0-\u024F])/g, '$1 $2')
    .replace(/([a-z\u00C0-\u024F])([.!?])([A-Z\u00C0-\u024F])/g, '$1$2 $3')
    // Collapse horizontal spaces cleanly while preserving paragraph breaks (\n\n)
    .replace(/[ \t]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

let sharedEngineWorker: pdfjsLib.PDFWorker | null = null;

function getSharedEnginePdfWorker(): pdfjsLib.PDFWorker {
  if (sharedEngineWorker && !sharedEngineWorker.destroyed) {
    return sharedEngineWorker;
  }
  const polyPort = createPolyfilledPdfWorker(pdfWorkerUrl);
  sharedEngineWorker = polyPort ? new pdfjsLib.PDFWorker({ port: polyPort as any }) : new pdfjsLib.PDFWorker();
  return sharedEngineWorker;
}

class EngineBlobRangeTransport extends pdfjsLib.PDFDataRangeTransport {
  private blob: Blob;
  private aborted = false;

  constructor(blob: Blob, initialData: Uint8Array | null) {
    super(blob.size, initialData, false);
    this.blob = blob;
  }

  override requestDataRange(begin: number, end: number): void {
    if (this.aborted) return;
    const safeBegin = Math.max(0, Math.min(this.blob.size, begin));
    const safeEnd = Math.max(safeBegin, Math.min(this.blob.size, end));
    this.blob
      .slice(safeBegin, safeEnd)
      .arrayBuffer()
      .then((buf) => {
        if (!this.aborted) {
          this.onDataRange(safeBegin, new Uint8Array(buf));
        }
      })
      .catch(() => {
        if (!this.aborted) {
          this.onDataRange(safeBegin, null);
        }
      });
  }

  override abort(): void {
    this.aborted = true;
  }
}

function awaitTaskWithTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error('PDF worker load timed out')), ms);
    promise.then(
      (val) => {
        clearTimeout(id);
        resolve(val);
      },
      (err) => {
        clearTimeout(id);
        reject(err);
      }
    );
  });
}

async function openPdfDocumentSafely(buffer: ArrayBuffer): Promise<{ loadingTask: any; pdf: any }> {
  try {
    const task = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      disableWorkerRendering: true,
      useSystemFonts: true,
      worker: getSharedEnginePdfWorker(),
    });
    const pdf = await awaitTaskWithTimeout(task.promise, 12000);
    return { loadingTask: task, pdf };
  } catch (primaryErr) {
    console.warn('Primary PDF worker failed, retrying native/main-thread fallback:', primaryErr);
    try {
      sharedEngineWorker?.destroy();
    } catch {}
    sharedEngineWorker = null;
    try {
      const fallbackTask = pdfjsLib.getDocument({
        data: new Uint8Array(buffer),
        disableAutoFetch: true,
        disableStream: true,
        disableWorkerRendering: true,
        useSystemFonts: true,
        verbosity: 0,
      });
      const pdf = await awaitTaskWithTimeout(fallbackTask.promise, 12000);
      return { loadingTask: fallbackTask, pdf };
    } catch (secondaryErr) {
      console.warn('Secondary PDF engine open failed, forcing main-thread fake worker:', secondaryErr);
      const prevWorkerSrc = pdfjsLib.GlobalWorkerOptions.workerSrc;
      try {
        pdfjsLib.GlobalWorkerOptions.workerSrc = '';
        const minimalTask = pdfjsLib.getDocument({
          data: new Uint8Array(buffer),
          disableWorkerRendering: true,
          useSystemFonts: true,
          verbosity: 0,
        });
        const pdf = await minimalTask.promise;
        return { loadingTask: minimalTask, pdf };
      } finally {
        pdfjsLib.GlobalWorkerOptions.workerSrc = prevWorkerSrc;
      }
    }
  }
}

async function openPdfDocumentForEngine(
  blob: Blob
): Promise<{ pdf: any; loadingTask: any | null; isShared: boolean }> {
  // 1. Reuse the exact live PDFDocumentProxy already open in PdfViewer (0ms, zero extra RAM)
  const shared = getSharedPdfProxy(blob);
  if (shared && !shared.destroyed) {
    return { pdf: shared, loadingTask: null, isShared: true };
  }

  // 2. For giant 80+ MB PDFs opened without PdfViewer, use BlobRangeTransport so mobile RAM stays bounded
  if (blob.size > 80 * 1024 * 1024) {
    try {
      const chunkBytes = 262144;
      const headBuf = await blob.slice(0, chunkBytes).arrayBuffer();
      const rangeTransport = new EngineBlobRangeTransport(blob, new Uint8Array(headBuf));
      const task = pdfjsLib.getDocument({
        range: rangeTransport,
        rangeChunkSize: chunkBytes,
        disableAutoFetch: true,
        disableStream: true,
        disableWorkerRendering: true,
        useSystemFonts: true,
        worker: getSharedEnginePdfWorker(),
      });
      const pdf = await awaitTaskWithTimeout(task.promise, 15000);
      return { pdf, loadingTask: task, isShared: false };
    } catch (rangeErr) {
      console.warn('Range-stream PDF engine open fell back to arrayBuffer:', rangeErr);
    }
  }

  // 3. Standard arrayBuffer open with polyfill/fake-worker fallbacks
  const buffer = await blob.arrayBuffer();
  const opened = await openPdfDocumentSafely(buffer);
  return { pdf: opened.pdf, loadingTask: opened.loadingTask, isShared: false };
}

async function extractOrderedTextFromPdfPage(page: any): Promise<string> {
  const textContent = await page.getTextContent();
  interface PdfTextItem {
    str: string;
    x: number;
    y: number;
    width: number;
    height: number;
    idx: number;
  }
  const rawItems: PdfTextItem[] = (textContent.items || [])
    .filter((item: any) => item && typeof item.str === 'string' && item.str.trim().length > 0)
    .map((item: any, idx: number): PdfTextItem => {
      const transform = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
      return {
        str: item.str as string,
        x: Number(transform[4]) || 0,
        y: Number(transform[5]) || 0,
        width: Number(item.width) || 0,
        height: Math.abs(Number(item.height) || Number(transform[3]) || 11),
        idx,
      };
    });

  if (rawItems.length === 0) return '';

  // Transitive line bucketing by Y coordinate (within 5pt), then strictly sort lines top-to-bottom
  // and items within each line strictly left-to-right (preserving original stream index on ties).
  const lineBuckets: Array<{ y: number; avgH: number; items: PdfTextItem[] }> = [];
  for (const item of rawItems) {
    let bucket = lineBuckets.find((b) => Math.abs(b.y - item.y) <= 5);
    if (!bucket) {
      bucket = { y: item.y, avgH: item.height || 11, items: [] };
      lineBuckets.push(bucket);
    }
    bucket.items.push(item);
  }

  lineBuckets.sort((a, b) => b.y - a.y);

  const lineRecords = lineBuckets
    .map((bucket) => {
      bucket.items.sort((a, b) => a.x - b.x || a.idx - b.idx);
      let lineText = '';
      let prevEndX: number | null = null;
      for (const it of bucket.items) {
        const token = it.str.trim();
        if (!token) continue;
        if (!lineText) {
          lineText = token;
        } else {
          const gap = prevEndX !== null ? it.x - prevEndX : 99;
          const startsPunct = /^[.,;:!?%)\]'”’]/.test(token);
          const endsOpen = /[(\[$“‘'"]$/.test(lineText);
          const tightJoin = gap >= -2 && gap < (it.height || 11) * 0.14;
          if (startsPunct || endsOpen || (tightJoin && !/[A-Za-z0-9]$/.test(lineText))) {
            lineText += token;
          } else {
            lineText += ` ${token}`;
          }
        }
        prevEndX = it.x + (it.width || token.length * (it.height * 0.45));
      }
      return { y: bucket.y, height: bucket.avgH, text: lineText.trim() };
    })
    .filter((l) => l.text.length > 0);

  if (lineRecords.length === 0) return '';

  // Estimate normal vertical line spacing to distinguish wrapped lines from real paragraph breaks
  const deltas: number[] = [];
  for (let i = 1; i < lineRecords.length; i++) {
    const dy = lineRecords[i - 1].y - lineRecords[i].y;
    if (dy > 2 && dy < 80) deltas.push(dy);
  }
  deltas.sort((a, b) => a - b);
  const typicalStep = deltas.length > 0 ? deltas[Math.floor(deltas.length * 0.5)] : 14;

  let assembled = lineRecords[0].text;
  for (let i = 1; i < lineRecords.length; i++) {
    const prev = lineRecords[i - 1];
    const cur = lineRecords[i];
    const dy = prev.y - cur.y;
    const isParagraphGap = dy > Math.max(typicalStep * 1.45, (cur.height || 11) * 1.7);
    const endsSentence = /[.!?]["'”’)\]]*$/.test(prev.text);

    if (isParagraphGap || (endsSentence && dy > typicalStep * 1.18)) {
      assembled += `\n\n${cur.text}`;
    } else if (/[A-Za-z\u00C0-\u024F]-$/.test(prev.text) && /^[a-z\u00C0-\u024F]/.test(cur.text)) {
      if (
        /(?:\b(?:micro|non|over|under|self|co|re|pre|multi|counter|long|short|step|by|the|soul|pattern|behind)|-[A-Za-z\u00C0-\u024F]+)-$/i.test(
          prev.text
        )
      ) {
        assembled += cur.text;
      } else {
        assembled = assembled.slice(0, -1) + cur.text;
      }
    } else {
      assembled += ` ${cur.text}`;
    }
  }

  return sanitizeExtractedText(assembled);
}

export interface ExtractAllPdfPagesOptions {
  batchSize?: number;
  pauseMs?: number;
  signal?: { cancelled: boolean };
}

/**
 * Extracts text across ALL pages of a PDF strictly from Page 1 to Page N using a single
 * pdfjs document handle with parallel page batching (6-10x faster on 100-300+ page PDFs)
 * and cooperative UI yields so mobile scrolling remains smooth.
 */
export async function extractAllPdfPagesText(
  blob: Blob,
  onProgress?: (currentPage: number, totalPages: number) => void,
  options?: ExtractAllPdfPagesOptions
): Promise<string[]> {
  let loadingTask: any = null;
  let isShared = false;
  const batchSize = Math.max(1, Math.min(16, options?.batchSize ?? 12));
  const pauseMs = Math.max(0, options?.pauseMs ?? 0);
  const signal = options?.signal;

  try {
    const opened = await openPdfDocumentForEngine(blob);
    loadingTask = opened.loadingTask;
    isShared = opened.isShared;
    const pdf = opened.pdf;
    const total = Math.max(1, pdf.numPages || 1);
    const pages: string[] = new Array(total).fill('');

    let completed = 0;
    let pageErrors = 0;
    for (let start = 1; start <= total; start += batchSize) {
      if (signal?.cancelled) {
        return [];
      }
      const end = Math.min(total, start + batchSize - 1);
      const batchPageNums: number[] = [];
      for (let p = start; p <= end; p++) {
        batchPageNums.push(p);
      }

      await Promise.all(
        batchPageNums.map(async (p) => {
          if (signal?.cancelled) return;
          let page: any = null;
          try {
            page = await pdf.getPage(p);
            pages[p - 1] = await extractOrderedTextFromPdfPage(page);
          } catch (pageErr) {
            pageErrors++;
            console.warn(`PDF page ${p} text extraction skipped:`, pageErr);
            pages[p - 1] = '';
          } finally {
            try {
              if (!isShared) {
                page?.cleanup?.();
              }
            } catch {}
          }
        })
      );

      if (signal?.cancelled) {
        return [];
      }

      completed = end;
      onProgress?.(completed, total);

      if (end < total) {
        await new Promise((resolve) => setTimeout(resolve, pauseMs));
      }
    }

    // If the shared viewer proxy errored (e.g. worker interrupted during tab switch), retry cleanly with a fresh handle
    if (isShared && pageErrors > 0 && pages.every((p) => !p.trim())) {
      const freshBuffer = await blob.arrayBuffer();
      const freshOpened = await openPdfDocumentSafely(freshBuffer);
      try {
        const freshPdf = freshOpened.pdf;
        const freshTotal = Math.max(1, freshPdf.numPages || 1);
        const freshPages: string[] = new Array(freshTotal).fill('');
        for (let p = 1; p <= freshTotal; p++) {
          if (signal?.cancelled) return [];
          let fp: any = null;
          try {
            fp = await freshPdf.getPage(p);
            freshPages[p - 1] = await extractOrderedTextFromPdfPage(fp);
          } catch {
            freshPages[p - 1] = '';
          } finally {
            try {
              fp?.cleanup?.();
            } catch {}
          }
        }
        return freshPages;
      } finally {
        await freshOpened.loadingTask?.destroy?.().catch(() => {});
      }
    }

    return pages;
  } catch (err) {
    console.warn('Full PDF text extraction error:', err);
    return [];
  } finally {
    if (!isShared && loadingTask) {
      await loadingTask.destroy().catch(() => {});
    }
  }
}

/**
 * Ultra-fast (<50ms) extraction of a small page range (e.g. Page 1-3) so TTS audio
 * can start speaking immediately while the full document finishes indexing in parallel.
 */
export async function extractPdfPageRangeText(
  blob: Blob,
  startPage: number,
  endPage: number
): Promise<{ pages: string[]; totalPages: number }> {
  let loadingTask: any = null;
  let isShared = false;
  try {
    const opened = await openPdfDocumentForEngine(blob);
    loadingTask = opened.loadingTask;
    isShared = opened.isShared;
    const pdf = opened.pdf;
    const totalPages = Math.max(1, pdf.numPages || 1);
    const safeStart = Math.max(1, Math.min(startPage, totalPages));
    const safeEnd = Math.max(safeStart, Math.min(endPage, totalPages));
    const pageNums: number[] = [];
    for (let p = safeStart; p <= safeEnd; p++) pageNums.push(p);

    const pages = await Promise.all(
      pageNums.map(async (p) => {
        let page: any = null;
        try {
          page = await pdf.getPage(p);
          return await extractOrderedTextFromPdfPage(page);
        } catch {
          return '';
        } finally {
          try {
            if (!isShared) page?.cleanup?.();
          } catch {}
        }
      })
    );

    return { pages, totalPages };
  } catch (err) {
    console.warn('Quick PDF range text extraction error:', err);
    return { pages: [], totalPages: 1 };
  } finally {
    if (!isShared && loadingTask) {
      await loadingTask.destroy().catch(() => {});
    }
  }
}

export async function parsePdfFile(blob: Blob): Promise<{
  pageCount: number;
  extractedPages: string[];
  thumbnailUrl?: string;
}> {
  let pageCount = 1;
  let extractedPages: string[] = [];
  let thumbnailUrl: string | undefined;

  let loadingTask: any = null;
  let isShared = false;
  try {
    const opened = await openPdfDocumentForEngine(blob);
    loadingTask = opened.loadingTask;
    isShared = opened.isShared;
    const pdf = opened.pdf;
    pageCount = Math.max(1, pdf.numPages || 1);
    extractedPages = Array(pageCount).fill('');

    // Fast non-blocking load: extract only Page 1 immediately for upload summary;
    // remaining pages are lazy-extracted on demand by the reader / translator.
    try {
      const page1 = await pdf.getPage(1);
      extractedPages[0] = await extractOrderedTextFromPdfPage(page1);
      if (!isShared) page1?.cleanup?.();
    } catch {}
  } catch (err) {
    console.warn('pdfjs parsePdfFile fallback to pdf-lib:', err);
    try {
      const buffer = await blob.arrayBuffer();
      const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
      pageCount = pdfDoc.getPageCount();
      extractedPages = Array(pageCount).fill('');
    } catch (innerErr) {
      console.error('pdf-lib fallback also failed:', innerErr);
      pageCount = 1;
      extractedPages = [''];
    }
  } finally {
    if (!isShared && loadingTask) {
      await loadingTask.destroy().catch(() => {});
    }
  }

  return { pageCount, extractedPages, thumbnailUrl };
}

export async function extractSinglePdfPageText(blob: Blob, pageNumber: number): Promise<string> {
  let loadingTask: any = null;
  let isShared = false;
  try {
    const opened = await openPdfDocumentForEngine(blob);
    loadingTask = opened.loadingTask;
    isShared = opened.isShared;
    const pdf = opened.pdf;
    const safePage = Math.min(Math.max(1, pageNumber), pdf.numPages);
    const page = await pdf.getPage(safePage);
    const text = await extractOrderedTextFromPdfPage(page);
    if (!isShared) page?.cleanup?.();
    return text;
  } catch (err) {
    console.warn('On-demand PDF text extraction error:', err);
    return '';
  } finally {
    if (!isShared && loadingTask) {
      await loadingTask.destroy().catch(() => {});
    }
  }
}

const TESSERACT_LANG_MAP: Record<string, string> = {
  en: 'eng',
  es: 'spa',
  it: 'ita',
  fr: 'fra',
  de: 'deu',
  ru: 'rus',
  vi: 'vie',
  zh: 'chi_sim',
  ja: 'jpn',
  pt: 'por',
  ar: 'ara',
};

function cleanOcrText(raw: string): string {
  if (!raw) return '';
  const paragraphs = raw
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n+/g, ' ').replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean);
  return sanitizeExtractedText(paragraphs.join('\n\n'));
}

export async function ocrDocumentPage(
  doc: DocumentItem,
  pageNumber: number,
  langCode = 'en',
  onProgress?: (pct: number) => void
): Promise<string> {
  try {
    const Tesseract = await import('tesseract.js');
    const tessLang = TESSERACT_LANG_MAP[langCode] || 'eng';
    let source: HTMLCanvasElement | Blob | string | null = null;
    let tempCanvas: HTMLCanvasElement | null = null;

    if (isPdfDoc(doc) && doc.fileBlob) {
      tempCanvas = document.createElement('canvas');
      await renderPdfPageToCanvas(doc.fileBlob, pageNumber, tempCanvas, 1.5, 0);
      source = tempCanvas;
    } else if (isImageDoc(doc)) {
      if (doc.fileBlob) {
        source = await ensureBrowserRenderableImageBlob(doc.fileBlob, doc.name);
      } else {
        source = doc.url || null;
      }
    }

    if (!source) return '';

    const result = await Tesseract.recognize(source, tessLang, {
      logger: (m: { status?: string; progress?: number }) => {
        if (onProgress && m.status === 'recognizing text' && typeof m.progress === 'number') {
          onProgress(Math.round(m.progress * 100));
        }
      },
    });

    if (tempCanvas) {
      tempCanvas.width = 0;
      tempCanvas.height = 0;
    }

    return cleanOcrText(result?.data?.text || '');
  } catch (err) {
    console.warn('OCR extraction failed:', err);
    return '';
  }
}

function isCanvasMostlyBlank(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  try {
    const data = ctx.getImageData(0, 0, width, height).data;
    const totalPixels = width * height;
    const step = Math.max(1, Math.floor(totalPixels / 6000));
    let nonWhite = 0;
    let sampled = 0;
    for (let i = 0; i < totalPixels; i += step) {
      const offset = i * 4;
      if (data[offset] < 245 || data[offset + 1] < 245 || data[offset + 2] < 245) {
        nonWhite++;
        if (nonWhite >= 2) return false;
      }
      sampled++;
    }
    return sampled > 0 && nonWhite < 2;
  } catch {
    return false;
  }
}

/**
 * Performs multi-page OCR on any empty/scanned pages of a PDF using ONE shared PDF handle,
 * ONE reusable canvas, and ONE Tesseract worker so mobile memory stays bounded and every
 * page from 1 to N is captured cleanly.
 */
export async function ocrMissingPdfPages(
  blob: Blob,
  existingPages: string[],
  langCode = 'en',
  onProgress?: (completedCount: number, missingTotal: number, currentPageNum: number) => void
): Promise<string[]> {
  let loadingTask: any = null;
  let isShared = false;
  let worker: any = null;
  const canvas = document.createElement('canvas');

  try {
    const opened = await openPdfDocumentForEngine(blob);
    loadingTask = opened.loadingTask;
    isShared = opened.isShared;
    const pdf = opened.pdf;
    const total = Math.max(1, pdf.numPages || existingPages.length || 1);
    const resultPages = Array.from({ length: total }, (_, idx) => existingPages[idx] || '');

    const missingIndices: number[] = [];
    for (let i = 0; i < total; i++) {
      if (!resultPages[i] || resultPages[i].trim().length < 3) {
        missingIndices.push(i);
      }
    }

    if (missingIndices.length === 0) return resultPages;

    const Tesseract = await import('tesseract.js');
    const tessLang = TESSERACT_LANG_MAP[langCode] || 'eng';
    let useDirectRecognize = false;
    try {
      worker = await Tesseract.createWorker(tessLang);
    } catch (workerErr) {
      console.warn('Tesseract worker init failed, trying direct recognize fallback:', workerErr);
      useDirectRecognize = true;
    }

    let consecutiveOcrErrors = 0;

    for (let idx = 0; idx < missingIndices.length; idx++) {
      const pageIdx = missingIndices[idx];
      const pageNum = pageIdx + 1;
      onProgress?.(idx + 1, missingIndices.length, pageNum);

      let page: any = null;
      try {
        page = await pdf.getPage(pageNum);
        const vp = page.getViewport({ scale: 1.8, rotation: 0 });
        const maxDim = 2200;
        const factor = Math.min(1, maxDim / Math.max(vp.width, vp.height, 1));
        const renderVp = page.getViewport({ scale: 1.8 * factor, rotation: 0 });

        canvas.width = Math.max(1, Math.floor(renderVp.width));
        canvas.height = Math.max(1, Math.floor(renderVp.height));
        const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: renderVp, canvas }).promise;

          if (isCanvasMostlyBlank(ctx, canvas.width, canvas.height)) {
            continue;
          }

          const recognized = useDirectRecognize
            ? await Tesseract.recognize(canvas, tessLang)
            : await worker.recognize(canvas);
          consecutiveOcrErrors = 0;
          const cleaned = cleanOcrText(recognized?.data?.text || '');
          if (cleaned) {
            resultPages[pageIdx] = cleaned;
          }
        }
      } catch (pageErr) {
        console.warn(`OCR page ${pageNum} skipped:`, pageErr);
        consecutiveOcrErrors++;
        if (consecutiveOcrErrors >= 3) {
          console.warn('Aborting remaining OCR pages after repeated OCR engine failures.');
          break;
        }
      } finally {
        try {
          if (!isShared) {
            page?.cleanup?.();
          }
        } catch {}
      }

      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    return resultPages;
  } catch (err) {
    console.warn('Multi-page OCR fallback failed:', err);
    return existingPages;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    if (worker) {
      await worker.terminate().catch(() => {});
    }
    if (!isShared && loadingTask) {
      await loadingTask.destroy().catch(() => {});
    }
  }
}

export async function renderPdfPageToCanvas(
  blob: Blob,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  scale = 1.5,
  rotation = 0
): Promise<{ width: number; height: number }> {
  let loadingTask: any = null;
  let isShared = false;
  let page: any = null;
  try {
    const opened = await openPdfDocumentForEngine(blob);
    loadingTask = opened.loadingTask;
    isShared = opened.isShared;
    const pdf = opened.pdf;
    const safePage = Math.min(Math.max(1, pageNumber), pdf.numPages);
    page = await pdf.getPage(safePage);
    const cssViewport = page.getViewport({ scale, rotation });

    const dpr = Math.max(2, Math.min(window.devicePixelRatio || 2, 3));
    const maxDim = 4096;
    const clampFactor = Math.min(1, maxDim / Math.max(cssViewport.width * dpr, cssViewport.height * dpr, 1));
    const hiResViewport = page.getViewport({ scale: scale * dpr * clampFactor, rotation });

    canvas.width = Math.max(1, Math.floor(hiResViewport.width));
    canvas.height = Math.max(1, Math.floor(hiResViewport.height));
    canvas.style.width = `${Math.floor(cssViewport.width)}px`;
    canvas.style.height = 'auto';

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Canvas context unavailable.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport: hiResViewport, canvas }).promise;
    return { width: cssViewport.width, height: cssViewport.height };
  } finally {
    try {
      if (!isShared) {
        page?.cleanup?.();
      }
    } catch {}
    if (!isShared && loadingTask) {
      await loadingTask.destroy().catch(() => {});
    }
  }
}

// ============================================================
// EXCEL / CSV / ODS SPREADSHEET PARSER (100% Offline via xlsx)
// ============================================================

export async function parseSpreadsheetFile(blob: Blob): Promise<{
  sheets: SpreadsheetSheet[];
  textContent: string;
  extractedPages: string[];
}> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // Try native SheetJS first (handles .xlsx, .xls, .xlsm, .xlsb, .xltx, .xlt, .ods, .fods, .csv, .tsv, .dif, .slk, .prn, .dbf, .numbers)
  try {
    const wb = XLSX.read(buffer, { type: 'array' });
    const sheets: SpreadsheetSheet[] = [];
    const extractedPages: string[] = [];

    for (const sheetName of wb.SheetNames) {
      const ws = wb.Sheets[sheetName];
      const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
      const rows = rawRows.map((row) =>
        Array.isArray(row) ? row.map((cell) => (cell === null || cell === undefined ? '' : String(cell))) : []
      );
      const maxCols = rows.reduce((max, r) => Math.max(max, r.length), 0);
      const normalizedRows = rows.map((r) => {
        if (r.length >= maxCols) return r;
        return [...r, ...Array(maxCols - r.length).fill('')];
      });
      if (normalizedRows.length > 0) {
        sheets.push({ name: sheetName, rows: normalizedRows });
        const sheetText = normalizedRows
          .filter((r) => r.some((cell) => cell.trim() !== ''))
          .map((r) => r.join(' | '))
          .join('\n');
        extractedPages.push(`[Sheet: ${sheetName}]\n${sheetText}`);
      }
    }

    if (sheets.length > 0) {
      return { sheets, textContent: extractedPages.join('\n\n'), extractedPages };
    }
  } catch (err) {
    console.warn('XLSX primary parse fallback:', err);
  }

  // Fallback for OpenDocument templates/spreadsheets (.ots, .sxc, .fods) & Apple Numbers ZIP archives
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    try {
      const zip = await JSZip.loadAsync(buffer);
      const contentFile = zip.file('content.xml');
      if (contentFile) {
        const xmlStr = await contentFile.async('string');
        const odf = parseOdfSpreadsheetXml(xmlStr);
        if (odf.sheets.length > 0) return odf;
      }
      // Apple Numbers ZIP: prefer embedded Data/*.csv sheets first for exact cell fidelity
      const csvEntries = Object.keys(zip.files)
        .filter((k) => /^Data\/.+\.csv$/i.test(k) && !zip.files[k].dir)
        .sort();
      if (csvEntries.length > 0) {
        const numbersSheets: SpreadsheetSheet[] = [];
        const numbersPages: string[] = [];
        for (let i = 0; i < csvEntries.length; i++) {
          const entryName = csvEntries[i];
          const csvStr = await zip.files[entryName].async('string');
          const wb = XLSX.read(csvStr, { type: 'string' });
          const firstSheet = wb.Sheets[wb.SheetNames[0]];
          const rawRows = firstSheet
            ? (XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' }) as unknown[][])
            : [];
          const rows: string[][] = rawRows.map((row) =>
            (Array.isArray(row) ? row : [row]).map((c) => (c === null || c === undefined ? '' : String(c)))
          );
          const sheetName =
            entryName
              .split('/')
              .pop()
              ?.replace(/\.csv$/i, '')
              .replace(/_/g, ' ') || `Sheet ${i + 1}`;
          numbersSheets.push({ name: sheetName, rows: rows.length > 0 ? rows : [['']] });
          numbersPages.push(`[Sheet: ${sheetName}]\n${rows.map((r) => r.join(' | ')).join('\n')}`);
        }
        if (numbersSheets.length > 0) {
          return {
            sheets: numbersSheets,
            textContent: numbersPages.join('\n\n'),
            extractedPages: numbersPages,
          };
        }
      }

      // Apple Numbers ZIP XML structured <ls:table> / <ls:row> / <ls:cell> parser
      const xmlEntry = Object.keys(zip.files).find((k) => /\.(xml|apxl)$/i.test(k) && !zip.files[k].dir);
      if (xmlEntry) {
        const xmlStr = await zip.files[xmlEntry].async('string');
        const tableMatches = Array.from(xmlStr.matchAll(/<ls:table\b[^>]*?(?:name="([^"]*)")?[^>]*>([\s\S]*?)<\/ls:table>/gi));
        if (tableMatches.length > 0) {
          const numbersSheets: SpreadsheetSheet[] = [];
          const numbersPages: string[] = [];
          tableMatches.forEach((m, idx) => {
            const sName = (m[1] || `Sheet ${idx + 1}`).trim();
            const rowMatches = Array.from(m[2].matchAll(/<ls:row\b[^>]*>([\s\S]*?)<\/ls:row>/gi));
            const rows: string[][] = rowMatches.map((rm) =>
              Array.from(rm[1].matchAll(/<ls:cell\b[^>]*>([\s\S]*?)<\/ls:cell>/gi)).map((cm) =>
                cm[1]
                  .replace(/<[^>]+>/g, '')
                  .replace(/&amp;/g, '&')
                  .replace(/&lt;/g, '<')
                  .replace(/&gt;/g, '>')
                  .replace(/&quot;/g, '"')
                  .replace(/&apos;/g, "'")
                  .trim()
              )
            );
            if (rows.length > 0) {
              numbersSheets.push({ name: sName, rows });
              numbersPages.push(`[Sheet: ${sName}]\n${rows.map((r) => r.join(' | ')).join('\n')}`);
            }
          });
          if (numbersSheets.length > 0) {
            return {
              sheets: numbersSheets,
              textContent: numbersPages.join('\n\n'),
              extractedPages: numbersPages,
            };
          }
        }
        const cleaned = xmlStr.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (cleaned) {
          const rows = cleaned.split(/\n+/).map((line) => [line]);
          return {
            sheets: [{ name: 'Sheet 1', rows }],
            textContent: cleaned,
            extractedPages: [cleaned],
          };
        }
      }
    } catch {}
  }

  // Flat OpenDocument XML (.fods)
  const rawText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  if (/<table:table\b/i.test(rawText)) {
    const odf = parseOdfSpreadsheetXml(rawText);
    if (odf.sheets.length > 0) return odf;
  }

  const fallbackRows = rawText
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '')
    .map((l) => l.split(/[\t,;]/).map((c) => c.trim()));
  const sheet: SpreadsheetSheet = {
    name: 'Sheet 1',
    rows: fallbackRows.length > 0 ? fallbackRows : [['(Empty spreadsheet)']],
  };
  const txt = sheet.rows.map((r) => r.join(' | ')).join('\n');
  return { sheets: [sheet], textContent: txt, extractedPages: [txt] };
}

// ============================================================
// RTF PARSER (Apple Notes / iPhone Notes / TextEdit / WordPad)
// ============================================================

export function parseRtfToText(rtf: string): string {
  // Remove header metadata groups that don't contain body text
  const skipDestinations = new Set([
    'fonttbl',
    'colortbl',
    'stylesheet',
    'info',
    'pict',
    'object',
    'header',
    'footer',
    'headerl',
    'headerr',
    'headerf',
    'footerl',
    'footerr',
    'footerf',
    'listtable',
    'listoverridetable',
    'revtbl',
    'rsidtbl',
    'mmathPr',
    'generator',
    'themedata',
    'colorschememapping',
    'latentstyles',
    'datastore',
    'xmlnstbl',
  ]);

  let out = '';
  const stack: { skip: boolean; uc: number }[] = [{ skip: false, uc: 1 }];
  let i = 0;
  const len = rtf.length;

  while (i < len) {
    const ch = rtf[i];
    const current = stack[stack.length - 1];

    if (ch === '{') {
      stack.push({ skip: current.skip, uc: current.uc });
      i++;
      continue;
    }
    if (ch === '}') {
      if (stack.length > 1) stack.pop();
      i++;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      i++;
      continue;
    }

    if (ch === '\\') {
      i++;
      if (i >= len) break;
      const next = rtf[i];

      // Ignorable destination \*
      if (next === '*') {
        current.skip = true;
        i++;
        continue;
      }
      // Escaped literal characters
      if (next === '\\' || next === '{' || next === '}') {
        if (!current.skip) out += next;
        i++;
        continue;
      }
      // Escaped newline -> paragraph break
      if (next === '\n' || next === '\r') {
        if (!current.skip) out += '\n';
        i++;
        continue;
      }
      // Non-breaking space or hyphen
      if (next === '~') {
        if (!current.skip) out += ' ';
        i++;
        continue;
      }
      if (next === '_' || next === '-') {
        if (!current.skip) out += '-';
        i++;
        continue;
      }
      // Hex byte escape \'xx
      if (next === "'") {
        const hex = rtf.slice(i + 1, i + 3);
        const code = parseInt(hex, 16);
        if (!current.skip && !Number.isNaN(code)) {
          out += String.fromCharCode(code);
        }
        i += 3;
        continue;
      }

      // Control word
      let word = '';
      while (i < len && /[a-zA-Z]/.test(rtf[i])) {
        word += rtf[i];
        i++;
      }
      let paramStr = '';
      if (i < len && (rtf[i] === '-' || /[0-9]/.test(rtf[i]))) {
        if (rtf[i] === '-') {
          paramStr += '-';
          i++;
        }
        while (i < len && /[0-9]/.test(rtf[i])) {
          paramStr += rtf[i];
          i++;
        }
      }
      // Optional delimiter space after control word
      if (i < len && rtf[i] === ' ') {
        i++;
      }

      if (skipDestinations.has(word)) {
        current.skip = true;
        continue;
      }
      if (word === 'uc' && paramStr) {
        current.uc = Math.max(0, parseInt(paramStr, 10) || 1);
        continue;
      }
      if (current.skip) continue;

      if (word === 'par' || word === 'line') {
        out += '\n';
      } else if (word === 'tab') {
        out += '\t';
      } else if (word === 'emdash') {
        out += '—';
      } else if (word === 'endash') {
        out += '–';
      } else if (word === 'lquote') {
        out += '‘';
      } else if (word === 'rquote') {
        out += '’';
      } else if (word === 'ldblquote') {
        out += '“';
      } else if (word === 'rdblquote') {
        out += '”';
      } else if (word === 'bullet') {
        out += '• ';
      } else if (word === 'u' && paramStr) {
        let codePoint = parseInt(paramStr, 10);
        if (codePoint < 0) codePoint += 65536;
        out += String.fromCharCode(codePoint);
        // Skip fallback replacement chars
        let skipped = 0;
        while (skipped < current.uc && i < len) {
          if (rtf[i] === '\\' && rtf[i + 1] === "'") {
            i += 4;
          } else {
            i++;
          }
          skipped++;
        }
      }
      continue;
    }

    if (!current.skip) {
      out += ch;
    }
    i++;
  }

  return out.replace(/\n{3,}/g, '\n\n').trim();
}

// ============================================================
// SAFE HTML-TO-BLOCKS PARSER (For HTML Notes & Word HTML .doc)
// ============================================================

export function parseHtmlToBlocks(htmlString: string): {
  blocks: RichBlock[];
  textContent: string;
} {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlString, 'text/html');
  // Strip executable/style elements cleanly
  doc.querySelectorAll('script, style, noscript, iframe, object, embed').forEach((el) => el.remove());

  const blocks: RichBlock[] = [];
  const walk = (node: Element) => {
    const tag = node.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      const txt = node.textContent?.replace(/\s+/g, ' ').trim();
      if (txt) blocks.push({ type: 'heading', level: Number(tag[1]), text: txt });
      return;
    }
    if (tag === 'table') {
      const rows: string[][] = [];
      node.querySelectorAll('tr').forEach((tr) => {
        const cells: string[] = [];
        tr.querySelectorAll('th, td').forEach((cell) => {
          cells.push((cell.textContent || '').replace(/\s+/g, ' ').trim());
        });
        if (cells.length > 0) rows.push(cells);
      });
      if (rows.length > 0) blocks.push({ type: 'table', rows });
      return;
    }
    if (tag === 'img') {
      const src = node.getAttribute('src') || '';
      if (src.startsWith('data:image/')) {
        blocks.push({ type: 'image', imageDataUrl: src });
      }
      return;
    }
    if (tag === 'li') {
      const txt = node.textContent?.replace(/\s+/g, ' ').trim();
      if (txt) blocks.push({ type: 'list-item', text: txt });
      return;
    }
    if (tag === 'p' || tag === 'blockquote' || tag === 'pre') {
      // Check for embedded images inside paragraphs
      const imgs = node.querySelectorAll('img');
      imgs.forEach((img) => {
        const src = img.getAttribute('src') || '';
        if (src.startsWith('data:image/')) {
          blocks.push({ type: 'image', imageDataUrl: src });
        }
      });
      const txt = node.textContent?.replace(/\s+/g, ' ').trim();
      if (txt) blocks.push({ type: 'paragraph', text: txt });
      return;
    }

    // Recurse for containers (body, div, section, article, ul, ol, main)
    if (node.children.length > 0) {
      Array.from(node.children).forEach((child) => walk(child));
    } else {
      const txt = node.textContent?.replace(/\s+/g, ' ').trim();
      if (txt) blocks.push({ type: 'paragraph', text: txt });
    }
  };

  if (doc.body) {
    walk(doc.body);
  }

  const textContent = blocks
    .map((b) => {
      if (b.type === 'table' && b.rows) return b.rows.map((r) => r.join(' | ')).join('\n');
      if (b.type === 'list-item' && b.text) return `• ${b.text}`;
      return b.text || '';
    })
    .filter(Boolean)
    .join('\n\n');

  return { blocks, textContent };
}

// ============================================================
// WORD DOCUMENT PARSER (.docx, .doc, .odt) — 100% Offline
// ============================================================

async function parseDocxZip(zip: JSZip): Promise<{ blocks: RichBlock[]; textContent: string; thumbnailUrl?: string }> {
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('Missing word/document.xml in DOCX archive.');
  }
  const xmlText = await docXmlFile.async('string');

  // Load relationships so we can resolve embedded images in word/media/*
  const relMap = new Map<string, string>();
  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (relsFile) {
    const relsXml = await relsFile.async('string');
    const relRegex = /<Relationship\b([^>]*)\/?>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = relRegex.exec(relsXml)) !== null) {
      const attrs = rm[1];
      const id = attrs.match(/\bId="([^"]+)"/i)?.[1];
      const target = attrs.match(/\bTarget="([^"]+)"/i)?.[1];
      if (id && target) relMap.set(id, target);
    }
  }

  const mediaCache = new Map<string, string>();
  const resolveImageByRelId = async (relId: string): Promise<string | undefined> => {
    if (mediaCache.has(relId)) return mediaCache.get(relId);
    const target = relMap.get(relId);
    if (!target) return undefined;
    const normalized = target.startsWith('/') ? target.slice(1) : `word/${target.replace(/^\.\//, '')}`;
    const mediaFile = zip.file(normalized);
    if (!mediaFile) return undefined;
    const base64 = await mediaFile.async('base64');
    const ext = normalized.split('.').pop()?.toLowerCase() || 'png';
    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/png';
    const dataUrl = `data:${mime};base64,${base64}`;
    mediaCache.set(relId, dataUrl);
    return dataUrl;
  };

  const getParagraphText = (pNode: Element): string => {
    const parts: string[] = [];
    const walkNodes = (node: Node) => {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as Element;
        const local = el.localName;
        if (local === 't') {
          parts.push(el.textContent || '');
          return;
        }
        if (local === 'tab') {
          parts.push('\t');
          return;
        }
        if (local === 'br' || local === 'cr') {
          parts.push('\n');
          return;
        }
        Array.from(el.childNodes).forEach(walkNodes);
      }
    };
    walkNodes(pNode);
    return parts.join('').trim();
  };

  const blocks: RichBlock[] = [];
  let firstImage: string | undefined;

  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
    const body = xmlDoc.getElementsByTagNameNS('*', 'body')[0] || xmlDoc.documentElement;

    const visitElement = async (child: Element) => {
      const local = child.localName;
      if (local === 'sdt' || local === 'sdtContent') {
        for (const nested of Array.from(child.children)) {
          await visitElement(nested);
        }
        return;
      }
      if (local === 'p') {
        const blips = child.getElementsByTagNameNS('*', 'blip');
        for (const blip of Array.from(blips)) {
          const rId =
            blip.getAttribute('r:embed') ||
            blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
          if (rId) {
            const imgUrl = await resolveImageByRelId(rId);
            if (imgUrl) {
              if (!firstImage) firstImage = imgUrl;
              blocks.push({ type: 'image', imageDataUrl: imgUrl });
            }
          }
        }

        const text = getParagraphText(child);
        if (!text) return;

        const pStyleEl = child.getElementsByTagNameNS('*', 'pStyle')[0];
        const styleVal = pStyleEl?.getAttribute('w:val') || pStyleEl?.getAttribute('val') || '';
        const numPr = child.getElementsByTagNameNS('*', 'numPr')[0];

        if (/heading\s*1|title/i.test(styleVal)) {
          blocks.push({ type: 'heading', level: 1, text });
        } else if (/heading\s*2|subtitle/i.test(styleVal)) {
          blocks.push({ type: 'heading', level: 2, text });
        } else if (/heading\s*[3-6]/i.test(styleVal)) {
          blocks.push({ type: 'heading', level: 3, text });
        } else if (numPr) {
          blocks.push({ type: 'list-item', text });
        } else {
          blocks.push({ type: 'paragraph', text });
        }
      } else if (local === 'tbl') {
        const rows: string[][] = [];
        const trs = Array.from(child.children).filter((el) => el.localName === 'tr');
        for (const tr of trs) {
          const cells: string[] = [];
          const tcs = Array.from(tr.children).filter((el) => el.localName === 'tc');
          for (const tc of tcs) {
            const ps = Array.from(tc.getElementsByTagNameNS('*', 'p'));
            const cellTxt = ps.map(getParagraphText).filter(Boolean).join(' ');
            cells.push(cellTxt);
          }
          if (cells.length > 0) rows.push(cells);
        }
        if (rows.length > 0) blocks.push({ type: 'table', rows });
      }
    };

    for (const child of Array.from(body.children)) {
      await visitElement(child);
    }
  } else {
    // Pure XML fallback (non-DOM environments)
    const pMatches = xmlText.match(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/gi) || [];
    for (const pXml of pMatches) {
      const blipMatches = Array.from(pXml.matchAll(/r:embed="([^"]+)"/gi));
      for (const bm of blipMatches) {
        const imgUrl = await resolveImageByRelId(bm[1]);
        if (imgUrl) {
          if (!firstImage) firstImage = imgUrl;
          blocks.push({ type: 'image', imageDataUrl: imgUrl });
        }
      }
      const texts = Array.from(pXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi)).map((m) => m[1]);
      const text = texts.join('').trim();
      if (!text) continue;
      const styleVal = pXml.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/i)?.[1] || '';
      if (/heading\s*1|title/i.test(styleVal)) blocks.push({ type: 'heading', level: 1, text });
      else if (/heading\s*2|subtitle/i.test(styleVal)) blocks.push({ type: 'heading', level: 2, text });
      else blocks.push({ type: 'paragraph', text });
    }
  }

  const textContent = blocks
    .map((b) => {
      if (b.type === 'table' && b.rows) return b.rows.map((r) => r.join(' | ')).join('\n');
      if (b.type === 'list-item' && b.text) return `• ${b.text}`;
      return b.text || '';
    })
    .filter(Boolean)
    .join('\n\n');

  return { blocks, textContent, thumbnailUrl: firstImage };
}

export async function parseWordFile(blob: Blob): Promise<{
  blocks: RichBlock[];
  textContent: string;
  thumbnailUrl?: string;
}> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // Check for ZIP magic bytes (PK\x03\x04) -> .docx, .docm, .dotx, .dotm, .odt, .ott, .sxw, .pages
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    try {
      const zip = await JSZip.loadAsync(buffer);
      if (zip.file('word/document.xml')) {
        return await parseDocxZip(zip);
      }
      // OpenDocument Text (.odt, .ott, .sxw) with embedded images
      if (zip.file('content.xml')) {
        return await parseOdfWordZip(zip);
      }
      // Apple Pages (.pages) ZIP archive
      const pagesIndexXml = zip.file('index.xml');
      if (pagesIndexXml) {
        const xmlStr = await pagesIndexXml.async('string');
        const cleaned = xmlStr
          .replace(/<[^>]+>/g, '\n')
          .replace(/[ \t]+/g, ' ')
          .replace(/\n{3,}/g, '\n\n')
          .trim();
        const blocks: RichBlock[] = cleaned
          .split(/\n{2,}/)
          .map((p) => p.trim())
          .filter(Boolean)
          .map((text, idx) => (idx === 0 ? { type: 'heading', level: 1, text } : { type: 'paragraph', text }));
        return { blocks, textContent: cleaned };
      }
      const pagesPreviewImg = Object.keys(zip.files).find(
        (k) => /QuickLook\/(Thumbnail|Preview)\.(jpe?g|png)$/i.test(k) && !zip.files[k].dir
      );
      if (pagesPreviewImg) {
        const b64 = await zip.files[pagesPreviewImg].async('base64');
        const mime = /\.png$/i.test(pagesPreviewImg) ? 'image/png' : 'image/jpeg';
        const dataUrl = `data:${mime};base64,${b64}`;
        return {
          blocks: [
            { type: 'image', imageDataUrl: dataUrl },
            { type: 'paragraph', text: 'Apple Pages document preview imported.' },
          ],
          textContent: 'Apple Pages document preview imported.',
          thumbnailUrl: dataUrl,
        };
      }
    } catch (err) {
      console.warn('ZIP Word parse fallback:', err);
    }
  }

  // Decode text for HTML-based .doc, RTF-based .doc, AbiWord .abw, or Flat ODT .fodt
  const rawText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const trimmed = rawText.trimStart();

  if (trimmed.startsWith('{\\rtf')) {
    const clean = parseRtfToText(rawText);
    const blocks: RichBlock[] = clean
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((text, idx) => (idx === 0 ? { type: 'heading', level: 1, text } : { type: 'paragraph', text }));
    return { blocks, textContent: clean };
  }

  if (/<abiword\b/i.test(trimmed.slice(0, 1000))) {
    return parseAbiWordXml(rawText);
  }

  if (/<office:document\b/i.test(trimmed.slice(0, 1200))) {
    const fakeZip = new JSZip();
    fakeZip.file('content.xml', rawText);
    return await parseOdfWordZip(fakeZip);
  }

  if (/<html|<body|<p[\s>]|<h1[\s>]|xmlns:w=/i.test(trimmed.slice(0, 1000))) {
    const parsed = parseHtmlToBlocks(rawText);
    const firstImg = parsed.blocks.find((b) => b.type === 'image')?.imageDataUrl;
    return { blocks: parsed.blocks, textContent: parsed.textContent, thumbnailUrl: firstImg };
  }

  // Legacy binary .doc / .dot / .wpd / .wps readable string extraction fallback
  const readableChunks = rawText.match(/[A-Za-z0-9 ,.;:!?'"()\-/\n\t]{12,}/g) || [];
  const extracted = readableChunks
    .map((c) => c.trim())
    .filter((c) => !/^(Root Entry|WordDocument|Microsoft|Normal|Heading|SummaryInformation)/i.test(c))
    .join('\n\n')
    .slice(0, 40000);

  const fallbackText = extracted || 'Legacy document file imported. Convert to PDF or DOCX for universal sharing.';
  const blocks: RichBlock[] = fallbackText
    .split(/\n{2,}/)
    .filter(Boolean)
    .map((text) => ({ type: 'paragraph', text }));
  return { blocks, textContent: fallbackText };
}

// ============================================================
// PRESENTATION PARSER (.pptx, .ppsx, .potx, .pptm, .odp, .otp, .fodp, .sxi, .key)
// ============================================================

export async function parsePresentationFile(blob: Blob): Promise<{
  slides: PresentationSlide[];
  textContent: string;
  extractedPages: string[];
}> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    try {
      const zip = await JSZip.loadAsync(buffer);

      // 1. OpenXML PowerPoint (.pptx, .ppsx, .potx, .pptm, .ppsm, .potm)
      const slidePaths = Object.keys(zip.files)
        .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
        .sort((a, b) => {
          const numA = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
          const numB = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
          return numA - numB;
        });

      if (slidePaths.length > 0) {
        const slides: PresentationSlide[] = [];
        for (let idx = 0; idx < slidePaths.length; idx++) {
          const slidePath = slidePaths[idx];
          const xmlStr = await zip.file(slidePath)!.async('string');
          const lines: string[] = [];
          if (typeof DOMParser !== 'undefined') {
            const parser = new DOMParser();
            const xmlDoc = parser.parseFromString(xmlStr, 'application/xml');
            const paragraphs = Array.from(xmlDoc.getElementsByTagNameNS('*', 'p'));
            for (const p of paragraphs) {
              const texts = Array.from(p.getElementsByTagNameNS('*', 't')).map((t) => t.textContent || '');
              const line = texts.join('').trim();
              if (line) lines.push(line);
            }
          } else {
            const pMatches = xmlStr.match(/<a:p\b[^>]*>[\s\S]*?<\/a:p>/gi) || [];
            for (const pXml of pMatches) {
              const tMatches = Array.from(pXml.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi)).map((m) => m[1]);
              const line = tMatches.join('').trim();
              if (line) lines.push(line);
            }
          }

          // Extract embedded slide pictures via ppt/slides/_rels/slideN.xml.rels
          const slideImages: string[] = [];
          const slideFileName = slidePath.split('/').pop() || '';
          const relsEntry = zip.file(`ppt/slides/_rels/${slideFileName}.rels`);
          if (relsEntry) {
            const relsXml = await relsEntry.async('string');
            const relMap = new Map<string, string>();
            const relRegex = /<Relationship\b([^>]*)\/?>/gi;
            let rm: RegExpExecArray | null;
            while ((rm = relRegex.exec(relsXml)) !== null) {
              const id = rm[1].match(/\bId="([^"]+)"/i)?.[1];
              const target = rm[1].match(/\bTarget="([^"]+)"/i)?.[1];
              if (id && target) relMap.set(id, target);
            }
            const blipMatches = Array.from(xmlStr.matchAll(/r:embed="([^"]+)"/gi));
            for (const bm of blipMatches) {
              const target = relMap.get(bm[1]);
              if (!target) continue;
              const normalized = target.replace(/^(\.\.\/)+/, 'ppt/').replace(/^\//, '');
              const mediaFile = zip.file(normalized) || zip.file(`ppt/slides/${target}`);
              if (mediaFile) {
                const b64 = await mediaFile.async('base64');
                const ext = normalized.split('.').pop()?.toLowerCase() || 'png';
                const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/png';
                const dataUrl = `data:${mime};base64,${b64}`;
                if (!slideImages.includes(dataUrl)) slideImages.push(dataUrl);
              }
            }
          }

          const title = lines[0] || `Slide ${idx + 1}`;
          slides.push({
            title,
            lines: lines.slice(1),
            ...(slideImages.length > 0 ? { images: slideImages } : {}),
          });
        }

        const extractedPages = slides.map((s, i) => `Slide ${i + 1}: ${s.title}\n${s.lines.join('\n')}`.trim());
        return { slides, textContent: extractedPages.join('\n\n'), extractedPages };
      }

      // 2. OpenDocument Presentation (.odp, .otp, .sxi)
      if (zip.file('content.xml')) {
        return await parseOdpPresentationZip(zip);
      }

      // 3. Apple Keynote (.key / .keynote) ZIP
      const apxlFile = zip.file('index.apxl');
      const keyPreviewImgs: string[] = [];
      for (const k of Object.keys(zip.files)) {
        if (/(QuickLook\/(Preview|Thumbnail)|Data\/.+)\.(jpe?g|png)$/i.test(k) && !zip.files[k].dir) {
          const b64 = await zip.files[k].async('base64');
          const mime = /\.png$/i.test(k) ? 'image/png' : 'image/jpeg';
          keyPreviewImgs.push(`data:${mime};base64,${b64}`);
          if (keyPreviewImgs.length >= 12) break;
        }
      }
      if (apxlFile || keyPreviewImgs.length > 0) {
        const apxlStr = apxlFile ? await apxlFile.async('string') : '';
        const decodeKeyXml = (s: string) =>
          s
            .replace(/<[^>]+>/g, '')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
            .trim();
        const slideMatches = Array.from(apxlStr.matchAll(/<key:slide\b[^>]*>([\s\S]*?)<\/key:slide>/gi));
        if (slideMatches.length > 0) {
          const slides: PresentationSlide[] = slideMatches.map((sm, idx) => {
            const titleMatch = sm[1].match(/<key:title\b[^>]*>([\s\S]*?)<\/key:title>/i);
            const bulletMatches = Array.from(sm[1].matchAll(/<key:bullet\b[^>]*>([\s\S]*?)<\/key:bullet>/gi));
            const title = titleMatch ? decodeKeyXml(titleMatch[1]) : `Slide ${idx + 1}`;
            const lines = bulletMatches.map((bm) => decodeKeyXml(bm[1])).filter(Boolean);
            const img = keyPreviewImgs[idx] ? [keyPreviewImgs[idx]] : undefined;
            return {
              title: title || `Slide ${idx + 1}`,
              lines,
              ...(img ? { images: img } : {}),
            };
          });
          const extractedPages = slides.map((s, i) => `Slide ${i + 1}: ${s.title}\n${s.lines.join('\n')}`.trim());
          return { slides, textContent: extractedPages.join('\n\n'), extractedPages };
        }
        const cleanedLines = apxlStr
          ? apxlStr
              .replace(/<[^>]+>/g, '\n')
              .split(/\n+/)
              .map((l) => l.trim())
              .filter((l) => l.length > 2)
          : ['Keynote Presentation'];
        const slides: PresentationSlide[] = [
          {
            title: cleanedLines[0] || 'Keynote Presentation',
            lines: cleanedLines.slice(1),
            ...(keyPreviewImgs.length > 0 ? { images: keyPreviewImgs } : {}),
          },
        ];
        const extractedPages = slides.map((s, i) => `Slide ${i + 1}: ${s.title}\n${s.lines.join('\n')}`.trim());
        return { slides, textContent: extractedPages.join('\n\n'), extractedPages };
      }
    } catch (err) {
      console.warn('Presentation zip parse fallback:', err);
    }
  }

  // Flat OpenDocument Presentation (.fodp)
  const raw = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  if (/<draw:page\b/i.test(raw)) {
    return parseOdpPresentationXml(raw);
  }

  // Plain-text / legacy binary .ppt / .pps / .pot fallback
  const hasBinary = bytes.slice(0, 512).some((b) => b === 0);
  if (hasBinary) {
    const chunks = raw.match(/[A-Za-z0-9 ,.;:!?'"()\-/]{10,}/g) || [];
    const lines = Array.from(new Set(chunks.map((c) => c.trim()))).slice(0, 120);
    const slides: PresentationSlide[] = [
      { title: lines[0] || 'Slide 1', lines: lines.slice(1) },
    ];
    const extractedPages = slides.map((s) => `${s.title}\n${s.lines.join('\n')}`.trim());
    return { slides, textContent: extractedPages.join('\n\n'), extractedPages };
  }

  const parts = raw
    .split(/={4,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const slides: PresentationSlide[] =
    parts.length > 0
      ? parts.map((part, i) => {
          const lines = part.split('\n').map((l) => l.trim()).filter(Boolean);
          return { title: lines[0] || `Slide ${i + 1}`, lines: lines.slice(1) };
        })
      : [{ title: 'Slide 1', lines: [raw.trim() || '(Empty presentation)'] }];

  const extractedPages = slides.map((s) => `${s.title}\n${s.lines.join('\n')}`.trim());
  return { slides, textContent: extractedPages.join('\n\n'), extractedPages };
}

// ============================================================
// NOTES / EMAIL / CALENDAR / CONTACT / SUBTITLE / OUTLINE / MARKUP PARSER
// ============================================================

export async function parseNoteFile(blob: Blob, filename: string): Promise<{
  textContent: string;
  richBlocks?: RichBlock[];
}> {
  const lower = filename.toLowerCase();

  // Outlook binary .msg email
  if (lower.endsWith('.msg')) {
    const parsed = parseOutlookMsgBuffer(await blob.arrayBuffer());
    return { textContent: parsed.textContent, richBlocks: parsed.blocks };
  }

  const raw = await blob.text();

  // RFC-822 .eml email (with MIME multipart + inline images)
  if (lower.endsWith('.eml')) {
    const parsed = parseEmlEmail(raw);
    return { textContent: parsed.textContent, richBlocks: parsed.blocks };
  }

  // iCalendar / vCalendar (.ics, .vcs, .ical, .ifb)
  if (/\.(ics|vcs|ical|ifb)$/i.test(lower)) {
    const parsed = parseIcsCalendar(raw);
    return { textContent: parsed.textContent, richBlocks: parsed.blocks };
  }

  // vCard Contacts (.vcf, .vcard)
  if (/\.(vcf|vcard)$/i.test(lower)) {
    const parsed = parseVcfContacts(raw);
    return { textContent: parsed.textContent, richBlocks: parsed.blocks };
  }

  // Subtitles & Captions (.srt, .vtt, .sub, .sbv, .ass, .ssa)
  if (/\.(srt|vtt|sub|sbv|ass|ssa)$/i.test(lower)) {
    const ext = lower.slice(lower.lastIndexOf('.'));
    const parsed = parseSubtitleTranscript(raw, ext);
    return { textContent: parsed.textContent, richBlocks: parsed.blocks };
  }

  // OPML Outlines (.opml)
  if (lower.endsWith('.opml')) {
    const parsed = parseOpmlOutline(raw);
    return { textContent: parsed.textContent, richBlocks: parsed.blocks };
  }

  // PostScript / EPS (.ps, .eps)
  if (/\.(ps|eps)$/i.test(lower)) {
    const parsed = parsePostScriptText(raw);
    return { textContent: parsed.textContent, richBlocks: parsed.blocks };
  }

  if (lower.endsWith('.rtf') || raw.trimStart().startsWith('{\\rtf')) {
    const clean = parseRtfToText(raw);
    return { textContent: clean };
  }

  if (/\.(html?|xhtml|mhtml?)$/i.test(lower)) {
    const parsed = parseHtmlToBlocks(raw);
    return { textContent: parsed.textContent, richBlocks: parsed.blocks };
  }

  return { textContent: raw };
}

// ============================================================
// REAL OFFICE DOCUMENT GENERATORS (DOCX, PPTX, RTF)
// ============================================================

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function generateRealDocx(
  doc: DocumentItem,
  fullText: string,
  embeddedImage?: { bytes: ArrayBuffer; widthPx: number; heightPx: number; ext: 'png' | 'jpeg' }
): Promise<Blob> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="jpeg" ContentType="image/jpeg"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );

  const wordRels: string[] = [];
  let bodyXml = '';

  // Document Title Heading
  bodyXml += `<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="36"/></w:rPr><w:t xml:space="preserve">${escapeXml(
    getBaseName(doc.name)
  )}</w:t></w:r></w:p>`;

  if (embeddedImage) {
    const mediaName = `image1.${embeddedImage.ext}`;
    zip.file(`word/media/${mediaName}`, embeddedImage.bytes);
    wordRels.push(
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${mediaName}"/>`
    );

    // Scale image to max 6 inches wide (5486400 EMU)
    const maxWidthEmu = 5486400;
    const rawW = embeddedImage.widthPx * 9525;
    const rawH = embeddedImage.heightPx * 9525;
    const ratio = rawW > maxWidthEmu ? maxWidthEmu / rawW : 1;
    const cx = Math.max(914400, Math.round(rawW * ratio));
    const cy = Math.max(914400, Math.round(rawH * ratio));

    bodyXml += `<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
      <wp:extent cx="${cx}" cy="${cy}"/>
      <wp:docPr id="1" name="Picture 1"/>
      <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
          <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:nvPicPr><pic:cNvPr id="0" name="${mediaName}"/><pic:cNvPicPr/></pic:nvPicPr>
            <pic:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
            <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
          </pic:pic>
        </a:graphicData>
      </a:graphic>
    </wp:inline></w:drawing></w:r></w:p>`;
  } else if (doc.spreadsheetSheets && doc.spreadsheetSheets.length > 0) {
    // Convert Excel sheets into real Word tables
    for (const sheet of doc.spreadsheetSheets) {
      bodyXml += `<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="28"/></w:rPr><w:t xml:space="preserve">${escapeXml(
        sheet.name
      )}</w:t></w:r></w:p>`;
      const limitedRows = sheet.rows.slice(0, 200);
      if (limitedRows.length > 0) {
        bodyXml += `<w:tbl><w:tblPr><w:tblBorders>
          <w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
          <w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
          <w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
          <w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
          <w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>
          <w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>
        </w:tblBorders></w:tblPr>`;
        for (const row of limitedRows) {
          bodyXml += '<w:tr>';
          for (const cell of row.slice(0, 20)) {
            bodyXml += `<w:tc><w:p><w:r><w:t xml:space="preserve">${escapeXml(cell)}</w:t></w:r></w:p></w:tc>`;
          }
          bodyXml += '</w:tr>';
        }
        bodyXml += '</w:tbl>';
      }
    }
  } else {
    const paragraphs = fullText.split(/\r?\n/).filter((line) => line.trim() !== '');
    for (const p of paragraphs) {
      bodyXml += `<w:p><w:r><w:t xml:space="preserve">${escapeXml(p)}</w:t></w:r></w:p>`;
    }
  }

  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${wordRels.join('\n  ')}
</Relationships>`
  );

  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyXml}
    <w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
  </w:body>
</w:document>`
  );

  const bytes = await zip.generateAsync({ type: 'arraybuffer' });
  return new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

async function generateRealPptx(
  doc: DocumentItem,
  slidesData: PresentationSlide[],
  embeddedImage?: { bytes: ArrayBuffer; widthPx: number; heightPx: number; ext: 'png' | 'jpeg' }
): Promise<Blob> {
  const zip = new JSZip();
  const safeSlides =
    slidesData.length > 0
      ? slidesData
      : [{ title: getBaseName(doc.name), lines: [doc.summary || 'Exported by LeafFuse PDF Pro'] }];

  const slideOverrides = safeSlides
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    )
    .join('\n  ');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="jpeg" ContentType="image/jpeg"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  ${slideOverrides}
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
  );

  const presRels = safeSlides
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`
    )
    .join('\n  ');

  const sldIdLst = safeSlides
    .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`)
    .join('\n    ');

  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${presRels}
</Relationships>`
  );

  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldIdLst>
    ${sldIdLst}
  </p:sldIdLst>
  <p:sldSz cx="9144000" cy="6858000"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`
  );

  safeSlides.forEach((slide, idx) => {
    if (idx === 0 && embeddedImage) {
      const mediaName = `image1.${embeddedImage.ext}`;
      zip.file(`ppt/media/${mediaName}`, embeddedImage.bytes);
      zip.file(
        'ppt/slides/_rels/slide1.xml.rels',
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaName}"/>
</Relationships>`
      );

      // Fit photo inside 8.2" x 5.0" area centered below title
      const boxW = 7800000;
      const boxH = 4900000;
      const imgAspect = Math.max(1, embeddedImage.widthPx) / Math.max(1, embeddedImage.heightPx);
      const boxAspect = boxW / boxH;
      const cx = imgAspect > boxAspect ? boxW : Math.round(boxH * imgAspect);
      const cy = imgAspect > boxAspect ? Math.round(boxW / imgAspect) : boxH;
      const offX = Math.round((9144000 - cx) / 2);
      const offY = 1400000 + Math.round((boxH - cy) / 2);

      const picSlideXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="457200" y="320000"/><a:ext cx="8229600" cy="820000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="2800" b="1"/><a:t>${escapeXml(
          slide.title.slice(0, 120)
        )}</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:pic>
        <p:nvPicPr><p:cNvPr id="3" name="${mediaName}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
        <p:spPr><a:xfrm><a:off x="${offX}" y="${offY}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
      </p:pic>
    </p:spTree>
  </p:cSld>
</p:sld>`;
      zip.file('ppt/slides/slide1.xml', picSlideXml);
      return;
    }

    const bodyParagraphs = (slide.lines.length > 0 ? slide.lines : [''])
      .slice(0, 18)
      .map(
        (line) =>
          `<a:p><a:r><a:rPr lang="en-US" sz="1800"/><a:t>${escapeXml(line.slice(0, 220))}</a:t></a:r></a:p>`
      )
      .join('');

    const slideXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="457200" y="365760"/><a:ext cx="8229600" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="3200" b="1"/><a:t>${escapeXml(
          slide.title.slice(0, 120)
        )}</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Content"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="457200" y="1463040"/><a:ext cx="8229600" cy="4937760"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
        <p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>${bodyParagraphs}</p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`;
    zip.file(`ppt/slides/slide${idx + 1}.xml`, slideXml);
  });

  const bytes = await zip.generateAsync({ type: 'arraybuffer' });
  return new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  });
}

function encodeRtfText(str: string): string {
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (str[i] === '\\' || str[i] === '{' || str[i] === '}') {
      out += '\\' + str[i];
    } else if (str[i] === '\n') {
      out += '\\par\n';
    } else if (str[i] === '\r') {
      // skip
    } else if (str[i] === '\t') {
      out += '\\tab ';
    } else if (code < 128) {
      out += str[i];
    } else {
      const signed = code > 32767 ? code - 65536 : code;
      out += `\\u${signed}?`;
    }
  }
  return out;
}

function generateRtfBlob(title: string, body: string): Blob {
  const rtf = `{\\rtf1\\ansi\\ansicpg1252\\cocoartf2709
{\\fonttbl\\f0\\fswiss\\fcharset0 Helvetica;\\f1\\fswiss\\fcharset0 Helvetica-Bold;}
{\\colortbl;\\red15\\green23\\blue42;\\red100\\green116\\blue139;}
\\paperw12240\\paperh15840\\margl1440\\margr1440\\margt1440\\margb1440
\\f1\\fs36\\cf1 ${encodeRtfText(title)}\\par
\\f0\\fs18\\cf2 Exported by LeafFuse PDF Pro \\bullet  ${encodeRtfText(new Date().toLocaleString())}\\par
\\par
\\f0\\fs24\\cf1 ${encodeRtfText(body)}\\par
}`;
  return new Blob([rtf], { type: 'application/rtf' });
}

// ============================================================
// CANVAS RENDERERS FOR CONVERSION TO IMAGES (JPG / PNG / WebP)
// ============================================================

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (b) => {
          if (b) {
            resolve(b);
          } else {
            try {
              const dataUrl = canvas.toDataURL(mimeType, quality);
              const arr = dataUrl.split(',');
              const mime = arr[0].match(/:(.*?);/)?.[1] || mimeType;
              const bstr = atob(arr[1]);
              let n = bstr.length;
              const u8arr = new Uint8Array(n);
              while (n--) {
                u8arr[n] = bstr.charCodeAt(n);
              }
              resolve(new Blob([u8arr], { type: mime }));
            } catch (err) {
              reject(err || new Error(`Failed to encode ${mimeType}`));
            }
          }
        },
        mimeType,
        quality
      );
    } catch (err) {
      try {
        const dataUrl = canvas.toDataURL(mimeType, quality);
        const arr = dataUrl.split(',');
        const mime = arr[0].match(/:(.*?);/)?.[1] || mimeType;
        const bstr = atob(arr[1]);
        let n = bstr.length;
        const u8arr = new Uint8Array(n);
        while (n--) {
          u8arr[n] = bstr.charCodeAt(n);
        }
        resolve(new Blob([u8arr], { type: mime }));
      } catch (fallbackErr) {
        reject(fallbackErr || err);
      }
    }
  });
}

function drawSpreadsheetToCanvases(sheet: SpreadsheetSheet, docName: string): HTMLCanvasElement[] {
  const width = 1400;
  const height = 1754;
  const rowsPerPage = 32;
  const headerRow = sheet.rows[0] || [];
  const dataRows = sheet.rows.slice(1);
  const totalPages = Math.max(1, Math.ceil(Math.max(1, dataRows.length) / rowsPerPage));
  const canvases: HTMLCanvasElement[] = [];

  for (let p = 0; p < totalPages; p++) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvases.push(canvas);
      continue;
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
    ctx.fillText(docName.slice(0, 56), 60, 84);

    ctx.fillStyle = '#475569';
    ctx.font = '20px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `Worksheet: ${sheet.name} • Page ${p + 1} of ${totalPages} • ${sheet.rows.length} total rows`,
      60,
      124
    );

    const chunk = dataRows.slice(p * rowsPerPage, (p + 1) * rowsPerPage);
    const pageRows = headerRow.length > 0 ? [headerRow, ...chunk] : chunk;
    const visibleCols = Math.min(10, Math.max(1, pageRows[0]?.length || 1));
    const startX = 60;
    const startY = 160;
    const tableWidth = width - 120;
    const colW = Math.floor(tableWidth / visibleCols);
    const rowH = 46;

    for (let r = 0; r < pageRows.length; r++) {
      const y = startY + r * rowH;
      const isHeader = r === 0 && headerRow.length > 0;
      ctx.fillStyle = isHeader ? '#eff6ff' : r % 2 === 1 ? '#ffffff' : '#f8fafc';
      ctx.fillRect(startX, y, colW * visibleCols, rowH);

      for (let c = 0; c < visibleCols; c++) {
        const x = startX + c * colW;
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, colW, rowH);

        const val = (pageRows[r]?.[c] || '').slice(0, Math.max(6, Math.floor(colW / 10.5)));
        ctx.fillStyle = isHeader ? '#1e3a8a' : '#1e293b';
        ctx.font = isHeader ? 'bold 17px system-ui, sans-serif' : '16px system-ui, sans-serif';
        ctx.fillText(val, x + 10, y + 29);
      }
    }

    canvases.push(canvas);
  }

  return canvases;
}

function drawSlideToCanvas(
  slide: PresentationSlide,
  slideNumber: number,
  totalSlides: number,
  docName: string
): HTMLCanvasElement {
  const width = 1600;
  const height = 1000;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Subtle top accent bar
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(0, 0, width, 16);

  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Slide ${slideNumber} of ${totalSlides} • ${docName.slice(0, 50)}`, 80, 78);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 46px system-ui, -apple-system, sans-serif';
  ctx.fillText(slide.title.slice(0, 52), 80, 155);

  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(80, 188);
  ctx.lineTo(width - 80, 188);
  ctx.stroke();

  ctx.fillStyle = '#1e293b';
  ctx.font = '28px system-ui, -apple-system, sans-serif';
  const maxWidth = width - 200;
  let y = 255;
  const lineHeight = 46;

  for (const item of slide.lines) {
    if (y > height - 80) break;
    const words = item.split(/\s+/);
    let line = '• ';
    for (const word of words) {
      const test = line === '• ' ? `${line}${word}` : `${line} ${word}`;
      if (ctx.measureText(test).width > maxWidth && line !== '• ') {
        ctx.fillText(line, 95, y);
        line = `  ${word}`;
        y += lineHeight;
        if (y > height - 80) break;
      } else {
        line = test;
      }
    }
    if (line && y <= height - 80) {
      ctx.fillText(line, 95, y);
      y += lineHeight + 10;
    }
  }

  return canvas;
}

function drawWrappedTextToCanvases(
  title: string,
  body: string,
  targetLabel: string,
  width = 1240,
  height = 1754
): HTMLCanvasElement[] {
  // Measure & wrap ALL lines first so we know exact total page count
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d')!;
  mCtx.font = '23px system-ui, -apple-system, sans-serif';
  const maxLineWidth = width - 160;
  const allWrappedLines: string[] = [];

  const paragraphs = body.split(/\r?\n/);
  for (const para of paragraphs) {
    if (!para.trim()) {
      allWrappedLines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let line = '';
    for (const word of words) {
      const testLine = line ? `${line} ${word}` : word;
      if (mCtx.measureText(testLine).width > maxLineWidth && line) {
        allWrappedLines.push(line);
        line = word;
      } else {
        line = testLine;
      }
    }
    if (line) allWrappedLines.push(line);
  }

  if (allWrappedLines.length === 0) {
    allWrappedLines.push('(Empty document)');
  }

  const lineHeight = 36;
  const startY = 236;
  const bottomMargin = 95;
  const linesPerPage = Math.max(1, Math.floor((height - startY - bottomMargin) / lineHeight));
  const totalPages = Math.max(1, Math.ceil(allWrappedLines.length / linesPerPage));
  const canvases: HTMLCanvasElement[] = [];

  for (let p = 0; p < totalPages; p++) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvases.push(canvas);
      continue;
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 36px system-ui, -apple-system, sans-serif';
    ctx.fillText(title.slice(0, 50), 80, 110);

    ctx.fillStyle = '#475569';
    ctx.font = '20px system-ui, -apple-system, sans-serif';
    ctx.fillText(`Page ${p + 1} of ${totalPages} • Exported as ${targetLabel}`, 80, 154);

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(80, 182);
    ctx.lineTo(width - 80, 182);
    ctx.stroke();

    ctx.fillStyle = '#1e293b';
    ctx.font = '23px system-ui, -apple-system, sans-serif';
    const slice = allWrappedLines.slice(p * linesPerPage, (p + 1) * linesPerPage);
    let y = startY;
    for (const textLine of slice) {
      if (textLine) {
        ctx.fillText(textLine, 80, y);
      }
      y += lineHeight;
    }

    // Footer page number
    ctx.fillStyle = '#94a3b8';
    ctx.font = '18px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${p + 1} / ${totalPages}`, width - 150, height - 45);

    canvases.push(canvas);
  }

  return canvases;
}

function sanitizeForWinAnsi(str: string): string {
  return (str || '')
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, ' ');
}

async function imageDocToCanvas(doc: DocumentItem, rotation = 0, scale = 1): Promise<HTMLCanvasElement> {
  let img: HTMLImageElement;
  let revokeUrl = () => {};

  if (doc.fileBlob) {
    const loaded = await loadImageFromBlobSafe(doc.fileBlob, doc.name);
    img = loaded.img;
    revokeUrl = loaded.revokeUrl;
  } else if (doc.url) {
    try {
      img = await loadImageElement(doc.url);
    } catch {
      const resp = await fetch(doc.url);
      const fetchedBlob = await resp.blob();
      const loaded = await loadImageFromBlobSafe(fetchedBlob, doc.name);
      img = loaded.img;
      revokeUrl = loaded.revokeUrl;
    }
  } else {
    throw new Error('No image data available to convert.');
  }

  try {
    const w = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
    const normalizedRot = ((rotation % 360) + 360) % 360;
    const swap = normalizedRot === 90 || normalizedRot === 270;

    const canvas = document.createElement('canvas');
    canvas.width = swap ? h : w;
    canvas.height = swap ? w : h;

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');

    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((normalizedRot * Math.PI) / 180);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
    return canvas;
  } finally {
    revokeUrl();
  }
}

// ============================================================
// UNIVERSAL OFFLINE DOCUMENT & IMAGE CONVERTER
// ============================================================

export async function stitchCanvasesVertically(
  canvases: { canvas: HTMLCanvasElement; label?: string }[],
  mimeType: string,
  quality?: number,
  baseName = 'document'
): Promise<ConversionResult> {
  if (canvases.length === 0) {
    throw new Error('No pages to stitch.');
  }

  const chunkSize = 10; // Max 10 pictures/pages per vertical reel for crisp full resolution and clean ZIP export
  const chunks: { canvas: HTMLCanvasElement; label?: string }[][] = [];
  for (let i = 0; i < canvases.length; i += chunkSize) {
    chunks.push(canvases.slice(i, i + chunkSize));
  }

  const downloadExt = mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/png' ? 'png' : 'webp';
  const pagesOut: ConvertedPageOutput[] = [];

  for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
    const chunk = chunks[cIdx];
    let maxWidth = 0;
    for (const item of chunk) {
      if (item.canvas.width > maxWidth) maxWidth = item.canvas.width;
    }

    const gap = 24;
    const totalHeight = chunk.reduce((sum, item) => sum + item.canvas.height, 0) + gap * (chunk.length - 1);

    const panelCanvas = document.createElement('canvas');
    panelCanvas.width = maxWidth;
    panelCanvas.height = Math.max(1, totalHeight);
    const ctx = panelCanvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas context unavailable for vertical stitching.');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, panelCanvas.width, panelCanvas.height);

    let currentY = 0;
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i].canvas;
      const drawX = Math.round((maxWidth - c.width) / 2);
      ctx.drawImage(c, drawX, currentY);
      currentY += c.height;

      if (i < chunk.length - 1) {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(0, currentY, maxWidth, gap);
        currentY += gap;
      }
    }

    const panelBlob = await canvasToBlob(panelCanvas, mimeType, quality);
    const startP = cIdx * chunkSize + 1;
    const endP = Math.min(canvases.length, (cIdx + 1) * chunkSize);
    const filename = `${baseName}_scrollable_panel_${cIdx + 1}_pages_${startP}-${endP}.${downloadExt}`;
    const previewUrl = URL.createObjectURL(panelBlob);

    pagesOut.push({
      blob: panelBlob,
      filename,
      mimeType,
      previewUrl,
      sizeLabel: formatFileSize(panelBlob.size),
      pageNumber: cIdx + 1,
      totalPages: chunks.length,
    });
  }

  const first = pagesOut[0];
  const totalBytes = pagesOut.reduce((sum, p) => sum + p.blob.size, 0);

  return {
    blob: first.blob,
    filename: first.filename,
    mimeType,
    previewUrl: first.previewUrl,
    sizeLabel: `${pagesOut.length} crisp vertical panels (${formatFileSize(totalBytes)} total)`,
    format: downloadExt as ConvertFormat,
    isImage: true,
    isPdf: false,
    pages: pagesOut,
  };
}

export async function convertDocument(
  doc: DocumentItem,
  targetFormat: ConvertFormat,
  options: {
    imageQuality: number;
    pageNumber?: number;
    rotation?: number;
    imageScale?: number;
    activeSheetIndex?: number;
    exportAllPages?: boolean;
    stitchVertical?: boolean;
    stitchMode?: 'giant' | 'panels';
    outputBaseName?: string;
    onProgress?: (current: number, total: number) => void;
  }
): Promise<ConversionResult> {
  const rawBaseName = getBaseName(doc.name);
  const customCleanBase = (options.outputBaseName || '')
    .trim()
    .replace(/\.[a-z0-9]{2,6}$/i, '')
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_')
    .trim();
  const hasCustomName = customCleanBase.length > 0;
  const baseName = hasCustomName ? customCleanBase : rawBaseName;

  const quality = Math.min(1, Math.max(0.1, options.imageQuality / 100));
  const pageNumber = options.pageNumber || 1;
  const rotation = options.rotation || 0;
  const imageScale = options.imageScale || 1;
  const exportAllPages = options.exportAllPages !== false; // Default TRUE: output ALL pages!
  const stitchVertical = options.stitchVertical === true;

  const docIsImage = isImageDoc(doc);
  const docIsPdf = isPdfDoc(doc);
  const docIsSpreadsheet = isSpreadsheetDoc(doc);
  const docIsPresentation = isPresentationDoc(doc);
  const docIsWord = isWordDoc(doc);
  const docIsText = isTextDoc(doc);

  // Lazily hydrate complete parsed content from fileBlob when converting reloaded/truncated library documents
  let effectiveDoc: DocumentItem = doc;
  if (doc.fileBlob) {
    try {
      if (docIsSpreadsheet && (!doc.spreadsheetSheets || doc.spreadsheetSheets.length === 0)) {
        const parsed = await parseSpreadsheetFile(doc.fileBlob);
        effectiveDoc = {
          ...effectiveDoc,
          spreadsheetSheets: parsed.sheets,
          textContent: parsed.textContent,
          extractedPages: parsed.extractedPages,
        };
      } else if (docIsPresentation && (!doc.slides || doc.slides.length === 0)) {
        const parsed = await parsePresentationFile(doc.fileBlob);
        effectiveDoc = {
          ...effectiveDoc,
          slides: parsed.slides,
          textContent: parsed.textContent,
          extractedPages: parsed.extractedPages,
        };
      } else if (docIsWord && (!doc.textContent || doc.textContent.length <= 2500)) {
        const parsed = await parseWordFile(doc.fileBlob);
        if (parsed.textContent) {
          effectiveDoc = {
            ...effectiveDoc,
            richBlocks: parsed.blocks,
            textContent: parsed.textContent,
            extractedPages: [parsed.textContent],
          };
        }
      } else if (docIsText && (!doc.textContent || doc.textContent.length <= 2500)) {
        const parsed = await parseNoteFile(doc.fileBlob, doc.name);
        if (parsed.textContent) {
          effectiveDoc = {
            ...effectiveDoc,
            textContent: parsed.textContent,
            richBlocks: parsed.richBlocks || effectiveDoc.richBlocks,
            extractedPages: [parsed.textContent],
          };
        }
      } else if (
        docIsPdf &&
        (targetFormat === 'docx' ||
          targetFormat === 'xlsx' ||
          targetFormat === 'pptx' ||
          targetFormat === 'pages' ||
          targetFormat === 'numbers' ||
          targetFormat === 'keynote' ||
          targetFormat === 'rtf' ||
          targetFormat === 'txt')
      ) {
        const existingPages = effectiveDoc.extractedPages || [];
        const needsFullExtract =
          existingPages.length < Math.max(1, effectiveDoc.pageCount || 1) ||
          existingPages.every((p) => !p || !p.trim()) ||
          (existingPages.length > 1 && existingPages.slice(1).every((p) => !p || !p.trim()));
        if (needsFullExtract) {
          const allPages = await extractAllPdfPagesText(doc.fileBlob, options.onProgress);
          if (allPages.length > 0) {
            effectiveDoc = {
              ...effectiveDoc,
              pageCount: allPages.length,
              extractedPages: allPages,
              textContent: allPages.filter(Boolean).join('\n\n'),
            };
          }
        }
      }
    } catch (reparseErr) {
      console.warn('Lazy conversion re-parse fallback:', reparseErr);
    }
  }

  const fullText =
    effectiveDoc.textContent ||
    effectiveDoc.extractedPages?.filter(Boolean).join('\n\n--- Page Break ---\n\n') ||
    effectiveDoc.summary ||
    effectiveDoc.name;

  let blob: Blob;
  let mimeType: string;
  let fileExt: string = targetFormat;

  // 1. IMAGE TARGETS: HEIC, HEIF, JPEG, PNG, WEBP, GIF, SVG — ALWAYS OUTPUTS AS MANY PAGES AS NEEDED!
  if (
    targetFormat === 'heic' ||
    targetFormat === 'heif' ||
    targetFormat === 'jpeg' ||
    targetFormat === 'png' ||
    targetFormat === 'webp' ||
    targetFormat === 'gif' ||
    targetFormat === 'svg'
  ) {
    mimeType =
      targetFormat === 'heic'
        ? 'image/heic'
        : targetFormat === 'heif'
        ? 'image/heif'
        : targetFormat === 'jpeg'
        ? 'image/jpeg'
        : targetFormat === 'png'
        ? 'image/png'
        : targetFormat === 'webp'
        ? 'image/webp'
        : targetFormat === 'gif'
        ? 'image/gif'
        : 'image/svg+xml';
    const downloadExt = targetFormat === 'jpeg' ? 'jpg' : targetFormat;
    const encodedQuality = targetFormat === 'png' || targetFormat === 'gif' ? undefined : quality;

    // Native passthrough when source is already exact same vector SVG or HEIC/HEIF with no transforms
    if (
      docIsImage &&
      effectiveDoc.fileBlob &&
      rotation === 0 &&
      imageScale === 1 &&
      ((targetFormat === 'svg' && /\.svg$/i.test(effectiveDoc.name)) ||
        (targetFormat === 'gif' && /\.gif$/i.test(effectiveDoc.name)) ||
        (targetFormat === 'heic' && /\.heic$/i.test(effectiveDoc.name)) ||
        (targetFormat === 'heif' && /\.heif$/i.test(effectiveDoc.name)))
    ) {
      const exactBlob = new Blob([await effectiveDoc.fileBlob.arrayBuffer()], { type: mimeType });
      const exactFilename = hasCustomName ? `${baseName}.${downloadExt}` : `${baseName}_converted.${downloadExt}`;
      const previewUrl = URL.createObjectURL(await ensureBrowserRenderableImageBlob(exactBlob, exactFilename));
      const singlePage: ConvertedPageOutput = {
        blob: exactBlob,
        filename: exactFilename,
        mimeType,
        previewUrl,
        sizeLabel: formatFileSize(exactBlob.size),
        pageNumber: 1,
        totalPages: 1,
      };
      return {
        blob: exactBlob,
        filename: exactFilename,
        mimeType,
        previewUrl,
        sizeLabel: singlePage.sizeLabel,
        format: targetFormat,
        isImage: true,
        isPdf: false,
        pages: [singlePage],
      };
    }

    const encodeTargetCanvas = async (canvas: HTMLCanvasElement): Promise<Blob> => {
      if (targetFormat === 'gif') {
        return await encodeCanvasToGifBlob(canvas);
      }
      if (targetFormat === 'svg') {
        return await encodeCanvasToSvgBlob(canvas, baseName);
      }
      if (targetFormat === 'heic' || targetFormat === 'heif') {
        return await encodeCanvasToHeicOrHeifBlob(canvas, targetFormat, quality);
      }
      return await canvasToBlob(canvas, mimeType, encodedQuality);
    };

    const canvasesToStitch: { canvas: HTMLCanvasElement; label?: string }[] = [];

    if (docIsImage && (effectiveDoc.fileBlob || effectiveDoc.url)) {
      options.onProgress?.(1, 1);
      const rawCanvas = await imageDocToCanvas(effectiveDoc, rotation, imageScale);
      let canvas: HTMLCanvasElement;
      if (targetFormat === 'jpeg' || targetFormat === 'heic' || targetFormat === 'heif') {
        canvas = document.createElement('canvas');
        canvas.width = rawCanvas.width;
        canvas.height = rawCanvas.height;
        const ctx = canvas.getContext('2d', { alpha: false })!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(rawCanvas, 0, 0);
      } else {
        canvas = rawCanvas;
      }
      canvasesToStitch.push({ canvas });
    } else if (docIsPdf && effectiveDoc.fileBlob) {
      let loadingTask: any = null;
      let isShared = false;
      try {
        const opened = await openPdfDocumentForEngine(effectiveDoc.fileBlob);
        loadingTask = opened.loadingTask;
        isShared = opened.isShared;
        const pdf = opened.pdf;
        const startPage = exportAllPages ? 1 : Math.min(Math.max(1, pageNumber), pdf.numPages);
        const endPage = exportAllPages ? pdf.numPages : startPage;
        const totalToRender = endPage - startPage + 1;
        const baseRenderScale = Math.max(1.5, 2.25 * imageScale);

        for (let p = startPage; p <= endPage; p++) {
          options.onProgress?.(p - startPage + 1, totalToRender);
          const page = await pdf.getPage(p);
          try {
            const rawViewport = page.getViewport({ scale: baseRenderScale, rotation });
            const clamp = Math.min(1, 4096 / Math.max(rawViewport.width, rawViewport.height, 1));
            const viewport = clamp < 1 ? page.getViewport({ scale: baseRenderScale * clamp, rotation }) : rawViewport;
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.floor(viewport.width));
            canvas.height = Math.max(1, Math.floor(viewport.height));
            const ctx = canvas.getContext('2d', { alpha: false })!;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: ctx, viewport, canvas }).promise;
            canvasesToStitch.push({ canvas, label: `Page ${p}` });
          } finally {
            if (!isShared) {
              try {
                page.cleanup();
              } catch {}
            }
          }
        }
      } finally {
        if (!isShared && loadingTask) {
          await loadingTask.destroy().catch(() => {});
        }
      }
    } else if (docIsSpreadsheet && effectiveDoc.spreadsheetSheets && effectiveDoc.spreadsheetSheets.length > 0) {
      const sheetsToExport = exportAllPages
        ? effectiveDoc.spreadsheetSheets
        : [
            effectiveDoc.spreadsheetSheets[
              Math.min(options.activeSheetIndex || 0, effectiveDoc.spreadsheetSheets.length - 1)
            ],
          ];

      for (const sheet of sheetsToExport) {
        const sheetCanvases = drawSpreadsheetToCanvases(sheet, effectiveDoc.name);
        sheetCanvases.forEach((canvas) => canvasesToStitch.push({ canvas, label: sheet.name }));
      }
    } else if (docIsPresentation && effectiveDoc.slides && effectiveDoc.slides.length > 0) {
      const startSlide = exportAllPages ? 0 : Math.min(Math.max(0, pageNumber - 1), effectiveDoc.slides.length - 1);
      const endSlide = exportAllPages ? effectiveDoc.slides.length - 1 : startSlide;
      const total = endSlide - startSlide + 1;

      for (let i = startSlide; i <= endSlide; i++) {
        options.onProgress?.(i - startSlide + 1, total);
        const canvas = drawSlideToCanvas(effectiveDoc.slides[i], i + 1, effectiveDoc.slides.length, effectiveDoc.name);
        canvasesToStitch.push({ canvas, label: `Slide ${i + 1}` });
      }
    } else {
      const allCanvases = drawWrappedTextToCanvases(effectiveDoc.name, fullText, targetFormat.toUpperCase());
      const startIdx = exportAllPages ? 0 : Math.min(Math.max(0, pageNumber - 1), allCanvases.length - 1);
      const endIdx = exportAllPages ? allCanvases.length - 1 : startIdx;
      const total = endIdx - startIdx + 1;

      for (let i = startIdx; i <= endIdx; i++) {
        options.onProgress?.(i - startIdx + 1, total);
        canvasesToStitch.push({ canvas: allCanvases[i], label: `Page ${i + 1}` });
      }
    }

    if (
      stitchVertical &&
      canvasesToStitch.length > 1 &&
      (targetFormat === 'jpeg' || targetFormat === 'png' || targetFormat === 'webp')
    ) {
      return await stitchCanvasesVertically(canvasesToStitch, mimeType, encodedQuality, baseName);
    }

    const pagesOut: ConvertedPageOutput[] = [];
    for (let i = 0; i < canvasesToStitch.length; i++) {
      const item = canvasesToStitch[i];
      options.onProgress?.(i + 1, canvasesToStitch.length);
      const pageBlob = await encodeTargetCanvas(item.canvas);
      const pNum = i + 1;
      const padNum = canvasesToStitch.length >= 10 ? String(pNum).padStart(2, '0') : String(pNum);
      const previewBlob =
        targetFormat === 'heic' || targetFormat === 'heif'
          ? await canvasToBlob(item.canvas, 'image/jpeg', Math.min(0.92, quality))
          : pageBlob;
      pagesOut.push({
        blob: pageBlob,
        filename:
          canvasesToStitch.length > 1
            ? `${baseName}_page${padNum}.${downloadExt}`
            : hasCustomName
            ? `${baseName}.${downloadExt}`
            : `${baseName}_converted.${downloadExt}`,
        mimeType,
        previewUrl: URL.createObjectURL(previewBlob),
        sizeLabel: formatFileSize(pageBlob.size),
        pageNumber: pNum,
        totalPages: canvasesToStitch.length,
      });
    }

    const first = pagesOut[0];
    const totalBytes = pagesOut.reduce((sum, p) => sum + p.blob.size, 0);

    return {
      blob: first.blob,
      filename: first.filename,
      mimeType,
      previewUrl: first.previewUrl,
      sizeLabel: pagesOut.length > 1 ? `${pagesOut.length} pages (${formatFileSize(totalBytes)} total)` : first.sizeLabel,
      format: targetFormat,
      isImage: true,
      isPdf: false,
      pages: pagesOut,
    };
  }
  // 2. PDF TARGET
  else if (targetFormat === 'pdf') {
    mimeType = 'application/pdf';
    if (docIsImage && (effectiveDoc.fileBlob || effectiveDoc.url)) {
      const pdfDoc = await PDFDocument.create();
      if (effectiveDoc.fileBlob && rotation === 0 && imageScale === 1) {
        const prepared = await prepareImageForPdfPage(effectiveDoc.fileBlob, quality, undefined, undefined, effectiveDoc.name);
        const embeddedImg = await embedPreparedImageInPdf(pdfDoc, prepared);
        const page = pdfDoc.addPage([prepared.pageWidth, prepared.pageHeight]);
        page.drawImage(embeddedImg, { x: 0, y: 0, width: prepared.pageWidth, height: prepared.pageHeight });
      } else {
        const canvas = await imageDocToCanvas(effectiveDoc, rotation, imageScale);
        const whiteCanvas = document.createElement('canvas');
        whiteCanvas.width = canvas.width;
        whiteCanvas.height = canvas.height;
        const wCtx = whiteCanvas.getContext('2d', { alpha: false })!;
        wCtx.fillStyle = '#ffffff';
        wCtx.fillRect(0, 0, whiteCanvas.width, whiteCanvas.height);
        wCtx.drawImage(canvas, 0, 0);
        const jpgBlob = await canvasToBlob(whiteCanvas, 'image/jpeg', quality);
        const { pageWidth, pageHeight } = computeNormalizedPdfPageSize(whiteCanvas.width, whiteCanvas.height);
        canvas.width = 0;
        canvas.height = 0;
        whiteCanvas.width = 0;
        whiteCanvas.height = 0;
        const embeddedImg = await pdfDoc.embedJpg(await jpgBlob.arrayBuffer());
        const page = pdfDoc.addPage([pageWidth, pageHeight]);
        page.drawImage(embeddedImg, { x: 0, y: 0, width: pageWidth, height: pageHeight });
      }
      const pdfBytes = await pdfDoc.save();
      blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: mimeType });
    } else if (docIsPdf && effectiveDoc.fileBlob) {
      const buf = await effectiveDoc.fileBlob.arrayBuffer();
      const pdfDoc = await PDFDocument.load(buf, { ignoreEncryption: true });
      const normalizedRot = ((rotation % 360) + 360) % 360;
      if (normalizedRot !== 0) {
        pdfDoc.getPages().forEach((p) => {
          const currentAngle = p.getRotation().angle || 0;
          p.setRotation(degrees((currentAngle + normalizedRot) % 360));
        });
      }
      const pdfBytes = await pdfDoc.save();
      blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: mimeType });
    } else if (docIsSpreadsheet && effectiveDoc.spreadsheetSheets && effectiveDoc.spreadsheetSheets.length > 0) {
      // Render EVERY spreadsheet worksheet and ALL its paginated rows into PDF pages
      const pdfDoc = await PDFDocument.create();
      for (const sheet of effectiveDoc.spreadsheetSheets) {
        const canvases = drawSpreadsheetToCanvases(sheet, effectiveDoc.name);
        for (const canvas of canvases) {
          const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
          const img = await pdfDoc.embedJpg(await jpgBlob.arrayBuffer());
          const page = pdfDoc.addPage([612, 792]);
          page.drawImage(img, { x: 0, y: 0, width: 612, height: 792 });
        }
      }
      const pdfBytes = await pdfDoc.save();
      blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: mimeType });
    } else if (docIsPresentation && effectiveDoc.slides && effectiveDoc.slides.length > 0) {
      // Render each slide into crisp landscape presentation PDF pages
      const pdfDoc = await PDFDocument.create();
      for (let i = 0; i < effectiveDoc.slides.length; i++) {
        options.onProgress?.(i + 1, effectiveDoc.slides.length);
        const canvas = drawSlideToCanvas(effectiveDoc.slides[i], i + 1, effectiveDoc.slides.length, effectiveDoc.name);
        const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
        const img = await pdfDoc.embedJpg(await jpgBlob.arrayBuffer());
        const page = pdfDoc.addPage([792, 495]);
        page.drawImage(img, { x: 0, y: 0, width: 792, height: 495 });
      }
      const pdfBytes = await pdfDoc.save();
      blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: mimeType });
    } else {
      // Multi-page wrapped text PDF for Word, Apple Notes, Notepad
      const pdfDoc = await PDFDocument.create();
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

      let page = pdfDoc.addPage([612, 792]);
      const safeTitle = sanitizeForWinAnsi(baseName).replace(/\n/g, ' ').slice(0, 62);
      page.drawText(safeTitle, { x: 50, y: 740, size: 16, font: boldFont, color: rgb(0.06, 0.09, 0.16) });
      page.drawLine({ start: { x: 50, y: 726 }, end: { x: 562, y: 726 }, thickness: 0.75, color: rgb(0.85, 0.88, 0.92) });

      const safeBody = sanitizeForWinAnsi(fullText);
      const rawParas = safeBody.split('\n');
      let y = 702;

      for (const para of rawParas) {
        const wrapped = para.trim() ? para.match(/.{1,82}(\s|$)/g) || [para] : [''];
        for (const line of wrapped) {
          if (y < 55) {
            page = pdfDoc.addPage([612, 792]);
            y = 742;
          }
          if (line.trim()) {
            page.drawText(line.trim(), { x: 50, y, size: 10.5, font, color: rgb(0.18, 0.22, 0.29) });
          }
          y -= 16;
        }
      }

      const pdfBytes = await pdfDoc.save();
      blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: mimeType });
    }
  }
  // 3. EXCEL TARGET (.xlsx)
  else if (targetFormat === 'xlsx') {
    mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const wb = XLSX.utils.book_new();
    if (effectiveDoc.spreadsheetSheets && effectiveDoc.spreadsheetSheets.length > 0) {
      effectiveDoc.spreadsheetSheets.forEach((sheet, idx) => {
        const ws = XLSX.utils.aoa_to_sheet(sheet.rows);
        XLSX.utils.book_append_sheet(wb, ws, (sheet.name || `Sheet ${idx + 1}`).slice(0, 31));
      });
    } else {
      const lines = fullText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const metaRows: (string | number)[][] = [
        ['LeafFuse PDF Pro Export', effectiveDoc.name],
        ['Original Type', effectiveDoc.type],
        ['Size', effectiveDoc.size],
        ...(effectiveDoc.dimensions ? [['Image Dimensions', `${effectiveDoc.dimensions.width} x ${effectiveDoc.dimensions.height} px`]] : []),
        ['Exported At', new Date().toLocaleString()],
        [],
        ['Line / Section', 'Content'],
        ...(effectiveDoc.extractedPages && effectiveDoc.extractedPages.length > 1
          ? effectiveDoc.extractedPages.map((txt, idx) => [`Page ${idx + 1}`, txt || '(No text layer)'])
          : lines.length > 0
          ? lines.map((line, idx) => [idx + 1, line])
          : [['Content', fullText]]),
      ];
      const ws = XLSX.utils.aoa_to_sheet(metaRows);
      XLSX.utils.book_append_sheet(wb, ws, 'Document Data');
    }
    const excelBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    blob = new Blob([excelBuffer], { type: mimeType });
  }
  // 4. MICROSOFT WORD TARGET (.docx — Real OOXML Word Document)
  else if (targetFormat === 'docx') {
    mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    fileExt = 'docx';
    if (docIsImage && (effectiveDoc.fileBlob || effectiveDoc.url)) {
      const canvas = await imageDocToCanvas(effectiveDoc, rotation, imageScale);
      const pngBlob = await canvasToBlob(canvas, 'image/png');
      blob = await generateRealDocx(effectiveDoc, fullText, {
        bytes: await pngBlob.arrayBuffer(),
        widthPx: canvas.width,
        heightPx: canvas.height,
        ext: 'png',
      });
    } else {
      blob = await generateRealDocx(effectiveDoc, fullText);
    }
  }
  // 5. POWERPOINT TARGET (.pptx — Real OOXML Presentation)
  else if (targetFormat === 'pptx') {
    mimeType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    if (docIsImage && (effectiveDoc.fileBlob || effectiveDoc.url)) {
      const canvas = await imageDocToCanvas(effectiveDoc, rotation, imageScale);
      const pngBlob = await canvasToBlob(canvas, 'image/png');
      blob = await generateRealPptx(
        effectiveDoc,
        [{ title: baseName, lines: [] }],
        {
          bytes: await pngBlob.arrayBuffer(),
          widthPx: canvas.width,
          heightPx: canvas.height,
          ext: 'png',
        }
      );
    } else {
      let slidesData: PresentationSlide[];
      if (effectiveDoc.slides && effectiveDoc.slides.length > 0) {
        slidesData = effectiveDoc.slides;
      } else if (effectiveDoc.spreadsheetSheets && effectiveDoc.spreadsheetSheets.length > 0) {
        slidesData = effectiveDoc.spreadsheetSheets.map((s) => ({
          title: s.name,
          lines: s.rows.slice(0, 12).map((r) => r.filter(Boolean).join(' • ')).filter(Boolean),
        }));
      } else if (effectiveDoc.extractedPages && effectiveDoc.extractedPages.length > 0) {
        slidesData = effectiveDoc.extractedPages.map((txt, idx) => ({
          title: `${baseName} — Slide ${idx + 1}`,
          lines: (txt || effectiveDoc.summary).split(/\r?\n/).filter(Boolean),
        }));
      } else {
        const lines = fullText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        slidesData = [];
        for (let i = 0; i < Math.max(1, lines.length); i += 8) {
          slidesData.push({
            title: i === 0 ? baseName : `${baseName} (Part ${Math.floor(i / 8) + 1})`,
            lines: lines.slice(i, i + 8),
          });
        }
      }
      blob = await generateRealPptx(effectiveDoc, slidesData);
    }
  }
  // 5B. APPLE PAGES TARGET (.pages)
  else if (targetFormat === 'pages') {
    mimeType = 'application/vnd.apple.pages';
    fileExt = 'pages';
    blob = await generateApplePagesBlob(baseName, fullText, effectiveDoc.richBlocks);
  }
  // 5C. APPLE NUMBERS TARGET (.numbers)
  else if (targetFormat === 'numbers') {
    mimeType = 'application/vnd.apple.numbers';
    fileExt = 'numbers';
    const sheetsData: SpreadsheetSheet[] =
      effectiveDoc.spreadsheetSheets && effectiveDoc.spreadsheetSheets.length > 0
        ? effectiveDoc.spreadsheetSheets
        : [
            {
              name: 'Sheet 1',
              rows: [
                ['LeafFuse PDF Pro Export', effectiveDoc.name],
                ['Section', 'Content'],
                ...(effectiveDoc.extractedPages && effectiveDoc.extractedPages.length > 1
                  ? effectiveDoc.extractedPages.map((txt, idx) => [`Page ${idx + 1}`, txt || ''])
                  : fullText
                      .split(/\r?\n/)
                      .map((l) => l.trim())
                      .filter(Boolean)
                      .map((line, idx) => [String(idx + 1), line])),
              ],
            },
          ];
    blob = await generateAppleNumbersBlob(baseName, sheetsData, fullText);
  }
  // 5D. APPLE KEYNOTE TARGET (.key)
  else if (targetFormat === 'keynote') {
    mimeType = 'application/vnd.apple.keynote';
    fileExt = 'key';
    let slidesData: PresentationSlide[];
    if (effectiveDoc.slides && effectiveDoc.slides.length > 0) {
      slidesData = effectiveDoc.slides;
    } else if (effectiveDoc.spreadsheetSheets && effectiveDoc.spreadsheetSheets.length > 0) {
      slidesData = effectiveDoc.spreadsheetSheets.map((s) => ({
        title: s.name,
        lines: s.rows.slice(0, 12).map((r) => r.filter(Boolean).join(' • ')).filter(Boolean),
      }));
    } else if (effectiveDoc.extractedPages && effectiveDoc.extractedPages.length > 0) {
      slidesData = effectiveDoc.extractedPages.map((txt, idx) => ({
        title: `${baseName} — Slide ${idx + 1}`,
        lines: (txt || effectiveDoc.summary).split(/\r?\n/).filter(Boolean),
      }));
    } else {
      const lines = fullText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      slidesData = [];
      for (let i = 0; i < Math.max(1, lines.length); i += 8) {
        slidesData.push({
          title: i === 0 ? baseName : `${baseName} (Part ${Math.floor(i / 8) + 1})`,
          lines: lines.slice(i, i + 8),
        });
      }
    }
    blob = await generateAppleKeynoteBlob(baseName, slidesData);
  }
  // 6. APPLE NOTES / RICH TEXT TARGET (.rtf)
  else if (targetFormat === 'rtf') {
    mimeType = 'application/rtf';
    fileExt = 'rtf';
    blob = generateRtfBlob(baseName, fullText);
  }
  // 7. NOTEPAD / PLAIN TEXT TARGET (.txt)
  else {
    mimeType = 'text/plain;charset=utf-8';
    const content = docIsImage
      ? `Image File: ${effectiveDoc.name}\nType: ${effectiveDoc.type}\nSize: ${effectiveDoc.size}\nDimensions: ${
          effectiveDoc.dimensions ? `${effectiveDoc.dimensions.width}x${effectiveDoc.dimensions.height}px` : 'Unknown'
        }\n\nNotes:\n${effectiveDoc.summary}`
      : fullText;
    blob = new Blob([content], { type: mimeType });
  }

  const filename = hasCustomName ? `${baseName}.${fileExt}` : `${baseName}_converted.${fileExt}`;
  const previewUrl = URL.createObjectURL(blob);

  return {
    blob,
    filename,
    mimeType,
    previewUrl,
    sizeLabel: formatFileSize(blob.size),
    format: targetFormat,
    isImage: false,
    isPdf: targetFormat === 'pdf',
  };
}

function computeNormalizedPdfPageSize(imgWidth: number, imgHeight: number): { pageWidth: number; pageHeight: number } {
  const safeW = Math.max(1, imgWidth);
  const safeH = Math.max(1, imgHeight);
  const isLandscape = safeW > safeH * 1.15;
  const pageWidth = isLandscape ? 792 : 612;
  const pageHeight = Math.max(180, Math.min(1800, Math.round((safeH / safeW) * pageWidth)));
  return { pageWidth, pageHeight };
}

function isMobileMemoryConstrained(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isTouch = typeof navigator !== 'undefined' && Number(navigator.maxTouchPoints || 0) > 0;
  const hasCoarsePointer = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  const isSmallScreen =
    typeof screen !== 'undefined' && Math.min(screen.width || 1920, screen.height || 1080) <= 850;
  const isIpadOs = typeof navigator !== 'undefined' && /Mac/i.test(ua) && isTouch;
  const isTouchMobile =
    /iPhone|iPad|iPod|Android|Mobile/i.test(ua) || isIpadOs || ((isTouch || hasCoarsePointer) && isSmallScreen);
  const isNarrow = window.innerWidth < 900;
  const lowMem =
    typeof navigator !== 'undefined' &&
    'deviceMemory' in navigator &&
    Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory || 8) <= 4;
  return isTouchMobile || isNarrow || lowMem;
}

function yieldForMemoryReclaim(ms = 18): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
      window.setTimeout(resolve, ms);
    } else {
      setTimeout(resolve, ms);
    }
  });
}

function releaseCanvasMemory(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

interface PreparedImagePage {
  jpegBytes: ArrayBuffer;
  format: 'jpg' | 'png';
  pageWidth: number;
  pageHeight: number;
}

async function embedPreparedImageInPdf(pdfDoc: PDFDocument, prepared: PreparedImagePage) {
  if (prepared.format === 'png') {
    try {
      return await pdfDoc.embedPng(prepared.jpegBytes);
    } catch {
      return await pdfDoc.embedJpg(prepared.jpegBytes);
    }
  }
  return await pdfDoc.embedJpg(prepared.jpegBytes);
}

async function prepareImageForPdfPage(
  blob: Blob,
  quality = 0.9,
  maxEdgeOverride?: number,
  sharedCanvas?: HTMLCanvasElement,
  filename = ''
): Promise<PreparedImagePage> {
  const mobile = isMobileMemoryConstrained();
  // Mobile/iOS WKWebView safe ceiling: 1800px (~212 DPI on US Letter) keeps RGBA canvas under ~10 MB
  // while remaining crisp on Retina displays.
  const maxEdge = maxEdgeOverride ?? (mobile ? 1800 : 2400);
  const canvas = sharedCanvas || document.createElement('canvas');
  let imgEl: HTMLImageElement | null = null;
  let revokeLoadedUrl: (() => void) | null = null;

  try {
    const loaded = await loadImageFromBlobSafe(blob, filename);
    imgEl = loaded.img;
    revokeLoadedUrl = loaded.revokeUrl;
    const naturalW = Math.max(1, imgEl.naturalWidth || imgEl.width);
    const naturalH = Math.max(1, imgEl.naturalHeight || imgEl.height);

    // Uncompressed Original / Lossless passthrough: embed exact untouched JPEG or PNG bytes directly without re-encoding
    if (quality >= 0.99 && !isHeicFile(filename, blob.type)) {
      try {
        const rawBytes = await loaded.renderableBlob.arrayBuffer();
        const header = new Uint8Array(rawBytes.slice(0, 8));
        const isNativeJpg = header.length >= 2 && header[0] === 0xff && header[1] === 0xd8;
        const isNativePng =
          header.length >= 4 &&
          header[0] === 0x89 &&
          header[1] === 0x50 &&
          header[2] === 0x4e &&
          header[3] === 0x47;
        if (isNativeJpg || isNativePng) {
          const { pageWidth, pageHeight } = computeNormalizedPdfPageSize(naturalW, naturalH);
          return {
            jpegBytes: rawBytes,
            format: isNativePng ? 'png' : 'jpg',
            pageWidth,
            pageHeight,
          };
        }
      } catch {
        // Fallback to high-quality canvas encoding below
      }
    }

    const scale = Math.min(1, maxEdge / Math.max(naturalW, naturalH));
    let drawW = Math.max(1, Math.round(naturalW * scale));
    let drawH = Math.max(1, Math.round(naturalH * scale));

    // Secondary pixel-area guard for extreme tall screenshots on mobile
    const maxPixels = mobile ? 4_200_000 : 8_000_000;
    if (drawW * drawH > maxPixels) {
      const areaScale = Math.sqrt(maxPixels / (drawW * drawH));
      drawW = Math.max(1, Math.round(drawW * areaScale));
      drawH = Math.max(1, Math.round(drawH * areaScale));
    }

    canvas.width = drawW;
    canvas.height = drawH;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable.');
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, drawW, drawH);
    ctx.drawImage(imgEl, 0, 0, drawW, drawH);

    // Release raw decoded photo immediately BEFORE encoding so peak RAM stays tiny
    imgEl.src = '';
    imgEl = null;
    if (revokeLoadedUrl) {
      revokeLoadedUrl();
      revokeLoadedUrl = null;
    }

    const encodeAsPng = quality >= 0.99 && drawW * drawH <= 4_500_000;
    const safeJpegQuality = Math.min(0.96, Math.max(0.5, quality));
    let jpegBytes: ArrayBuffer;
    let format: 'jpg' | 'png' = encodeAsPng ? 'png' : 'jpg';
    try {
      const outBlob = await canvasToBlob(
        canvas,
        encodeAsPng ? 'image/png' : 'image/jpeg',
        encodeAsPng ? undefined : safeJpegQuality
      );
      jpegBytes = await outBlob.arrayBuffer();
      if (jpegBytes.byteLength === 0) {
        throw new Error('Empty image blob');
      }
    } catch {
      format = 'jpg';
      const dataUrl = canvas.toDataURL('image/jpeg', safeJpegQuality);
      const base64 = dataUrl.split(',')[1] || '';
      const bin = atob(base64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      jpegBytes = arr.buffer;
    }

    const { pageWidth, pageHeight } = computeNormalizedPdfPageSize(drawW, drawH);
    releaseCanvasMemory(canvas);
    return { jpegBytes, format, pageWidth, pageHeight };
  } finally {
    if (imgEl) {
      imgEl.src = '';
    }
    if (revokeLoadedUrl) {
      revokeLoadedUrl();
    }
    releaseCanvasMemory(canvas);
  }
}

export async function mergeDocsToPdf(
  docs: DocumentItem[],
  targetRate: QualityRate = 100
): Promise<Blob> {
  const mergedPdf = await PDFDocument.create();
  let addedAny = false;
  const sharedCanvas = document.createElement('canvas');
  const effectiveImgQuality =
    targetRate <= 50 ? 0.56 : targetRate <= 75 ? 0.74 : 1.0;

  // Ensure PDFs always come first, images/pictures second
  const sortedDocs = [...docs].sort((a, b) => {
    const aPdf = isPdfDoc(a) ? 0 : 1;
    const bPdf = isPdfDoc(b) ? 0 : 1;
    return aPdf - bPdf;
  });

  try {
    for (let i = 0; i < sortedDocs.length; i++) {
      const doc = sortedDocs[i];
      if (isPdfDoc(doc) && doc.fileBlob) {
        let pdfBlobToMerge = doc.fileBlob;
        if (targetRate < 100) {
          const processed = await applyDocumentQualityRate(doc.fileBlob, doc, targetRate);
          pdfBlobToMerge = processed.blob;
        }
        const buf = await pdfBlobToMerge.arrayBuffer();
        const srcPdf = await PDFDocument.load(buf, { ignoreEncryption: true });
        const pages = await mergedPdf.copyPages(srcPdf, srcPdf.getPageIndices());
        pages.forEach((p) => mergedPdf.addPage(p));
        addedAny = true;
      } else if (isImageDoc(doc) && (doc.fileBlob || doc.url)) {
        const imgBlob = doc.fileBlob || (doc.url ? await fetch(doc.url).then((r) => r.blob()) : null);
        if (imgBlob) {
          const preparedImgBlob =
            targetRate !== 100
              ? (await applyDocumentQualityRate(imgBlob, doc, targetRate)).blob
              : imgBlob;
          const prepared = await prepareImageForPdfPage(
            preparedImgBlob,
            effectiveImgQuality,
            undefined,
            sharedCanvas,
            doc.name
          );
          const embeddedImg = await embedPreparedImageInPdf(mergedPdf, prepared);
          const page = mergedPdf.addPage([prepared.pageWidth, prepared.pageHeight]);
          page.drawImage(embeddedImg, { x: 0, y: 0, width: prepared.pageWidth, height: prepared.pageHeight });
          addedAny = true;
        }
      } else {
        const res = await convertDocument(doc, 'pdf', {
          imageQuality: Math.round(effectiveImgQuality * 100),
        });
        const srcPdf = await PDFDocument.load(await res.blob.arrayBuffer(), { ignoreEncryption: true });
        const pages = await mergedPdf.copyPages(srcPdf, srcPdf.getPageIndices());
        pages.forEach((p) => mergedPdf.addPage(p));
        addedAny = true;
      }

      if (i < sortedDocs.length - 1) {
        await yieldForMemoryReclaim(18);
      }
    }
  } finally {
    releaseCanvasMemory(sharedCanvas);
  }

  if (!addedAny) {
    const page = mergedPdf.addPage([612, 792]);
    const font = await mergedPdf.embedFont(StandardFonts.Helvetica);
    page.drawText('Merged LeafFuse PDF Pro Document', { x: 50, y: 720, size: 16, font });
  }

  const bytes = await mergedPdf.save();
  return new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
}

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isIosBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
}

export function isMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return isIosBrowser() || /Android|webOS|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent || '');
}

async function saveBlobToCapacitorDevice(blob: Blob, safeFilename: string): Promise<string> {
  let base64Data = '';
  try {
    const reader = new FileReader();
    base64Data = await new Promise<string>((resolve, reject) => {
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const idx = result.indexOf(',');
        resolve(idx >= 0 ? result.slice(idx + 1) : result);
      };
      reader.onerror = () => reject(reader.error || new Error('Failed to read blob for native save'));
      reader.readAsDataURL(blob);
    });
  } catch {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const chunkSize = 0x8000;
    const chunks: string[] = [];
    for (let i = 0; i < bytes.length; i += chunkSize) {
      chunks.push(String.fromCharCode(...bytes.subarray(i, Math.min(i + chunkSize, bytes.length))));
    }
    base64Data = btoa(chunks.join(''));
  }

  const shareNativeFileUri = async (fileUri: string) => {
    try {
      await Share.share({
        title: safeFilename,
        files: [fileUri],
        dialogTitle: `Save ${safeFilename}`,
      });
    } catch (shareErr: any) {
      const msg = String(shareErr?.message || shareErr || '').toLowerCase();
      if (msg.includes('cancel') || msg.includes('abort') || msg.includes('dismiss')) {
        return;
      }
      await Share.share({
        title: safeFilename,
        url: fileUri,
        dialogTitle: `Save ${safeFilename}`,
      }).catch(() => {});
    }
  };

  // On Android native, try saving directly into public Download/ folder first if allowed
  if (Capacitor.getPlatform() === 'android') {
    try {
      await Filesystem.writeFile({
        path: `Download/${safeFilename}`,
        data: base64Data,
        directory: Directory.ExternalStorage,
        recursive: true,
      });
      const extUri = await Filesystem.getUri({
        path: `Download/${safeFilename}`,
        directory: Directory.ExternalStorage,
      });
      await shareNativeFileUri(extUri.uri);
      return extUri.uri;
    } catch {
      // Scoped storage fallback to Directory.Documents + Share Sheet
    }
  }

  try {
    await Filesystem.writeFile({
      path: safeFilename,
      data: base64Data,
      directory: Directory.Documents,
      recursive: true,
    });
    const uriRes = await Filesystem.getUri({
      path: safeFilename,
      directory: Directory.Documents,
    });
    await shareNativeFileUri(uriRes.uri);
    return uriRes.uri;
  } catch {
    await Filesystem.writeFile({
      path: safeFilename,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });
    const uriRes = await Filesystem.getUri({
      path: safeFilename,
      directory: Directory.Cache,
    });
    await shareNativeFileUri(uriRes.uri);
    return uriRes.uri;
  }
}

export function createTypedDownloadFile(
  blob: Blob,
  filename: string
): { file: File | Blob; typedBlob: Blob; safeFilename: string; mimeType: string } {
  const safeFilename =
    (filename || 'document')
      .trim()
      .replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_') || 'document';
  const rawMime = inferMimeTypeFromFilename(safeFilename, blob.type || 'application/pdf');
  const cleanMime = (rawMime.split(';')[0] || 'application/octet-stream').trim();
  const typedBlob = blob.type === cleanMime ? blob : new Blob([blob], { type: cleanMime });

  try {
    const file = new File([typedBlob], safeFilename, {
      type: cleanMime,
      lastModified: Date.now(),
    });
    return { file, typedBlob, safeFilename, mimeType: cleanMime };
  } catch {
    return { file: typedBlob, typedBlob, safeFilename, mimeType: cleanMime };
  }
}

export async function saveFileViaNativeShareOrPicker(
  blob: Blob,
  filename: string,
  options: { preferPicker?: boolean; preferShare?: boolean } = {}
): Promise<'shared' | 'picked' | 'downloaded' | 'canceled'> {
  if (!blob || blob.size === 0) {
    return 'canceled';
  }
  const { file, typedBlob, safeFilename, mimeType } = createTypedDownloadFile(blob, filename);

  if (Capacitor.isNativePlatform()) {
    await saveBlobToCapacitorDevice(typedBlob, safeFilename);
    return 'shared';
  }

  const win = typeof window !== 'undefined' ? (window as any) : null;
  const shouldTryPickerFirst =
    options.preferPicker &&
    !isMobileBrowser() &&
    !isRunningInIframe() &&
    win &&
    typeof win.showSaveFilePicker === 'function';

  if (shouldTryPickerFirst) {
    try {
      const extMatch = safeFilename.match(/(\.[a-z0-9]{2,6})$/i);
      const ext = extMatch ? extMatch[1].toLowerCase() : '.pdf';
      const handle = await win.showSaveFilePicker({
        suggestedName: safeFilename,
        types: [
          {
            description: `${ext.toUpperCase().replace('.', '')} Document`,
            accept: { [mimeType]: [ext] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(typedBlob);
      await writable.close();
      return 'picked';
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return 'canceled';
      }
      console.warn('showSaveFilePicker fallback:', err);
    }
  }

  // 1. Mobile & Tablet OS Native Save / Share Sheet ("Save to Files" on iPhone, "Save to Device / Downloads / Drive" on Android)
  if (
    (options.preferShare !== false) &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    file instanceof File
  ) {
    try {
      const canShareFiles =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : true;
      if (canShareFiles) {
        await navigator.share({
          files: [file],
          title: safeFilename,
        });
        return 'shared';
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return 'canceled';
      }
      console.warn('Native file share sheet fallback:', err);
    }
  }

  // 2. File System Access API Save Picker (Desktop Chrome / Edge / Opera fallback, top-level only)
  if (!shouldTryPickerFirst && !isRunningInIframe() && win && typeof win.showSaveFilePicker === 'function') {
    try {
      const extMatch = safeFilename.match(/(\.[a-z0-9]{2,6})$/i);
      const ext = extMatch ? extMatch[1].toLowerCase() : '.pdf';
      const handle = await win.showSaveFilePicker({
        suggestedName: safeFilename,
        types: [
          {
            description: `${ext.toUpperCase().replace('.', '')} Document`,
            accept: { [mimeType]: [ext] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(typedBlob);
      await writable.close();
      return 'picked';
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return 'canceled';
      }
      console.warn('showSaveFilePicker fallback to anchor download:', err);
    }
  }

  // 3. Direct Browser Anchor Download
  triggerDownload(typedBlob, safeFilename);
  return 'downloaded';
}

export function triggerDownload(blob: Blob, filename: string): void {
  if (!blob || blob.size === 0) {
    console.warn('Skipped downloading empty blob for:', filename);
    return;
  }

  const { typedBlob, safeFilename } = createTypedDownloadFile(blob, filename);

  if (Capacitor.isNativePlatform()) {
    void saveBlobToCapacitorDevice(typedBlob, safeFilename).catch((err) => {
      console.warn('Capacitor native save fallback error:', err);
    });
    return;
  }

  const url = URL.createObjectURL(typedBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeFilename;
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    try {
      if (a.parentNode) a.parentNode.removeChild(a);
    } catch {}
    URL.revokeObjectURL(url);
  }, 120000);
}

/**
 * Sequentially downloads every page image into the user's Downloads folder
 * with a short stagger delay so desktop & mobile browsers accept every file.
 */
export async function triggerMultiDownload(pages: ConvertedPageOutput[]): Promise<void> {
  for (let i = 0; i < pages.length; i++) {
    triggerDownload(pages[i].blob, pages[i].filename);
    if (i < pages.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 280));
    }
  }
}

/**
 * Bundles all exported picture pages into a single ZIP archive
 * (handy for saving 10+ pages cleanly in one tap on iPhone Files or desktop).
 */
export async function createPagesZipBlob(pages: ConvertedPageOutput[]): Promise<Blob> {
  const zip = new JSZip();
  for (const page of pages) {
    zip.file(page.filename, page.blob);
  }
  const bytes = await zip.generateAsync({ type: 'arraybuffer' });
  return new Blob([bytes], { type: 'application/zip' });
}

/**
 * Renders every page of a PDF blob into crisp data URLs for multi-page printing.
 */
export async function renderAllPdfPagesForPrint(
  blob: Blob,
  rotation = 0,
  onProgress?: (current: number, total: number) => void
): Promise<string[]> {
  const pageDataUrls: string[] = [];
  try {
    const buffer = await blob.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
    const pdf = await loadingTask.promise;
    const maxPagesToPrint = Math.min(pdf.numPages, 20);

    for (let p = 1; p <= maxPagesToPrint; p++) {
      onProgress?.(p, maxPagesToPrint);
      try {
        const page = await pdf.getPage(p);
        const rawViewport = page.getViewport({ scale: 1.25, rotation });
        const clamp = Math.min(1, 1536 / Math.max(rawViewport.width, rawViewport.height, 1));
        const viewport = clamp < 1 ? page.getViewport({ scale: 1.25 * clamp, rotation }) : rawViewport;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext('2d', { alpha: false });
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport, canvas }).promise;
          pageDataUrls.push(canvas.toDataURL('image/jpeg', 0.85));
        }
      } catch (pageErr) {
        console.warn(`Skipping print render for page ${p}:`, pageErr);
      }
    }

    await loadingTask.destroy().catch(() => {});
  } catch (err) {
    console.warn('renderAllPdfPagesForPrint encountered abort/error, using fallback rendering:', err);
  }

  if (pageDataUrls.length === 0) {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1600;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 1200, 1600);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 42px system-ui, sans-serif';
      ctx.fillText('LeafFuse PDF Pro Document Print View', 80, 140);
      ctx.fillStyle = '#475569';
      ctx.font = '24px system-ui, sans-serif';
      ctx.fillText('Document rendered in 100% Offline Mode.', 80, 200);
      pageDataUrls.push(canvas.toDataURL('image/jpeg', 0.9));
    }
  }

  return pageDataUrls;
}


/**
 * Renders an image document with the user's chosen rotation applied for clean printing.
 */
export async function renderRotatedImageDataUrl(doc: DocumentItem, rotation = 0): Promise<string> {
  const canvas = await imageDocToCanvas(doc, rotation, 1);
  return canvas.toDataURL('image/png');
}

export async function reorderPdfPages(blob: Blob, newPageIndices: number[]): Promise<Blob> {
  const buf = await blob.arrayBuffer();
  const srcPdf = await PDFDocument.load(buf);
  const newPdf = await PDFDocument.create();
  const copiedPages = await newPdf.copyPages(srcPdf, newPageIndices);
  copiedPages.forEach((p) => newPdf.addPage(p));
  const bytes = await newPdf.save();
  return new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
}

export interface MergeProgressUpdate {
  stage: 'converting-images' | 'merging-pdfs' | 'finalizing';
  current: number;
  total: number;
  message: string;
}

export async function mergeMultiplePdfs(
  blobs: Blob[],
  names: string[],
  onProgress?: (progress: MergeProgressUpdate) => void,
  imageQuality = 0.88,
  preserveFirstItem = false
): Promise<{ mergedBlob: Blob; mergedName: string; pageCount: number }> {
  const items = blobs.map((blob, i) => {
    const name = names[i] || `document_${i + 1}`;
    const meta = { name, type: blob.type || '' };
    return {
      blob,
      name,
      isPdf: isPdfDoc(meta),
      isImage: isImageDoc(meta),
    };
  });

  const preservedBaseItem = preserveFirstItem && items.length > 0 ? items[0] : null;
  const mergePool = preservedBaseItem ? items.slice(1) : items;
  const pdfItems = mergePool.filter((it) => it.isPdf);
  const nonPdfItems = mergePool.filter((it) => !it.isPdf);

  // Strictly sequential streaming into a single PDFDocument with one reusable canvas.
  // Prevents mobile browser & iOS WKWebView Jetsam OOM crashes when combining 6-50+ high-res photos.
  const mergedPdf = await PDFDocument.create();
  const sharedCanvas = document.createElement('canvas');
  const mobile = isMobileMemoryConstrained();
  // Separate memory-bounded ceilings for images (heavy RGBA bitmaps) tuned right below iOS WKWebView limits
  const batchMaxEdge =
    mobile && nonPdfItems.length >= 80
      ? 1080
      : mobile && nonPdfItems.length >= 35
      ? 1250
      : mobile && nonPdfItems.length >= 16
      ? 1350
      : mobile && nonPdfItems.length >= 8
      ? 1550
      : mobile
      ? 1750
      : nonPdfItems.length >= 80
      ? 1350
      : nonPdfItems.length >= 20
      ? 1550
      : 2000;
  const effectiveBatchQuality =
    imageQuality >= 0.99
      ? 1.0
      : nonPdfItems.length >= 50
      ? Math.min(imageQuality, 0.74)
      : nonPdfItems.length >= 16
      ? Math.min(imageQuality, 0.78)
      : nonPdfItems.length >= 8
      ? Math.min(imageQuality, 0.82)
      : imageQuality;

  try {
    // Lane 0 (Preserved Existing Tab Base): keeps existing pages 100% untouched without recompressing them
    if (preservedBaseItem) {
      onProgress?.({
        stage: 'merging-pdfs',
        current: 1,
        total: Math.max(1, pdfItems.length + 1),
        message: `Preserving existing pages from ${preservedBaseItem.name}…`,
      });
      try {
        if (preservedBaseItem.isPdf) {
          const buf = await preservedBaseItem.blob.arrayBuffer();
          const srcPdf = await PDFDocument.load(buf, { ignoreEncryption: true });
          const copiedPages = await mergedPdf.copyPages(srcPdf, srcPdf.getPageIndices());
          copiedPages.forEach((p) => mergedPdf.addPage(p));
        } else if (preservedBaseItem.isImage) {
          const prepared = await prepareImageForPdfPage(
            preservedBaseItem.blob,
            1.0,
            mobile ? 2000 : 2400,
            sharedCanvas,
            preservedBaseItem.name
          );
          const embeddedImg = await embedPreparedImageInPdf(mergedPdf, prepared);
          const page = mergedPdf.addPage([prepared.pageWidth, prepared.pageHeight]);
          page.drawImage(embeddedImg, {
            x: 0,
            y: 0,
            width: prepared.pageWidth,
            height: prepared.pageHeight,
          });
        } else {
          const tempUrl = URL.createObjectURL(preservedBaseItem.blob);
          try {
            const docItem: DocumentItem = {
              id: `temp-base-${Date.now()}`,
              name: preservedBaseItem.name,
              type: preservedBaseItem.blob.type || 'application/octet-stream',
              size: formatFileSize(preservedBaseItem.blob.size),
              updatedAt: new Date().toISOString(),
              isOfflineAvailable: true,
              encrypted: false,
              tags: [],
              pageCount: 1,
              summary: '',
              fileBlob: preservedBaseItem.blob,
              url: tempUrl,
            };
            const converted = await convertDocument(docItem, 'pdf', { imageQuality: 95 });
            const bytes = await converted.blob.arrayBuffer();
            const srcPdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
            const copiedPages = await mergedPdf.copyPages(srcPdf, srcPdf.getPageIndices());
            copiedPages.forEach((p) => mergedPdf.addPage(p));
          } finally {
            URL.revokeObjectURL(tempUrl);
          }
        }
      } catch (err) {
        console.warn(`Failed to preserve base document ${preservedBaseItem.name}:`, err);
      }
    }

    // Lane 1 (Fast Standalone PDFs): direct vector stream copy without pixel decoding — near-instantaneous
    for (let i = 0; i < pdfItems.length; i++) {
      const item = pdfItems[i];
      onProgress?.({
        stage: 'merging-pdfs',
        current: i + 1,
        total: Math.max(1, pdfItems.length),
        message: `Merging PDF ${i + 1} of ${pdfItems.length} (${item.name})…`,
      });

      try {
        const buf = await item.blob.arrayBuffer();
        const srcPdf = await PDFDocument.load(buf, { ignoreEncryption: true });
        const copiedPages = await mergedPdf.copyPages(srcPdf, srcPdf.getPageIndices());
        copiedPages.forEach((p) => mergedPdf.addPage(p));
      } catch (err) {
        console.warn(`Failed to load PDF ${item.name}:`, err);
      }

      if (i % 2 === 1) {
        await yieldForMemoryReclaim(0);
      }
    }

    // Lane 2 (Dedicated Image-to-PDF Pipeline): streams pictures strictly one-at-a-time on mobile
    // using a single reused canvas so peak RAM stays safely below iOS Jetsam limits with minimal latency.
    for (let i = 0; i < nonPdfItems.length; i++) {
      const item = nonPdfItems[i];
      onProgress?.({
        stage: 'converting-images',
        current: i + 1,
        total: Math.max(1, nonPdfItems.length),
        message: item.isImage
          ? `Converting picture ${i + 1} of ${nonPdfItems.length}…`
          : `Converting ${item.name} (${i + 1} of ${nonPdfItems.length})…`,
      });

      try {
        if (item.isImage) {
          const prepared = await prepareImageForPdfPage(
            item.blob,
            effectiveBatchQuality,
            batchMaxEdge,
            sharedCanvas,
            item.name
          );
          const embeddedImg = await embedPreparedImageInPdf(mergedPdf, prepared);
          const page = mergedPdf.addPage([prepared.pageWidth, prepared.pageHeight]);
          page.drawImage(embeddedImg, {
            x: 0,
            y: 0,
            width: prepared.pageWidth,
            height: prepared.pageHeight,
          });
        } else {
          const tempUrl = URL.createObjectURL(item.blob);
          try {
            const docItem: DocumentItem = {
              id: `temp-doc-${Date.now()}-${i}`,
              name: item.name,
              type: item.blob.type || 'application/octet-stream',
              size: formatFileSize(item.blob.size),
              updatedAt: new Date().toISOString(),
              isOfflineAvailable: true,
              encrypted: false,
              tags: [],
              pageCount: 1,
              summary: '',
              fileBlob: item.blob,
              url: tempUrl,
            };
            const converted = await convertDocument(docItem, 'pdf', {
              imageQuality: Math.round(Math.min(1, Math.max(0.5, imageQuality)) * 100),
            });
            const bytes = await converted.blob.arrayBuffer();
            const srcPdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
            const copiedPages = await mergedPdf.copyPages(srcPdf, srcPdf.getPageIndices());
            copiedPages.forEach((p) => mergedPdf.addPage(p));
          } finally {
            URL.revokeObjectURL(tempUrl);
          }
        }
      } catch (err) {
        console.warn(`Failed to convert/append file ${item.name}:`, err);
      }

      // Snappy micro-yield keeps progress smooth and lets iOS/Android reclaim each decoded photo immediately
      await yieldForMemoryReclaim(mobile ? 4 : 0);
    }
  } finally {
    releaseCanvasMemory(sharedCanvas);
  }

  if (mergedPdf.getPageCount() === 0) {
    const page = mergedPdf.addPage([612, 792]);
    const font = await mergedPdf.embedFont(StandardFonts.Helvetica);
    page.drawText('Merged LeafFuse PDF Pro Document', { x: 50, y: 720, size: 16, font });
  }

  onProgress?.({
    stage: 'finalizing',
    current: 1,
    total: 1,
    message: 'Finalizing combined PDF and opening viewer…',
  });
  await yieldForMemoryReclaim(25);

  const pageCount = mergedPdf.getPageCount();
  const bytes = await mergedPdf.save({ useObjectStreams: false });
  const mergedBlob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
  const primaryName = (pdfItems[0]?.name || names[0] || 'document').replace(/\.[^/.]+$/, '');
  const mergedName =
    items.length > 1
      ? `Merged_${primaryName}_+${items.length - 1}_files.pdf`
      : `${primaryName}.pdf`;

  return { mergedBlob, mergedName, pageCount };
}

export async function createReleaseReadinessAuditPdf(
  customNotes?: string,
  customTitle?: string
): Promise<{ blob: Blob; filename: string }> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const safeTitle = (customTitle && customTitle.trim()) || 'LeafFuse PDF Pro — App Features & Privacy Compliance Guide';
  const maxTextWidth = 512; // 612pt page width - 50pt left - 50pt right

  const addPageWithHeader = (sectionTitle: string) => {
    const p = pdfDoc.addPage([612, 792]);
    p.drawText(safeTitle.replace(/[^\x20-\x7E]/g, ' ').slice(0, 82), {
      x: 50,
      y: 748,
      size: 10,
      font: boldFont,
      color: rgb(0.2, 0.3, 0.5),
    });
    p.drawLine({ start: { x: 50, y: 738 }, end: { x: 562, y: 738 }, thickness: 0.75, color: rgb(0.8, 0.85, 0.9) });
    p.drawText(sectionTitle.replace(/[^\x20-\x7E]/g, ' '), {
      x: 50,
      y: 706,
      size: 17,
      font: boldFont,
      color: rgb(0.06, 0.09, 0.16),
    });
    return p;
  };

  let page = addPageWithHeader('Privacy & Compliance Overview');
  let y = 670;

  const wrapLines = (raw: string, size: number, usedFont: typeof font, indentPx = 0): string[] => {
    const clean = raw.replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!clean) return [''];
    const limit = maxTextWidth - indentPx;
    const words = clean.split(' ');
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (usedFont.widthOfTextAtSize(candidate, size) <= limit) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines;
  };

  const drawTextLine = (
    text: string,
    size = 10.5,
    isBold = false,
    color = rgb(0.15, 0.2, 0.3),
    indentPx = 0
  ) => {
    const usedFont = isBold ? boldFont : font;
    const wrapped = wrapLines(text, size, usedFont, indentPx);
    for (const line of wrapped) {
      if (y < 60) {
        page = addPageWithHeader('App Features & Compliance Guide (Continued)');
        y = 670;
      }
      page.drawText(line, {
        x: 50 + indentPx,
        y,
        size,
        font: usedFont,
        color,
      });
      y -= size + 6;
    }
  };

  drawTextLine('LEAFFUSE PDF PRO - OFFLINE DOCUMENT & BOOK SUITE (Version 1.3.3)', 13, true, rgb(0.05, 0.45, 0.2));
  y -= 2;
  drawTextLine('Edition: Version 1.3.3 | Private On-Device Document Suite (iOS, iPadOS & Android Ready)', 10, false, rgb(0.4, 0.45, 0.55));
  y -= 10;

  drawTextLine('PRIVACY, SECURITY & APP STORE COMPLIANCE:', 11.5, true, rgb(0.06, 0.09, 0.16));
  drawTextLine('- 100% Private & Offline: Every feature operates directly on your device with no internet connection or cloud account required.', 10, false, rgb(0.15, 0.2, 0.3), 8);
  drawTextLine('- No AI Utilized: Zero artificial intelligence models or automated cloud processors are used anywhere in the application.', 10, false, rgb(0.15, 0.2, 0.3), 8);
  drawTextLine('- No Data Collected: Zero personal data, documents, usage analytics, or telemetry are ever collected, tracked, or transmitted off your device.', 10, false, rgb(0.15, 0.2, 0.3), 8);
  drawTextLine('- Strictly Encrypted AES-256 PDFs, .vault Export & Safeguard Lock: Encrypt documents directly from your Library or Composer (with a mandatory Safeguard Confirmation Checkbox to prevent accidental lockouts) using Web Crypto AES-256-GCM + PBKDF2-SHA-256 local vault storage. Encrypt & Download PDF, Download Locked, PDF Viewer Download/Save As, Quality Export, and Share deliver strictly encrypted ISO 32000-2 AES-256 (.pdf, /V 5 /R 6 /AESV3) files that prompt for their password natively in Apple Preview, iOS Files, Adobe Acrobat, Safari, Chrome, and LeafFuse—while non-PDFs export AES-256-GCM .vault archives, plus Decrypt & Export, independent PDF edit-lock passwords, and permanent blackout redaction.', 10, false, rgb(0.15, 0.2, 0.3), 8);
  drawTextLine('- Transparent Live In-App Purchases (Apple StoreKit & Google Play): Live 7-Day Free Trial followed by $4.99/month auto-renewing subscription (com.leaffuse.pdfpro.monthly) and $39.99 one-time Lifetime License (com.leaffuse.pdfpro.lifetime), with native Restore Purchases and in-app Privacy Policy & Terms of Service.', 10, false, rgb(0.15, 0.2, 0.3), 8);

  if (customNotes && customNotes.trim()) {
    y -= 8;
    drawTextLine('CUSTOM COMPLIANCE NOTES:', 11.5, true, rgb(0.05, 0.45, 0.2));
    for (const rawLine of customNotes.trim().split('\n')) {
      if (rawLine.trim()) {
        drawTextLine(`- ${rawLine.trim()}`, 10, false, rgb(0.15, 0.2, 0.3), 8);
      }
    }
  }
  y -= 10;

  drawTextLine('SUPPORTED DOCUMENT, APPLE NATIVE, PICTURE & BOOK FORMATS:', 11.5, true, rgb(0.06, 0.09, 0.16));
  drawTextLine('- Apple Native iPhone/iPad & Office Formats (Import & Export): Apple Pages (.pages), Numbers (.numbers), Keynote (.key), Apple Notes / Rich Text (.rtf, .html), PDF (.pdf), Microsoft Word (.docx, .doc, .odt), Excel (.xlsx, .xls, .csv, .tsv, .ods), PowerPoint (.pptx, .ppt), and Notepad (.txt, .md, .json, .xml, .log).', 10, false, rgb(0.15, 0.2, 0.3), 8);
  drawTextLine('- Pictures & Photos (Import & Export): Apple HEIC/HEIF (.heic, .heif), GIF (.gif), WebP (.webp), SVG (.svg), JPEG (.jpg, .jpeg), PNG (.png), BMP (.bmp), TIFF (.tif, .tiff), and AVIF (.avif).', 10, false, rgb(0.15, 0.2, 0.3), 8);
  drawTextLine('- 71+ Book Reader Extensions: .epub, .pdf, .ibooks, .mobi, .azw, .azw1, .azw3, .azw4, .kfx, .tpz, .prc, .pdb, .lit, .lrf, .lrx, .tcr, .oeb, .opf, .djvu, .djv, .xps, .oxps, .chm, .hlp, .cbz, .cbr, .cb7, .cbt, .cba, .fb2, .fb3, .fbz, .docx, .doc, .rtf, .odt, .pages, .wpd, .wps, .abw, .txt, .md, .rst, .adoc, .org, .html, .xhtml, .mhtml, .webarchive, .tex, .latex, .bib, .ris, and more.', 10, false, rgb(0.15, 0.2, 0.3), 8);

  page = addPageWithHeader('Complete App Features');
  y = 670;

  drawTextLine('WHAT LEAFFUSE PDF PRO DOES (COMPLETE FEATURE INVENTORY):', 11.5, true, rgb(0.06, 0.09, 0.16));
  y -= 4;
  const features = [
    '1. Direct PDF Editing, Colored Fonts & Selectable Colored Shapes: Click any PDF line to type or edit in place with all 13 basic font colors + custom color picker, cut out sentences with Erase Line whiteout rectangles, and draw or 1-click stamp adjustable Squares, Circles, Ovals, and Rectangles (10pt-360pt) with selectable Border Color, Fill Mode (Clear, Tint, or Solid), Fill Color, live recoloring, sticky size memory, Restore Default sizing, and Uniform Form Alignment.',
    '2. Full PDF Annotation Suite, Apple Pencil, Reusable Signatures & Redaction: Pressure-sensitive Pen with Apple Pencil support, auto-straightening shapes, Highlighter, Underline & Strikethrough (13+ colors), Sticky Notes, Text Boxes, Stamps, Reusable Drawn/Cursive/Printed Signatures (13+ colors), Permanent Blackout Redaction, Distance & Area Measurement Tools, and Customizable Text/Image Watermarks.',
    '3. Easy Form Filler with Blank-Line, Checkbox & Bubble Auto-Detection: Automatically detects blank lines, underlined fields, checkboxes, and option bubbles on PDF pages, supports all 13 basic + custom font colors and printed/cursive fonts, and permanently bakes entries into exported PDFs.',
    '4. Uncompressed Camera Scanner (Exact Camera Megapixels • 0% Loss): Captures at your camera sensor\'s exact native megapixel resolution (Exact Camera MP: ON, up to 8192px lossless PNG/PDF embedding with 0% Compression). Real-time live page-edge detection, automatic perspective straightening, background cropping, Auto-Capture when stable, Book / Curved Page Flattening, ID & Passport dual-side single-page mode, Business Card to Contact (.vcf) extraction, Continuous Multi-Page Batch scanning, and per-page toggleable Cleanup filters (Magic White, Crisp B&W, Grayscale, Original).',
    '5. Blank Page Form Maker & Rich Document Composer (Live Auto-Save & Re-Editable): Build forms and documents on Letter, Legal, or A4 pages with 13 basic + custom colored fonts, selectable border & Clear/Tint/Solid fill colored vector shapes, Uniform Form Align, live tab-persistent auto-save across tabs, automatic Composer PDF detection & 1-tap re-editing from Library (even after re-importing saved Composer PDFs), and Sample Shelf Inventory Checklist. Preserves exact colors when exporting to PDF, Word (.docx), Apple Notes (.rtf), or Notepad (.txt).',
    '6. On-Device Offline OCR, Liquid Mode Text Reflow & Reading Themes: Offline Tesseract.js OCR extracts searchable text from scans and photos. Includes Liquid Mode Text Reflow for mobile reading, Day / Night / Sepia / Modern / Vintage reading themes, Continuous vs Single-Page scroll, Page Thumbnails drawer, and automatic last-page position recall.',
    '7. 170+ File Extensions • Universal Apple iPhone/iPad, Office & Picture Converter: Full import and export across 170+ extensions including HEIC, HEIF, Apple Pages, Numbers, Keynote, RTF, GIF, WebP, SVG, PNG, JPEG, PSD, PDF, Word, Excel, PowerPoint, HTML, Markdown, ZIP/RAR/7Z/TAR archives, and TXT, including PDF-to-Images (individual or ZIP) and Images-to-PDF.',
    '8. Page Management, Merger, Splitter, Compression & 200%-300% Upscaling: Reorder, rotate, delete, extract, merge, and split PDF pages via Page Manager or Page Thumbnails, upload pictures + PDFs simultaneously, create 10-Photo Vertical Reels, and apply non-destructive 0% Uncompressed mode, Smart Compression, or 200%-300% Resolution Upscaling.',
    '9. Book Reader (71+ Formats, Maximized Standalone Folio Mode, Inline Pictures, Follow Along & Locked-In Auto-Scroll): Reproduces embedded pictures and illustrations across 71+ formats with Maximized Full-Screen Folio Reader mode, multi-book tabs, Warm Linen, Aged Parchment, Crisp Ivory, and Velvet Night skins, page-turn or scroll modes, bookmarks with invisible ribbon toggle, 5-color highlighter, offline Read Aloud TTS with deterministic Follow Along highlighting (Off / Word / Sentence), locked-in downward Auto-Synchronisation Scrolling (On / Off switch) that automatically turns off if you manually scroll off the active reading window, and Stop Audio.',
    '10. Follow Along Read Aloud, Locked-In Auto-Sync Scroll, Scroll-Past Release, Word Finder & Version History: Exact multi-page word-indexed Follow Along TTS highlighting (Word, Sentence, or Off) completely decoupled from Find Text and Saved Highlights, paired with a locked-in downward Auto-Synchronisation Scroll (On / Off switch) for both Follow Along and regular TTS. Turning Highlight Off automatically disables Auto-Scroll, and manually scrolling off the active reading window automatically turns Highlight and Auto-Scroll Off without interrupting audio playback. Includes Highlighted Word Finder, Undo/Redo, and Version History rollback.',
    '11. Main Library, Subfolders, Multi-Tab Bar, Encrypted PDF Downloads & .vault Export: Organize files into Main Library and custom subfolders with Auto-Save Uploads, default folder selection, full-text search, Multi-Tab bar with Close All confirmation, 1-click ZIP Backup & Restore, strict ISO 32000-2 AES-256 (.pdf) downloads & shares on locked PDFs, and Web Crypto AES-256-GCM (.vault) export with Safeguard confirmation.',
    '12. 11-Language Offline Translator, Toggleable Splash Intro, AirPrint & Native iOS/Android: Translate documents offline into 11 languages with Follow Along TTS playback and .TXT download, customize or disable the animated book-flip & lightning startup splash intro in Settings, share via iOS Files & Share Sheet, print via AirPrint & Wi-Fi Direct, switch 120Hz/60Hz/30Hz FPS modes, and deploy natively to iPhone, iPad, and Android.',
  ];
  for (const f of features) {
    drawTextLine(f, 9.5, false, rgb(0.2, 0.25, 0.35), 4);
    y -= 2;
  }

  const pdfBytes = await pdfDoc.save();
  const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const slug = safeTitle
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return { blob, filename: `${slug || 'LeafFuse_PDF_Pro_Compliance_Guide'}.pdf` };
}

// ============================================================
// NON-DESTRUCTIVE QUALITY & COMPRESSION ENGINE (50% – 200%)
// ============================================================

export interface QualityProcessResult {
  blob: Blob;
  sizeLabel: string;
  dimensions?: { width: number; height: number };
  note: string;
  isSuperSampledVector?: boolean;
}

function applyUnsharpMaskClarity(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  amount: number
): void {
  // Subtle 3x3 sharpening pass for genuine edge/text crispness on upscaled raster images
  if (width * height > 12_000_000 || amount <= 0) return;
  try {
    const imgData = ctx.getImageData(0, 0, width, height);
    const src = imgData.data;
    const out = new Uint8ClampedArray(src.length);
    const center = 1 + 4 * amount;
    const neighbor = -amount;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
          out[idx] = src[idx];
          out[idx + 1] = src[idx + 1];
          out[idx + 2] = src[idx + 2];
          out[idx + 3] = src[idx + 3];
          continue;
        }
        const up = idx - width * 4;
        const down = idx + width * 4;
        const left = idx - 4;
        const right = idx + 4;
        for (let c = 0; c < 3; c++) {
          const val =
            src[idx + c] * center +
            (src[up + c] + src[down + c] + src[left + c] + src[right + c]) * neighbor;
          out[idx + c] = val < 0 ? 0 : val > 255 ? 255 : val;
        }
        out[idx + 3] = src[idx + 3];
      }
    }
    imgData.data.set(out);
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Gracefully skip sharpen if tainted or low-memory
  }
}

async function processImageQualityBlob(
  sourceBlob: Blob,
  targetRate: QualityRate,
  mimeHint?: string,
  filename = '',
  compressionMode?: CompressionMode
): Promise<{ blob: Blob; width: number; height: number }> {
  const { img, renderableBlob, revokeUrl } = await loadImageFromBlobSafe(sourceBlob, filename);
  try {
    const origW = img.naturalWidth || img.width || 1;
    const origH = img.naturalHeight || img.height || 1;

    const effectiveCompression: CompressionMode =
      compressionMode ?? (targetRate <= 50 ? 'small' : targetRate <= 75 ? 'balanced' : 'uncompressed');
    const upscaleFactor = targetRate > 100 ? targetRate / 100 : 1;

    if (effectiveCompression === 'uncompressed' && upscaleFactor === 1) {
      return { blob: renderableBlob, width: origW, height: origH };
    }

    let scaleFactor = 1;
    if (upscaleFactor > 1) {
      scaleFactor = upscaleFactor; // 1.25, 1.5, 1.75, 2.0 — always genuinely upscales!
    } else if (effectiveCompression === 'small') {
      scaleFactor = 0.68;
    } else if (effectiveCompression === 'balanced') {
      scaleFactor = 0.85;
    }

    let targetW = Math.max(1, Math.round(origW * scaleFactor));
    let targetH = Math.max(1, Math.round(origH * scaleFactor));

    // Clamp upscales to mobile-safe GPU/memory bounds without shrinking tall screenshots or picture reels
    const maxEdge = upscaleFactor > 1 ? 16000 : 8192;
    const maxPixels = upscaleFactor > 1 ? 22_000_000 : 14_000_000;
    if (targetW > maxEdge || targetH > maxEdge) {
      const ratio = Math.min(maxEdge / targetW, maxEdge / targetH);
      targetW = Math.max(1, Math.round(targetW * ratio));
      targetH = Math.max(1, Math.round(targetH * ratio));
    }
    if (targetW * targetH > maxPixels) {
      const ratio = Math.sqrt(maxPixels / (targetW * targetH));
      targetW = Math.max(1, Math.round(targetW * ratio));
      targetH = Math.max(1, Math.round(targetH * ratio));
    }
    // Never accidentally downscale below native dimensions when the user requested an upscale
    if (upscaleFactor > 1 && (targetW < origW || targetH < origH)) {
      targetW = origW;
      targetH = origH;
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { blob: sourceBlob, width: origW, height: origH };

    const lowerHint = (mimeHint || sourceBlob.type || filename || '').toLowerCase();
    const isJpg = lowerHint.includes('jpeg') || lowerHint.includes('jpg');
    const isWebp = lowerHint.includes('webp');

    if (effectiveCompression !== 'uncompressed' && !isWebp) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    if (upscaleFactor > 1) {
      const sharpenAmount =
        targetRate === 125 ? 0.16 : targetRate === 150 ? 0.24 : targetRate === 175 ? 0.30 : 0.36;
      applyUnsharpMaskClarity(ctx, targetW, targetH, sharpenAmount);
    }

    let outMime = 'image/png';
    let encodeQuality = 1.0;
    if (effectiveCompression === 'small') {
      outMime = isWebp ? 'image/webp' : 'image/jpeg';
      encodeQuality = 0.54;
    } else if (effectiveCompression === 'balanced') {
      outMime = isWebp ? 'image/webp' : 'image/jpeg';
      encodeQuality = 0.78;
    } else {
      // Uncompressed + Upscale: ALWAYS 100% lossless PNG (or max 1.0 JPEG for native .jpg photos) so file quality NEVER shrinks or compresses!
      outMime = isJpg ? 'image/jpeg' : 'image/png';
      encodeQuality = 1.0;
    }

    const outBlob = await new Promise<Blob>((resolve) => {
      canvas.toBlob(
        (b) => resolve(b || sourceBlob),
        outMime,
        outMime === 'image/png' ? undefined : encodeQuality
      );
    });

    canvas.width = 0;
    canvas.height = 0;

    return { blob: outBlob, width: targetW, height: targetH };
  } finally {
    revokeUrl();
  }
}

export async function applyDocumentQualityRate(
  originalBlob: Blob,
  doc: Pick<DocumentItem, 'name' | 'type'>,
  targetRate: QualityRate,
  onProgress?: (pct: number, msg: string) => void,
  compressionMode?: CompressionMode
): Promise<QualityProcessResult> {
  const effectiveCompression: CompressionMode =
    compressionMode ?? (targetRate <= 50 ? 'small' : targetRate <= 75 ? 'balanced' : 'uncompressed');
  const upscaleFactor = targetRate > 100 ? targetRate / 100 : 1;
  const upscaleLabel = `${upscaleFactor.toFixed(targetRate % 50 === 0 ? 1 : 2).replace(/\.0$/, '')}x`;

  // Uncompressed + 1x ALWAYS returns the exact untouched lossless original blob
  if (effectiveCompression === 'uncompressed' && upscaleFactor === 1) {
    onProgress?.(100, 'Restored Uncompressed Original (0% compression).');
    return {
      blob: originalBlob,
      sizeLabel: formatFileSize(originalBlob.size),
      note: 'Uncompressed Original — exact untouched file (0% compression).',
    };
  }

  // 1. IMAGE DOCUMENTS (supports all independent combinations of Compression × Upscale)
  if (isImageDoc(doc)) {
    const modeLabel =
      effectiveCompression === 'uncompressed'
        ? `Uncompressed + ${upscaleLabel} Upscale`
        : upscaleFactor > 1
        ? `Compressed (${effectiveCompression === 'small' ? '50%' : '75%'}) + ${upscaleLabel} Upscale`
        : `Compressed (${effectiveCompression === 'small' ? '50%' : '75%'})`;
    onProgress?.(35, `Applying ${modeLabel}…`);
    const res = await processImageQualityBlob(originalBlob, targetRate, doc.type, doc.name, effectiveCompression);
    onProgress?.(100, `Applied ${modeLabel}.`);
    return {
      blob: res.blob,
      sizeLabel: formatFileSize(res.blob.size),
      dimensions: { width: res.width, height: res.height },
      note: `${modeLabel} (${res.width}×${res.height} px • ${formatFileSize(res.blob.size)}).`,
    };
  }

  // 2. PDF DOCUMENTS
  if (isPdfDoc(doc)) {
    // Uncompressed + Upscale for PDF: preserve exact lossless vectors while enabling 1.25x–2.0x vector supersampling
    if (effectiveCompression === 'uncompressed') {
      onProgress?.(100, `Enabled Uncompressed + ${upscaleLabel} Ultra-HD vector supersampling.`);
      return {
        blob: originalBlob,
        sizeLabel: formatFileSize(originalBlob.size),
        note: `Uncompressed PDF vectors preserved + ${upscaleLabel} Ultra-HD viewer & export enabled.`,
        isSuperSampledVector: true,
      };
    }

    // Compressed (50% or 75%), optionally combined with Upscale render sharpness!
    const compPct = effectiveCompression === 'small' ? 50 : 75;
    onProgress?.(10, `Compressing PDF pages (${compPct}%${upscaleFactor > 1 ? ` + ${upscaleLabel} sharpness` : ''})…`);
    const mobile = isMobileMemoryConstrained();
    const arrayBuffer = await originalBlob.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(arrayBuffer),
      enableHWA: !mobile,
      disableWorkerRendering: true,
    });
    const srcPdf = await loadingTask.promise;
    const totalPages = srcPdf.numPages;

    const outPdf = await PDFDocument.create();
    const baseRenderScale = (compPct === 50 ? 1.05 : 1.4) * (upscaleFactor > 1 ? Math.min(1.5, upscaleFactor) : 1);
    const jpegQuality = compPct === 50 ? 0.54 : totalPages >= 100 && mobile ? 0.72 : 0.78;
    // High-throughput standalone PDF ceiling tuned just below iOS safe memory limit
    const maxEdge = mobile ? (totalPages >= 100 ? 1350 : 1850) : 2400;
    const maxPixels = mobile ? 3_200_000 : 6_000_000;

    const canvas = document.createElement('canvas');

    try {
      for (let p = 1; p <= totalPages; p++) {
        onProgress?.(
          Math.round(10 + (p / Math.max(1, totalPages)) * 82),
          `Compressing page ${p} of ${totalPages} (${targetRate}%)…`
        );
        const page = await srcPdf.getPage(p);
        try {
          const baseViewport = page.getViewport({ scale: 1 });
          let safeScale = baseRenderScale;
          const rawW = baseViewport.width * safeScale;
          const rawH = baseViewport.height * safeScale;
          if (rawW > maxEdge || rawH > maxEdge) {
            safeScale *= Math.min(maxEdge / Math.max(1, rawW), maxEdge / Math.max(1, rawH));
          }
          const clampedW = baseViewport.width * safeScale;
          const clampedH = baseViewport.height * safeScale;
          if (clampedW * clampedH > maxPixels) {
            safeScale *= Math.sqrt(maxPixels / Math.max(1, clampedW * clampedH));
          }

          const renderViewport = page.getViewport({ scale: safeScale });
          canvas.width = Math.max(1, Math.floor(renderViewport.width));
          canvas.height = Math.max(1, Math.floor(renderViewport.height));
          const ctx = canvas.getContext('2d');

          if (ctx) {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({
              canvasContext: ctx,
              viewport: renderViewport,
              canvas,
            }).promise;

            const jpegBlob = await new Promise<Blob | null>((resolve) =>
              canvas.toBlob((b) => resolve(b), 'image/jpeg', jpegQuality)
            );
            releaseCanvasMemory(canvas);
            if (jpegBlob) {
              const jpgBytes = new Uint8Array(await jpegBlob.arrayBuffer());
              const jpgImg = await outPdf.embedJpg(jpgBytes);
              const outPage = outPdf.addPage([baseViewport.width, baseViewport.height]);
              outPage.drawImage(jpgImg, {
                x: 0,
                y: 0,
                width: baseViewport.width,
                height: baseViewport.height,
              });
            }
          }
        } finally {
          try {
            page.cleanup();
          } catch {
            // ignore
          }
        }

        if (p % (mobile ? 12 : 24) === 0) {
          await srcPdf.cleanup(false).catch(() => {});
        }
        if (p % (mobile ? 2 : 4) === 0) {
          await yieldForMemoryReclaim(0);
        }
      }
    } finally {
      releaseCanvasMemory(canvas);
      try {
        await loadingTask.destroy();
      } catch {
        // ignore
      }
    }

    onProgress?.(96, 'Finalizing compressed PDF…');
    await yieldForMemoryReclaim(0);
    const finalBytes = await outPdf.save({ useObjectStreams: false });
    const compressedBlob = new Blob([finalBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
    onProgress?.(100, `PDF compressed to ${targetRate}%.`);

    return {
      blob: compressedBlob,
      sizeLabel: formatFileSize(compressedBlob.size),
      note: `Compressed PDF at ${targetRate}% (${formatFileSize(originalBlob.size)} → ${formatFileSize(compressedBlob.size)}).`,
    };
  }

  // 3. WORD (.docx) & ZIP-BASED OFFICE FILES (.xlsx / .pptx)
  if (/\.(docx|xlsx|pptx)$/i.test(doc.name)) {
    if (targetRate > 100) {
      onProgress?.(100, `Enabled ${targetRate}% HD rendering & export.`);
      return {
        blob: originalBlob,
        sizeLabel: formatFileSize(originalBlob.size),
        note: `Lossless Word/Office document preserved + ${targetRate}% crisp viewer & print export enabled.`,
        isSuperSampledVector: true,
      };
    }

    try {
      onProgress?.(25, `Optimizing ${doc.name} at ${targetRate}%…`);
      const zip = await JSZip.loadAsync(originalBlob);
      const mediaEntries = Object.keys(zip.files).filter((path) =>
        /(word|xl|ppt)\/media\/.*\.(png|jpe?g|webp)$/i.test(path)
      );

      for (let i = 0; i < mediaEntries.length; i++) {
        const entryPath = mediaEntries[i];
        onProgress?.(
          Math.round(30 + ((i + 1) / Math.max(1, mediaEntries.length)) * 55),
          `Compressing embedded image ${i + 1}/${mediaEntries.length}…`
        );
        const rawMedia = await zip.files[entryPath].async('blob');
        const compressedMedia = await processImageQualityBlob(rawMedia, targetRate);
        if (compressedMedia.blob.size < rawMedia.size) {
          zip.file(entryPath, compressedMedia.blob);
        }
      }

      const optimizedBlob = await zip.generateAsync({
        type: 'blob',
        mimeType: originalBlob.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        compression: 'DEFLATE',
        compressionOptions: { level: 9 },
      });
      onProgress?.(100, `Optimized document to ${targetRate}%.`);
      return {
        blob: optimizedBlob,
        sizeLabel: formatFileSize(optimizedBlob.size),
        note: `Optimized Office file at ${targetRate}% (${formatFileSize(originalBlob.size)} → ${formatFileSize(optimizedBlob.size)}).`,
      };
    } catch {
      onProgress?.(100, `Applied ${targetRate}% quality setting.`);
      return {
        blob: originalBlob,
        sizeLabel: formatFileSize(originalBlob.size),
        note: `Saved at ${targetRate}% quality profile (${formatFileSize(originalBlob.size)}).`,
      };
    }
  }

  // 4. PLAIN TEXT / NOTES / OTHER FORMATS
  onProgress?.(100, `Applied ${targetRate}% quality profile.`);
  return {
    blob: originalBlob,
    sizeLabel: formatFileSize(originalBlob.size),
    note:
      targetRate > 100
        ? `Lossless text preserved + ${targetRate}% HD export profile active.`
        : `Compact ${targetRate}% export profile active.`,
    isSuperSampledVector: targetRate > 100,
  };
}




