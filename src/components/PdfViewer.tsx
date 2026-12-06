import { createPolyfilledPdfWorker, registerSharedPdfProxy } from '../utils/pdfPolyfills';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/types/src/display/api';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import {
  AlertCircle,
  RefreshCw,
  Copy,
  Check,
  Bookmark,
  BookmarkCheck,
  Highlighter,
  Square,
  Circle,
  RectangleHorizontal,
  MousePointer2,
  Type,
  Undo2,
  ClipboardPaste,
  Trash2,
  Download,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  CheckSquare,
  CircleDot,
  SlidersHorizontal,
  X,
  Printer,
  RotateCcw,
  RotateCw,
  Minus,
  Plus,
  HardDrive,
  Stamp,
  PenTool,
  Underline,
  Strikethrough,
  StickyNote,
  ShieldAlert,
  Ruler,
  LayoutGrid,
  BookOpen,
  FileText,
  Sparkles,
  ScanText,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Wand2,
  Lock,
} from 'lucide-react';
import {
  DEFAULT_FORM_SHAPE_SIZES,
  FORM_SHAPE_MAX_HEIGHT_PT,
  FORM_SHAPE_MAX_WIDTH_PT,
  FORM_SHAPE_MIN_PT,
  FormAlignMode,
  FormShapeSizePrefs,
  PDFStudioModule,
  PdfHighlightAnnotation,
  PdfShapeAnnotation,
  PdfStudioAnnotation,
  PdfTypedTextBlock,
  READING_THEME_STYLES,
  ReadingPageStyle,
  StudyBookmark,
  TypingTextAlign,
  clampFormShapeDimension,
  loadFormShapeSizePrefs,
  saveFormShapeSizePrefs,
} from '../utils/pdfStudioEngine';
import { sanitizeExtractedText, triggerDownload, type QualityRate } from '../utils/documentEngine';
import {
  BASIC_FONT_COLORS,
  CURSIVE_FONT_OPTIONS,
  STAMP_PRESETS,
  buildReflowSectionsFromPages,
  formatPdfMeasurement,
  hexColorToPdfRgb,
  loadLastReadingPage,
  loadSavedPrintedName,
  loadSavedSignatures,
  renderStyledTextToPngDataUrl,
  saveLastReadingPage,
  tryAutoStraightenStroke,
  type MeasureUnit,
  type PdfInkPoint,
  type PdfInkStroke,
  type PdfMeasurementItem,
  type PdfRedactionBox,
  type PdfSignaturePlacement,
  type PdfStampItem,
  type PdfStickyNote,
  type PdfTextMarkup,
} from '../utils/pdfProExtras';
import { detectFormFieldsOnPage, type DetectedFormField } from '../utils/pdfFormDetector';
import { PdfPageThumbnailsDrawer } from './PdfPageThumbnailsDrawer';
import { PdfLiquidReflowView } from './PdfLiquidReflowView';
import type { FormFillerLaunchOptions } from './FormFillerModal';
import type { TtsFollowAlongMode } from '../utils/ttsEngine';

import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

try {
  if (typeof pdfWorkerUrl === 'string' && pdfWorkerUrl.length > 0) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  }
} catch {}

type StudioToolMode =
  | 'select'
  | 'pen'
  | 'highlight'
  | 'underline'
  | 'strikethrough'
  | 'sticky-note'
  | 'rectangle'
  | 'square'
  | 'circle'
  | 'quick-box'
  | 'quick-circle'
  | 'type'
  | 'signature'
  | 'stamp'
  | 'redact'
  | 'measure';

export interface PdfSearchStats {
  totalMatches: number;
  activeMatchIndex: number;
  activePage: number | null;
  searching: boolean;
}

export interface PdfTtsFollowAlongPayload {
  active: boolean;
  mode: TtsFollowAlongMode;
  autoScroll?: boolean;
  autoPageTurn?: boolean;
  wordIndex: number;
  currentWord: string;
  currentSentence: string;
  contextPhrase: string;
  activeWordIndexInContext?: number;
  targetPageNumber?: number;
  pageWordOffset?: number;
  pageWordCount?: number;
}

interface PdfViewerProps {
  documentId?: string;
  fileBlob: Blob;
  blobUrl?: string;
  fileName: string;
  zoomLevel: number;
  rotation: number;
  currentPage: number;
  onPageChange: (page: number) => void;
  onPageCountLoaded?: (count: number) => void;
  onNotify?: (message: string, type?: 'success' | 'info' | 'error') => void;
  extractedPages?: string[];
  signatures?: { name: string; date: string; page: number }[];
  onPrint?: () => void;
  onSaveEditedPdf?: (newBlob: Blob) => void;
  onProvideLatestBlobRef?: React.MutableRefObject<(() => Promise<Blob | null>) | null>;
  onRequestSaveAs?: (blob: Blob, filename: string) => void;
  onOpenWatermark?: () => void;
  onOpenSignatureModal?: () => void;
  onOpenFormFillerModal?: () => void;
  onOpenPageManager?: () => void;
  pendingSignature?: { dataUrl: string; label?: string; nonce: number } | null;
  onConsumePendingSignature?: () => void;
  formFillerRequest?: { options: FormFillerLaunchOptions; nonce: number } | null;
  onConsumeFormFillerRequest?: () => void;
  qualityRate?: QualityRate;
  searchQuery?: string;
  searchMatchIndex?: number;
  searchJumpNonce?: number;
  searchHighlightVisible?: boolean;
  onDismissSearchHighlight?: () => void;
  onStepSearchMatch?: (delta: number) => void;
  onSearchStatsChange?: (stats: PdfSearchStats) => void;
  ttsFollowAlong?: PdfTtsFollowAlongPayload | null;
  onAutoDisableFollowAlong?: () => void;
  isVaultEncrypted?: boolean;
  onDownloadVaultEncrypted?: () => void;
}

const READING_THEMES: ReadingPageStyle[] = ['modern', 'vintage', 'sepia', 'night'];

const HIGHLIGHT_SWATCHES = [
  { name: 'Yellow', hex: '#FFF59D' },
  { name: 'Green', hex: '#A5D6A7' },
  { name: 'Pink', hex: '#F48FB1' },
  { name: 'Blue', hex: '#90CAF9' },
];

const SHAPE_COLORS = BASIC_FONT_COLORS.map((c) => ({ name: c.label, hex: c.hex }));

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return [r, g, b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    return [r, g, b];
  }
  return [0.07, 0.09, 0.15];
}

async function copyTextToClipboardSafe(text: string): Promise<boolean> {
  const clean = text.trim();
  if (!clean) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(clean);
      return true;
    }
  } catch {
    // Fallback below handles Android Firefox / iframe restrictions
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = clean;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, clean.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function getSelectedTextWithin(container?: HTMLElement | null): string {
  try {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return '';
    const txt = sel.toString().trim();
    if (!txt) return '';
    if (!container) return txt;
    const anchor = sel.anchorNode;
    const focus = sel.focusNode;
    if ((anchor && container.contains(anchor)) || (focus && container.contains(focus))) {
      return txt;
    }
    return '';
  } catch {
    return '';
  }
}

// Single shared pre-warmed PDF.js Web Worker so:
// 1) The 1.3 MB worker downloads & boots in the background at app startup (eliminating the 5-10s first-PDF delay).
// 2) Opening/switching multiple PDFs reuses ONE worker instead of spawning 6 workers and OOM-crashing mobile browsers.
let sharedPdfWorker: pdfjsLib.PDFWorker | null = null;

export function getSharedPdfWorker(): pdfjsLib.PDFWorker {
  if (sharedPdfWorker && !sharedPdfWorker.destroyed) {
    return sharedPdfWorker;
  }
  const polyPort = createPolyfilledPdfWorker(pdfWorkerUrl);
  sharedPdfWorker = polyPort ? new pdfjsLib.PDFWorker({ port: polyPort as any }) : new pdfjsLib.PDFWorker();
  return sharedPdfWorker;
}

/**
 * Eagerly boots the shared PDF.js Web Worker on app startup so the very first PDF opens immediately.
 */
export function warmPdfWorker(): void {
  if (typeof window === 'undefined') return;
  try {
    getSharedPdfWorker();
  } catch {
    // Worker will lazily initialize on demand if eager boot is unavailable
  }
}

/**
 * Zero-copy range transport over a local File/Blob using Blob.slice().
 * Lets PDF.js read ONLY the ~64 KB XRef trailer + Page 1 chunk instead of loading
 * a 50+ MB PDF entirely into JS RAM before painting Page 1.
 */
class BlobRangeTransport extends pdfjsLib.PDFDataRangeTransport {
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
        if (this.aborted) return;
        this.onDataRange(safeBegin, new Uint8Array(buf));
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

function isMobilePdfDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isTouch = typeof navigator !== 'undefined' && Number(navigator.maxTouchPoints || 0) > 0;
  const hasCoarsePointer = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  const isSmallScreen =
    typeof screen !== 'undefined' && Math.min(screen.width || 1920, screen.height || 1080) <= 850;
  const isIpadOs = typeof navigator !== 'undefined' && /Mac/i.test(ua) && isTouch;
  const isMobileUA = /iPhone|iPad|iPod|Android|Mobile/i.test(ua);
  return isMobileUA || isIpadOs || ((isTouch || hasCoarsePointer) && isSmallScreen) || window.innerWidth < 768;
}

// Strict mobile-safe LRU cache of parsed PDFDocumentProxy instances
const MAX_CACHED_PDF_DOCS = isMobilePdfDevice() ? 2 : 3;
const pdfKeyCache = new Map<string, PDFDocumentProxy>();
const pdfInFlightLoads = new Map<string, Promise<PDFDocumentProxy>>();
const pdfAspectRatioCache = new Map<string, number>();

function getPdfCacheKey(fileBlob: Blob, fileName: string): string {
  return `${fileName}::${fileBlob.size}::${fileBlob.type}`;
}

function getCachedPdfDocument(fileBlob: Blob, fileName: string): PDFDocumentProxy | undefined {
  const key = getPdfCacheKey(fileBlob, fileName);
  const byKey = pdfKeyCache.get(key);
  if (byKey) {
    pdfKeyCache.delete(key);
    pdfKeyCache.set(key, byKey);
  }
  return byKey;
}

function setCachedPdfDocument(fileBlob: Blob, fileName: string, doc: PDFDocumentProxy): void {
  const key = getPdfCacheKey(fileBlob, fileName);
  if (pdfKeyCache.has(key)) {
    pdfKeyCache.delete(key);
  }
  pdfKeyCache.set(key, doc);
  while (pdfKeyCache.size > MAX_CACHED_PDF_DOCS) {
    const oldestKey = pdfKeyCache.keys().next().value;
    if (!oldestKey || oldestKey === key) break;
    const evicted = pdfKeyCache.get(oldestKey);
    pdfKeyCache.delete(oldestKey);
    pdfAspectRatioCache.delete(oldestKey);
    // Flush evicted doc caches cleanly without killing the shared PDF worker
    try {
      void evicted?.cleanup(false)?.catch?.(() => {});
    } catch {
      // ignore
    }
  }
}

// For PDFs up to 100 MB, direct worker buffer loading is instantaneous (5-10x faster).
// Giant 100+ MB PDFs use range streaming to keep memory strictly bounded.
const RANGE_STREAM_THRESHOLD_BYTES = 100 * 1024 * 1024; // 100 MB
const RANGE_CHUNK_SIZE_BYTES = 262144; // 256 KB chunks

async function loadAndCachePdfDocument(
  fileBlob: Blob,
  fileName: string,
  _blobUrl?: string,
  password?: string
): Promise<PDFDocumentProxy> {
  const existing = getCachedPdfDocument(fileBlob, fileName);
  if (existing) return existing;

  const key = getPdfCacheKey(fileBlob, fileName);
  if (!password) {
    const inFlight = pdfInFlightLoads.get(key);
    if (inFlight) return inFlight;
  }

  const isPasswordError = (e: unknown): boolean =>
    Boolean(e && typeof e === 'object' && ((e as any).name === 'PasswordException' || (e as any).code === 1 || (e as any).code === 2));

  const awaitWithTimeout = async <T,>(task: any, p: Promise<T>, ms: number): Promise<T> => {
    let timerId: number | undefined;
    try {
      return await Promise.race([
        p,
        new Promise<T>((_, reject) => {
          timerId = window.setTimeout(() => {
            try {
              task?.destroy?.();
            } catch {}
            reject(new Error('PDF worker load timed out'));
          }, ms);
        }),
      ]);
    } finally {
      if (timerId !== undefined) window.clearTimeout(timerId);
    }
  };

  const promise = (async () => {
    let pdf: PDFDocumentProxy;
    try {
      const useHwa = !isMobilePdfDevice();
      if (fileBlob.size > RANGE_STREAM_THRESHOLD_BYTES) {
        // Range streaming for massive 100+ MB files
        const headBuf = await fileBlob.slice(0, RANGE_CHUNK_SIZE_BYTES).arrayBuffer();
        const rangeTransport = new BlobRangeTransport(fileBlob, new Uint8Array(headBuf));
        const task = pdfjsLib.getDocument({
          range: rangeTransport,
          rangeChunkSize: RANGE_CHUNK_SIZE_BYTES,
          disableAutoFetch: true,
          disableStream: true,
          disableWorkerRendering: true,
          enableHWA: useHwa,
          useSystemFonts: true,
          worker: getSharedPdfWorker(),
          ...(password ? { password } : {}),
        });
        pdf = await awaitWithTimeout(task, task.promise, 15000);
      } else {
        const buffer = await fileBlob.arrayBuffer();
        const task = pdfjsLib.getDocument({
          data: new Uint8Array(buffer),
          disableWorkerRendering: true,
          enableHWA: useHwa,
          useSystemFonts: true,
          worker: getSharedPdfWorker(),
          ...(password ? { password } : {}),
        });
        pdf = await awaitWithTimeout(task, task.promise, 12000);
      }
    } catch (err) {
      if (isPasswordError(err)) throw err;
      console.warn('Primary PDF load attempt failed, retrying with fresh worker fallback:', err);
      try {
        sharedPdfWorker?.destroy();
      } catch {}
      sharedPdfWorker = null;
      const useHwa = !isMobilePdfDevice();
      try {
        const buffer = await fileBlob.arrayBuffer();
        const task = pdfjsLib.getDocument({
          data: new Uint8Array(buffer),
          disableWorkerRendering: true,
          enableHWA: useHwa,
          useSystemFonts: true,
          worker: getSharedPdfWorker(),
          ...(password ? { password } : {}),
        });
        pdf = await awaitWithTimeout(task, task.promise, 12000);
      } catch (fallbackErr) {
        if (isPasswordError(fallbackErr)) throw fallbackErr;
        console.warn('Worker fallback failed, loading PDF on main thread context:', fallbackErr);
        const buffer = await fileBlob.arrayBuffer();
        const prevWorkerSrc = pdfjsLib.GlobalWorkerOptions.workerSrc;
        try {
          pdfjsLib.GlobalWorkerOptions.workerSrc = '';
          const task = pdfjsLib.getDocument({
            data: new Uint8Array(buffer),
            disableWorkerRendering: true,
            enableHWA: useHwa,
            useSystemFonts: true,
            ...(password ? { password } : {}),
          });
          pdf = await task.promise;
        } finally {
          pdfjsLib.GlobalWorkerOptions.workerSrc = prevWorkerSrc;
        }
      }
    }

    setCachedPdfDocument(fileBlob, fileName, pdf);
    registerSharedPdfProxy(fileBlob, pdf);

    // Pre-warm Page 1 dictionary & aspect ratio immediately in worker
    pdf
      .getPage(1)
      .then((p1) => {
        const vp = p1.getViewport({ scale: 1 });
        if (vp.width > 0 && vp.height > 0) {
          pdfAspectRatioCache.set(key, vp.width / vp.height);
        }
      })
      .catch(() => {});

    return pdf;
  })();

  pdfInFlightLoads.set(key, promise);
  promise.finally(() => {
    pdfInFlightLoads.delete(key);
  });

  return promise;
}

/**
 * Speculatively pre-parses a PDF in the shared background worker (using 64 KB range chunks — zero RAM spike)
 * so tapping "Continue & Open PDF" renders Page 1 near-instantaneously.
 */
export function preloadPdfDocument(fileBlob: Blob, fileName: string, blobUrl?: string): void {
  void loadAndCachePdfDocument(fileBlob, fileName, blobUrl).catch(() => {});
}

function findScrollParent(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement || null;
  const winH = typeof window !== 'undefined' ? window.innerHeight || 900 : 900;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if (overflowY === 'auto' || overflowY === 'scroll') {
      const rect = node.getBoundingClientRect();
      // Only treat an ancestor as the scroll container if it is genuinely height-constrained to the viewport
      // AND actually overflows vertically. An unconstrained flex child with overflow-y:auto that grows to
      // 100,000px does NOT scroll (window scrolls instead) — returning it breaks IntersectionObserver & scroll events!
      const isViewportBounded = rect.height > 80 && rect.height <= winH + 24;
      const actuallyOverflows = node.scrollHeight > node.clientHeight + 24;
      if (isViewportBounded && actuallyOverflows) {
        return node;
      }
    }
    node = node.parentElement;
  }
  return null;
}

function buildCappedPageWindow(centerPage: number, totalPages: number, isMobile: boolean): Set<number> {
  const safeTotal = Math.max(1, totalPages);
  const safeCenter = Math.max(1, Math.min(safeTotal, centerPage || 1));
  const padBefore = isMobile ? 1 : 2;
  const padAfter = isMobile ? 2 : 3;
  const start = Math.max(1, safeCenter - padBefore);
  const end = Math.min(safeTotal, safeCenter + padAfter);
  const next = new Set<number>();
  for (let p = start; p <= end; p++) {
    next.add(p);
  }
  return next;
}

const EMPTY_ANNOTATIONS: PdfStudioAnnotation[] = [];
const EMPTY_TEXT_BLOCKS: PdfTypedTextBlock[] = [];
const EMPTY_IDS: string[] = [];

class PageRenderQueue {
  private active = 0;
  private readonly maxConcurrent = isMobilePdfDevice() ? 1 : 3;
  private isCleaningUp = false;
  private pendingCleanup: (() => Promise<void>) | null = null;
  private queue: Array<{
    id: string;
    priority: number;
    run: () => Promise<void>;
    cancelled: boolean;
  }> = [];

  enqueue(id: string, run: () => Promise<void>, priority = 1000): () => void {
    this.queue = this.queue.filter((item) => item.id !== id);
    const entry = { id, priority, run, cancelled: false };
    // Insert sorted by lowest priority number first so Page 1 / nearest visible page ALWAYS renders first
    const insertAt = this.queue.findIndex((item) => item.priority > priority);
    if (insertAt === -1) {
      this.queue.push(entry);
    } else {
      this.queue.splice(insertAt, 0, entry);
    }
    this.pump();

    return () => {
      entry.cancelled = true;
      this.queue = this.queue.filter((item) => item !== entry);
    };
  }

  /**
   * Runs a PDF.js cleanup barrier ONLY when 0 render tasks are active (and pauses new renders for ~5ms),
   * so pdfDoc.cleanup(true) never throws or interferes with active pages while closing leaked GPU ImageBitmaps.
   */
  scheduleExclusiveCleanup(run: () => Promise<void>): void {
    this.pendingCleanup = run;
    this.pump();
  }

  private pump() {
    if (this.isCleaningUp) return;

    if (this.pendingCleanup) {
      if (this.active > 0) return; // Wait for the 1-2 in-flight renders to finish cleanly
      const cleanupFn = this.pendingCleanup;
      this.pendingCleanup = null;
      this.isCleaningUp = true;
      Promise.resolve()
        .then(() => cleanupFn())
        .catch(() => {})
        .finally(() => {
          this.isCleaningUp = false;
          this.pump();
        });
      return;
    }

    while (this.active < this.maxConcurrent && this.queue.length > 0) {
      const next = this.queue.shift();
      if (!next || next.cancelled) continue;
      this.active += 1;
      Promise.resolve()
        .then(() => {
          if (!next.cancelled) return next.run();
        })
        .catch(() => {})
        .finally(() => {
          this.active -= 1;
          this.pump();
        });
    }
  }

  clear() {
    for (const item of this.queue) {
      item.cancelled = true;
    }
    this.queue = [];
    this.pendingCleanup = null;
  }
}

interface PageDimensions {
  pdfWidth: number;
  pdfHeight: number;
  cssWidth: number;
  cssHeight: number;
}

interface ExtractedPdfTextSegment {
  text: string;
  charStart: number;
  charEnd: number;
  x: number;
  width: number;
}

interface ExtractedPdfTextLine {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  segments?: ExtractedPdfTextSegment[];
}

let pdfProportionalMeasureCtx: CanvasRenderingContext2D | null | undefined = undefined;

function measureProportionalTextWidth(text: string): number {
  if (!text) return 0;
  if (pdfProportionalMeasureCtx === undefined && typeof document !== 'undefined') {
    try {
      const c = document.createElement('canvas');
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.font = '400 100px Helvetica, Arial, -apple-system, BlinkMacSystemFont, sans-serif';
        pdfProportionalMeasureCtx = ctx;
      } else {
        pdfProportionalMeasureCtx = null;
      }
    } catch {
      pdfProportionalMeasureCtx = null;
    }
  }
  if (pdfProportionalMeasureCtx) {
    return pdfProportionalMeasureCtx.measureText(text).width;
  }
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/[ilI1.,;:'"`!| ]/.test(ch)) total += 0.34;
    else if (/[fjtJr()[\]{}\-\/]/.test(ch)) total += 0.44;
    else if (/[mwMW@%]/.test(ch)) total += 0.88;
    else if (/[A-Z]/.test(ch)) total += 0.72;
    else total += 0.56;
  }
  return total * 100;
}

function measureCharXOnLine(line: ExtractedPdfTextLine, rawCharIdx: number): number {
  const fullText = line.text || '';
  const len = fullText.length;
  if (len === 0) return line.x;
  const charIdx = Math.max(0, Math.min(len, rawCharIdx));
  if (charIdx === 0) return line.x;
  if (charIdx === len) return line.x + line.width;

  const segs = line.segments;
  if (segs && segs.length > 0) {
    for (let s = 0; s < segs.length; s++) {
      const seg = segs[s];
      if (charIdx < seg.charStart) {
        // charIdx falls inside an inserted space gap before this segment
        if (s > 0) {
          const prev = segs[s - 1];
          const gapSpan = Math.max(1, seg.charStart - prev.charEnd);
          const t = (charIdx - prev.charEnd) / gapSpan;
          return prev.x + prev.width + t * Math.max(0, seg.x - (prev.x + prev.width));
        }
        return seg.x;
      }
      if (charIdx <= seg.charEnd) {
        if (charIdx === seg.charStart) return seg.x;
        if (charIdx === seg.charEnd) return seg.x + seg.width;
        const rel = charIdx - seg.charStart;
        const totalW = measureProportionalTextWidth(seg.text);
        const prefixW = measureProportionalTextWidth(seg.text.slice(0, rel));
        const ratio =
          totalW > 0 ? prefixW / totalW : rel / Math.max(1, seg.text.length);
        return seg.x + ratio * seg.width;
      }
    }
    const lastSeg = segs[segs.length - 1];
    return lastSeg.x + lastSeg.width;
  }

  const totalW = measureProportionalTextWidth(fullText);
  const prefixW = measureProportionalTextWidth(fullText.slice(0, charIdx));
  const ratio = totalW > 0 ? prefixW / totalW : charIdx / len;
  return line.x + ratio * line.width;
}

interface InlineEditSession {
  id?: string;
  sourceLineId?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  text: string;
  maskBackground: boolean;
  maskWidth?: number;
  maskHeight?: number;
}

interface PdfPageCanvasProps {
  pdf: PDFDocumentProxy;
  renderQueue: PageRenderQueue;
  pageNumber: number;
  totalPages: number;
  defaultAspectRatio: number;
  inWindow: boolean;
  zoomLevel: number;
  rotation: number;
  readingFilter: string;
  studioActive: boolean;
  activeTool: StudioToolMode;
  annotations: PdfStudioAnnotation[];
  textBlocks: PdfTypedTextBlock[];
  selectedIds: string[];
  focusedHighlightId: string | null;
  highlightColor: string;
  highlightLabel: string;
  shapeStrokeColor: string;
  shapeFillColor: string;
  shapeFillOpacity: number;
  shapeTransparentFill: boolean;
  formShapeSizes: FormShapeSizePrefs;
  typingFontSize: number;
  typingFontFamily: string;
  typingFontColor: string;
  penColor: string;
  penWidth: number;
  autoStraightenPen: boolean;
  markupColor: string;
  measureKind: 'distance' | 'area';
  measureUnit: MeasureUnit;
  measureScale: number;
  inkStrokes: PdfInkStroke[];
  textMarkups: PdfTextMarkup[];
  stickyNotes: PdfStickyNote[];
  stampItems: PdfStampItem[];
  signaturePlacements: PdfSignaturePlacement[];
  redactionBoxes: PdfRedactionBox[];
  measurements: PdfMeasurementItem[];
  formFields: DetectedFormField[];
  activeFormFieldId: string | null;
  formFillerActive: boolean;
  formFillerMarkStyle: 'check' | 'bubble';
  onRegisterPageSurface?: (
    pageNumber: number,
    data: { canvas: HTMLCanvasElement; pdfWidth: number; pdfHeight: number; textLines: ExtractedPdfTextLine[] } | null
  ) => void;
  onAddInkStroke: (stroke: PdfInkStroke) => void;
  onDeleteInkStroke: (id: string) => void;
  onAddTextMarkup: (markup: PdfTextMarkup) => void;
  onDeleteTextMarkup: (id: string) => void;
  onAddStickyNote: (pageNumber: number, x: number, y: number) => void;
  onUpdateStickyNote: (id: string, patch: Partial<PdfStickyNote>) => void;
  onDeleteStickyNote: (id: string) => void;
  onPlaceStamp: (pageNumber: number, x: number, y: number) => void;
  onUpdateStamp: (id: string, patch: Partial<PdfStampItem>) => void;
  onDeleteStamp: (id: string) => void;
  onPlaceSignature: (pageNumber: number, x: number, y: number) => void;
  onUpdateSignature: (id: string, patch: Partial<PdfSignaturePlacement>) => void;
  onDeleteSignature: (id: string) => void;
  onAddRedaction: (box: PdfRedactionBox) => void;
  onDeleteRedaction: (id: string) => void;
  onAddMeasurement: (item: PdfMeasurementItem) => void;
  onDeleteMeasurement: (id: string) => void;
  onUpdateFormField: (id: string, patch: Partial<DetectedFormField>) => void;
  onFocusFormField: (id: string) => void;
  onStepFormField: (delta: number) => void;
  onStampFormSignatureField: (field: DetectedFormField) => void;
  onSelectAnnotation: (pageNumber: number, id: string, multi: boolean) => void;
  onClearSelection: () => void;
  onCreateDragAnnotation: (
    pageNumber: number,
    tool: 'highlight' | 'rectangle' | 'square' | 'circle',
    rect: { x: number; y: number; width: number; height: number },
    wasSingleTap?: boolean,
    capturedText?: string
  ) => void;
  onQuickPlaceShape: (
    pageNumber: number,
    tool: 'quick-box' | 'quick-circle',
    x: number,
    y: number
  ) => void;
  onUpsertInlineTextBlock: (
    pageNumber: number,
    payload: {
      id?: string;
      sourceLineId?: string;
      text: string;
      x: number;
      y: number;
      width: number;
      height: number;
      fontSize: number;
      fontFamily?: string;
      color?: string;
      maskBackground: boolean;
      maskWidth?: number;
      maskHeight?: number;
    }
  ) => void;
  onMoveAnnotation: (pageNumber: number, id: string, isText: boolean, x: number, y: number) => void;
  onResizeShape: (pageNumber: number, id: string, width: number, height: number) => void;
  extractedText?: string;
  signature?: { name: string; date: string; page: number };
  onPageRendered?: (pageNumber: number) => void;
  onNotify?: (message: string, type?: 'success' | 'info' | 'error') => void;
  registerPageElement: (pageNumber: number, el: HTMLDivElement | null) => void;
  qualityRate: QualityRate;
  currentPage?: number;
  renderEpoch?: number;
  isFastScrollingRef?: React.MutableRefObject<boolean>;
  searchHighlightQuery?: string;
  activeSearchOccurrenceOnPage?: number;
  searchScrollNonce?: number;
  totalSearchMatches?: number;
  globalSearchMatchIdx?: number;
  onStepSearchMatch?: (delta: number) => void;
  onDismissSearchHighlight?: () => void;
  totalHighlightsCount?: number;
  focusedHighlightIdx?: number;
  onStepHighlight?: (delta: number) => void;
  onDismissFocusedHighlight?: () => void;
  onCopyAllPages?: () => void;
  ttsFollowAlong?: PdfTtsFollowAlongPayload | null;
  onAutoDisableFollowAlong?: () => void;
}

const PdfPageCanvas: React.FC<PdfPageCanvasProps> = React.memo(({
  pdf,
  renderQueue,
  pageNumber,
  totalPages,
  defaultAspectRatio,
  inWindow,
  zoomLevel,
  rotation,
  readingFilter,
  studioActive,
  activeTool,
  annotations,
  textBlocks,
  selectedIds,
  focusedHighlightId,
  highlightColor,
  shapeStrokeColor,
  shapeFillColor,
  shapeFillOpacity,
  shapeTransparentFill,
  typingFontSize,
  typingFontFamily,
  typingFontColor,
  penColor,
  penWidth,
  autoStraightenPen,
  markupColor,
  measureKind,
  measureUnit,
  measureScale,
  inkStrokes,
  textMarkups,
  stickyNotes,
  stampItems,
  signaturePlacements,
  redactionBoxes,
  measurements,
  formFields,
  activeFormFieldId,
  formFillerActive,
  formFillerMarkStyle,
  onRegisterPageSurface,
  onAddInkStroke,
  onDeleteInkStroke,
  onAddTextMarkup,
  onDeleteTextMarkup,
  onAddStickyNote,
  onUpdateStickyNote,
  onDeleteStickyNote,
  onPlaceStamp,
  onUpdateStamp,
  onDeleteStamp,
  onPlaceSignature,
  onUpdateSignature,
  onDeleteSignature,
  onAddRedaction,
  onDeleteRedaction,
  onAddMeasurement,
  onDeleteMeasurement,
  onUpdateFormField,
  onFocusFormField,
  onStepFormField,
  onStampFormSignatureField,
  onSelectAnnotation,
  onClearSelection,
  onCreateDragAnnotation,
  onQuickPlaceShape,
  onUpsertInlineTextBlock,
  onMoveAnnotation,
  onResizeShape,
  extractedText,
  signature,
  onPageRendered,
  onNotify,
  registerPageElement,
  qualityRate,
  currentPage = 1,
  renderEpoch = 0,
  isFastScrollingRef,
  searchHighlightQuery = '',
  activeSearchOccurrenceOnPage = -1,
  searchScrollNonce = 0,
  totalSearchMatches = 0,
  globalSearchMatchIdx = 0,
  onStepSearchMatch,
  onDismissSearchHighlight,
  totalHighlightsCount = 0,
  focusedHighlightIdx = 0,
  onStepHighlight,
  onDismissFocusedHighlight,
  onCopyAllPages,
  ttsFollowAlong = null,
  onAutoDisableFollowAlong,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const activeSearchBoxRef = useRef<HTMLDivElement>(null);
  const activeFollowAlongBoxRef = useRef<HTMLDivElement>(null);
  const lastFollowAlongScrollKeyRef = useRef<string>('');
  const lastMatchedTokenIdxRef = useRef<number>(-1);
  const lastMatchedWordIndexRef = useRef<number>(-1);
  const userManualScrollUntilRef = useRef<number>(0);
  const followAlongArmedAtRef = useRef<number>(0);
  const autoDisabledOnceRef = useRef<boolean>(false);
  const focusedHighlightBoxRef = useRef<HTMLDivElement>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const renderedKeyRef = useRef<string>('');

  const [isRendered, setIsRendered] = useState(false);
  const [isDraggingOverlay, setIsDraggingOverlay] = useState(false);
  const [copiedPage, setCopiedPage] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<number>(defaultAspectRatio);
  const [pageDims, setPageDims] = useState<PageDimensions>({
    pdfWidth: 612,
    pdfHeight: 792,
    cssWidth: 612,
    cssHeight: 792,
  });

  // Extracted native text lines on this PDF page (loaded lazily ONLY when Edit PDF mode is ON)
  const [pdfTextLines, setPdfTextLines] = useState<ExtractedPdfTextLine[]>([]);
  const extractedLinesCacheRef = useRef<{ key: string; lines: ExtractedPdfTextLine[] } | null>(null);

  // Direct inline click-to-type / click-to-edit state right on the PDF canvas
  const [inlineTyping, setInlineTyping] = useState<InlineEditSession | null>(null);
  const inlineTypingRef = useRef<InlineEditSession | null>(null);
  inlineTypingRef.current = inlineTyping;
  const inlineInputRef = useRef<HTMLTextAreaElement | null>(null);

  // Live drawing preview rect (in PDF points)
  const [draftRect, setDraftRect] = useState<{
    startX: number;
    startY: number;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  // Live freehand pen stroke points (captures Apple Pencil / stylus pressure!)
  const [draftInkPoints, setDraftInkPoints] = useState<PdfInkPoint[] | null>(null);

  // Live measurement drag preview
  const [draftMeasure, setDraftMeasure] = useState<{
    startX: number;
    startY: number;
    endX: number;
    endY: number;
  } | null>(null);

  // Dragging/resizing pro items (signatures, stamps, sticky notes)
  const proDragRef = useRef<{
    kind: 'signature' | 'signature-resize' | 'stamp' | 'sticky-note';
    id: string;
    startPointerX: number;
    startPointerY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  // Register rendered canvas + text lines with parent for offline Easy Form Filler detection
  useEffect(() => {
    if (!onRegisterPageSurface) return;
    if (isRendered && canvasRef.current && canvasRef.current.width > 0) {
      onRegisterPageSurface(pageNumber, {
        canvas: canvasRef.current,
        pdfWidth: pageDims.pdfWidth,
        pdfHeight: pageDims.pdfHeight,
        textLines: pdfTextLines,
      });
    } else {
      onRegisterPageSurface(pageNumber, null);
    }
    return () => {
      onRegisterPageSurface(pageNumber, null);
    };
  }, [isRendered, pageNumber, pageDims.pdfWidth, pageDims.pdfHeight, pdfTextLines, onRegisterPageSurface]);

  // Active move / resize pointer session
  const dragSessionRef = useRef<
    | {
        mode: 'move';
        id: string;
        isText: boolean;
        startPointerX: number;
        startPointerY: number;
        origX: number;
        origY: number;
      }
    | {
        mode: 'resize';
        id: string;
        handle: 'e' | 's' | 'se';
        lockRatio: boolean;
        startPointerX: number;
        startPointerY: number;
        origW: number;
        origH: number;
      }
    | null
  >(null);

  useEffect(() => {
    setAspectRatio((prev) => (prev === 8.5 / 11 ? defaultAspectRatio : prev));
  }, [defaultAspectRatio]);

  const lastPageProxyRef = useRef<Awaited<ReturnType<PDFDocumentProxy['getPage']>> | null>(null);

  const releaseCanvas = React.useCallback((shrinkBuffer = false) => {
    if (renderTaskRef.current) {
      try {
        renderTaskRef.current.cancel();
      } catch {
        // ignore
      }
      renderTaskRef.current = null;
    }
    if (shrinkBuffer && canvasRef.current) {
      canvasRef.current.width = 0;
      canvasRef.current.height = 0;
      renderedKeyRef.current = '';
    }
  }, []);

  // Safely free off-screen GPU canvas memory & PDF.js page GPU ImageBitmaps when this page unmounts
  useEffect(() => {
    const canvasEl = canvasRef.current;
    return () => {
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
        renderTaskRef.current = null;
      }
      if (canvasEl) {
        canvasEl.width = 0;
        canvasEl.height = 0;
      }
      renderedKeyRef.current = '';
      const pageToClean = lastPageProxyRef.current;
      lastPageProxyRef.current = null;
      if (pageToClean) {
        try {
          const cleaned = pageToClean.cleanup();
          // If a cancelled render task is still unwinding on fast scroll, retry cleanup after 80ms
          // so its GPU ImageBitmaps are guaranteed to be closed via bitmap.close().
          if (!cleaned) {
            window.setTimeout(() => {
              try {
                pageToClean.cleanup();
              } catch {
                // ignore
              }
            }, 80);
          }
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Free off-screen canvas buffers ALWAYS when leaving window (even if a fast scroll cancelled mid-render
  // before setIsRendered(true)), preventing orphaned GPU textures & OOM crashes on mobile browsers.
  // Keep extracted text lines cached in memory (<2 KB per page) so scrolling up and back down never blinks Follow Along highlights.
  useEffect(() => {
    if (!inWindow) {
      releaseCanvas(true);
      if (isRendered) {
        setIsRendered(false);
      }
      const pageToClean = lastPageProxyRef.current;
      lastPageProxyRef.current = null;
      if (pageToClean) {
        try {
          pageToClean.cleanup();
        } catch {
          // ignore
        }
      }
    }
  }, [inWindow, isRendered, releaseCanvas]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!inWindow || !canvas) return;

    const measuredParentW = containerRef.current?.clientWidth || 0;
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const isMobile = isMobilePdfDevice();
    const cardInnerPad = isMobile ? 18 : 26;
    const availableBaseW =
      measuredParentW > 180
        ? Math.min(isMobile ? measuredParentW - cardInnerPad : 840, measuredParentW - cardInnerPad)
        : isMobile
        ? Math.max(240, viewportW - 56)
        : Math.min(840, viewportW - 96);
    const targetCssWidth = Math.max(200, Math.floor(availableBaseW * (zoomLevel / 100)));

    const renderKey = `${zoomLevel}-${rotation}-${qualityRate}-${targetCssWidth}-${renderEpoch}`;
    if (renderedKeyRef.current === renderKey && canvas.width > 0 && canvas.height > 0 && isRendered) {
      onPageRendered?.(pageNumber);
      return;
    }

    let cancelled = false;
    let cancelQueued: (() => void) | null = null;
    const priority = Math.abs(pageNumber - (currentPage || 1));

    const enqueueRender = () => {
      if (cancelled) return;
      cancelQueued = renderQueue.enqueue(
        `p-${pageNumber}-${renderKey}`,
        async () => {
          if (cancelled) return;
          try {
            if (renderTaskRef.current) {
              try {
                renderTaskRef.current.cancel();
              } catch {
                // ignore
              }
              renderTaskRef.current = null;
            }

            const page = await pdf.getPage(pageNumber);
            lastPageProxyRef.current = page;
            if (cancelled) return;

            const baseViewport = page.getViewport({ scale: 1, rotation });
            const pageRatio = baseViewport.width / Math.max(1, baseViewport.height);
            setAspectRatio((prev) => (Math.abs(prev - pageRatio) > 0.005 ? pageRatio : prev));

            const cssScale = targetCssWidth / Math.max(1, baseViewport.width);
            const cssViewport = page.getViewport({ scale: cssScale, rotation });

            // Crisp mobile-safe Retina scaling strictly capped below Android Firefox WebRender GPU limits
            // (~1.45M px = ~5.5 MB max per canvas on mobile, preventing GPU OOM crashes during fast fling scroll)
            const deviceDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 2 : 2;
            const baseCrispDpr = isMobile
              ? Math.max(1.25, Math.min(1.65, deviceDpr * 0.65))
              : Math.max(2, Math.min(3, deviceDpr));
            const qualityScale = (qualityRate || 100) / 100;
            let effectiveDpr = Math.max(0.85, baseCrispDpr * qualityScale);

            const maxEdge = isMobile ? 1400 : 4096;
            const maxPixels = isMobile ? 1_450_000 : 14_000_000;
            const rawW = cssViewport.width * effectiveDpr;
            const rawH = cssViewport.height * effectiveDpr;
            if (rawW > maxEdge || rawH > maxEdge) {
              effectiveDpr *= Math.min(maxEdge / Math.max(1, rawW), maxEdge / Math.max(1, rawH));
            }
            const clampedW = cssViewport.width * effectiveDpr;
            const clampedH = cssViewport.height * effectiveDpr;
            if (clampedW * clampedH > maxPixels) {
              effectiveDpr *= Math.sqrt(maxPixels / Math.max(1, clampedW * clampedH));
            }

            const hiResViewport = page.getViewport({ scale: cssScale * effectiveDpr, rotation });

            if (cancelled || !canvasRef.current) return;
            const targetCanvas = canvasRef.current;

            // Hide canvas while resizing & painting so an empty/reset surface can never flash black
            setIsRendered(false);
            targetCanvas.width = Math.max(1, Math.floor(hiResViewport.width));
            targetCanvas.height = Math.max(1, Math.floor(hiResViewport.height));
            targetCanvas.style.width = `${Math.floor(cssViewport.width)}px`;
            targetCanvas.style.maxWidth = zoomLevel > 100 ? 'none' : '100%';
            targetCanvas.style.height = 'auto';

            // Never use { alpha: false } on mobile — GeckoView/WebRender initializes opaque canvases to #000000 black
            const ctx = targetCanvas.getContext('2d');
            if (!ctx) return;

            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = isMobile ? 'medium' : 'high';
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);

            const task = page.render({
              canvasContext: ctx,
              viewport: hiResViewport,
              canvas: targetCanvas,
              background: '#ffffff',
            });
            renderTaskRef.current = task;
            await task.promise;
            renderTaskRef.current = null;

            if (!cancelled) {
              renderedKeyRef.current = renderKey;
              setPageDims({
                pdfWidth: baseViewport.width,
                pdfHeight: baseViewport.height,
                cssWidth: Math.floor(cssViewport.width),
                cssHeight: Math.floor(cssViewport.height),
              });
              setIsRendered(true);
              onPageRendered?.(pageNumber);
            }
          } catch (err: unknown) {
            const name = (err as { name?: string })?.name;
            if (name !== 'RenderingCancelledException' && !cancelled) {
              console.error(`Failed to render PDF page ${pageNumber}:`, err);
            }
          }
        },
        priority
      );
    };

    // During a fast fling scroll on mobile, briefly wait 80ms so pages flying past never allocate canvases or thrash GPU
    const shouldDefer = isMobile && isFastScrollingRef?.current && pageNumber !== 1;
    let delayTimer: number | null = null;
    if (shouldDefer) {
      delayTimer = window.setTimeout(enqueueRender, 80);
    } else {
      enqueueRender();
    }

    return () => {
      cancelled = true;
      if (delayTimer !== null) {
        window.clearTimeout(delayTimer);
      }
      cancelQueued?.();
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
        renderTaskRef.current = null;
      }
      // If cancelled before finishing paint, immediately shrink buffer so no half-allocated GPU surface leaks
      if (canvasRef.current && renderedKeyRef.current !== renderKey) {
        canvasRef.current.width = 0;
        canvasRef.current.height = 0;
        renderedKeyRef.current = '';
      }
    };
  }, [pdf, renderQueue, pageNumber, zoomLevel, rotation, qualityRate, inWindow, onPageRendered, renderEpoch]);

  // Lazily extract PDF text lines for rendered pages in view (deferred briefly on mobile so scrolling stays 60-120fps)
  useEffect(() => {
    if (!inWindow || !isRendered) {
      return;
    }

    const cacheKey = `${rotation}`;
    if (extractedLinesCacheRef.current?.key === cacheKey) {
      setPdfTextLines(extractedLinesCacheRef.current.lines);
      return;
    }

    let cancelled = false;
    const textTimer = window.setTimeout(() => {
      if (cancelled) return;
      pdf
        .getPage(pageNumber)
        .then((page) => {
          if (cancelled) return null;
          const baseViewport = page.getViewport({ scale: 1, rotation });
          return page.getTextContent().then((textContent) => ({ baseViewport, textContent }));
        })
      .then((res) => {
        if (cancelled || !res) return;
        const { baseViewport, textContent } = res;
        const rawItems: Array<{
          str: string;
          x: number;
          y: number;
          width: number;
          height: number;
          fontSize: number;
        }> = [];
        for (const raw of textContent.items) {
          if (!('str' in raw) || typeof raw.str !== 'string' || !raw.str.trim()) continue;
          const tr = raw.transform as number[];
          const fSize = Math.max(
            8,
            Math.min(42, Math.round(Math.hypot(tr[2], tr[3]) || Number(raw.height) || 12))
          );
          const [vx, vy] = baseViewport.convertToViewportPoint(tr[4], tr[5]);
          const topY = Math.max(0, vy - fSize * 0.88);
          const w = Math.max(1, Number(raw.width) || raw.str.length * fSize * 0.52);
          rawItems.push({
            str: raw.str,
            x: Math.max(0, vx),
            y: topY,
            width: w,
            height: Math.max(fSize * 1.2, Number(raw.height) || fSize * 1.2),
            fontSize: fSize,
          });
        }
        rawItems.sort((a, b) => (Math.abs(a.y - b.y) > 4 ? a.y - b.y : a.x - b.x));
        const grouped: ExtractedPdfTextLine[] = [];
        for (const item of rawItems) {
          const last = grouped[grouped.length - 1];
          if (
            last &&
            Math.abs(last.y - item.y) <= Math.max(4, last.fontSize * 0.45) &&
            item.x <= last.x + last.width + last.fontSize * 2.5
          ) {
            const gap = item.x - (last.x + last.width);
            const needsSpace =
              gap > last.fontSize * 0.18 &&
              !last.text.endsWith(' ') &&
              !item.str.startsWith(' ');
            const segStart = last.text.length + (needsSpace ? 1 : 0);
            last.text = `${last.text}${needsSpace ? ' ' : ''}${item.str}`;
            if (!last.segments) last.segments = [];
            last.segments.push({
              text: item.str,
              charStart: segStart,
              charEnd: segStart + item.str.length,
              x: item.x,
              width: item.width,
            });
            const rightEdge = Math.max(last.x + last.width, item.x + item.width);
            last.x = Math.min(last.x, item.x);
            last.width = Math.max(1, rightEdge - last.x);
            last.height = Math.max(last.height, item.height);
            last.fontSize = Math.round((last.fontSize + item.fontSize) / 2);
          } else {
            grouped.push({
              id: `pdfline_${pageNumber}_${grouped.length}`,
              text: item.str,
              x: item.x,
              y: item.y,
              width: item.width,
              height: item.height,
              fontSize: item.fontSize,
              segments: [
                {
                  text: item.str,
                  charStart: 0,
                  charEnd: item.str.length,
                  x: item.x,
                  width: item.width,
                },
              ],
            });
          }
        }
        extractedLinesCacheRef.current = { key: cacheKey, lines: grouped };
        setPdfTextLines(grouped);
      })
      .catch(() => {});
    }, isMobilePdfDevice() ? 90 : 20);

    return () => {
      cancelled = true;
      window.clearTimeout(textTimer);
    };
  }, [pdf, pageNumber, rotation, inWindow, isRendered]);

  // Compute temporary non-permanent search spotlight bounding boxes on this page
  const searchMatchBoxes = useMemo(() => {
    const rawQ = searchHighlightQuery.trim();
    if (!rawQ || pdfTextLines.length === 0) return [];
    const qLower = rawQ.toLowerCase();
    const qCollapsed = qLower.replace(/\s+/g, ' ');
    const boxes: Array<{
      id: string;
      occurrenceIdx: number;
      x: number;
      y: number;
      width: number;
      height: number;
    }> = [];

    let occCounter = 0;

    for (const line of pdfTextLines) {
      const text = line.text || '';
      if (!text) continue;
      const lower = text.toLowerCase();
      let cursor = 0;
      let matchedOnLine = false;
      while (cursor < lower.length) {
        const pos = lower.indexOf(qLower, cursor);
        if (pos === -1) break;
        matchedOnLine = true;
        const charLen = Math.max(1, text.length);
        const startRatio = pos / charLen;
        const lenRatio = qLower.length / charLen;
        const boxX = Math.max(0, line.x + startRatio * line.width - 2);
        const boxW = Math.max(14, lenRatio * line.width + 4);
        boxes.push({
          id: `${line.id}_m_${occCounter}`,
          occurrenceIdx: occCounter,
          x: boxX,
          y: Math.max(0, line.y - 1.5),
          width: Math.min(pageDims.pdfWidth - boxX, boxW),
          height: Math.max(11, line.height + 3),
        });
        occCounter++;
        cursor = pos + Math.max(1, qLower.length);
      }

      // Fallback when PDF spacing differs slightly (e.g. double spaces in phrase)
      if (!matchedOnLine && qCollapsed !== qLower) {
        const collapsedLine = lower.replace(/\s+/g, ' ');
        let cCursor = 0;
        while (cCursor < collapsedLine.length) {
          const pos = collapsedLine.indexOf(qCollapsed, cCursor);
          if (pos === -1) break;
          const charLen = Math.max(1, collapsedLine.length);
          const startRatio = pos / charLen;
          const lenRatio = qCollapsed.length / charLen;
          const boxX = Math.max(0, line.x + startRatio * line.width - 2);
          const boxW = Math.max(14, lenRatio * line.width + 4);
          boxes.push({
            id: `${line.id}_mc_${occCounter}`,
            occurrenceIdx: occCounter,
            x: boxX,
            y: Math.max(0, line.y - 1.5),
            width: Math.min(pageDims.pdfWidth - boxX, boxW),
            height: Math.max(11, line.height + 3),
          });
          occCounter++;
          cCursor = pos + Math.max(1, qCollapsed.length);
        }
      }
    }

    // Multi-word line-wrap fallback: if phrase wrapped across two PDF lines, spotlight the phrase's tokens on this page
    if (boxes.length === 0 && qCollapsed.includes(' ')) {
      const tokens = qCollapsed.split(' ').filter((t) => t.length >= 2);
      if (tokens.length > 0) {
        for (const line of pdfTextLines) {
          const text = line.text || '';
          const lower = text.toLowerCase();
          for (const tk of tokens) {
            const pos = lower.indexOf(tk);
            if (pos !== -1) {
              const charLen = Math.max(1, text.length);
              const boxX = Math.max(0, line.x + (pos / charLen) * line.width - 2);
              const boxW = Math.max(14, (tk.length / charLen) * line.width + 4);
              boxes.push({
                id: `${line.id}_tk_${occCounter}`,
                occurrenceIdx: occCounter,
                x: boxX,
                y: Math.max(0, line.y - 1.5),
                width: Math.min(pageDims.pdfWidth - boxX, boxW),
                height: Math.max(11, line.height + 3),
              });
              occCounter++;
            }
          }
        }
      }
    }

    return boxes;
  }, [searchHighlightQuery, pdfTextLines, pageDims.pdfWidth]);

  // Compute live Follow Along (Word / Sentence) spotlight boxes and Auto-Sync Scroll anchor on this PDF page
  // Completely decoupled from Find Text / Saved Highlights and strictly locked to targetPageNumber + sequential token window
  const followAlongHighlight = useMemo(() => {
    if (
      !ttsFollowAlong ||
      !ttsFollowAlong.active ||
      (ttsFollowAlong.mode === 'off' && !ttsFollowAlong.autoScroll) ||
      pdfTextLines.length === 0
    ) {
      return null;
    }

    const expectedPage = ttsFollowAlong.targetPageNumber || 1;
    if (expectedPage !== pageNumber) {
      lastMatchedTokenIdxRef.current = -1;
      lastMatchedWordIndexRef.current = -1;
      return null;
    }

    const normalizeWord = (raw: string) =>
      raw
        .toLowerCase()
        .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
        .trim();

    const activeWordNorm = normalizeWord(ttsFollowAlong.currentWord || '');
    const rawContextWords = (ttsFollowAlong.contextPhrase || '').split(/\s+/).filter(Boolean);
    const rawActiveCtxPos =
      typeof ttsFollowAlong.activeWordIndexInContext === 'number' &&
      ttsFollowAlong.activeWordIndexInContext >= 0 &&
      ttsFollowAlong.activeWordIndexInContext < rawContextWords.length
        ? ttsFollowAlong.activeWordIndexInContext
        : -1;
    const leftContextNorms: string[] = [];
    const rightContextNorms: string[] = [];
    if (rawActiveCtxPos >= 0) {
      for (let k = rawActiveCtxPos - 1; k >= 0; k--) {
        const n = normalizeWord(rawContextWords[k]);
        if (n) leftContextNorms.push(n);
      }
      for (let k = rawActiveCtxPos + 1; k < rawContextWords.length; k++) {
        const n = normalizeWord(rawContextWords[k]);
        if (n) rightContextNorms.push(n);
      }
    }
    const sentenceTokens = (ttsFollowAlong.currentSentence || '')
      .split(/\s+/)
      .map(normalizeWord)
      .filter(Boolean);

    if (!activeWordNorm && sentenceTokens.length === 0 && leftContextNorms.length === 0 && rightContextNorms.length === 0) {
      return null;
    }

    // Flatten page PDF lines into positioned word tokens (preserving raw text with punctuation)
    interface PageWordToken {
      raw: string;
      norm: string;
      lineIdx: number;
      charStart: number;
      charEnd: number;
      line: ExtractedPdfTextLine;
    }

    const pageTokens: PageWordToken[] = [];
    for (let li = 0; li < pdfTextLines.length; li++) {
      const line = pdfTextLines[li];
      const text = line.text || '';
      if (!text) continue;
      const regex = /\S+/g;
      let m: RegExpExecArray | null;
      while ((m = regex.exec(text)) !== null) {
        const norm = normalizeWord(m[0]);
        if (!norm) continue;
        pageTokens.push({
          raw: m[0],
          norm,
          lineIdx: li,
          charStart: m.index,
          charEnd: m.index + m[0].length,
          line,
        });
      }
    }

    if (pageTokens.length === 0) return null;

    // Compute expected positional index on this page so words never jump to another paragraph
    const hasPageOffset =
      typeof ttsFollowAlong.pageWordOffset === 'number' &&
      typeof ttsFollowAlong.pageWordCount === 'number' &&
      ttsFollowAlong.pageWordCount > 0;
    const expectedTokenIdx = hasPageOffset
      ? Math.max(
          0,
          Math.min(
            pageTokens.length - 1,
            Math.round(
              (ttsFollowAlong.pageWordOffset! / Math.max(1, ttsFollowAlong.pageWordCount! - 1)) *
                Math.max(0, pageTokens.length - 1)
            )
          )
        )
      : lastMatchedTokenIdxRef.current >= 0
      ? lastMatchedTokenIdxRef.current
      : 0;

    const prevTokenIdx = lastMatchedTokenIdxRef.current;
    const prevWordIdx = lastMatchedWordIndexRef.current;
    const wordDelta =
      prevWordIdx >= 0 ? ttsFollowAlong.wordIndex - prevWordIdx : 0;

    // Strictly bound candidate token search to a sequential window around our reading position
    // so common words ("the", "this", "your", "and") NEVER jump to another part of the page
    const isSequentialStep = prevTokenIdx >= 0 && wordDelta >= 0 && wordDelta <= 8;
    const winStart = isSequentialStep
      ? Math.max(0, prevTokenIdx - 2)
      : Math.max(0, expectedTokenIdx - 38);
    const winEnd = isSequentialStep
      ? Math.min(pageTokens.length - 1, prevTokenIdx + Math.max(14, wordDelta * 2 + 6))
      : Math.min(pageTokens.length - 1, expectedTokenIdx + 38);

    let bestTokenIdx = -1;
    let bestScore = -Infinity;

    // If the active TTS token is pure punctuation/symbol (e.g. "•", "—", "&"), hold steady on the
    // current reading token instead of matching every token in the window and jumping randomly!
    if (!activeWordNorm) {
      if (isSequentialStep && prevTokenIdx >= 0 && prevTokenIdx < pageTokens.length) {
        bestTokenIdx = prevTokenIdx;
      } else {
        const anchorNorm = leftContextNorms[0] || rightContextNorms[0] || '';
        if (anchorNorm) {
          let bestDist = Infinity;
          for (let i = winStart; i <= winEnd; i++) {
            if (pageTokens[i].norm === anchorNorm) {
              const d = Math.abs(i - expectedTokenIdx);
              if (d < bestDist) {
                bestDist = d;
                bestTokenIdx = i;
              }
            }
          }
        }
        if (bestTokenIdx < 0) {
          bestTokenIdx = expectedTokenIdx;
        }
      }
    } else if (prevTokenIdx >= 0 && wordDelta === 0 && pageTokens[prevTokenIdx]?.norm === activeWordNorm) {
      bestTokenIdx = prevTokenIdx;
    } else {
      for (let i = winStart; i <= winEnd; i++) {
        const tok = pageTokens[i];
        if (tok.norm !== activeWordNorm && !tok.norm.includes(activeWordNorm)) {
          continue;
        }
        let score = tok.norm === activeWordNorm ? 6 : 2.5;

        // Score matching neighbors using punctuation-filtered left/right context (no off-by-one shift across "•"/"—"/"&")
        for (let k = 0; k < Math.min(2, leftContextNorms.length); k++) {
          const pIdx = i - (k + 1);
          if (pIdx >= 0 && pageTokens[pIdx].norm === leftContextNorms[k]) {
            score += k === 0 ? 5.5 : 3.5;
          }
        }
        for (let k = 0; k < Math.min(2, rightContextNorms.length); k++) {
          const pIdx = i + (k + 1);
          if (pIdx < pageTokens.length && pageTokens[pIdx].norm === rightContextNorms[k]) {
            score += k === 0 ? 5.5 : 3.5;
          }
        }

        // Positional proximity bonus relative to expected position on this page
        const distFromExpected = Math.abs(i - expectedTokenIdx);
        score += Math.max(0, 4.5 * (1 - distFromExpected / 40));

        // Monotonic continuity bonus when advancing sequentially word-by-word
        if (isSequentialStep) {
          const stepDelta = i - prevTokenIdx;
          if (stepDelta >= 0 && stepDelta <= Math.max(4, wordDelta + 3)) {
            score += 6.5 - stepDelta * 0.65;
          } else if (stepDelta < 0) {
            score -= 5;
          }
        }

        if (score > bestScore) {
          bestScore = score;
          bestTokenIdx = i;
        }
      }
    }

    // Fallback within the same sequential window only: match adjacent sentence bigram
    if (bestTokenIdx < 0 && sentenceTokens.length >= 2) {
      let bestDist = Infinity;
      const limitEnd = Math.min(pageTokens.length - 2, winEnd);
      for (let i = winStart; i <= limitEnd; i++) {
        for (let s = 0; s < sentenceTokens.length - 1; s++) {
          if (
            pageTokens[i].norm === sentenceTokens[s] &&
            pageTokens[i + 1].norm === sentenceTokens[s + 1]
          ) {
            const d = Math.abs(i - (isSequentialStep ? prevTokenIdx : expectedTokenIdx));
            if (d < bestDist) {
              bestDist = d;
              bestTokenIdx = i;
              bestScore = 4;
            }
          }
        }
      }
    }

    if (bestTokenIdx < 0) {
      // If we are stepping sequentially on this page, hold steady on prevTokenIdx rather than jumping
      if (isSequentialStep && prevTokenIdx >= 0 && prevTokenIdx < pageTokens.length) {
        bestTokenIdx = prevTokenIdx;
      } else {
        bestTokenIdx = expectedTokenIdx;
      }
    }

    lastMatchedTokenIdxRef.current = bestTokenIdx;
    lastMatchedWordIndexRef.current = ttsFollowAlong.wordIndex;

    const toBox = (firstTok: PageWordToken, lastTok: PageWordToken, id: string) => {
      const line = firstTok.line;
      const rawStartX = measureCharXOnLine(line, firstTok.charStart);
      const rawEndX = measureCharXOnLine(line, lastTok.charEnd);
      const padX = Math.max(1.5, Math.min(3.5, line.fontSize * 0.16));
      const boxX = Math.max(0, rawStartX - padX);
      const boxRight = Math.min(pageDims.pdfWidth, Math.max(rawEndX + padX, boxX + 10));
      return {
        id,
        lineIdx: firstTok.lineIdx,
        x: boxX,
        y: Math.max(0, line.y - 1.5),
        width: Math.max(10, boxRight - boxX),
        height: Math.max(11, line.height + 3),
      };
    };

    const activeToken = pageTokens[bestTokenIdx];
    const wordBox = toBox(activeToken, activeToken, `fa_word_${activeToken.lineIdx}`);

    // Compute visual sentence bounds directly from pageTokens + PDF line/paragraph geometry so:
    // 1) Unpunctuated headings/titles/list items NEVER bleed together into a giant block,
    // 2) Wrapped multi-line paragraphs stay complete without getting chopped mid-phrase,
    // 3) Full sentences cleanly start on the exact first letter and end on the exact period!
    const NON_SENTENCE_ABBREV_RE =
      /^(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|fig|no|vol|ch|pp|p|e\.g|i\.e|a\.m|p\.m|u\.s|u\.k)\.$/i;
    const isPdfSentenceEnd = (raw: string): boolean => {
      const cleaned = raw.replace(/["'”’)\]]+$/g, '');
      if (!cleaned) return false;
      if (!/[.!?。！？؟]$/.test(cleaned)) return false;
      if (NON_SENTENCE_ABBREV_RE.test(cleaned)) return false;
      if (/^[A-Za-z]\.$/.test(cleaned)) return false;
      return true;
    };

    // Estimate the normal wrapped right margin of body text on this page
    const longLineRightEdges = pdfTextLines
      .filter((l) => (l.text || '').trim().length >= 25)
      .map((l) => l.x + l.width)
      .sort((a, b) => a - b);
    const typicalRightEdge =
      longLineRightEdges.length > 0
        ? longLineRightEdges[Math.min(longLineRightEdges.length - 1, Math.floor(longLineRightEdges.length * 0.8))]
        : pdfTextLines.reduce((mx, l) => Math.max(mx, l.x + l.width), 0);

    const hasParagraphBreakBetweenLines = (upperLineIdx: number, lowerLineIdx: number): boolean => {
      if (upperLineIdx === lowerLineIdx) return false;
      const upper = pdfTextLines[upperLineIdx];
      const lower = pdfTextLines[lowerLineIdx];
      if (!upper || !lower) return true;
      // 1) Font size shift (e.g. Title -> Subtitle, Heading -> Body)
      if (Math.abs(upper.fontSize - lower.fontSize) >= 1.5) return true;
      // 2) Blank line / paragraph spacing gap
      const minFont = Math.min(upper.fontSize, lower.fontSize);
      const vGap = lower.y - (upper.y + upper.height);
      if (vGap > Math.max(5.5, minFont * 0.58)) return true;
      // 3) Short un-wrapped standalone line (the first word of `lower` would easily have fit on `upper`)
      const upperRight = upper.x + upper.width;
      if (typicalRightEdge - upper.x > 160 && upperRight < typicalRightEdge - Math.max(55, upper.fontSize * 5.5)) {
        const lowerTrimmed = (lower.text || '').trim();
        const firstWordMatch = /^\S+/.exec(lowerTrimmed);
        const firstWordStr = firstWordMatch ? firstWordMatch[0] : '';
        const estFirstWordW = Math.max(
          lower.fontSize * 1.5,
          (measureProportionalTextWidth(firstWordStr) / 100) * lower.fontSize * 0.62
        );
        if (upperRight + estFirstWordW + upper.fontSize * 1.2 < typicalRightEdge) {
          return true;
        }
      }
      return false;
    };

    const MAX_PDF_SENTENCE_TOKENS = 75;
    let spanStart = bestTokenIdx;
    while (spanStart > 0 && bestTokenIdx - spanStart < MAX_PDF_SENTENCE_TOKENS) {
      const prevTok = pageTokens[spanStart - 1];
      const curTok = pageTokens[spanStart];
      if (isPdfSentenceEnd(prevTok.raw)) break;
      if (prevTok.lineIdx !== curTok.lineIdx && hasParagraphBreakBetweenLines(prevTok.lineIdx, curTok.lineIdx)) {
        break;
      }
      spanStart--;
    }

    let spanEnd = bestTokenIdx;
    while (spanEnd < pageTokens.length - 1 && spanEnd - bestTokenIdx < MAX_PDF_SENTENCE_TOKENS) {
      const curTok = pageTokens[spanEnd];
      const nextTok = pageTokens[spanEnd + 1];
      if (isPdfSentenceEnd(curTok.raw)) break;
      if (curTok.lineIdx !== nextTok.lineIdx && hasParagraphBreakBetweenLines(curTok.lineIdx, nextTok.lineIdx)) {
        break;
      }
      spanEnd++;
    }

    const sentenceBoxes: Array<{
      id: string;
      lineIdx: number;
      x: number;
      y: number;
      width: number;
      height: number;
    }> = [];

    // Group contiguous tokens in [spanStart..spanEnd] by PDF line
    let segStart = spanStart;
    for (let i = spanStart + 1; i <= spanEnd + 1; i++) {
      if (i > spanEnd || pageTokens[i].lineIdx !== pageTokens[segStart].lineIdx) {
        sentenceBoxes.push(
          toBox(pageTokens[segStart], pageTokens[i - 1], `fa_sent_${pageTokens[segStart].lineIdx}_${segStart}`)
        );
        segStart = i;
      }
    }
    if (sentenceBoxes.length === 0) {
      sentenceBoxes.push(wordBox);
    }

    return {
      mode: ttsFollowAlong.mode,
      autoScroll: Boolean(ttsFollowAlong.autoScroll),
      wordBox,
      sentenceBoxes,
      lineKey: `${pageNumber}:${activeToken.lineIdx}`,
    };
  }, [ttsFollowAlong, pdfTextLines, pageDims.pdfWidth, pageNumber]);

  // Arm Follow Along / Auto-Sync Scroll whenever user enables it or switches modes
  useEffect(() => {
    if (ttsFollowAlong?.active && (ttsFollowAlong.mode !== 'off' || ttsFollowAlong.autoScroll)) {
      followAlongArmedAtRef.current = Date.now();
      autoDisabledOnceRef.current = false;
      lastFollowAlongScrollKeyRef.current = '';
    }
  }, [ttsFollowAlong?.active, ttsFollowAlong?.mode, ttsFollowAlong?.autoScroll]);

  // Detect manual user scroll past/off the active reading window -> automatically turn off Follow Along & Auto-Scroll
  useEffect(() => {
    if (!ttsFollowAlong?.active || (ttsFollowAlong.mode === 'off' && !ttsFollowAlong.autoScroll)) return;
    if ((ttsFollowAlong.targetPageNumber || 1) !== pageNumber) return;

    const scrollParent = findScrollParent(containerRef.current);

    const checkScrolledOffActiveWindow = () => {
      if (autoDisabledOnceRef.current) return;
      if (Date.now() - followAlongArmedAtRef.current < 700) return;
      if (Date.now() >= userManualScrollUntilRef.current) return;

      const vh = window.innerHeight || 800;
      const activeEl = activeFollowAlongBoxRef.current || containerRef.current;
      if (!activeEl) return;
      const rect = activeEl.getBoundingClientRect();

      // If the user manually scrolled down or up so the active spoken line/page left the reading window,
      // automatically turn off Follow Along Highlight & Auto-Scroll so it never glitches or fights the user!
      if (rect.bottom < 36 || rect.top > vh - 36) {
        autoDisabledOnceRef.current = true;
        onAutoDisableFollowAlong?.();
      }
    };

    const onUserScrollGesture = () => {
      userManualScrollUntilRef.current = Date.now() + 1200;
      checkScrolledOffActiveWindow();
    };

    const onScrollMove = () => {
      if (Date.now() < userManualScrollUntilRef.current) {
        checkScrolledOffActiveWindow();
      }
    };

    window.addEventListener('wheel', onUserScrollGesture, { passive: true });
    window.addEventListener('touchmove', onUserScrollGesture, { passive: true });
    window.addEventListener('scroll', onScrollMove, { passive: true });
    if (scrollParent) {
      scrollParent.addEventListener('scroll', onScrollMove, { passive: true });
    }
    return () => {
      window.removeEventListener('wheel', onUserScrollGesture);
      window.removeEventListener('touchmove', onUserScrollGesture);
      window.removeEventListener('scroll', onScrollMove);
      if (scrollParent) {
        scrollParent.removeEventListener('scroll', onScrollMove);
      }
    };
  }, [
    ttsFollowAlong?.active,
    ttsFollowAlong?.mode,
    ttsFollowAlong?.autoScroll,
    ttsFollowAlong?.targetPageNumber,
    pageNumber,
    onAutoDisableFollowAlong,
  ]);

  // Locked-In Smooth Downward Auto-Sync Scroll:
  // Scrolls down the page in lockstep as TTS reads out loud (both Follow Along Highlight and regular TTS when Auto-Scroll is ON)
  useEffect(() => {
    if (!followAlongHighlight || !followAlongHighlight.autoScroll || !isRendered) return;
    if (Date.now() < userManualScrollUntilRef.current) return;
    if (lastFollowAlongScrollKeyRef.current === followAlongHighlight.lineKey) return;
    lastFollowAlongScrollKeyRef.current = followAlongHighlight.lineKey;

    const el = activeFollowAlongBoxRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    const scrollParent = findScrollParent(containerRef.current);

    // Keep the spoken line locked in the comfortable reading window (~34% from top) as it reads downward
    const comfortableTop = Math.round(vh * 0.34);
    const justArmed = Date.now() - followAlongArmedAtRef.current < 1600;
    if (justArmed || (rect.top > vh * 0.38 && rect.top <= vh + 360)) {
      const deltaY = rect.top - comfortableTop;
      if (Math.abs(deltaY) > 16) {
        if (scrollParent) {
          scrollParent.scrollBy({ top: deltaY, behavior: 'smooth' });
        } else {
          window.scrollBy({ top: deltaY, behavior: 'smooth' });
        }
      }
    }
  }, [followAlongHighlight, isRendered]);

  const resolvedActiveSearchBoxIdx = useMemo(() => {
    if (activeSearchOccurrenceOnPage < 0 || searchMatchBoxes.length === 0) return -1;
    return Math.min(activeSearchOccurrenceOnPage, searchMatchBoxes.length - 1);
  }, [activeSearchOccurrenceOnPage, searchMatchBoxes.length]);

  // Pinpoint scroll directly to the exact matched word spotlight box once rendered
  useEffect(() => {
    if (resolvedActiveSearchBoxIdx < 0 || !isRendered || searchMatchBoxes.length === 0) return;
    let rafId = 0;
    const timer = window.setTimeout(() => {
      rafId = window.requestAnimationFrame(() => {
        activeSearchBoxRef.current?.scrollIntoView({
          behavior: isMobilePdfDevice() ? 'auto' : 'smooth',
          block: 'center',
          inline: 'nearest',
        });
      });
    }, 30);
    return () => {
      window.clearTimeout(timer);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [searchScrollNonce, resolvedActiveSearchBoxIdx, isRendered, searchMatchBoxes.length]);

  // Pinpoint scroll directly to the exact focused highlight box once rendered
  useEffect(() => {
    if (!focusedHighlightId || !isRendered) return;
    const hasHighlightOnThisPage = annotations.some((a) => a.id === focusedHighlightId);
    if (!hasHighlightOnThisPage) return;
    let rafId = 0;
    const timer = window.setTimeout(() => {
      rafId = window.requestAnimationFrame(() => {
        focusedHighlightBoxRef.current?.scrollIntoView({
          behavior: isMobilePdfDevice() ? 'auto' : 'smooth',
          block: 'center',
          inline: 'nearest',
        });
      });
    }, 45);
    return () => {
      window.clearTimeout(timer);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [focusedHighlightId, isRendered, annotations]);

  useEffect(() => {
    return () => {
      releaseCanvas(true);
    };
  }, [releaseCanvas]);

  const toPdfPoint = (clientX: number, clientY: number) => {
    const el = overlayRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const relX = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const relY = Math.max(0, Math.min(rect.height, clientY - rect.top));
    return {
      x: (relX / Math.max(1, rect.width)) * pageDims.pdfWidth,
      y: (relY / Math.max(1, rect.height)) * pageDims.pdfHeight,
    };
  };

  const commitActiveInlineEdit = React.useCallback(
    (session: InlineEditSession | null) => {
      if (!session) return;
      onUpsertInlineTextBlock(pageNumber, {
        id: session.id,
        sourceLineId: session.sourceLineId,
        text: session.text,
        x: session.x,
        y: session.y,
        width: session.width,
        height: session.height,
        fontSize: session.fontSize,
        fontFamily: typingFontFamily,
        color: typingFontColor,
        maskBackground: session.maskBackground,
        maskWidth: session.maskWidth,
        maskHeight: session.maskHeight,
      });
    },
    [onUpsertInlineTextBlock, pageNumber, typingFontColor, typingFontFamily]
  );

  // Safely close & commit any open inline edit box when Edit PDF mode is turned OFF (never call parent setState inside a state updater)
  useEffect(() => {
    if (!studioActive || activeTool !== 'type') {
      const pending = inlineTypingRef.current;
      if (pending) {
        inlineTypingRef.current = null;
        setInlineTyping(null);
        commitActiveInlineEdit(pending);
      }
    }
  }, [studioActive, activeTool, commitActiveInlineEdit]);

  const handleOverlayPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!studioActive) return;
    if (e.target !== overlayRef.current) return;

    const pt = toPdfPoint(e.clientX, e.clientY);

    // If an inline edit is currently open, save it first when clicking another spot on the page
    if (inlineTyping) {
      commitActiveInlineEdit(inlineTyping);
      setInlineTyping(null);
    }

    if (activeTool === 'type') {
      e.preventDefault();
      const defaultW = Math.max(140, Math.min(460, pageDims.pdfWidth - pt.x - 24));
      const fSize = typingFontSize || 13;
      setInlineTyping({
        x: pt.x,
        y: Math.max(0, pt.y - fSize * 0.5),
        width: defaultW,
        height: fSize * 1.4,
        fontSize: fSize,
        text: '',
        maskBackground: false,
      });
      setTimeout(() => inlineInputRef.current?.focus(), 10);
      return;
    }

    if (activeTool === 'select') {
      onClearSelection();
      return;
    }

    if (activeTool === 'sticky-note') {
      e.preventDefault();
      onAddStickyNote(pageNumber, pt.x, pt.y);
      return;
    }

    if (activeTool === 'stamp') {
      e.preventDefault();
      onPlaceStamp(pageNumber, pt.x, pt.y);
      return;
    }

    if (activeTool === 'signature') {
      e.preventDefault();
      onPlaceSignature(pageNumber, pt.x, pt.y);
      return;
    }

    if (activeTool === 'pen') {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      const pressure = e.pressure && e.pressure > 0 ? Math.min(1, Math.max(0.15, e.pressure)) : 0.5;
      setDraftInkPoints([{ x: pt.x, y: pt.y, pressure }]);
      return;
    }

    if (activeTool === 'measure') {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      setDraftMeasure({ startX: pt.x, startY: pt.y, endX: pt.x, endY: pt.y });
      return;
    }

    if (activeTool === 'quick-box' || activeTool === 'quick-circle') {
      e.preventDefault();
      onQuickPlaceShape(pageNumber, activeTool, pt.x, pt.y);
      return;
    }

    if (
      activeTool === 'highlight' ||
      activeTool === 'underline' ||
      activeTool === 'strikethrough' ||
      activeTool === 'redact' ||
      activeTool === 'rectangle' ||
      activeTool === 'square' ||
      activeTool === 'circle'
    ) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDraftRect({
        startX: pt.x,
        startY: pt.y,
        x: pt.x,
        y: pt.y,
        width: 4,
        height: 4,
      });
    }
  };

  const handleOverlayPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (proDragRef.current) {
      e.preventDefault();
      const pt = toPdfPoint(e.clientX, e.clientY);
      const s = proDragRef.current;
      const dx = pt.x - s.startPointerX;
      const dy = pt.y - s.startPointerY;
      if (s.kind === 'signature') {
        onUpdateSignature(s.id, { x: Math.max(0, s.origX + dx), y: Math.max(0, s.origY + dy) });
      } else if (s.kind === 'signature-resize') {
        const ratio = s.origW / Math.max(1, s.origH);
        const nextW = Math.max(48, s.origW + dx);
        const nextH = Math.max(18, nextW / ratio);
        onUpdateSignature(s.id, { width: nextW, height: nextH });
      } else if (s.kind === 'stamp') {
        onUpdateStamp(s.id, { x: Math.max(0, s.origX + dx), y: Math.max(0, s.origY + dy) });
      } else if (s.kind === 'sticky-note') {
        onUpdateStickyNote(s.id, { x: Math.max(0, s.origX + dx), y: Math.max(0, s.origY + dy) });
      }
      return;
    }

    if (draftInkPoints) {
      e.preventDefault();
      const pt = toPdfPoint(e.clientX, e.clientY);
      const last = draftInkPoints[draftInkPoints.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.2) {
        const pressure = e.pressure && e.pressure > 0 ? Math.min(1, Math.max(0.15, e.pressure)) : 0.5;
        setDraftInkPoints((prev) => (prev ? [...prev, { x: pt.x, y: pt.y, pressure }] : null));
      }
      return;
    }

    if (draftMeasure) {
      e.preventDefault();
      const pt = toPdfPoint(e.clientX, e.clientY);
      setDraftMeasure((prev) => (prev ? { ...prev, endX: pt.x, endY: pt.y } : null));
      return;
    }

    if (dragSessionRef.current) {
      e.preventDefault();
      const pt = toPdfPoint(e.clientX, e.clientY);
      const session = dragSessionRef.current;
      const dx = pt.x - session.startPointerX;
      const dy = pt.y - session.startPointerY;

      if (session.mode === 'move') {
        onMoveAnnotation(
          pageNumber,
          session.id,
          session.isText,
          Math.max(0, session.origX + dx),
          Math.max(0, session.origY + dy)
        );
      } else {
        let nextW = session.origW;
        let nextH = session.origH;
        if (session.handle === 'e' || session.handle === 'se') {
          nextW = Math.max(10, session.origW + dx);
        }
        if (session.handle === 's' || session.handle === 'se') {
          nextH = Math.max(10, session.origH + dy);
        }
        if (session.handle === 'se' && (session.lockRatio || e.shiftKey)) {
          const side = Math.max(nextW, nextH);
          nextW = side;
          nextH = side;
        }
        onResizeShape(pageNumber, session.id, nextW, nextH);
      }
      return;
    }

    if (!draftRect) return;
    e.preventDefault();
    const pt = toPdfPoint(e.clientX, e.clientY);
    let w = Math.abs(pt.x - draftRect.startX);
    let h = Math.abs(pt.y - draftRect.startY);
    if (activeTool === 'square' || (e.shiftKey && activeTool === 'circle')) {
      const side = Math.max(w, h);
      w = side;
      h = side;
    }
    const x = pt.x < draftRect.startX ? draftRect.startX - w : draftRect.startX;
    const y = pt.y < draftRect.startY ? draftRect.startY - h : draftRect.startY;
    setDraftRect({ ...draftRect, x, y, width: w, height: h });
  };

  const handleOverlayPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (proDragRef.current) {
      proDragRef.current = null;
      setIsDraggingOverlay(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
      return;
    }

    if (draftInkPoints) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
      if (draftInkPoints.length >= 2) {
        const snapped = autoStraightenPen ? tryAutoStraightenStroke(draftInkPoints) : null;
        const stroke: PdfInkStroke = {
          id: `ink-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          pageNumber,
          points: draftInkPoints,
          color: penColor,
          baseWidth: penWidth,
          autoStraightened: snapped || undefined,
        };
        onAddInkStroke(stroke);
      }
      setDraftInkPoints(null);
      return;
    }

    if (draftMeasure) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
      const dist = Math.hypot(draftMeasure.endX - draftMeasure.startX, draftMeasure.endY - draftMeasure.startY);
      if (dist >= 6) {
        onAddMeasurement({
          id: `meas-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          pageNumber,
          kind: measureKind,
          x1: draftMeasure.startX,
          y1: draftMeasure.startY,
          x2: draftMeasure.endX,
          y2: draftMeasure.endY,
          unit: measureUnit,
          scaleFactor: measureScale,
        });
      }
      setDraftMeasure(null);
      return;
    }

    if (dragSessionRef.current) {
      dragSessionRef.current = null;
      setIsDraggingOverlay(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      return;
    }

    if (!draftRect) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const wasSingleTap = draftRect.width < 8 && draftRect.height < 8;
    let finalX = wasSingleTap ? draftRect.startX : draftRect.x;
    let finalY = wasSingleTap ? draftRect.startY : draftRect.y;
    let finalW = Math.max(10, draftRect.width);
    let finalH =
      activeTool === 'highlight' || activeTool === 'underline' || activeTool === 'strikethrough'
        ? Math.max(14, draftRect.height)
        : Math.max(10, draftRect.height);
    let capturedHighlightText = '';

    if (
      (activeTool === 'highlight' || activeTool === 'underline' || activeTool === 'strikethrough') &&
      pdfTextLines.length > 0
    ) {
      if (wasSingleTap) {
        const tappedLine = pdfTextLines.find(
          (l) =>
            draftRect.startX >= l.x - 10 &&
            draftRect.startX <= l.x + l.width + 10 &&
            draftRect.startY >= l.y - 6 &&
            draftRect.startY <= l.y + l.height + 6
        );
        if (tappedLine) {
          finalX = tappedLine.x;
          finalY = tappedLine.y;
          finalW = tappedLine.width;
          finalH = Math.max(14, tappedLine.height);
          capturedHighlightText = tappedLine.text.trim();
        }
      } else if (activeTool === 'highlight') {
        const rRight = finalX + finalW;
        const rBottom = finalY + finalH;
        const matchedSnippets: string[] = [];
        for (const l of pdfTextLines) {
          const lRight = l.x + l.width;
          const lBottom = l.y + l.height;
          const overlapsY = Math.min(rBottom, lBottom) - Math.max(finalY, l.y) > Math.min(finalH, l.height) * 0.25;
          const overlapsX = Math.min(rRight, lRight) - Math.max(finalX, l.x) > 3;
          if (overlapsY && overlapsX && l.text.trim()) {
            const lineLen = l.text.length;
            const startFrac = Math.max(0, Math.min(1, (finalX - l.x) / Math.max(1, l.width)));
            const endFrac = Math.max(0, Math.min(1, (rRight - l.x) / Math.max(1, l.width)));
            const charStart = Math.max(0, Math.floor(startFrac * lineLen) - 2);
            const charEnd = Math.min(lineLen, Math.ceil(endFrac * lineLen) + 2);
            const sub = l.text.slice(charStart, charEnd).trim() || l.text.trim();
            if (sub) matchedSnippets.push(sub);
          }
        }
        if (matchedSnippets.length > 0) {
          capturedHighlightText = matchedSnippets.join(' ').replace(/\s+/g, ' ').trim().slice(0, 140);
        }
      }
    }

    if (activeTool === 'underline' || activeTool === 'strikethrough') {
      onAddTextMarkup({
        id: `mk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pageNumber,
        kind: activeTool,
        x: finalX,
        y: finalY,
        width: Math.max(24, finalW),
        height: finalH,
        color: markupColor,
      });
      setDraftRect(null);
      return;
    }

    if (activeTool === 'redact') {
      if (!wasSingleTap || finalW >= 10) {
        onAddRedaction({
          id: `red-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          pageNumber,
          x: finalX,
          y: finalY,
          width: wasSingleTap ? 96 : Math.max(16, finalW),
          height: wasSingleTap ? 20 : Math.max(12, finalH),
        });
      }
      setDraftRect(null);
      return;
    }

    if (
      activeTool === 'highlight' ||
      activeTool === 'rectangle' ||
      activeTool === 'square' ||
      activeTool === 'circle'
    ) {
      onCreateDragAnnotation(
        pageNumber,
        activeTool,
        {
          x: finalX,
          y: finalY,
          width: finalW,
          height: finalH,
        },
        wasSingleTap,
        capturedHighlightText || undefined
      );
    }
    setDraftRect(null);
  };

  const startMove = (
    e: React.PointerEvent,
    id: string,
    isText: boolean,
    origX: number,
    origY: number
  ) => {
    if (!studioActive) return;
    e.stopPropagation();
    onSelectAnnotation(pageNumber, id, e.shiftKey);
    const pt = toPdfPoint(e.clientX, e.clientY);
    dragSessionRef.current = {
      mode: 'move',
      id,
      isText,
      startPointerX: pt.x,
      startPointerY: pt.y,
      origX,
      origY,
    };
    setIsDraggingOverlay(true);
    try {
      overlayRef.current?.setPointerCapture(e.pointerId);
    } catch {}
  };

  const startResize = (
    e: React.PointerEvent,
    shape: PdfShapeAnnotation,
    handle: 'e' | 's' | 'se'
  ) => {
    if (!studioActive) return;
    e.stopPropagation();
    const pt = toPdfPoint(e.clientX, e.clientY);
    dragSessionRef.current = {
      mode: 'resize',
      id: shape.id,
      handle,
      lockRatio: shape.lockAspectRatio,
      startPointerX: pt.x,
      startPointerY: pt.y,
      origW: shape.width,
      origH: shape.height,
    };
    setIsDraggingOverlay(true);
    try {
      overlayRef.current?.setPointerCapture(e.pointerId);
    } catch {}
  };

  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const placeholderBaseW = viewportW < 768 ? Math.max(240, viewportW - 56) : Math.min(840, viewportW - 96);
  const placeholderWidth = Math.round(placeholderBaseW * (zoomLevel / 100));

  const pctX = (pt: number) => `${(pt / Math.max(1, pageDims.pdfWidth)) * 100}%`;
  const pctY = (pt: number) => `${(pt / Math.max(1, pageDims.pdfHeight)) * 100}%`;
  const fontScaleRatio = pageDims.cssWidth / Math.max(1, pageDims.pdfWidth);

  const isEditPdfModeOn = studioActive && activeTool === 'type';
  const allowNativeTextSelect = !isEditPdfModeOn && (!studioActive || activeTool === 'select');

  const handleCopyPageOrSelection = async () => {
    const selected = getSelectedTextWithin(containerRef.current) || (window.getSelection()?.toString().trim() || '');
    if (selected) {
      const ok = await copyTextToClipboardSafe(selected);
      if (ok) {
        setCopiedPage(true);
        setTimeout(() => setCopiedPage(false), 1800);
        onNotify?.(`Copied highlighted text from Page ${pageNumber}!`, 'success');
      } else {
        onNotify?.('Could not access clipboard. Try long-pressing text and choosing Copy.', 'error');
      }
      return;
    }

    let textToCopy = (extractedText || '').trim();
    if (!textToCopy && pdfTextLines.length > 0) {
      textToCopy = sanitizeExtractedText(pdfTextLines.map((l) => l.text).join('\n'));
    }
    if (!textToCopy) {
      try {
        const page = await pdf.getPage(pageNumber);
        const tc = await page.getTextContent();
        const raw = tc.items
          .map((it) => ('str' in it && typeof it.str === 'string' ? it.str : ''))
          .filter(Boolean)
          .join(' ');
        textToCopy = sanitizeExtractedText(raw);
      } catch {
        textToCopy = '';
      }
    }

    if (!textToCopy) {
      onNotify?.(`Page ${pageNumber} has no selectable text layer (scanned image).`, 'info');
      return;
    }

    const ok = await copyTextToClipboardSafe(textToCopy);
    if (ok) {
      setCopiedPage(true);
      setTimeout(() => setCopiedPage(false), 1800);
      onNotify?.(`Copied Page ${pageNumber} text to clipboard!`, 'success');
    } else {
      onNotify?.('Could not copy automatically. Long-press highlighted text and tap Copy.', 'error');
    }
  };

  const cursorClass = !studioActive
    ? 'cursor-text'
    : activeTool === 'type'
    ? 'cursor-text'
    : activeTool === 'select'
    ? 'cursor-default'
    : 'cursor-crosshair';

  const hasInteractiveContent =
    annotations.length > 0 ||
    textBlocks.length > 0 ||
    inkStrokes.length > 0 ||
    textMarkups.length > 0 ||
    stickyNotes.length > 0 ||
    stampItems.length > 0 ||
    signaturePlacements.length > 0 ||
    redactionBoxes.length > 0 ||
    measurements.length > 0 ||
    formFields.length > 0 ||
    formFillerActive;

  return (
    <div
      ref={containerRef}
      className={`w-full flex flex-col ${zoomLevel > 100 ? 'items-start overflow-x-auto' : 'items-center'}`}
    >
      <div className={`bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden ${zoomLevel > 100 ? 'mx-auto' : 'w-full max-w-full sm:w-auto'}`}>
        {/* Subtle Page Header Bar */}
        <div className="px-4 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
          <div className="flex items-center space-x-2">
            <span className="font-semibold text-slate-700">
              Page {pageNumber} of {totalPages}
            </span>
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-700">
              {qualityRate}% HD
            </span>
            {isEditPdfModeOn && (
              <span className="text-[10px] font-medium text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                Edit PDF ON • Click any text to edit/erase or click anywhere to type
              </span>
            )}
            {(annotations.length > 0 || textBlocks.length > 0) && (
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                {annotations.length + textBlocks.length} edit{annotations.length + textBlocks.length === 1 ? '' : 's'}
              </span>
            )}
          </div>
          {(isRendered || extractedText) && (
            <div className="flex items-center space-x-1.5">
              {pageNumber === 1 && totalPages > 1 && onCopyAllPages && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onCopyAllPages}
                  className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-semibold cursor-pointer shadow-2xs"
                  title="Copy full text from all pages of this document"
                >
                  <Copy className="w-3 h-3 text-emerald-700" />
                  <span>Copy All</span>
                </button>
              )}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void handleCopyPageOrSelection()}
                className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md bg-white hover:bg-blue-50 border border-slate-200 text-slate-700 hover:text-blue-700 font-semibold cursor-pointer shadow-2xs"
                title="Copy highlighted text or full text from this page"
              >
                {copiedPage ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                <span>{copiedPage ? 'Copied!' : 'Copy Text'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Crisp Virtualized PDF Page Canvas + Selectable Text Layer + Interactive Direct-Edit Overlay */}
        <div
          className="relative bg-white flex items-center justify-center p-2 sm:p-3 min-h-[120px] mx-auto"
          style={{
            width: zoomLevel > 100 ? `${placeholderWidth + 24}px` : '100%',
            maxWidth: zoomLevel > 100 ? 'none' : `${placeholderWidth + 24}px`,
            minHeight: !isRendered ? `${Math.round(placeholderWidth / Math.max(0.4, aspectRatio))}px` : undefined,
          }}
        >
          <div className={`relative inline-block bg-white ${zoomLevel > 100 ? '' : 'max-w-full'}`}>
            <canvas
              ref={canvasRef}
              style={{
                filter: readingFilter,
                backgroundColor: '#ffffff',
                opacity: isRendered ? 1 : 0,
              }}
              className={`block rounded-md bg-white transition-opacity duration-100 ${zoomLevel > 100 ? '' : 'max-w-full h-auto'}`}
            />
            {!isRendered && (
              <div className="absolute inset-0 flex items-center justify-center bg-white text-xs text-slate-400 pointer-events-none select-none">
                <span>Loading Page {pageNumber}…</span>
              </div>
            )}

            {/* Transparent Selectable PDF Text Layer (Active when Edit PDF is OFF so text highlights automatically!) */}
            {allowNativeTextSelect && isRendered && pdfTextLines.length > 0 && (
              <div
                aria-label={`Selectable text for Page ${pageNumber}`}
                className="absolute inset-0 select-text z-10 overflow-hidden"
                style={{ pointerEvents: 'auto', touchAction: 'pan-y' }}
              >
                {pdfTextLines.map((line) => (
                  <span
                    key={`sel-${line.id}`}
                    className="absolute block whitespace-pre select-text text-transparent selection:bg-blue-500/35 selection:text-transparent leading-none cursor-text"
                    style={{
                      left: pctX(line.x),
                      top: pctY(line.y),
                      width: pctX(Math.max(16, line.width)),
                      height: pctY(Math.max(10, line.height)),
                      fontSize: `${Math.max(7, line.fontSize * fontScaleRatio)}px`,
                      lineHeight: 1.05,
                    }}
                  >
                    {line.text}
                  </span>
                ))}
              </div>
            )}

            {/* Live Follow Along TTS Highlight Layer (Word / Sentence — Off hides highlight boxes, while keeping invisible scroll anchor if Auto-Scroll is ON) */}
            {isRendered && followAlongHighlight && (
              <div
                className="absolute inset-0 z-[24] pointer-events-none"
                aria-hidden="true"
              >
                {followAlongHighlight.mode !== 'off' &&
                  followAlongHighlight.sentenceBoxes.map((box, idx) => (
                    <div
                      key={box.id}
                      ref={
                        followAlongHighlight.mode === 'sentence' && idx === 0
                          ? activeFollowAlongBoxRef
                          : undefined
                      }
                      data-pdf-tts-highlight="sentence"
                      className={
                        followAlongHighlight.mode === 'sentence'
                          ? 'absolute rounded-[3px] bg-amber-300/45 ring-1 ring-amber-500/75'
                          : 'absolute rounded-[3px] bg-sky-200/30'
                      }
                      style={{
                        left: pctX(box.x),
                        top: pctY(box.y),
                        width: pctX(box.width),
                        height: pctY(box.height),
                      }}
                    />
                  ))}
                {followAlongHighlight.mode === 'word' && (
                  <div
                    key={followAlongHighlight.lineKey}
                    ref={activeFollowAlongBoxRef}
                    data-pdf-tts-highlight="word"
                    className="absolute rounded-[3px] bg-amber-300/70 ring-2 ring-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.55)] transition-[left,width] duration-75"
                    style={{
                      left: pctX(followAlongHighlight.wordBox.x),
                      top: pctY(followAlongHighlight.wordBox.y),
                      width: pctX(followAlongHighlight.wordBox.width),
                      height: pctY(followAlongHighlight.wordBox.height),
                    }}
                  />
                )}
                {followAlongHighlight.mode === 'off' && followAlongHighlight.autoScroll && (
                  <div
                    ref={activeFollowAlongBoxRef}
                    className="absolute opacity-0 pointer-events-none"
                    style={{
                      left: pctX(followAlongHighlight.wordBox.x),
                      top: pctY(followAlongHighlight.wordBox.y),
                      width: '1px',
                      height: pctY(followAlongHighlight.wordBox.height),
                    }}
                  />
                )}
              </div>
            )}

            {/* Temporary Search Spotlight Layer (Non-permanent — clears on Done or clicking off onto the page, with in-place Next button right at the word!) */}
            {isRendered && searchHighlightQuery.trim().length > 0 && searchMatchBoxes.length > 0 && (
              <div
                className="absolute inset-0 z-[25] pointer-events-none"
              >
                {searchMatchBoxes.map((box, idx) => {
                  const isActive = idx === resolvedActiveSearchBoxIdx;
                  return (
                    <div
                      key={box.id}
                      ref={isActive ? activeSearchBoxRef : undefined}
                      className={
                        isActive
                          ? 'absolute rounded-[3px] bg-amber-300/60 ring-2 ring-amber-500 shadow-[0_0_16px_rgba(245,158,11,0.75)] transition-all duration-150'
                          : 'absolute rounded-[2px] bg-yellow-200/40 ring-1 ring-amber-400/45'
                      }
                      style={{
                        left: pctX(box.x),
                        top: pctY(box.y),
                        width: pctX(box.width),
                        height: pctY(box.height),
                      }}
                    >
                      {isActive && (
                        <div
                          data-pdf-floating-stepper="true"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          className="pointer-events-auto absolute -top-9 left-0 z-50 flex items-center gap-1 px-2 py-1 rounded-full bg-slate-900/95 text-white text-[11px] font-bold shadow-xl border border-amber-400/70 whitespace-nowrap select-none"
                        >
                          <span className="text-[10px] text-amber-300 tabular-nums px-0.5">
                            {globalSearchMatchIdx + 1}/{Math.max(1, totalSearchMatches)}
                          </span>
                          {totalSearchMatches > 1 && onStepSearchMatch && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onStepSearchMatch(-1);
                                }}
                                className="px-1.5 py-0.5 rounded bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                                title="Previous word match"
                              >
                                ←
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onStepSearchMatch(1);
                                }}
                                className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
                                title="Jump to next matched word"
                              >
                                Next →
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDismissSearchHighlight?.();
                            }}
                            className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                            title="Done — leave me right at this spot"
                          >
                            Done
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Direct Editable PDF Text & Annotation Overlay Layer */}
            {(studioActive || hasInteractiveContent) && isRendered && (
              <div
                ref={overlayRef}
                onPointerDown={handleOverlayPointerDown}
                onPointerMove={handleOverlayPointerMove}
                onPointerUp={handleOverlayPointerUp}
                onPointerCancel={handleOverlayPointerUp}
                className={`absolute inset-0 z-20 ${allowNativeTextSelect && !isDraggingOverlay ? 'select-text' : 'select-none'} ${
                  isDraggingOverlay || (studioActive && activeTool !== 'type' && activeTool !== 'select')
                    ? 'touch-none'
                    : 'touch-auto'
                } ${cursorClass}`}
                style={{
                  pointerEvents:
                    studioActive && (activeTool !== 'select' || isDraggingOverlay)
                      ? 'auto'
                      : 'none',
                }}
              >
                {/* Native PDF Text Lines — Only active when Edit PDF mode is turned ON */}
                {isEditPdfModeOn &&
                  pdfTextLines.map((line) => {
                    const alreadyEdited = textBlocks.some((b) => b.sourceLineId === line.id);
                    const isCurrentlyEditing = inlineTyping?.sourceLineId === line.id;
                    if (alreadyEdited || isCurrentlyEditing) return null;
                    return (
                      <div
                        key={line.id}
                        title="Click to edit or erase text on this line"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          if (inlineTyping) {
                            commitActiveInlineEdit(inlineTyping);
                          }
                          setInlineTyping({
                            sourceLineId: line.id,
                            x: line.x,
                            y: line.y,
                            width: Math.max(line.width + 28, 120),
                            height: Math.max(line.height, line.fontSize * 1.25),
                            fontSize: line.fontSize,
                            text: line.text,
                            maskBackground: true,
                            maskWidth: line.width + 6,
                            maskHeight: Math.max(line.height + 3, line.fontSize * 1.25),
                          });
                          setTimeout(() => inlineInputRef.current?.focus(), 10);
                        }}
                        className="absolute rounded-2xs transition-colors hover:bg-blue-500/10 hover:ring-1 hover:ring-blue-400/70 cursor-text"
                        style={{
                          left: pctX(line.x),
                          top: pctY(line.y),
                          width: pctX(Math.max(16, line.width)),
                          height: pctY(Math.max(10, line.height)),
                        }}
                      />
                    );
                  })}

                {/* Highlights & Shapes */}
                {annotations.map((ann) => {
                  const isSelected = selectedIds.includes(ann.id);
                  const isFocused = focusedHighlightId === ann.id;

                  if (ann.kind === 'highlight') {
                    return (
                      <div
                        key={ann.id}
                        ref={isFocused ? focusedHighlightBoxRef : undefined}
                        onPointerDown={(e) => startMove(e, ann.id, false, ann.x, ann.y)}
                        title={ann.label || 'Highlight'}
                        className={`absolute rounded-xs transition-shadow ${
                          isSelected ? 'ring-2 ring-blue-600' : ''
                        } ${isFocused ? 'ring-4 ring-amber-500 shadow-[0_0_18px_rgba(245,158,11,0.8)] z-30' : ''}`}
                        style={{
                          left: pctX(ann.x),
                          top: pctY(ann.y),
                          width: pctX(ann.width),
                          height: pctY(ann.height),
                          backgroundColor: ann.color,
                          opacity: ann.opacity,
                          mixBlendMode: isFocused ? 'normal' : 'multiply',
                          pointerEvents: studioActive || isFocused ? 'auto' : 'none',
                          cursor: studioActive ? 'move' : 'default',
                        }}
                      >
                        {isFocused && (
                          <div
                            data-pdf-floating-stepper="true"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            className="pointer-events-auto absolute -top-9 left-0 z-50 flex items-center gap-1 px-2 py-1 rounded-full bg-slate-900/95 text-white text-[11px] font-bold shadow-xl border border-amber-400/70 whitespace-nowrap select-none"
                          >
                            <span className="text-[10px] text-amber-300 tabular-nums px-0.5">
                              Highlight {focusedHighlightIdx + 1}/{Math.max(1, totalHighlightsCount)}
                            </span>
                            {totalHighlightsCount > 1 && onStepHighlight && (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onStepHighlight(-1);
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                                  title="Previous highlighted word/sentence"
                                >
                                  ←
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onStepHighlight(1);
                                  }}
                                  className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
                                  title="Transport to next highlighted word/sentence"
                                >
                                  Next →
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDismissFocusedHighlight?.();
                              }}
                              className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                              title="Done — stay right at this highlighted spot"
                            >
                              Done
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  }

                  const isEllipse = ann.geometry === 'ellipse';
                  return (
                    <div
                      key={ann.id}
                      onPointerDown={(e) => startMove(e, ann.id, false, ann.x, ann.y)}
                      className={`absolute ${isSelected ? 'ring-2 ring-blue-600 ring-offset-1' : ''}`}
                      style={{
                        left: pctX(ann.x),
                        top: pctY(ann.y),
                        width: pctX(ann.width),
                        height: pctY(ann.height),
                        borderRadius: isEllipse ? '9999px' : '2px',
                        border:
                          ann.strokeWidth > 0 && ann.strokeColor !== 'transparent'
                            ? `${Math.max(1.5, ann.strokeWidth * fontScaleRatio)}px solid ${ann.strokeColor}`
                            : 'none',
                        backgroundColor: 'transparent',
                        pointerEvents: studioActive ? 'auto' : 'none',
                        touchAction: studioActive ? 'none' : undefined,
                        cursor: studioActive ? 'move' : 'default',
                      }}
                    >
                      {ann.fillColor !== 'transparent' && ann.fillOpacity > 0 && (
                        <div
                          className="w-full h-full pointer-events-none"
                          style={{
                            borderRadius: isEllipse ? '9999px' : '1px',
                            backgroundColor: ann.fillColor,
                            opacity: ann.fillOpacity,
                          }}
                        />
                      )}

                      {studioActive && isSelected && (
                        <>
                          <div
                            onPointerDown={(e) => startResize(e, ann, 'e')}
                            title="Drag to adjust width"
                            style={{ touchAction: 'none' }}
                            className="absolute top-1/2 -right-3.5 -translate-y-1/2 w-7 h-7 flex items-center justify-center cursor-ew-resize z-30"
                          >
                            <span className="w-3.5 h-3.5 rounded-full bg-white border-2 border-blue-600 shadow" />
                          </div>
                          <div
                            onPointerDown={(e) => startResize(e, ann, 's')}
                            title="Drag to adjust height"
                            style={{ touchAction: 'none' }}
                            className="absolute -bottom-3.5 left-1/2 -translate-x-1/2 w-7 h-7 flex items-center justify-center cursor-ns-resize z-30"
                          >
                            <span className="w-3.5 h-3.5 rounded-full bg-white border-2 border-blue-600 shadow" />
                          </div>
                          <div
                            onPointerDown={(e) => startResize(e, ann, 'se')}
                            title="Drag corner to resize (keeps size for next shapes)"
                            style={{ touchAction: 'none' }}
                            className="absolute -bottom-3.5 -right-3.5 w-7 h-7 flex items-center justify-center cursor-nwse-resize z-30"
                          >
                            <span className="w-4 h-4 rounded-sm bg-blue-600 border-2 border-white shadow" />
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}

                {/* Edited & Newly Typed Text Blocks on the Page */}
                {textBlocks.map((block) => {
                  if (inlineTyping?.id === block.id) return null;
                  const isSelected = selectedIds.includes(block.id);
                  return (
                    <div
                      key={block.id}
                      onPointerDown={(e) => {
                        if (!studioActive) return;
                        e.stopPropagation();
                        if (activeTool === 'type') {
                          e.preventDefault();
                          if (inlineTyping) {
                            commitActiveInlineEdit(inlineTyping);
                          }
                          setInlineTyping({
                            id: block.id,
                            sourceLineId: block.sourceLineId,
                            x: block.x,
                            y: block.y,
                            width: block.width,
                            height: block.height,
                            fontSize: block.fontSize,
                            text: block.text,
                            maskBackground: Boolean(block.maskBackground),
                            maskWidth: block.maskWidth,
                            maskHeight: block.maskHeight,
                          });
                          setTimeout(() => inlineInputRef.current?.focus(), 10);
                          return;
                        }
                        startMove(e, block.id, true, block.x, block.y);
                      }}
                      title={studioActive ? 'Click to edit or move text' : undefined}
                      className={`absolute px-0.5 rounded-2xs whitespace-pre-wrap break-words ${
                        studioActive && isSelected
                          ? 'ring-2 ring-blue-600'
                          : studioActive
                          ? 'hover:ring-1 hover:ring-blue-400'
                          : ''
                      }`}
                      style={{
                        left: pctX(block.x),
                        top: pctY(block.y),
                        minWidth: pctX(block.maskWidth || block.width),
                        minHeight: pctY(block.maskHeight || block.height),
                        backgroundColor: block.maskBackground ? '#ffffff' : 'transparent',
                        fontSize: `${Math.max(8, block.fontSize * fontScaleRatio)}px`,
                        lineHeight: 1.2,
                        textAlign: block.textAlign,
                        color: block.color || '#0f172a',
                        fontFamily:
                          block.fontFamily && block.fontFamily !== 'sans' && block.fontFamily !== 'Helvetica'
                            ? block.fontFamily
                            : 'Helvetica, Arial, sans-serif',
                        pointerEvents: studioActive ? 'auto' : 'none',
                        cursor: !studioActive
                          ? 'default'
                          : activeTool === 'type'
                          ? 'text'
                          : 'move',
                      }}
                    >
                      {block.text}
                    </div>
                  );
                })}

                {/* SVG Vector Layer: Apple Pencil Pressure Ink Strokes, Auto-Straightened Shapes, Underlines/Strikethroughs, & Measurements */}
                {(inkStrokes.length > 0 ||
                  draftInkPoints ||
                  textMarkups.length > 0 ||
                  measurements.length > 0 ||
                  draftMeasure) && (
                  <svg
                    viewBox={`0 0 ${pageDims.pdfWidth} ${pageDims.pdfHeight}`}
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full pointer-events-none z-20"
                  >
                    {/* Underlines & Strikethroughs */}
                    {textMarkups.map((mk) => {
                      const lineY = mk.kind === 'underline' ? mk.y + mk.height * 0.9 : mk.y + mk.height * 0.52;
                      return (
                        <line
                          key={mk.id}
                          x1={mk.x}
                          y1={lineY}
                          x2={mk.x + mk.width}
                          y2={lineY}
                          stroke={mk.color}
                          strokeWidth={2}
                          strokeLinecap="round"
                        />
                      );
                    })}

                    {/* Saved Ink Strokes (Pressure-Sensitive + Auto-Straightened) */}
                    {inkStrokes.map((st) => {
                      const snapped = st.autoStraightened;
                      if (snapped?.type === 'line') {
                        return (
                          <line
                            key={st.id}
                            x1={snapped.x1}
                            y1={snapped.y1}
                            x2={snapped.x2}
                            y2={snapped.y2}
                            stroke={st.color}
                            strokeWidth={st.baseWidth}
                            strokeLinecap="round"
                          />
                        );
                      }
                      if (snapped?.type === 'rect') {
                        return (
                          <rect
                            key={st.id}
                            x={snapped.x}
                            y={snapped.y}
                            width={snapped.w}
                            height={snapped.h}
                            fill="none"
                            stroke={st.color}
                            strokeWidth={st.baseWidth}
                          />
                        );
                      }
                      if (snapped?.type === 'ellipse') {
                        return (
                          <ellipse
                            key={st.id}
                            cx={snapped.cx}
                            cy={snapped.cy}
                            rx={snapped.rx}
                            ry={snapped.ry}
                            fill="none"
                            stroke={st.color}
                            strokeWidth={st.baseWidth}
                          />
                        );
                      }
                      return (
                        <g key={st.id}>
                          {st.points.slice(1).map((p, idx) => {
                            const prev = st.points[idx];
                            const avgP = (prev.pressure + p.pressure) * 0.5;
                            const sw = Math.max(0.8, st.baseWidth * (0.45 + avgP * 1.15));
                            return (
                              <line
                                key={`${st.id}-${idx}`}
                                x1={prev.x}
                                y1={prev.y}
                                x2={p.x}
                                y2={p.y}
                                stroke={st.color}
                                strokeWidth={sw}
                                strokeLinecap="round"
                              />
                            );
                          })}
                        </g>
                      );
                    })}

                    {/* Live Ink Preview */}
                    {draftInkPoints && draftInkPoints.length > 1 && (
                      <g>
                        {draftInkPoints.slice(1).map((p, idx) => {
                          const prev = draftInkPoints[idx];
                          const avgP = (prev.pressure + p.pressure) * 0.5;
                          const sw = Math.max(0.8, penWidth * (0.45 + avgP * 1.15));
                          return (
                            <line
                              key={`draft-${idx}`}
                              x1={prev.x}
                              y1={prev.y}
                              x2={p.x}
                              y2={p.y}
                              stroke={penColor}
                              strokeWidth={sw}
                              strokeLinecap="round"
                            />
                          );
                        })}
                      </g>
                    )}

                    {/* Saved Measurements */}
                    {measurements.map((m) =>
                      m.kind === 'distance' ? (
                        <g key={m.id}>
                          <line
                            x1={m.x1}
                            y1={m.y1}
                            x2={m.x2}
                            y2={m.y2}
                            stroke="#0284c7"
                            strokeWidth={2}
                            strokeDasharray="4 2"
                          />
                          <circle cx={m.x1} cy={m.y1} r={3.5} fill="#0284c7" />
                          <circle cx={m.x2} cy={m.y2} r={3.5} fill="#0284c7" />
                        </g>
                      ) : (
                        <rect
                          key={m.id}
                          x={Math.min(m.x1, m.x2)}
                          y={Math.min(m.y1, m.y2)}
                          width={Math.abs(m.x2 - m.x1)}
                          height={Math.abs(m.y2 - m.y1)}
                          fill="rgba(2,132,199,0.14)"
                          stroke="#0284c7"
                          strokeWidth={1.8}
                          strokeDasharray="4 2"
                        />
                      )
                    )}

                    {/* Live Measurement Preview */}
                    {draftMeasure &&
                      (measureKind === 'distance' ? (
                        <g>
                          <line
                            x1={draftMeasure.startX}
                            y1={draftMeasure.startY}
                            x2={draftMeasure.endX}
                            y2={draftMeasure.endY}
                            stroke="#0284c7"
                            strokeWidth={2}
                            strokeDasharray="4 2"
                          />
                          <circle cx={draftMeasure.startX} cy={draftMeasure.startY} r={3.5} fill="#0284c7" />
                          <circle cx={draftMeasure.endX} cy={draftMeasure.endY} r={3.5} fill="#0284c7" />
                        </g>
                      ) : (
                        <rect
                          x={Math.min(draftMeasure.startX, draftMeasure.endX)}
                          y={Math.min(draftMeasure.startY, draftMeasure.endY)}
                          width={Math.abs(draftMeasure.endX - draftMeasure.startX)}
                          height={Math.abs(draftMeasure.endY - draftMeasure.startY)}
                          fill="rgba(2,132,199,0.15)"
                          stroke="#0284c7"
                          strokeWidth={1.8}
                          strokeDasharray="4 2"
                        />
                      ))}
                  </svg>
                )}

                {/* Measurement Labels & Delete Controls */}
                {measurements.map((m) => {
                  const midX = (m.x1 + m.x2) / 2;
                  const midY = (m.y1 + m.y2) / 2;
                  return (
                    <div
                      key={`lbl-${m.id}`}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="absolute z-30 -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-700 text-white text-[10px] font-bold shadow-md pointer-events-auto"
                      style={{ left: pctX(midX), top: pctY(midY) }}
                    >
                      <span>{formatPdfMeasurement(m)}</span>
                      {studioActive && (
                        <button
                          type="button"
                          onClick={() => onDeleteMeasurement(m.id)}
                          className="text-sky-200 hover:text-white cursor-pointer"
                          title="Delete measurement"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}

                {draftMeasure && (
                  <div
                    className="absolute z-30 -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded bg-sky-600 text-white text-[10px] font-bold shadow pointer-events-none"
                    style={{
                      left: pctX((draftMeasure.startX + draftMeasure.endX) / 2),
                      top: pctY((draftMeasure.startY + draftMeasure.endY) / 2),
                    }}
                  >
                    {formatPdfMeasurement({
                      id: 'live',
                      pageNumber,
                      kind: measureKind,
                      x1: draftMeasure.startX,
                      y1: draftMeasure.startY,
                      x2: draftMeasure.endX,
                      y2: draftMeasure.endY,
                      unit: measureUnit,
                      scaleFactor: measureScale,
                    })}
                  </div>
                )}

                {/* Quick Delete Handles for Ink Strokes & Text Markups in Select Mode */}
                {studioActive && activeTool === 'select' && textMarkups.map((mk) => (
                  <button
                    key={`del-mk-${mk.id}`}
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onDeleteTextMarkup(mk.id)}
                    className="absolute z-30 w-4 h-4 -translate-y-1/2 rounded-full bg-rose-600 text-white flex items-center justify-center shadow pointer-events-auto cursor-pointer"
                    style={{ left: pctX(mk.x + mk.width), top: pctY(mk.y + mk.height * 0.5) }}
                    title={`Delete ${mk.kind}`}
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                ))}
                {studioActive && activeTool === 'select' && inkStrokes.map((st) => {
                  const p0 = st.points[0];
                  if (!p0) return null;
                  return (
                    <button
                      key={`del-ink-${st.id}`}
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => onDeleteInkStroke(st.id)}
                      className="absolute z-30 w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-600 text-white flex items-center justify-center shadow pointer-events-auto cursor-pointer"
                      style={{ left: pctX(p0.x), top: pctY(p0.y) }}
                      title="Delete pen stroke"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  );
                })}

                {/* Permanent Redaction Blackout Boxes */}
                {redactionBoxes.map((rb) => (
                  <div
                    key={rb.id}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="absolute z-30 bg-black border border-dashed border-rose-500 flex items-center justify-center group pointer-events-auto"
                    style={{
                      left: pctX(rb.x),
                      top: pctY(rb.y),
                      width: pctX(rb.width),
                      height: pctY(rb.height),
                    }}
                  >
                    <span className="text-[8px] font-black tracking-widest text-rose-400/80 select-none pointer-events-none">
                      REDACT
                    </span>
                    {studioActive && (
                      <button
                        type="button"
                        onClick={() => onDeleteRedaction(rb.id)}
                        className="absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow cursor-pointer"
                        title="Remove redaction box"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}

                {/* Draggable Stamps */}
                {stampItems.map((st) => (
                  <div
                    key={st.id}
                    onPointerDown={(e) => {
                      if (!studioActive) return;
                      e.stopPropagation();
                      const pt = toPdfPoint(e.clientX, e.clientY);
                      proDragRef.current = {
                        kind: 'stamp',
                        id: st.id,
                        startPointerX: pt.x,
                        startPointerY: pt.y,
                        origX: st.x,
                        origY: st.y,
                        origW: st.width,
                        origH: st.height,
                      };
                      setIsDraggingOverlay(true);
                      try {
                        overlayRef.current?.setPointerCapture(e.pointerId);
                      } catch {}
                    }}
                    className="absolute z-30 flex flex-col items-center justify-center rounded-md border-2 px-2 py-1 select-none pointer-events-auto"
                    style={{
                      left: pctX(st.x),
                      top: pctY(st.y),
                      minWidth: pctX(st.width),
                      minHeight: pctY(st.height),
                      borderColor: st.color,
                      color: st.color,
                      backgroundColor: 'rgba(255,255,255,0.72)',
                      transform: `rotate(${st.rotationDeg}deg)`,
                      cursor: studioActive ? 'move' : 'default',
                    }}
                  >
                    <span
                      className="font-black tracking-widest uppercase leading-none"
                      style={{ fontSize: `${Math.max(10, 14 * fontScaleRatio)}px` }}
                    >
                      {st.text}
                    </span>
                    {st.dateText && (
                      <span
                        className="font-bold opacity-85 mt-0.5 leading-none"
                        style={{ fontSize: `${Math.max(7, 8.5 * fontScaleRatio)}px` }}
                      >
                        {st.dateText}
                      </span>
                    )}
                    {studioActive && (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => onDeleteStamp(st.id)}
                        className="absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center shadow cursor-pointer"
                        title="Remove stamp"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}

                {/* Placed Reusable Signatures (Draggable & Resizable Transparent PNG) */}
                {signaturePlacements.map((sig) => (
                  <div
                    key={sig.id}
                    onPointerDown={(e) => {
                      if (!studioActive) return;
                      e.stopPropagation();
                      const pt = toPdfPoint(e.clientX, e.clientY);
                      proDragRef.current = {
                        kind: 'signature',
                        id: sig.id,
                        startPointerX: pt.x,
                        startPointerY: pt.y,
                        origX: sig.x,
                        origY: sig.y,
                        origW: sig.width,
                        origH: sig.height,
                      };
                      setIsDraggingOverlay(true);
                      try {
                        overlayRef.current?.setPointerCapture(e.pointerId);
                      } catch {}
                    }}
                    className={`absolute z-30 pointer-events-auto ${
                      studioActive ? 'ring-1 ring-blue-500/70 hover:ring-2 hover:ring-blue-600 rounded' : ''
                    }`}
                    style={{
                      left: pctX(sig.x),
                      top: pctY(sig.y),
                      width: pctX(sig.width),
                      height: pctY(sig.height),
                      cursor: studioActive ? 'move' : 'default',
                    }}
                  >
                    <img
                      src={sig.dataUrl}
                      alt={sig.label || 'Signature'}
                      className="w-full h-full object-contain pointer-events-none select-none"
                      draggable={false}
                    />
                    {studioActive && (
                      <>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => onDeleteSignature(sig.id)}
                          className="absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center shadow cursor-pointer"
                          title="Delete signature"
                        >
                          <X className="w-3 h-3" />
                        </button>
                        <div
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            const pt = toPdfPoint(e.clientX, e.clientY);
                            proDragRef.current = {
                              kind: 'signature-resize',
                              id: sig.id,
                              startPointerX: pt.x,
                              startPointerY: pt.y,
                              origX: sig.x,
                              origY: sig.y,
                              origW: sig.width,
                              origH: sig.height,
                            };
                            setIsDraggingOverlay(true);
                            try {
                              overlayRef.current?.setPointerCapture(e.pointerId);
                            } catch {}
                          }}
                          className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-sm bg-blue-600 border-2 border-white shadow cursor-nwse-resize"
                          title="Drag to resize signature"
                        />
                      </>
                    )}
                  </div>
                ))}

                {/* Sticky Notes (Draggable Pins + Expandable Note Card) */}
                {stickyNotes.map((note) => (
                  <div
                    key={note.id}
                    className="absolute z-35 pointer-events-auto"
                    style={{ left: pctX(note.x), top: pctY(note.y) }}
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        if (!studioActive) return;
                        const pt = toPdfPoint(e.clientX, e.clientY);
                        proDragRef.current = {
                          kind: 'sticky-note',
                          id: note.id,
                          startPointerX: pt.x,
                          startPointerY: pt.y,
                          origX: note.x,
                          origY: note.y,
                          origW: 24,
                          origH: 24,
                        };
                        setIsDraggingOverlay(true);
                        try {
                          overlayRef.current?.setPointerCapture(e.pointerId);
                        } catch {}
                      }}
                      onClick={() => onUpdateStickyNote(note.id, { isOpen: !note.isOpen })}
                      className="w-7 h-7 rounded-lg shadow-md border-2 border-amber-700/40 flex items-center justify-center cursor-pointer transition-transform hover:scale-110"
                      style={{ backgroundColor: note.color }}
                      title={note.text || 'Open sticky note'}
                    >
                      <StickyNote className="w-4 h-4 text-amber-950" />
                    </button>
                    {note.isOpen && (
                      <div
                        className="mt-1 w-52 rounded-xl shadow-xl border border-amber-300 p-2 text-xs text-slate-900"
                        style={{ backgroundColor: note.color }}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-bold text-[10px] uppercase tracking-wider text-amber-900">
                            Sticky Note
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onDeleteStickyNote(note.id)}
                              className="p-0.5 text-rose-700 hover:bg-rose-200/60 rounded cursor-pointer"
                              title="Delete note"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateStickyNote(note.id, { isOpen: false })}
                              className="p-0.5 text-amber-900 hover:bg-amber-200/60 rounded cursor-pointer"
                              title="Collapse note"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <textarea
                          rows={3}
                          value={note.text}
                          onChange={(e) => onUpdateStickyNote(note.id, { text: e.target.value })}
                          placeholder="Write your note here..."
                          className="w-full bg-white/80 border border-amber-300/80 rounded-lg p-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none"
                        />
                      </div>
                    )}
                  </div>
                ))}

                {/* Interactive Easy Form Filler Fields Overlay (Blank Lines, Checkboxes, Bubbles, Signatures) */}
                {formFields.map((field) => {
                  const isFocused = activeFormFieldId === field.id;
                  if (field.kind === 'checkbox' || field.kind === 'bubble') {
                    const markStyle = field.kind === 'bubble' ? 'bubble' : formFillerMarkStyle;
                    return (
                      <button
                        key={field.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          onFocusFormField(field.id);
                          onUpdateFormField(field.id, { checked: !field.checked });
                        }}
                        title={`${field.label} — tap to toggle ${markStyle === 'bubble' ? 'Bubble ●' : 'Checkmark ✓'}`}
                        className={`absolute z-35 flex items-center justify-center pointer-events-auto cursor-pointer transition-all ${
                          field.kind === 'bubble' ? 'rounded-full' : 'rounded-xs'
                        } ${
                          isFocused
                            ? 'ring-2 ring-indigo-600 bg-indigo-100/80 shadow-md'
                            : 'ring-1 ring-indigo-400/75 bg-indigo-50/55 hover:bg-indigo-100/80'
                        }`}
                        style={{
                          left: pctX(field.x),
                          top: pctY(field.y),
                          width: pctX(Math.max(12, field.width)),
                          height: pctY(Math.max(12, field.height)),
                        }}
                      >
                        {field.checked &&
                          (markStyle === 'bubble' ? (
                            <span className="w-[70%] h-[70%] rounded-full bg-slate-900 block" />
                          ) : (
                            <span
                              className="font-black text-slate-950 leading-none"
                              style={{ fontSize: `${Math.max(10, field.height * fontScaleRatio * 0.9)}px` }}
                            >
                              ✓
                            </span>
                          ))}
                      </button>
                    );
                  }

                  if (field.kind === 'signature') {
                    return (
                      <div
                        key={field.id}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          onFocusFormField(field.id);
                          onStampFormSignatureField(field);
                        }}
                        className={`absolute z-35 flex items-center justify-center rounded pointer-events-auto cursor-pointer transition-all ${
                          isFocused
                            ? 'ring-2 ring-amber-500 bg-amber-50/75'
                            : 'border border-dashed border-amber-500 bg-amber-50/45 hover:bg-amber-100/65'
                        }`}
                        style={{
                          left: pctX(field.x),
                          top: pctY(field.y),
                          width: pctX(Math.max(90, field.width)),
                          height: pctY(Math.max(24, field.height)),
                        }}
                        title={`${field.label} — click to stamp signature`}
                      >
                        {field.signatureDataUrl ? (
                          <img
                            src={field.signatureDataUrl}
                            alt="Form signature"
                            className="w-full h-full object-contain pointer-events-none"
                          />
                        ) : (
                          <span className="text-[10px] font-bold text-amber-900 px-1.5 py-0.5 rounded bg-white/85 shadow-2xs truncate">
                            ✍ Tap to Sign ({field.label})
                          </span>
                        )}
                      </div>
                    );
                  }

                  return (
                    <input
                      key={field.id}
                      type="text"
                      value={field.value}
                      onPointerDown={(e) => e.stopPropagation()}
                      onFocus={() => onFocusFormField(field.id)}
                      onChange={(e) => onUpdateFormField(field.id, { value: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Tab' || e.key === 'Enter') {
                          e.preventDefault();
                          onStepFormField(e.shiftKey ? -1 : 1);
                        }
                      }}
                      placeholder={field.label}
                      className={`absolute z-35 px-1 rounded-2xs pointer-events-auto focus:outline-none transition-all ${
                        isFocused
                          ? 'bg-blue-50/95 ring-2 ring-blue-600 shadow-md'
                          : 'bg-indigo-50/55 ring-1 ring-indigo-400/75 hover:bg-blue-50/85'
                      }`}
                      style={{
                        left: pctX(field.x),
                        top: pctY(field.y),
                        width: pctX(Math.max(60, field.width)),
                        height: pctY(Math.max(14, field.height)),
                        fontSize: `${Math.max(10, Math.min(18, field.height * fontScaleRatio * 0.78))}px`,
                        color: field.color || '#0f172a',
                        fontFamily:
                          field.fontFamily && field.fontFamily !== 'sans'
                            ? field.fontFamily
                            : 'Helvetica, Arial, sans-serif',
                      }}
                    />
                  );
                })}

                {/* Live Drag Preview */}
                {draftRect && (
                  <div
                    className="absolute pointer-events-none"
                    style={{
                      left: pctX(draftRect.x),
                      top: pctY(draftRect.y),
                      width: pctX(draftRect.width),
                      height: pctY(draftRect.height),
                      borderRadius: activeTool === 'circle' ? '9999px' : '2px',
                      backgroundColor:
                        activeTool === 'redact'
                          ? 'rgba(0,0,0,0.88)'
                          : activeTool === 'highlight'
                          ? highlightColor
                          : activeTool === 'underline' || activeTool === 'strikethrough'
                          ? `${markupColor}22`
                          : shapeTransparentFill
                          ? 'transparent'
                          : shapeFillColor,
                      opacity:
                        activeTool === 'highlight'
                          ? 0.5
                          : !shapeTransparentFill &&
                            (activeTool === 'rectangle' || activeTool === 'square' || activeTool === 'circle')
                          ? Math.max(0.22, shapeFillOpacity)
                          : 1,
                      border:
                        activeTool === 'redact'
                          ? '1px dashed #ef4444'
                          : activeTool === 'highlight'
                          ? '1px dashed #ca8a04'
                          : activeTool === 'underline' || activeTool === 'strikethrough'
                          ? `1px dashed ${markupColor}`
                          : `2px dashed ${shapeStrokeColor}`,
                    }}
                  />
                )}

                {/* Direct In-Place PDF Text Editor with Blinking Cursor (No Modal / No Popup Window) */}
                {inlineTyping && (
                  <div
                    className="absolute z-40 pointer-events-auto"
                    style={{
                      left: pctX(inlineTyping.x),
                      top: pctY(inlineTyping.y),
                      minWidth: pctX(Math.max(120, inlineTyping.maskWidth || inlineTyping.width)),
                      maxWidth: '94%',
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center space-x-1 mb-0.5 bg-slate-900/90 text-white text-[10px] px-2 py-0.5 rounded-t-md shadow-md w-fit">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                      <span className="font-semibold">Direct Edit</span>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setInlineTyping({ ...inlineTyping, text: '', maskBackground: true });
                          inlineInputRef.current?.focus();
                        }}
                        className="ml-1.5 px-1.5 py-0.2 bg-rose-600 hover:bg-rose-500 text-white rounded font-bold cursor-pointer"
                        title="Erase text on this line"
                      >
                        Erase Line
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          commitActiveInlineEdit(inlineTyping);
                          setInlineTyping(null);
                        }}
                        className="ml-1 px-1.5 py-0.2 bg-blue-600 hover:bg-blue-500 text-white rounded font-bold cursor-pointer"
                      >
                        ✓ Done
                      </button>
                    </div>
                    <textarea
                      ref={inlineInputRef}
                      autoFocus
                      rows={Math.max(1, inlineTyping.text.split('\n').length)}
                      value={inlineTyping.text}
                      onChange={(e) =>
                        setInlineTyping({
                          ...inlineTyping,
                          text: e.target.value,
                        })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
                          e.preventDefault();
                          commitActiveInlineEdit(inlineTyping);
                          setInlineTyping(null);
                        }
                      }}
                      placeholder="Type or backspace here..."
                      className={`w-full ring-2 ring-blue-600 rounded-b-sm rounded-tr-sm px-1 py-0.5 focus:outline-none shadow-sm resize ${
                        typingFontColor.toUpperCase() === '#FFFFFF' ? 'bg-slate-800' : 'bg-white'
                      }`}
                      style={{
                        fontSize: `${Math.max(11, inlineTyping.fontSize * fontScaleRatio)}px`,
                        lineHeight: 1.2,
                        color: typingFontColor || '#0f172a',
                        fontFamily:
                          typingFontFamily && typingFontFamily !== 'sans'
                            ? typingFontFamily
                            : 'Helvetica, Arial, sans-serif',
                        minHeight: `${Math.max(22, (inlineTyping.maskHeight || inlineTyping.height) * fontScaleRatio)}px`,
                      }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {signature && (
          <div className="px-4 py-2 bg-emerald-50 border-t border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
            <span>
              Digitally Signed by <strong>{signature.name}</strong>
            </span>
            <span>{signature.date}</span>
          </div>
        )}
      </div>
    </div>
  );
});

PdfPageCanvas.displayName = 'PdfPageCanvas';

export const PdfViewer: React.FC<PdfViewerProps> = ({
  documentId,
  fileBlob,
  blobUrl,
  fileName,
  zoomLevel,
  rotation,
  currentPage,
  onPageChange,
  onPageCountLoaded,
  onNotify,
  extractedPages,
  signatures = [],
  onPrint,
  onSaveEditedPdf,
  onProvideLatestBlobRef,
  onRequestSaveAs,
  onOpenWatermark,
  onOpenSignatureModal,
  onOpenFormFillerModal,
  onOpenPageManager,
  pendingSignature,
  onConsumePendingSignature,
  formFillerRequest,
  onConsumeFormFillerRequest,
  qualityRate = 100,
  searchQuery = '',
  searchMatchIndex = 0,
  searchJumpNonce = 0,
  searchHighlightVisible = false,
  onDismissSearchHighlight,
  onStepSearchMatch,
  onSearchStatsChange,
  ttsFollowAlong = null,
  onAutoDisableFollowAlong,
  isVaultEncrypted = false,
  onDownloadVaultEncrypted,
}) => {
  const docStorageKey = documentId || fileName;
  const studioRef = useRef<PDFStudioModule>(new PDFStudioModule());

  const initialCachedDoc = getCachedPdfDocument(fileBlob, fileName) || null;
  const initialAspect = pdfAspectRatioCache.get(getPdfCacheKey(fileBlob, fileName)) || 8.5 / 11;

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(initialCachedDoc);
  const [numPages, setNumPages] = useState<number>(initialCachedDoc?.numPages || 0);
  const [mountedPageCount, setMountedPageCount] = useState<number>(
    initialCachedDoc ? Math.min(initialCachedDoc.numPages, 3) : 0
  );
  const [defaultAspectRatio, setDefaultAspectRatio] = useState(initialAspect);
  const [loading, setLoading] = useState(!initialCachedDoc);
  const [error, setError] = useState<string | null>(null);
  const [pdfPasswordRequired, setPdfPasswordRequired] = useState(false);
  const [pdfPasswordInput, setPdfPasswordInput] = useState('');
  const [pdfPasswordError, setPdfPasswordError] = useState('');
  const [submittedPdfPassword, setSubmittedPdfPassword] = useState<string | undefined>(undefined);
  const [viewMode, setViewMode] = useState<'scroll' | 'single' | 'reflow' | 'native'>('scroll');
  const [showThumbnailsDrawer, setShowThumbnailsDrawer] = useState(false);
  const [safeNativeBlobUrl, setSafeNativeBlobUrl] = useState<string>('');
  const [visiblePages, setVisiblePages] = useState<Set<number>>(() => new Set([1]));
  const page1ReadyRef = useRef<boolean>(false);

  // V8 Reading Comfort & Study State
  const [readingStyle, setReadingStyle] = useState<ReadingPageStyle>('modern');
  const [showStudyDrawer, setShowStudyDrawer] = useState(false);
  const [bookmarkNote, setBookmarkNote] = useState('');
  const [focusedHighlightId, setFocusedHighlightId] = useState<string | null>(null);
  const [pdfHighlightSearchQuery, setPdfHighlightSearchQuery] = useState('');

  // V8 PDF Studio Annotation State (Starts in the OFF position by default so scrolling/tapping doesn't trigger editing)
  const [showStudioTools, setShowStudioTools] = useState(false);
  const [activeTool, setActiveTool] = useState<StudioToolMode>('select');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedPage, setSelectedPage] = useState<number>(currentPage || 1);
  const [highlightColor, setHighlightColor] = useState<string>('#FFF59D');
  const [highlightLabel, setHighlightLabel] = useState<string>('');
  const [shapeStrokeColor, setShapeStrokeColor] = useState<string>('#DC2626');
  const [shapeFillColor, setShapeFillColor] = useState<string>('#2563EB');
  const [shapeFillMode, setShapeFillMode] = useState<'transparent' | 'tinted' | 'solid'>('transparent');
  const shapeTransparentFill = shapeFillMode === 'transparent';
  const shapeFillOpacity = shapeFillMode === 'solid' ? 0.92 : shapeFillMode === 'tinted' ? 0.22 : 0;
  const [formShapeSizes, setFormShapeSizes] = useState<FormShapeSizePrefs>(() =>
    loadFormShapeSizePrefs()
  );
  const [autoDoubleSpace, setAutoDoubleSpace] = useState<boolean>(true);
  const [lineSpacing, setLineSpacing] = useState<number>(2.0);
  const [textAlign, setTextAlign] = useState<TypingTextAlign>('left');
  const [snapMarginGrid, setSnapMarginGrid] = useState<boolean>(true);
  const [typingFontSize, setTypingFontSize] = useState<number>(13);
  const [typingFontFamily, setTypingFontFamily] = useState<string>('sans');
  const [typingFontColor, setTypingFontColor] = useState<string>('#0F172A');
  const [isExportingAnnotated, setIsExportingAnnotated] = useState<boolean>(false);
  const [studioTick, setStudioTick] = useState<number>(0);

  // Pro Annotation Suite State (Pen/Pencil, Underline/Strike, Sticky Notes, Stamps, Reusable Signatures, Redaction, Measurement)
  const [penColor, setPenColor] = useState<string>('#1D4ED8');
  const [penWidth, setPenWidth] = useState<number>(2.4);
  const [autoStraightenPen, setAutoStraightenPen] = useState<boolean>(true);
  const [markupColor, setMarkupColor] = useState<string>('#DC2626');
  const [stickyNoteColor, setStickyNoteColor] = useState<string>('#FEF08A');
  const [activeStampPresetIdx, setActiveStampPresetIdx] = useState<number>(0);
  const [customStampText, setCustomStampText] = useState<string>('');
  const [stampIncludeDate, setStampIncludeDate] = useState<boolean>(true);
  const [measureKind, setMeasureKind] = useState<'distance' | 'area'>('distance');
  const [measureUnit, setMeasureUnit] = useState<MeasureUnit>('in');
  const [measureScale, setMeasureScale] = useState<number>(1);
  const [armedSignature, setArmedSignature] = useState<{ dataUrl: string; label?: string } | null>(() => {
    const saved = loadSavedSignatures();
    return saved.length > 0 ? { dataUrl: saved[0].dataUrl, label: saved[0].label } : null;
  });

  const [inkStrokes, setInkStrokes] = useState<PdfInkStroke[]>([]);
  const [textMarkups, setTextMarkups] = useState<PdfTextMarkup[]>([]);
  const [stickyNotes, setStickyNotes] = useState<PdfStickyNote[]>([]);
  const [stampItems, setStampItems] = useState<PdfStampItem[]>([]);
  const [signaturePlacements, setSignaturePlacements] = useState<PdfSignaturePlacement[]>([]);
  const [redactionBoxes, setRedactionBoxes] = useState<PdfRedactionBox[]>([]);
  const [measurements, setMeasurements] = useState<PdfMeasurementItem[]>([]);

  // Easy Form Filler State (Real offline blank-line, checkbox, bubble & signature detection)
  const [formFillerActive, setFormFillerActive] = useState<boolean>(false);
  const [detectedFormFields, setDetectedFormFields] = useState<DetectedFormField[]>([]);
  const [activeFormFieldId, setActiveFormFieldId] = useState<string | null>(null);
  const [formFillerFont, setFormFillerFont] = useState<string>('sans');
  const [formFillerColor, setFormFillerColor] = useState<string>('#0F172A');
  const [formFillerMarkStyle, setFormFillerMarkStyle] = useState<'check' | 'bubble'>('check');
  const [isDetectingFormFields, setIsDetectingFormFields] = useState<boolean>(false);
  const pageSurfaceRegistryRef = useRef<
    Map<number, { canvas: HTMLCanvasElement; pdfWidth: number; pdfHeight: number; textLines: ExtractedPdfTextLine[] }>
  >(new Map());

  // On-Device Offline OCR State
  const [isRunningPdfOcr, setIsRunningPdfOcr] = useState<boolean>(false);
  const [pdfOcrProgress, setPdfOcrProgress] = useState<string | null>(null);
  const [ocrResultText, setOcrResultText] = useState<string | null>(null);
  const [liveReflowTexts, setLiveReflowTexts] = useState<string[] | null>(null);

  const restoredPosDocKeyRef = useRef<string>('');
  const lastConsumedSigNonceRef = useRef<number>(0);
  const lastConsumedFormNonceRef = useRef<number>(0);

  const rootContainerRef = useRef<HTMLDivElement>(null);
  const lastCopiedTextRef = useRef<string>('');
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const windowObserverRef = useRef<IntersectionObserver | null>(null);
  const activeObserverRef = useRef<IntersectionObserver | null>(null);
  const lastReportedPageRef = useRef<number>(currentPage);
  const pageChangeTimerRef = useRef<number | null>(null);
  const pdfDocRef = useRef<PDFDocumentProxy | null>(pdfDoc);
  pdfDocRef.current = pdfDoc;
  const [renderEpoch, setRenderEpoch] = useState<number>(0);
  const isFastScrollingRef = useRef<boolean>(false);
  const scrollSettleTimerRef = useRef<number | null>(null);
  const renderQueueRef = useRef<PageRenderQueue | null>(null);
  if (!renderQueueRef.current) {
    renderQueueRef.current = new PageRenderQueue();
  }

  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;
  const onPageCountLoadedRef = useRef(onPageCountLoaded);
  onPageCountLoadedRef.current = onPageCountLoaded;
  const onSearchStatsChangeRef = useRef(onSearchStatsChange);
  onSearchStatsChangeRef.current = onSearchStatsChange;

  // Live multi-occurrence PDF search state (scans extractedPages or live pdfDoc.getPage().getTextContent())
  const pdfPageTextCacheRef = useRef<Map<number, string>>(new Map());
  const [searchOccurrences, setSearchOccurrences] = useState<
    Array<{ pageNumber: number; occurrenceOnPage: number }>
  >([]);
  const [isSearchingPdf, setIsSearchingPdf] = useState(false);
  const [pageSearchScrollNonce, setPageSearchScrollNonce] = useState(0);
  const lastSearchJumpSigRef = useRef<string>('');

  // Reset per-document annotations when switching PDFs (bookmarks stay persisted per docStorageKey)
  useEffect(() => {
    studioRef.current.clearPageContent();
    setSelectedIds([]);
    setFocusedHighlightId(null);
    setInkStrokes([]);
    setTextMarkups([]);
    setStickyNotes([]);
    setStampItems([]);
    setSignaturePlacements([]);
    setRedactionBoxes([]);
    setMeasurements([]);
    setFormFillerActive(false);
    setDetectedFormFields([]);
    setActiveFormFieldId(null);
    setOcrResultText(null);
    setLiveReflowTexts(null);
    pageSurfaceRegistryRef.current.clear();
    setStudioTick((t) => t + 1);
  }, [docStorageKey]);

  // Remember Last Reading Position (Auto-save on page change & auto-restore on document open)
  useEffect(() => {
    if (numPages > 0 && currentPage >= 1 && currentPage <= numPages) {
      saveLastReadingPage(docStorageKey, currentPage);
    }
  }, [docStorageKey, currentPage, numPages]);

  useEffect(() => {
    if (!pdfDoc || numPages <= 1) return;
    if (restoredPosDocKeyRef.current === docStorageKey) return;
    restoredPosDocKeyRef.current = docStorageKey;
    const savedPage = loadLastReadingPage(docStorageKey);
    if (savedPage && savedPage > 1 && savedPage <= numPages && currentPage === 1) {
      onPageChangeRef.current(savedPage);
      onNotify?.(`Resumed at Page ${savedPage} of ${numPages}.`, 'info');
    }
  }, [pdfDoc, numPages, docStorageKey, currentPage, onNotify]);

  // Persist user's adjusted form shape sizes across sessions until they tap Restore Default
  useEffect(() => {
    saveFormShapeSizePrefs(formShapeSizes);
  }, [formShapeSizes]);

  const studyBookmarks: StudyBookmark[] = useMemo(() => {
    void studioTick;
    return studioRef.current.getStudyBookmarks(docStorageKey);
  }, [docStorageKey, studioTick]);

  const resumeBookmark: StudyBookmark | null = useMemo(() => {
    void studioTick;
    return studioRef.current.resumeWhereLeftOff(docStorageKey);
  }, [docStorageKey, studioTick]);

  const allHighlights: PdfHighlightAnnotation[] = useMemo(() => {
    void studioTick;
    return studioRef.current.getAllHighlights();
  }, [studioTick]);

  const filteredPdfHighlights: PdfHighlightAnnotation[] = useMemo(() => {
    const q = pdfHighlightSearchQuery.trim().toLowerCase();
    if (!q) return allHighlights;
    return allHighlights.filter(
      (hl) =>
        (hl.label || '').toLowerCase().includes(q) ||
        `page ${hl.pageNumber}`.includes(q) ||
        `p.${hl.pageNumber}`.includes(q)
    );
  }, [allHighlights, pdfHighlightSearchQuery]);

  const focusedHighlightIdx = useMemo(() => {
    if (!focusedHighlightId || filteredPdfHighlights.length === 0) return 0;
    const idx = filteredPdfHighlights.findIndex((h) => h.id === focusedHighlightId);
    return idx >= 0 ? idx : 0;
  }, [focusedHighlightId, filteredPdfHighlights]);

  const filledFormFieldCount = useMemo(
    () =>
      detectedFormFields.filter(
        (f) => f.value.trim().length > 0 || f.checked || Boolean(f.signatureDataUrl)
      ).length,
    [detectedFormFields]
  );

  const totalAnnotationCount = useMemo(() => {
    void studioTick;
    let count = 0;
    for (const list of studioRef.current.annotationsByPage.values()) count += list.length;
    for (const list of studioRef.current.textBlocksByPage.values()) count += list.length;
    count +=
      inkStrokes.length +
      textMarkups.length +
      stickyNotes.length +
      stampItems.length +
      signaturePlacements.length +
      redactionBoxes.length +
      measurements.length +
      filledFormFieldCount;
    return count;
  }, [
    studioTick,
    inkStrokes.length,
    textMarkups.length,
    stickyNotes.length,
    stampItems.length,
    signaturePlacements.length,
    redactionBoxes.length,
    measurements.length,
    filledFormFieldCount,
  ]);

  const selectedShapeObjects = useMemo(() => {
    void studioTick;
    const pageList = studioRef.current.getPageAnnotations(selectedPage);
    return pageList.filter(
      (a): a is PdfShapeAnnotation => a.kind === 'shape' && selectedIds.includes(a.id)
    );
  }, [selectedPage, selectedIds, studioTick]);

  const readingFilter = READING_THEME_STYLES[readingStyle].pageFilter;
  const progressPct = numPages > 0 ? Math.min(100, Math.round((Math.max(1, currentPage) / numPages) * 100)) : 0;

  // Maintain a fresh typed application/pdf ObjectURL for Native PDF View
  useEffect(() => {
    if (!fileBlob || fileBlob.size === 0) {
      setSafeNativeBlobUrl('');
      return;
    }
    const pdfTypedBlob =
      fileBlob.type === 'application/pdf'
        ? fileBlob
        : new Blob([fileBlob], { type: 'application/pdf' });
    const objUrl = URL.createObjectURL(pdfTypedBlob);
    setSafeNativeBlobUrl(objUrl);
    return () => {
      URL.revokeObjectURL(objUrl);
    };
  }, [fileBlob]);

  const useDesktopNativeIframe = viewMode === 'native' && !isMobilePdfDevice() && !!safeNativeBlobUrl;

  const visiblePagesRef = useRef<Set<number>>(visiblePages);
  visiblePagesRef.current = visiblePages;
  const reconcileViewportPagesRef = useRef<((forceRepaint?: boolean) => void) | null>(null);
  const renderedPagesSinceCleanupRef = useRef<number>(0);

  // Shared 2-observer setup + live/settle viewport reconciler with strict mobile canvas capping
  useEffect(() => {
    if (useDesktopNativeIframe || !pdfDoc || numPages === 0) return;

    const scrollRoot = findScrollParent(rootContainerRef.current);
    const intersectingSet = new Set<number>();
    const isMobile = isMobilePdfDevice();

    const getRootBounds = () => {
      if (scrollRoot) {
        const r = scrollRoot.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      }
      return { top: 0, bottom: window.innerHeight || 900 };
    };

    const pickClosestPageToViewportCenter = (candidates?: Iterable<number>): number => {
      const bounds = getRootBounds();
      const viewCenter = (bounds.top + bounds.bottom) / 2;
      let closestPage = 0;
      let closestDist = Infinity;

      const iterate = candidates
        ? Array.from(candidates)
            .map((p) => [p, pageRefs.current.get(p)] as const)
            .filter((pair): pair is readonly [number, HTMLDivElement] => Boolean(pair[1]))
        : Array.from(pageRefs.current.entries());

      for (const [pNum, el] of iterate) {
        const rect = el.getBoundingClientRect();
        if (rect.height <= 0) continue;
        const center = (rect.top + rect.bottom) / 2;
        const dist = Math.abs(center - viewCenter);
        if (dist < closestDist) {
          closestDist = dist;
          closestPage = pNum;
        }
      }
      return closestPage;
    };

    const applyCappedWindowForCenter = (centerPage: number) => {
      if (centerPage <= 0) return;
      const next = buildCappedPageWindow(centerPage, numPages, isMobile);
      setVisiblePages((prev) => {
        if (next.size === prev.size) {
          let same = true;
          for (const p of next) {
            if (!prev.has(p)) {
              same = false;
              break;
            }
          }
          if (same) return prev;
        }
        return next;
      });
    };

    const windowObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const pageNum = Number((entry.target as HTMLElement).dataset.pageNumber);
          if (!pageNum) continue;
          if (entry.isIntersecting) {
            intersectingSet.add(pageNum);
          } else {
            intersectingSet.delete(pageNum);
          }
        }

        // Strict Page 1 fast-lane only before initial paint completes
        if (!page1ReadyRef.current) return;
        if (intersectingSet.size === 0) return;

        // ALWAYS pick the single page closest to the viewport center and apply a strictly capped window
        // (max 4 canvases on mobile, 6 on desktop) so 91 canvases can NEVER mount simultaneously!
        const centerPage = pickClosestPageToViewportCenter(intersectingSet);
        if (centerPage > 0) {
          applyCappedWindowForCenter(centerPage);
        }
      },
      { root: scrollRoot, rootMargin: isMobile ? '220px 0px' : '500px 0px' }
    );

    const activeObserver = new IntersectionObserver(
      (entries) => {
        let bestPage = 0;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.35 && entry.intersectionRatio > bestRatio) {
            const pageNum = Number((entry.target as HTMLElement).dataset.pageNumber);
            if (pageNum) {
              bestPage = pageNum;
              bestRatio = entry.intersectionRatio;
            }
          }
        }
        if (bestPage > 0 && lastReportedPageRef.current !== bestPage) {
          lastReportedPageRef.current = bestPage;
          if (pageChangeTimerRef.current !== null) {
            window.clearTimeout(pageChangeTimerRef.current);
          }
          pageChangeTimerRef.current = window.setTimeout(() => {
            onPageChangeRef.current(bestPage);
          }, 150);
        }
      },
      { root: scrollRoot, threshold: [0.35, 0.65] }
    );

    // Viewport reconciler:
    // Guarantees that after ANY scroll (upward, downward, fast fling, search jump, or clearing search),
    // the pages currently in the real browser viewport are mounted (strictly capped) and painted cleanly.
    const reconcileViewportPages = (forceRepaint = false) => {
      isFastScrollingRef.current = false;
      page1ReadyRef.current = true;
      const closestPage = pickClosestPageToViewportCenter();
      if (closestPage <= 0) return;

      applyCappedWindowForCenter(closestPage);

      if (lastReportedPageRef.current !== closestPage) {
        lastReportedPageRef.current = closestPage;
        onPageChangeRef.current(closestPage);
      }

      // Verify no visible canvas was silently evicted/zeroed by mobile GPU; if any is blank, bump renderEpoch
      let needsRepaint = forceRepaint;
      if (!needsRepaint) {
        const bounds = getRootBounds();
        for (const [pNum, slotEl] of pageRefs.current.entries()) {
          const rect = slotEl.getBoundingClientRect();
          if (rect.height <= 0) continue;
          if (rect.bottom >= bounds.top - 100 && rect.top <= bounds.bottom + 100) {
            const c = slotEl.querySelector('canvas');
            if (c && (c.width === 0 || c.height === 0)) {
              needsRepaint = true;
              break;
            }
          }
        }
      }
      if (needsRepaint) {
        setRenderEpoch((e) => e + 1);
      }
    };

    reconcileViewportPagesRef.current = reconcileViewportPages;

    let lastScrollY = scrollRoot ? scrollRoot.scrollTop : window.scrollY || 0;
    let lastScrollTs = performance.now();
    let liveThrottleTimer: number | null = null;

    const handleScrollActivity = () => {
      const now = performance.now();
      const curY = scrollRoot ? scrollRoot.scrollTop : window.scrollY || 0;
      const dt = Math.max(16, now - lastScrollTs);
      const speedPxPerSec = (Math.abs(curY - lastScrollY) / dt) * 1000;
      lastScrollY = curY;
      lastScrollTs = now;

      // Only defer canvas allocation during genuinely rapid fling scrolling (> 2200 px/sec)
      isFastScrollingRef.current = speedPxPerSec > 2200;

      // Live throttled reconcile during scroll so pages appear promptly even during steady scrolling
      if (liveThrottleTimer === null) {
        liveThrottleTimer = window.setTimeout(() => {
          liveThrottleTimer = null;
          if (!isFastScrollingRef.current) {
            const closestPage = pickClosestPageToViewportCenter();
            if (closestPage > 0) {
              page1ReadyRef.current = true;
              applyCappedWindowForCenter(closestPage);
            }
          }
        }, 160);
      }

      if (scrollSettleTimerRef.current !== null) {
        window.clearTimeout(scrollSettleTimerRef.current);
      }
      scrollSettleTimerRef.current = window.setTimeout(() => {
        scrollSettleTimerRef.current = null;
        reconcileViewportPages(false);
      }, 120);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        reconcileViewportPages(true);
      }
    };

    // Always listen on BOTH window AND scrollRoot (if any) so scroll events are NEVER missed!
    window.addEventListener('scroll', handleScrollActivity, { passive: true });
    if (scrollRoot) {
      scrollRoot.addEventListener('scroll', handleScrollActivity, { passive: true });
    }
    window.addEventListener('resize', handleScrollActivity, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);

    windowObserverRef.current = windowObserver;
    activeObserverRef.current = activeObserver;

    for (const el of pageRefs.current.values()) {
      windowObserver.observe(el);
      activeObserver.observe(el);
    }

    return () => {
      reconcileViewportPagesRef.current = null;
      window.removeEventListener('scroll', handleScrollActivity);
      if (scrollRoot) {
        scrollRoot.removeEventListener('scroll', handleScrollActivity);
      }
      window.removeEventListener('resize', handleScrollActivity);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (liveThrottleTimer !== null) {
        window.clearTimeout(liveThrottleTimer);
      }
      if (scrollSettleTimerRef.current !== null) {
        window.clearTimeout(scrollSettleTimerRef.current);
        scrollSettleTimerRef.current = null;
      }
      if (pageChangeTimerRef.current !== null) {
        window.clearTimeout(pageChangeTimerRef.current);
        pageChangeTimerRef.current = null;
      }
      windowObserver.disconnect();
      activeObserver.disconnect();
      windowObserverRef.current = null;
      activeObserverRef.current = null;
    };
  }, [useDesktopNativeIframe, pdfDoc, numPages]);

  const registerPageElement = React.useCallback((pageNumber: number, el: HTMLDivElement | null) => {
    const existing = pageRefs.current.get(pageNumber);
    if (existing === el) return;
    if (existing) {
      windowObserverRef.current?.unobserve(existing);
      activeObserverRef.current?.unobserve(existing);
    }
    if (el) {
      pageRefs.current.set(pageNumber, el);
      windowObserverRef.current?.observe(el);
      activeObserverRef.current?.observe(el);
    } else {
      pageRefs.current.delete(pageNumber);
    }
  }, []);

  const pageSlotRefCallbacksRef = useRef<Map<number, (el: HTMLDivElement | null) => void>>(new Map());
  const getPageSlotRef = React.useCallback(
    (pageNumber: number) => {
      let cb = pageSlotRefCallbacksRef.current.get(pageNumber);
      if (!cb) {
        cb = (el: HTMLDivElement | null) => registerPageElement(pageNumber, el);
        pageSlotRefCallbacksRef.current.set(pageNumber, cb);
      }
      return cb;
    },
    [registerPageElement]
  );

  const handlePageRendered = React.useCallback(
    (renderedPageNumber: number) => {
      // Periodically run a safe PDF.js cleanup barrier after scrolling across many pages to keep mobile RAM tiny
      renderedPagesSinceCleanupRef.current += 1;
      const cleanupThreshold = isMobilePdfDevice() ? 10 : 24;
      if (renderedPagesSinceCleanupRef.current >= cleanupThreshold && pdfDocRef.current) {
        renderedPagesSinceCleanupRef.current = 0;
        const activeDoc = pdfDocRef.current;
        renderQueueRef.current?.scheduleExclusiveCleanup(async () => {
          try {
            await activeDoc.cleanup(false);
          } catch {
            // ignore
          }
        });
      }

      // Once Page 1 paints instantaneously, unlock remaining lightweight page placeholders & capped initial window
      if (renderedPageNumber === 1) {
        page1ReadyRef.current = true;
        if (numPages > 1) {
          const initialPrefetchEnd = isMobilePdfDevice() ? Math.min(2, numPages) : Math.min(3, numPages);
          setMountedPageCount(numPages);
          setVisiblePages((prev) => {
            if (prev.has(2)) return prev;
            const next = new Set(prev);
            for (let p = 2; p <= initialPrefetchEnd; p++) {
              next.add(p);
            }
            return next;
          });
        }
      }
    },
    [numPages]
  );

  // Load PDF document (instant warm-cache hit + pre-warmed shared worker + 64KB chunked streaming)
  useEffect(() => {
    let cancelled = false;

    renderQueueRef.current?.clear();
    renderedPagesSinceCleanupRef.current = 0;
    const startsWithJumpOrSearch = (currentPage && currentPage > 1) || Boolean(searchQuery.trim());
    page1ReadyRef.current = startsWithJumpOrSearch;

    const initLoadedPdf = (pdf: PDFDocumentProxy, cacheKey: string) => {
      const safeStartPage = Math.max(1, Math.min(pdf.numPages, currentPage || 1));
      setError(null);
      setPdfDoc(pdf);
      setNumPages(pdf.numPages);
      setMountedPageCount(startsWithJumpOrSearch ? pdf.numPages : Math.min(pdf.numPages, 3));
      const cachedRatio = pdfAspectRatioCache.get(cacheKey);
      if (cachedRatio) setDefaultAspectRatio(cachedRatio);
      setLoading(false);
      onPageCountLoadedRef.current?.(pdf.numPages);
      if (startsWithJumpOrSearch) {
        setVisiblePages(buildCappedPageWindow(safeStartPage, pdf.numPages, isMobilePdfDevice()));
        window.setTimeout(() => {
          const el = pageRefs.current.get(safeStartPage);
          if (el) {
            el.scrollIntoView({ behavior: 'auto', block: 'start' });
          }
          reconcileViewportPagesRef.current?.(false);
        }, 90);
      } else {
        // Give Page 1 100% exclusive priority first so it snaps open immediately
        setVisiblePages(new Set([1]));
      }
    };

    const cacheKey = getPdfCacheKey(fileBlob, fileName);
    const cachedDoc = getCachedPdfDocument(fileBlob, fileName);
    if (cachedDoc) {
      initLoadedPdf(cachedDoc, cacheKey);
      return;
    }

    setLoading(true);
    setError(null);
    setPdfPasswordError('');
    setPdfDoc(null);
    setNumPages(0);
    setMountedPageCount(0);

    loadAndCachePdfDocument(fileBlob, fileName, blobUrl, submittedPdfPassword)
      .then((pdf) => {
        if (cancelled) return;
        setPdfPasswordRequired(false);
        setPdfPasswordError('');
        initLoadedPdf(pdf, cacheKey);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err && typeof err === 'object' && ((err as any).name === 'PasswordException' || (err as any).code === 1 || (err as any).code === 2)) {
          setPdfPasswordRequired(true);
          setPdfPasswordError(
            (err as any).code === 2 || submittedPdfPassword
              ? 'Incorrect PDF password. Please try again.'
              : ''
          );
          setError(null);
          setLoading(false);
          return;
        }
        console.error('PDF load error:', err);
        setError('Could not load this PDF with the canvas engine. Try Native PDF View below.');
        setLoading(false);
      });

    return () => {
      cancelled = true;
      renderQueueRef.current?.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileBlob, blobUrl, fileName, submittedPdfPassword]);

  // Scroll to currentPage on external jump (expanding mounted pages + capped visible window first!)
  useEffect(() => {
    if (viewMode !== 'scroll') return;
    if (lastReportedPageRef.current === currentPage) return;
    const prevPage = lastReportedPageRef.current || 1;
    lastReportedPageRef.current = currentPage;
    const safePage = Math.max(1, Math.min(numPages || currentPage, currentPage));
    if (numPages > 0 && safePage > mountedPageCount) {
      page1ReadyRef.current = true;
      setMountedPageCount(numPages);
    }
    setVisiblePages(buildCappedPageWindow(safePage, numPages || safePage, isMobilePdfDevice()));
    const useInstantJump = isMobilePdfDevice() || Math.abs(safePage - prevPage) > 3;
    const scrollToTarget = () => {
      const el = pageRefs.current.get(safePage);
      if (el) {
        el.scrollIntoView({ behavior: useInstantJump ? 'auto' : 'smooth', block: 'start' });
      }
      window.setTimeout(() => reconcileViewportPagesRef.current?.(false), 180);
    };
    const existingEl = pageRefs.current.get(safePage);
    if (existingEl) {
      scrollToTarget();
    } else {
      window.setTimeout(scrollToTarget, 90);
    }
  }, [currentPage, viewMode, numPages, mountedPageCount]);

  // Ensure the true TTS spoken target page is mounted and automatically turned to when Auto Page Turn (or Auto-Scroll) is enabled
  useEffect(() => {
    if (!ttsFollowAlong?.active || !numPages) return;
    const targetPage = Math.max(1, Math.min(numPages, ttsFollowAlong.targetPageNumber || 1));
    const shouldAutoTurn =
      typeof ttsFollowAlong.autoPageTurn === 'boolean'
        ? ttsFollowAlong.autoPageTurn
        : Boolean(ttsFollowAlong.autoScroll);
    if (!shouldAutoTurn) return;

    if (targetPage > mountedPageCount) {
      page1ReadyRef.current = true;
      setMountedPageCount(numPages);
    }
    if (!visiblePages.has(targetPage)) {
      setVisiblePages((prev) => {
        const next = new Set(prev);
        next.add(targetPage);
        if (targetPage + 1 <= numPages) next.add(targetPage + 1);
        return next;
      });
    }
    if (viewMode === 'single' && currentPage !== targetPage) {
      onPageChangeRef.current(targetPage);
    } else if (viewMode === 'scroll') {
      if (currentPage !== targetPage) {
        onPageChangeRef.current(targetPage);
      }
      const el = pageRefs.current.get(targetPage);
      if (el) {
        const rect = el.getBoundingClientRect();
        const vh = window.innerHeight || 800;
        if (rect.bottom < 40 || rect.top > vh - 40) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    }
  }, [
    ttsFollowAlong?.active,
    ttsFollowAlong?.autoScroll,
    ttsFollowAlong?.autoPageTurn,
    ttsFollowAlong?.targetPageNumber,
    numPages,
    mountedPageCount,
    viewMode,
  ]);

  // Clear cached page text whenever a different PDF loads
  useEffect(() => {
    pdfPageTextCacheRef.current.clear();
    lastSearchJumpSigRef.current = '';
  }, [pdfDoc]);

  // Whenever the user clears the search box or dismisses search highlights, reconcile the viewport immediately
  // so every visible page is guaranteed to be rendered and never left blank
  useEffect(() => {
    if (!searchQuery.trim() || !searchHighlightVisible) {
      const t1 = window.setTimeout(() => reconcileViewportPagesRef.current?.(false), 40);
      const t2 = window.setTimeout(() => reconcileViewportPagesRef.current?.(false), 220);
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    }
  }, [searchQuery, searchHighlightVisible]);

  // Index EVERY matching word/phrase occurrence across all pages of the active PDF
  // Uses debounce, cooperative yielding, and immediate page.cleanup() on non-visible pages so scanning 100+ pages never leaks RAM
  useEffect(() => {
    const rawQ = (searchQuery || '').trim();
    const q = rawQ.toLowerCase().replace(/\s+/g, ' ');
    if (!q || !pdfDoc) {
      setSearchOccurrences([]);
      setIsSearchingPdf(false);
      onSearchStatsChangeRef.current?.({
        totalMatches: 0,
        activeMatchIndex: 0,
        activePage: null,
        searching: false,
      });
      return;
    }

    let cancelled = false;
    setIsSearchingPdf(true);
    onSearchStatsChangeRef.current?.({
      totalMatches: 0,
      activeMatchIndex: 0,
      activePage: null,
      searching: true,
    });

    const debounceTimer = window.setTimeout(() => {
      if (cancelled) return;
      void (async () => {
        const totalPagesCount = pdfDoc.numPages;
        const found: Array<{ pageNumber: number; occurrenceOnPage: number }> = [];
        const MAX_MATCHES = 500;

        for (let p = 1; p <= totalPagesCount; p++) {
          if (cancelled || found.length >= MAX_MATCHES) break;
          let normalizedPageText = pdfPageTextCacheRef.current.get(p);
          if (normalizedPageText === undefined) {
            const preExtracted = extractedPages?.[p - 1];
            if (preExtracted && preExtracted.trim().length > 0) {
              normalizedPageText = preExtracted.toLowerCase().replace(/\s+/g, ' ');
            } else {
              try {
                const page = await pdfDoc.getPage(p);
                if (cancelled) {
                  if (!visiblePagesRef.current.has(p)) {
                    try {
                      page.cleanup();
                    } catch {}
                  }
                  return;
                }
                const tc = await page.getTextContent();
                // Immediately release offscreen page proxy resources so scanning 90+ pages uses zero extra GPU/RAM!
                if (!visiblePagesRef.current.has(p)) {
                  try {
                    page.cleanup();
                  } catch {}
                }
                if (cancelled) return;
                const parts: string[] = [];
                for (const item of tc.items) {
                  if ('str' in item && typeof item.str === 'string' && item.str.trim()) {
                    parts.push(item.str);
                  }
                }
                normalizedPageText = parts.join(' ').toLowerCase().replace(/\s+/g, ' ');
              } catch {
                normalizedPageText = '';
              }
            }
            pdfPageTextCacheRef.current.set(p, normalizedPageText);
            // Cooperatively yield every 4 pages so mobile scrolling & touch stay responsive
            if (p % 4 === 0) {
              await new Promise((resolve) => window.setTimeout(resolve, 0));
              if (cancelled) return;
            }
          }

          if (!normalizedPageText) continue;
          let cursor = 0;
          let occOnPage = 0;
          while (cursor < normalizedPageText.length && found.length < MAX_MATCHES) {
            const pos = normalizedPageText.indexOf(q, cursor);
            if (pos === -1) break;
            found.push({ pageNumber: p, occurrenceOnPage: occOnPage });
            occOnPage++;
            cursor = pos + Math.max(1, q.length);
          }
        }

        if (cancelled) return;
        setSearchOccurrences(found);
        setIsSearchingPdf(false);
      })();
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(debounceTimer);
    };
  }, [pdfDoc, searchQuery, extractedPages]);

  const activeSearchOccurrence = useMemo(() => {
    if (searchOccurrences.length === 0) return null;
    const safeIdx =
      ((searchMatchIndex % searchOccurrences.length) + searchOccurrences.length) %
      searchOccurrences.length;
    return {
      safeIdx,
      ...searchOccurrences[safeIdx],
    };
  }, [searchOccurrences, searchMatchIndex]);

  // Report live match stats to App toolbar and jump directly to the exact matched page & word
  useEffect(() => {
    if (isSearchingPdf) return;
    const total = searchOccurrences.length;
    onSearchStatsChangeRef.current?.({
      totalMatches: total,
      activeMatchIndex: activeSearchOccurrence ? activeSearchOccurrence.safeIdx : 0,
      activePage: activeSearchOccurrence ? activeSearchOccurrence.pageNumber : null,
      searching: false,
    });

    if (!searchHighlightVisible || !activeSearchOccurrence || !searchQuery.trim()) return;
    const jumpSig = `${searchQuery.trim().toLowerCase()}::${activeSearchOccurrence.safeIdx}::${searchJumpNonce}`;
    if (lastSearchJumpSigRef.current === jumpSig) return;
    lastSearchJumpSigRef.current = jumpSig;

    const prevPage = lastReportedPageRef.current || 1;
    const targetPage = activeSearchOccurrence.pageNumber;
    const mobile = isMobilePdfDevice();
    page1ReadyRef.current = true;
    if (numPages > 0) {
      setMountedPageCount(numPages);
    }
    setVisiblePages(buildCappedPageWindow(targetPage, numPages || targetPage, mobile));
    if (viewMode !== 'scroll') {
      setViewMode('scroll');
    }
    lastReportedPageRef.current = targetPage;
    onPageChangeRef.current(targetPage);
    setPageSearchScrollNonce((n) => n + 1);

    // Jump straight to targetPage (instant on mobile / long jumps so browser doesn't thrash through 30+ intermediate pages)
    const useInstant = mobile || Math.abs(targetPage - prevPage) > 3;
    window.setTimeout(() => {
      const el = pageRefs.current.get(targetPage);
      if (el) {
        const rect = el.getBoundingClientRect();
        const vh = window.innerHeight || 800;
        if (rect.bottom < 0 || rect.top > vh) {
          el.scrollIntoView({ behavior: useInstant ? 'auto' : 'smooth', block: 'start' });
        }
      }
      window.setTimeout(() => reconcileViewportPagesRef.current?.(false), 180);
    }, 60);
  }, [
    isSearchingPdf,
    searchOccurrences.length,
    activeSearchOccurrence,
    searchHighlightVisible,
    searchQuery,
    searchJumpNonce,
    numPages,
    viewMode,
  ]);

  // --- V8 Study Bookmark Handlers ---
  const handleSelectReadingStyle = (style: ReadingPageStyle) => {
    studioRef.current.setReadingStyle(style);
    setReadingStyle(style);
  };

  const handleSaveStudyBookmark = () => {
    const scrollParent = findScrollParent(rootContainerRef.current);
    const scrollY = scrollParent ? scrollParent.scrollTop : window.scrollY || 0;
    const targetPage = Math.max(1, currentPage || 1);
    studioRef.current.saveStudyBookmark(docStorageKey, {
      pageNumber: targetPage,
      scrollOffsetY: scrollY,
      label: `Page ${targetPage}`,
      studyNote: bookmarkNote.trim(),
      isResumePoint: true,
    });
    setBookmarkNote('');
    setStudioTick((t) => t + 1);
    onNotify?.(`Saved study spot on Page ${targetPage}.`, 'success');
  };

  const jumpToPageAndOffset = (pageNumber: number, scrollOffsetY = 0) => {
    const safePage = Math.max(1, Math.min(numPages || pageNumber, pageNumber));
    const prevPage = lastReportedPageRef.current || 1;
    const mobile = isMobilePdfDevice();
    page1ReadyRef.current = true;
    if (numPages > 0) {
      setMountedPageCount(numPages);
    }
    setVisiblePages(buildCappedPageWindow(safePage, numPages || safePage, mobile));
    if (viewMode !== 'scroll') {
      setViewMode('scroll');
    }
    lastReportedPageRef.current = safePage;
    onPageChangeRef.current(safePage);
    const useInstant = mobile || Math.abs(safePage - prevPage) > 3;
    window.setTimeout(() => {
      const el = pageRefs.current.get(safePage);
      if (el) {
        el.scrollIntoView({ behavior: useInstant ? 'auto' : 'smooth', block: 'start' });
      } else if (scrollOffsetY > 0) {
        const scrollParent = findScrollParent(rootContainerRef.current);
        if (scrollParent) {
          scrollParent.scrollTo({ top: scrollOffsetY, behavior: useInstant ? 'auto' : 'smooth' });
        } else {
          window.scrollTo({ top: scrollOffsetY, behavior: useInstant ? 'auto' : 'smooth' });
        }
      }
      window.setTimeout(() => reconcileViewportPagesRef.current?.(false), 180);
    }, 100);
  };

  const handleResumeStudyBookmark = (bm?: StudyBookmark | null) => {
    const target = bm || resumeBookmark;
    if (!target) return;
    jumpToPageAndOffset(target.pageNumber, target.scrollOffsetY);
    onNotify?.(`Resumed at ${target.label}.`, 'info');
  };

  const handleRemoveBookmark = (bmId: string) => {
    studioRef.current.removeStudyBookmark(docStorageKey, bmId);
    setStudioTick((t) => t + 1);
  };

  const handleJumpToHighlight = (highlightId: string) => {
    const found = studioRef.current.jumpToHighlight(highlightId);
    if (!found) return;
    setFocusedHighlightId(highlightId);
    jumpToPageAndOffset(found.pageNumber);
  };

  const handleStepPdfHighlight = (delta: number) => {
    const list = filteredPdfHighlights.length > 0 ? filteredPdfHighlights : allHighlights;
    if (list.length === 0) return;
    const curIdx = list.findIndex((h) => h.id === focusedHighlightId);
    const baseIdx = curIdx >= 0 ? curIdx : delta >= 0 ? -1 : 0;
    const nextIdx = ((baseIdx + delta) % list.length + list.length) % list.length;
    const target = list[nextIdx];
    if (target) {
      handleJumpToHighlight(target.id);
    }
  };

  // --- V8 PDF Studio Tool Handlers ---
  const activateStudioTool = (tool: StudioToolMode) => {
    setActiveTool(tool);
    setShowStudioTools(true);
    if (viewMode !== 'scroll') {
      setViewMode('scroll');
      onNotify?.('Switched to HD Scroll Reader for PDF Studio editing.', 'info');
    }
  };

  const handleToggleEditPdfMode = () => {
    const isCurrentlyEditingPdf = showStudioTools && activeTool === 'type';
    if (isCurrentlyEditingPdf) {
      setActiveTool('select');
      setShowStudioTools(false);
      onNotify?.('Edit PDF turned OFF.', 'info');
    } else {
      setActiveTool('type');
      setShowStudioTools(true);
      if (viewMode !== 'scroll') {
        setViewMode('scroll');
      }
      onNotify?.('Edit PDF turned ON — click any text to edit/erase or click anywhere to type.', 'info');
    }
  };

  const handleToggleStudioBar = () => {
    const next = !showStudioTools;
    setShowStudioTools(next);
    if (next && viewMode !== 'scroll') {
      setViewMode('scroll');
    }
  };

  const handleSelectAnnotation = React.useCallback((pageNumber: number, id: string, multi: boolean) => {
    setSelectedPage(pageNumber);
    setSelectedIds((prev) => {
      if (multi) {
        return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      }
      return [id];
    });
  }, []);

  const handleClearSelection = React.useCallback(() => {
    setSelectedIds([]);
  }, []);

  const handleCreateDragAnnotation = React.useCallback(
    (
      pageNumber: number,
      tool: 'highlight' | 'rectangle' | 'square' | 'circle',
      rect: { x: number; y: number; width: number; height: number },
      wasSingleTap = false,
      capturedText?: string
    ) => {
      let createdId = '';
      if (tool === 'highlight') {
        const autoText = (capturedText || '').trim();
        const customLabel = highlightLabel.trim();
        const resolvedLabel =
          customLabel && autoText
            ? `${customLabel}: "${autoText}"`
            : customLabel || (autoText ? `"${autoText}"` : `Highlight p.${pageNumber}`);
        const hl = studioRef.current.addHighlight(pageNumber, {
          ...rect,
          color: highlightColor,
          opacity: 0.45,
          label: resolvedLabel,
        });
        createdId = hl.id;
      } else {
        let finalRect = rect;
        if (wasSingleTap) {
          if (tool === 'square') {
            const s = formShapeSizes.squareSize;
            finalRect = { x: Math.max(0, rect.x - s / 2), y: Math.max(0, rect.y - s / 2), width: s, height: s };
          } else if (tool === 'circle') {
            const w = formShapeSizes.circleWidth;
            const h = formShapeSizes.circleHeight;
            finalRect = { x: Math.max(0, rect.x - w / 2), y: Math.max(0, rect.y - h / 2), width: w, height: h };
          } else {
            const w = formShapeSizes.rectWidth;
            const h = formShapeSizes.rectHeight;
            finalRect = { x: Math.max(0, rect.x - w / 2), y: Math.max(0, rect.y - h / 2), width: w, height: h };
          }
        } else {
          // User dragged a custom size -> remember this size for subsequent form shapes!
          if (tool === 'square') {
            const s = clampFormShapeDimension(Math.max(rect.width, rect.height), FORM_SHAPE_MAX_HEIGHT_PT);
            setFormShapeSizes((prev) => ({ ...prev, squareSize: s }));
          } else if (tool === 'circle') {
            const w = clampFormShapeDimension(rect.width, FORM_SHAPE_MAX_WIDTH_PT);
            const h = clampFormShapeDimension(rect.height, FORM_SHAPE_MAX_HEIGHT_PT);
            setFormShapeSizes((prev) => ({ ...prev, circleWidth: w, circleHeight: h }));
          } else {
            const w = clampFormShapeDimension(rect.width, FORM_SHAPE_MAX_WIDTH_PT);
            const h = clampFormShapeDimension(rect.height, FORM_SHAPE_MAX_HEIGHT_PT);
            setFormShapeSizes((prev) => ({ ...prev, rectWidth: w, rectHeight: h }));
          }
        }

        const shape = studioRef.current.addShape(pageNumber, {
          type: tool,
          ...finalRect,
          lockAspectRatio: tool === 'square',
          fillColor: shapeTransparentFill ? 'transparent' : shapeFillColor,
          fillOpacity: shapeTransparentFill ? 0 : shapeFillOpacity,
          strokeColor: shapeStrokeColor,
          strokeWidth: 2,
          transparentFill: shapeTransparentFill,
        });
        createdId = shape.id;
      }
      setSelectedPage(pageNumber);
      setSelectedIds(createdId ? [createdId] : []);
      setStudioTick((t) => t + 1);
    },
    [formShapeSizes, highlightColor, highlightLabel, shapeFillColor, shapeFillOpacity, shapeStrokeColor, shapeTransparentFill]
  );

  const handleQuickPlaceShape = React.useCallback(
    (pageNumber: number, tool: 'quick-box' | 'quick-circle', x: number, y: number) => {
      const isBox = tool === 'quick-box';
      const w = isBox ? formShapeSizes.squareSize : formShapeSizes.circleWidth;
      const h = isBox ? formShapeSizes.squareSize : formShapeSizes.circleHeight;
      studioRef.current.setQuickShapeSize(w, w, h);
      const created = studioRef.current.quickPlaceFormShape(pageNumber, x, y, {
        type: isBox ? 'box' : 'circle',
        size: w,
        width: w,
        height: h,
        strokeColor: shapeStrokeColor,
        strokeWidth: 2,
        fillColor: shapeTransparentFill ? 'transparent' : shapeFillColor,
        fillOpacity: shapeTransparentFill ? 0 : shapeFillOpacity,
      });
      setSelectedPage(pageNumber);
      setSelectedIds([created.id]);
      setStudioTick((t) => t + 1);
    },
    [formShapeSizes, shapeFillColor, shapeFillOpacity, shapeStrokeColor, shapeTransparentFill]
  );

  const handleRecolorSelectedShapes = React.useCallback(
    (patch: { strokeColor?: string; fillColor?: string; fillOpacity?: number }) => {
      if (selectedIds.length === 0) return;
      if (studioRef.current.updateShapeColors(selectedPage, selectedIds, patch)) {
        setStudioTick((t) => t + 1);
      }
    },
    [selectedIds, selectedPage]
  );

  const handleUpsertInlineTextBlock = React.useCallback(
    (
      pageNumber: number,
      payload: {
        id?: string;
        sourceLineId?: string;
        text: string;
        x: number;
        y: number;
        width: number;
        height: number;
        fontSize: number;
        fontFamily?: string;
        color?: string;
        maskBackground: boolean;
        maskWidth?: number;
        maskHeight?: number;
      }
    ) => {
      studioRef.current.configureTypingLayout({
        autoLineSpacingEnabled: autoDoubleSpace,
        lineSpacingMultiplier: lineSpacing,
        textAlign,
        snapToMarginGrid: false,
      });
      const block = studioRef.current.upsertInlineTextBlock(pageNumber, {
        ...payload,
        fontFamily: payload.fontFamily || typingFontFamily,
        color: payload.color || typingFontColor,
      });
      setSelectedPage(pageNumber);
      if (block) {
        setSelectedIds([block.id]);
      }
      setStudioTick((t) => t + 1);
    },
    [autoDoubleSpace, lineSpacing, textAlign, typingFontColor, typingFontFamily]
  );

  // --- Pro Annotation & Easy Form Filler Callbacks ---
  const handleRegisterPageSurface = React.useCallback(
    (
      pageNumber: number,
      data: { canvas: HTMLCanvasElement; pdfWidth: number; pdfHeight: number; textLines: ExtractedPdfTextLine[] } | null
    ) => {
      if (data) {
        pageSurfaceRegistryRef.current.set(pageNumber, data);
      } else {
        pageSurfaceRegistryRef.current.delete(pageNumber);
      }
    },
    []
  );

  const handleAddInkStroke = React.useCallback((stroke: PdfInkStroke) => {
    setInkStrokes((prev) => [...prev, stroke]);
  }, []);

  const handleDeleteInkStroke = React.useCallback((id: string) => {
    setInkStrokes((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const handleAddTextMarkup = React.useCallback((markup: PdfTextMarkup) => {
    setTextMarkups((prev) => [...prev, markup]);
  }, []);

  const handleDeleteTextMarkup = React.useCallback((id: string) => {
    setTextMarkups((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const handleAddStickyNote = React.useCallback(
    (pageNumber: number, x: number, y: number) => {
      const note: PdfStickyNote = {
        id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pageNumber,
        x,
        y,
        text: '',
        color: stickyNoteColor,
        isOpen: true,
      };
      setStickyNotes((prev) => [...prev, note]);
    },
    [stickyNoteColor]
  );

  const handleUpdateStickyNote = React.useCallback((id: string, patch: Partial<PdfStickyNote>) => {
    setStickyNotes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  }, []);

  const handleDeleteStickyNote = React.useCallback((id: string) => {
    setStickyNotes((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const handlePlaceStamp = React.useCallback(
    (pageNumber: number, x: number, y: number) => {
      const preset = STAMP_PRESETS[activeStampPresetIdx] || STAMP_PRESETS[0];
      const text = customStampText.trim() ? customStampText.trim().toUpperCase() : preset.text;
      const stamp: PdfStampItem = {
        id: `stamp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pageNumber,
        x: Math.max(8, x - 64),
        y: Math.max(8, y - 18),
        width: 132,
        height: 36,
        text,
        color: preset.color,
        rotationDeg: -8,
        dateText: stampIncludeDate ? new Date().toLocaleDateString() : undefined,
      };
      setStampItems((prev) => [...prev, stamp]);
    },
    [activeStampPresetIdx, customStampText, stampIncludeDate]
  );

  const handleUpdateStamp = React.useCallback((id: string, patch: Partial<PdfStampItem>) => {
    setStampItems((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }, []);

  const handleDeleteStamp = React.useCallback((id: string) => {
    setStampItems((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const handlePlaceSignature = React.useCallback(
    (pageNumber: number, x: number, y: number) => {
      const activeSig =
        armedSignature ||
        (() => {
          const saved = loadSavedSignatures();
          return saved.length > 0 ? { dataUrl: saved[0].dataUrl, label: saved[0].label } : null;
        })();
      if (!activeSig) {
        onOpenSignatureModal?.();
        onNotify?.('Draw or type a signature first, then tap anywhere on the PDF to stamp it.', 'info');
        return;
      }
      const sig: PdfSignaturePlacement = {
        id: `sig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pageNumber,
        x: Math.max(8, x - 75),
        y: Math.max(8, y - 24),
        width: 155,
        height: 48,
        dataUrl: activeSig.dataUrl,
        label: activeSig.label,
      };
      setSignaturePlacements((prev) => [...prev, sig]);
      onNotify?.('Signature stamped! Drag to move or pull bottom-right corner to resize.', 'success');
    },
    [armedSignature, onOpenSignatureModal, onNotify]
  );

  const handleUpdateSignature = React.useCallback((id: string, patch: Partial<PdfSignaturePlacement>) => {
    setSignaturePlacements((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }, []);

  const handleDeleteSignature = React.useCallback((id: string) => {
    setSignaturePlacements((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const handleAddRedaction = React.useCallback((box: PdfRedactionBox) => {
    setRedactionBoxes((prev) => [...prev, box]);
  }, []);

  const handleDeleteRedaction = React.useCallback((id: string) => {
    setRedactionBoxes((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const handleAddMeasurement = React.useCallback((item: PdfMeasurementItem) => {
    setMeasurements((prev) => [...prev, item]);
  }, []);

  const handleDeleteMeasurement = React.useCallback((id: string) => {
    setMeasurements((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const handleUpdateFormField = React.useCallback((id: string, patch: Partial<DetectedFormField>) => {
    setDetectedFormFields((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }, []);

  const handleFocusFormField = React.useCallback((id: string) => {
    setActiveFormFieldId(id);
  }, []);

  const handleStepFormField = React.useCallback(
    (delta: number) => {
      if (detectedFormFields.length === 0) return;
      const curIdx = detectedFormFields.findIndex((f) => f.id === activeFormFieldId);
      const base = curIdx >= 0 ? curIdx : 0;
      const nextIdx = (base + delta + detectedFormFields.length) % detectedFormFields.length;
      const target = detectedFormFields[nextIdx];
      if (target) {
        setActiveFormFieldId(target.id);
        if (target.pageNumber !== currentPage) {
          onPageChangeRef.current(target.pageNumber);
        }
      }
    },
    [detectedFormFields, activeFormFieldId, currentPage]
  );

  const handleStampFormSignatureField = React.useCallback(
    (field: DetectedFormField) => {
      const sig =
        armedSignature ||
        (() => {
          const saved = loadSavedSignatures();
          return saved.length > 0 ? { dataUrl: saved[0].dataUrl, label: saved[0].label } : null;
        })();
      if (!sig) {
        onOpenSignatureModal?.();
        onNotify?.('Create or choose a signature first — it will stamp right onto this signature line.', 'info');
        return;
      }
      setDetectedFormFields((prev) =>
        prev.map((f) => (f.id === field.id ? { ...f, signatureDataUrl: sig.dataUrl } : f))
      );
      onNotify?.('Signature applied to form field!', 'success');
    },
    [armedSignature, onOpenSignatureModal, onNotify]
  );

  // Run real offline Easy Form Filler detection on target page(s)
  const runEasyFormFieldDetection = React.useCallback(
    async (options: FormFillerLaunchOptions, targetPageOnly?: number) => {
      if (!pdfDoc) {
        onNotify?.('Wait for the PDF to finish loading before scanning form fields.', 'info');
        return;
      }
      setIsDetectingFormFields(true);
      setFormFillerFont(options.fontFamily || 'sans');
      const targetFieldColor = options.fontColor || formFillerColor || '#0F172A';
      setFormFillerColor(targetFieldColor);
      setFormFillerMarkStyle(options.defaultMarkStyle || 'check');
      if (viewMode === 'native' || viewMode === 'reflow') {
        setViewMode('scroll');
      }

      try {
        const pageNum = Math.max(1, Math.min(numPages || 1, targetPageOnly || currentPage || 1));
        const surface = pageSurfaceRegistryRef.current.get(pageNum);
        let pdfWidth = surface?.pdfWidth || 612;
        let pdfHeight = surface?.pdfHeight || 792;
        let textLines = surface?.textLines || [];
        let scanCanvas: HTMLCanvasElement | null = surface?.canvas || null;

        if (!surface || textLines.length === 0) {
          const page = await pdfDoc.getPage(pageNum);
          const vp = page.getViewport({ scale: 1, rotation });
          pdfWidth = vp.width;
          pdfHeight = vp.height;
          if (textLines.length === 0) {
            const tc = await page.getTextContent();
            const extracted: ExtractedPdfTextLine[] = [];
            for (const item of tc.items) {
              if (!('str' in item) || typeof item.str !== 'string' || !item.str.trim()) continue;
              const tx = pdfjsLib.Util.transform(vp.transform, item.transform);
              const fSize = Math.max(6, Math.hypot(tx[2], tx[3]) || Math.abs(tx[0]) || 11);
              const x = tx[4];
              const y = tx[5] - fSize * 0.85;
              const w = Math.max(12, item.width || item.str.length * fSize * 0.52);
              extracted.push({
                id: `ff-ln-${extracted.length}`,
                text: item.str,
                x,
                y,
                width: w,
                height: fSize * 1.25,
                fontSize: fSize,
              });
            }
            textLines = extracted;
          }
          if (!scanCanvas) {
            const off = document.createElement('canvas');
            const vp2 = page.getViewport({ scale: 1.5, rotation });
            off.width = Math.max(1, Math.floor(vp2.width));
            off.height = Math.max(1, Math.floor(vp2.height));
            const ctx = off.getContext('2d');
            if (ctx) {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, off.width, off.height);
              await page.render({ canvasContext: ctx, viewport: vp2, canvas: off, background: '#ffffff' }).promise;
              scanCanvas = off;
            }
          }
        }

        const detected = detectFormFieldsOnPage({
          pageNumber: pageNum,
          pdfWidth,
          pdfHeight,
          textLines,
          canvas: scanCanvas,
          defaultFontFamily: options.fontFamily || 'sans',
          defaultColor: targetFieldColor,
        });

        const printedPreset = (options.printedNamePreset || loadSavedPrintedName() || '').trim();
        const todayStr = new Date().toLocaleDateString();
        const hydrated = detected.map((f) => {
          const lower = f.label.toLowerCase();
          if (f.kind === 'checkbox' && options.autoCheckboxes) {
            return { ...f, fontFamily: options.fontFamily || 'sans', color: targetFieldColor };
          }
          if (f.kind === 'bubble' && options.autoBubbles) {
            return { ...f, fontFamily: options.fontFamily || 'sans', color: targetFieldColor };
          }
          if (f.kind === 'text' && options.autoFillDate && /\bdate\b/.test(lower)) {
            return { ...f, value: todayStr, fontFamily: options.fontFamily || 'sans', color: targetFieldColor };
          }
          if (f.kind === 'text' && printedPreset && /\b(print|full\s*name|your\s*name|name)\b/.test(lower) && !/company|business/.test(lower)) {
            return { ...f, value: printedPreset, fontFamily: options.fontFamily || 'sans', color: targetFieldColor };
          }
          return { ...f, fontFamily: options.fontFamily || 'sans', color: targetFieldColor };
        });

        setDetectedFormFields((prev) => {
          const otherPages = prev.filter((f) => f.pageNumber !== pageNum);
          return [...otherPages, ...hydrated];
        });
        setFormFillerActive(true);
        setShowStudioTools(false);
        if (hydrated.length > 0) {
          setActiveFormFieldId(hydrated[0].id);
          onNotify?.(
            `Detected ${hydrated.length} interactive form field${hydrated.length === 1 ? '' : 's'} on Page ${pageNum}! Press Tab or Next to step through.`,
            'success'
          );
        } else {
          onNotify?.(
            `No pre-printed blank lines found on Page ${pageNum} — use "+ Add Blank Field" in the bar to place custom fields.`,
            'info'
          );
        }
      } catch (err) {
        console.error('Form field detection error:', err);
        onNotify?.('Could not scan this page for form fields.', 'error');
      } finally {
        setIsDetectingFormFields(false);
      }
    },
    [pdfDoc, numPages, currentPage, rotation, viewMode, onNotify]
  );

  // React to incoming Signature selection from SignaturePadModal
  useEffect(() => {
    if (!pendingSignature || pendingSignature.nonce === lastConsumedSigNonceRef.current) return;
    lastConsumedSigNonceRef.current = pendingSignature.nonce;
    setArmedSignature({ dataUrl: pendingSignature.dataUrl, label: pendingSignature.label });

    // If user is currently in Easy Form Filler on a signature field, stamp it right away!
    const activeField = detectedFormFields.find((f) => f.id === activeFormFieldId);
    if (formFillerActive && activeField?.kind === 'signature') {
      setDetectedFormFields((prev) =>
        prev.map((f) => (f.id === activeField.id ? { ...f, signatureDataUrl: pendingSignature.dataUrl } : f))
      );
      onNotify?.('Signature stamped into the active form signature field!', 'success');
    } else {
      setShowStudioTools(true);
      setActiveTool('signature');
      if (viewMode === 'native' || viewMode === 'reflow') {
        setViewMode('scroll');
      }
      onNotify?.('Signature armed! Tap anywhere on the PDF page to stamp it (or click "Drop on Page").', 'success');
    }
    onConsumePendingSignature?.();
  }, [
    pendingSignature,
    detectedFormFields,
    activeFormFieldId,
    formFillerActive,
    viewMode,
    onConsumePendingSignature,
    onNotify,
  ]);

  // React to incoming Easy Form Filler launch request from FormFillerModal
  useEffect(() => {
    if (!formFillerRequest || formFillerRequest.nonce === lastConsumedFormNonceRef.current) return;
    lastConsumedFormNonceRef.current = formFillerRequest.nonce;
    void runEasyFormFieldDetection(formFillerRequest.options);
    onConsumeFormFillerRequest?.();
  }, [formFillerRequest, runEasyFormFieldDetection, onConsumeFormFillerRequest]);

  // Extract fresh text for Liquid Reflow mode if extractedPages is empty
  useEffect(() => {
    if (viewMode !== 'reflow' || !pdfDoc) return;
    const hasExtracted = extractedPages && extractedPages.some((p) => p && p.trim().length > 0);
    if (hasExtracted || liveReflowTexts) return;
    let cancelled = false;
    void (async () => {
      const texts: string[] = [];
      for (let p = 1; p <= pdfDoc.numPages; p++) {
        if (cancelled) return;
        try {
          const page = await pdfDoc.getPage(p);
          const tc = await page.getTextContent();
          const joined = tc.items
            .map((it) => ('str' in it && typeof it.str === 'string' ? it.str : ''))
            .join(' ');
          texts.push(sanitizeExtractedText(joined));
          if (!visiblePagesRef.current.has(p)) {
            try {
              page.cleanup();
            } catch {}
          }
        } catch {
          texts.push('');
        }
      }
      if (!cancelled) setLiveReflowTexts(texts);
    })();
    return () => {
      cancelled = true;
    };
  }, [viewMode, pdfDoc, extractedPages, liveReflowTexts]);

  const reflowSections = useMemo(() => {
    const source =
      extractedPages && extractedPages.some((p) => p && p.trim().length > 0)
        ? extractedPages
        : liveReflowTexts || [];
    return buildReflowSectionsFromPages(source);
  }, [extractedPages, liveReflowTexts]);

  // On-Device Offline OCR (extract text for current page OR bake invisible Searchable OCR text layer across PDF)
  const handleRunOfflineOcr = async (mode: 'page' | 'searchable-pdf' = 'page') => {
    if (!pdfDoc || isRunningPdfOcr) return;
    setIsRunningPdfOcr(true);
    setPdfOcrProgress('Loading offline OCR engine...');
    try {
      const Tesseract = await import('tesseract.js');
      if (mode === 'page') {
        const targetP = Math.max(1, Math.min(numPages || 1, currentPage || 1));
        setPdfOcrProgress(`Running offline OCR on Page ${targetP}...`);
        const page = await pdfDoc.getPage(targetP);
        const vp = page.getViewport({ scale: 2.0, rotation });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(vp.width));
        canvas.height = Math.max(1, Math.floor(vp.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp, canvas, background: '#ffffff' }).promise;
        const result = await Tesseract.recognize(canvas, 'eng', {
          logger: (m) => {
            if (m.status === 'recognizing text' && typeof m.progress === 'number') {
              setPdfOcrProgress(`Recognizing Page ${targetP}: ${Math.round(m.progress * 100)}%`);
            }
          },
        });
        const cleanText = (result.data.text || '').trim();
        setOcrResultText(cleanText || '(No readable text detected on this page.)');
        onNotify?.(`Offline OCR finished on Page ${targetP}!`, 'success');
      } else {
        const baseBytes = await fileBlob.arrayBuffer();
        const outDoc = await PDFDocument.load(baseBytes);
        const helv = await outDoc.embedFont(StandardFonts.Helvetica);
        const pages = outDoc.getPages();
        const maxPages = Math.min(pages.length, 25);
        for (let i = 0; i < maxPages; i++) {
          const pNum = i + 1;
          setPdfOcrProgress(`OCR Page ${pNum} of ${maxPages}...`);
          const page = await pdfDoc.getPage(pNum);
          const vp = page.getViewport({ scale: 1.8, rotation: 0 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(vp.width));
          canvas.height = Math.max(1, Math.floor(vp.height));
          const ctx = canvas.getContext('2d');
          if (!ctx) continue;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp, canvas, background: '#ffffff' }).promise;

          const res = await Tesseract.recognize(canvas, 'eng');
          const outPage = pages[i];
          const { width: pdfW, height: pdfH } = outPage.getSize();
          const sx = pdfW / Math.max(1, canvas.width);
          const sy = pdfH / Math.max(1, canvas.height);

          const words = (res.data as unknown as { words?: Array<{ text: string; bbox: { x0: number; y0: number; x1: number; y1: number } }> }).words || [];
          if (words.length > 0) {
            for (const w of words) {
              const safeWord = (w.text || '').replace(/[^\x20-\x7E]/g, '').trim();
              if (!safeWord || !w.bbox) continue;
              const fontSize = Math.max(6, Math.min(32, (w.bbox.y1 - w.bbox.y0) * sy * 0.85));
              outPage.drawText(safeWord, {
                x: Math.max(0, w.bbox.x0 * sx),
                y: Math.max(2, pdfH - w.bbox.y1 * sy),
                size: fontSize,
                font: helv,
                color: rgb(0, 0, 0),
                opacity: 0,
              });
            }
          } else if (res.data.text?.trim()) {
            const cleanLines = res.data.text
              .replace(/[^\x20-\x7E\n]/g, '')
              .split('\n')
              .filter((l) => l.trim());
            cleanLines.slice(0, 60).forEach((ln, idx) => {
              outPage.drawText(ln.slice(0, 120), {
                x: 24,
                y: Math.max(16, pdfH - 28 - idx * 12),
                size: 9,
                font: helv,
                color: rgb(0, 0, 0),
                opacity: 0,
              });
            });
          }
        }
        const savedBytes = await outDoc.save();
        const ocrBlob = new Blob([new Uint8Array(savedBytes).buffer], { type: 'application/pdf' });
        if (onSaveEditedPdf) {
          onSaveEditedPdf(ocrBlob);
          onNotify?.('Searchable Offline OCR text layer embedded into your PDF!', 'success');
        } else {
          triggerDownload(ocrBlob, `ocr_${fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`}`);
          onNotify?.('Downloaded Searchable OCR PDF!', 'success');
        }
      }
    } catch (err) {
      console.error('Offline OCR failed:', err);
      onNotify?.('Offline OCR encountered an error on this page.', 'error');
    } finally {
      setIsRunningPdfOcr(false);
      setPdfOcrProgress(null);
    }
  };

  const handleMoveAnnotation = React.useCallback(
    (pageNumber: number, id: string, isText: boolean, x: number, y: number) => {
      if (isText) {
        studioRef.current.moveTextBlock(pageNumber, id, x, y);
      } else {
        studioRef.current.moveAnnotation(pageNumber, id, x, y);
      }
      setStudioTick((t) => t + 1);
    },
    []
  );

  const handleResizeShape = React.useCallback(
    (pageNumber: number, id: string, width: number, height: number) => {
      const updated = studioRef.current.resizeShape(pageNumber, id, { width, height });
      if (updated) {
        const nextW = clampFormShapeDimension(updated.width, FORM_SHAPE_MAX_WIDTH_PT);
        const nextH = clampFormShapeDimension(updated.height, FORM_SHAPE_MAX_HEIGHT_PT);
        setFormShapeSizes((prev) => {
          if (updated.geometry === 'ellipse') {
            return { ...prev, circleWidth: nextW, circleHeight: nextH };
          }
          if (Math.abs(nextW - nextH) <= 2) {
            return { ...prev, squareSize: clampFormShapeDimension(nextW, FORM_SHAPE_MAX_HEIGHT_PT) };
          }
          return { ...prev, rectWidth: nextW, rectHeight: nextH };
        });
      }
      setStudioTick((t) => t + 1);
    },
    []
  );

  const handleAdjustSquareSize = (rawPt: number) => {
    const nextSize = clampFormShapeDimension(rawPt, FORM_SHAPE_MAX_HEIGHT_PT);
    setFormShapeSizes((prev) => ({ ...prev, squareSize: nextSize }));
    if (selectedShapeObjects.length > 0) {
      let changed = false;
      selectedShapeObjects.forEach((sh) => {
        if (sh.geometry === 'rectangle' && (sh.shapePreset === 'square' || sh.shapePreset === 'box' || Math.abs(sh.width - sh.height) <= 2)) {
          studioRef.current.resizeShape(selectedPage, sh.id, { width: nextSize, height: nextSize });
          changed = true;
        }
      });
      if (changed) setStudioTick((t) => t + 1);
    }
  };

  const handleAdjustCircleSize = (rawW: number, rawH?: number) => {
    const nextW = clampFormShapeDimension(rawW, FORM_SHAPE_MAX_WIDTH_PT);
    const nextH = clampFormShapeDimension(rawH ?? rawW, FORM_SHAPE_MAX_HEIGHT_PT);
    setFormShapeSizes((prev) => ({ ...prev, circleWidth: nextW, circleHeight: nextH }));
    if (selectedShapeObjects.length > 0) {
      let changed = false;
      selectedShapeObjects.forEach((sh) => {
        if (sh.geometry === 'ellipse') {
          studioRef.current.resizeShape(selectedPage, sh.id, { width: nextW, height: nextH });
          changed = true;
        }
      });
      if (changed) setStudioTick((t) => t + 1);
    }
  };

  const handleAdjustRectSize = (rawW: number, rawH: number) => {
    const nextW = clampFormShapeDimension(rawW, FORM_SHAPE_MAX_WIDTH_PT);
    const nextH = clampFormShapeDimension(rawH, FORM_SHAPE_MAX_HEIGHT_PT);
    setFormShapeSizes((prev) => ({ ...prev, rectWidth: nextW, rectHeight: nextH }));
    if (selectedShapeObjects.length > 0) {
      let changed = false;
      selectedShapeObjects.forEach((sh) => {
        if (sh.geometry === 'rectangle') {
          studioRef.current.resizeShape(selectedPage, sh.id, { width: nextW, height: nextH });
          changed = true;
        }
      });
      if (changed) setStudioTick((t) => t + 1);
    }
  };

  const handleRestoreDefaultFormSize = (target: 'square' | 'circle' | 'rectangle' | 'all') => {
    setFormShapeSizes((prev) => {
      if (target === 'square') {
        return { ...prev, squareSize: DEFAULT_FORM_SHAPE_SIZES.squareSize };
      }
      if (target === 'circle') {
        return {
          ...prev,
          circleWidth: DEFAULT_FORM_SHAPE_SIZES.circleWidth,
          circleHeight: DEFAULT_FORM_SHAPE_SIZES.circleHeight,
        };
      }
      if (target === 'rectangle') {
        return {
          ...prev,
          rectWidth: DEFAULT_FORM_SHAPE_SIZES.rectWidth,
          rectHeight: DEFAULT_FORM_SHAPE_SIZES.rectHeight,
        };
      }
      return { ...DEFAULT_FORM_SHAPE_SIZES };
    });

    if (selectedShapeObjects.length > 0) {
      let changed = false;
      selectedShapeObjects.forEach((sh) => {
        if (sh.geometry === 'ellipse' && (target === 'circle' || target === 'all')) {
          studioRef.current.resizeShape(selectedPage, sh.id, {
            width: DEFAULT_FORM_SHAPE_SIZES.circleWidth,
            height: DEFAULT_FORM_SHAPE_SIZES.circleHeight,
            makeCircle: true,
          });
          changed = true;
        } else if (sh.geometry === 'rectangle') {
          const isSquareLike = sh.shapePreset === 'square' || sh.shapePreset === 'box';
          if (target === 'square' || (target === 'all' && isSquareLike)) {
            studioRef.current.resizeShape(selectedPage, sh.id, {
              width: DEFAULT_FORM_SHAPE_SIZES.squareSize,
              height: DEFAULT_FORM_SHAPE_SIZES.squareSize,
              makeSquare: true,
            });
            changed = true;
          } else if (target === 'rectangle' || (target === 'all' && !isSquareLike)) {
            studioRef.current.resizeShape(selectedPage, sh.id, {
              width: DEFAULT_FORM_SHAPE_SIZES.rectWidth,
              height: DEFAULT_FORM_SHAPE_SIZES.rectHeight,
            });
            changed = true;
          }
        }
      });
      if (changed) setStudioTick((t) => t + 1);
    }

    const label =
      target === 'square'
        ? `square/box size (${DEFAULT_FORM_SHAPE_SIZES.squareSize}pt)`
        : target === 'circle'
        ? `circle size (${DEFAULT_FORM_SHAPE_SIZES.circleWidth}pt)`
        : target === 'rectangle'
        ? `rectangle size (${DEFAULT_FORM_SHAPE_SIZES.rectWidth}×${DEFAULT_FORM_SHAPE_SIZES.rectHeight}pt)`
        : 'all form shape sizes';
    onNotify?.(`Restored ${label} to default.`, 'info');
  };

  const handleSnapSelectedShape = (mode: 'square' | 'circle') => {
    selectedShapeObjects.forEach((sh) => {
      const updated = studioRef.current.resizeShape(selectedPage, sh.id, {
        makeSquare: mode === 'square',
        makeCircle: mode === 'circle',
      });
      if (updated) {
        const s = clampFormShapeDimension(updated.width, FORM_SHAPE_MAX_HEIGHT_PT);
        setFormShapeSizes((prev) =>
          mode === 'square' ? { ...prev, squareSize: s } : { ...prev, circleWidth: s, circleHeight: s }
        );
      }
    });
    setStudioTick((t) => t + 1);
  };

  const handleAlignSelectedShapes = (mode: FormAlignMode) => {
    const ids = selectedShapeObjects.map((s) => s.id);
    if (ids.length < 2) {
      onNotify?.('Shift+click 2 or more shapes (or click Select Page Shapes) to align them.', 'info');
      return;
    }
    studioRef.current.alignFormShapes(selectedPage, ids, mode, 16);
    setStudioTick((t) => t + 1);
  };

  const [preUniformPdfSnapshot, setPreUniformPdfSnapshot] = useState<{
    pageNumber: number;
    shapes: Array<{ id: string; x: number; y: number; width: number; height: number }>;
    textBlocks: Array<{ id: string; x: number; y: number; text: string; textAlign: 'left' | 'center' | 'right' | 'justify' }>;
  } | null>(null);

  const handleSelectAllShapesOnCurrentPage = () => {
    const targetPage = Math.max(1, currentPage || 1);
    const shapes = studioRef.current
      .getPageAnnotations(targetPage)
      .filter((a) => a.kind === 'shape');
    if (shapes.length === 0) {
      onNotify?.(`No shapes placed on Page ${targetPage} yet.`, 'info');
      return;
    }
    setSelectedPage(targetPage);
    setSelectedIds(shapes.map((s) => s.id));
    setActiveTool('select');
  };

  const handleUniformFormAlignOnPage = (mode: 'all' | 'shapes-only' | 'text-only' = 'all') => {
    const targetPage = Math.max(1, selectedPage || currentPage || 1);
    const allShapes = studioRef.current
      .getPageAnnotations(targetPage)
      .filter((a): a is PdfShapeAnnotation => a.kind === 'shape');
    const allTextBlocks = studioRef.current.getPageTextBlocks(targetPage);

    if (allShapes.length === 0 && allTextBlocks.length === 0) {
      onNotify?.(
        `Place Squares, Circles, or typed lines on Page ${targetPage} first, then tap Uniform Form Align.`,
        'info'
      );
      return;
    }

    setPreUniformPdfSnapshot({
      pageNumber: targetPage,
      shapes: allShapes.map((s) => ({
        id: s.id,
        x: s.x,
        y: s.y,
        width: s.width,
        height: s.height,
      })),
      textBlocks: allTextBlocks.map((b) => ({
        id: b.id,
        x: b.x,
        y: b.y,
        text: b.text,
        textAlign: b.textAlign,
      })),
    });

    const checkShapes = allShapes
      .filter(
        (s) =>
          s.shapePreset === 'square' ||
          s.shapePreset === 'box' ||
          s.shapePreset === 'circle' ||
          s.geometry === 'ellipse'
      )
      .sort((a, b) => a.y - b.y);

    const sortedText = [...allTextBlocks].sort((a, b) => a.y - b.y);
    // Align Top Line (index 0) and Question 2+ lines below it, without forcing the bottom-most line when 3+ lines exist
    const alignableText =
      sortedText.length >= 3 ? sortedText.slice(0, sortedText.length - 1) : sortedText;

    const sqSize = formShapeSizes.squareSize;
    const cirW = formShapeSizes.circleWidth;
    const cirH = formShapeSizes.circleHeight;
    const uniformColW = Math.max(sqSize, cirW);

    const minShapeX =
      checkShapes.length > 0
        ? Math.max(24, Math.min(...checkShapes.map((s) => s.x)))
        : studioRef.current.typingLayoutSettings.leftMarginPt || 54;

    if ((mode === 'all' || mode === 'shapes-only') && checkShapes.length > 0) {
      checkShapes.forEach((sh, idx) => {
        const isCircle = sh.geometry === 'ellipse' || sh.shapePreset === 'circle';
        const targetW = isCircle ? cirW : sqSize;
        const targetH = isCircle ? cirH : sqSize;
        studioRef.current.resizeShape(targetPage, sh.id, {
          width: targetW,
          height: targetH,
          makeSquare: !isCircle,
          makeCircle: isCircle && Math.abs(cirW - cirH) <= 2,
        });
        const matchedTextY =
          mode === 'all' && idx < alignableText.length ? alignableText[idx].y : sh.y;
        studioRef.current.moveAnnotation(targetPage, sh.id, minShapeX, matchedTextY);
      });
    }

    if ((mode === 'all' || mode === 'text-only') && alignableText.length > 0) {
      setTextAlign('left');
      const topLineLeftX =
        checkShapes.length > 0 && mode === 'all'
          ? minShapeX + uniformColW + 10
          : Math.max(24, alignableText[0].x);
      alignableText.forEach((blk) => {
        blk.textAlign = 'left';
        blk.text = blk.text.replace(/^[\s\u00a0\t]+/gm, '');
        studioRef.current.moveTextBlock(targetPage, blk.id, topLineLeftX, blk.y);
      });
    }

    setStudioTick((t) => t + 1);
    onNotify?.(
      'Uniform Form Alignment applied on this page (Squares, Circles & Top/Q2+ Left Text). Nothing is locked — drag or edit any item freely!',
      'success'
    );
  };

  const handleRestorePreUniformPdfLayout = () => {
    if (!preUniformPdfSnapshot) return;
    const { pageNumber, shapes, textBlocks } = preUniformPdfSnapshot;
    shapes.forEach((saved) => {
      studioRef.current.resizeShape(pageNumber, saved.id, {
        width: saved.width,
        height: saved.height,
      });
      studioRef.current.moveAnnotation(pageNumber, saved.id, saved.x, saved.y);
    });
    const currentBlocks = studioRef.current.getPageTextBlocks(pageNumber);
    textBlocks.forEach((saved) => {
      const blk = currentBlocks.find((b) => b.id === saved.id);
      if (blk) {
        blk.text = saved.text;
        blk.textAlign = saved.textAlign;
        studioRef.current.moveTextBlock(pageNumber, saved.id, saved.x, saved.y);
      }
    });
    setPreUniformPdfSnapshot(null);
    setStudioTick((t) => t + 1);
    onNotify?.('Restored previous freeform layout on this PDF page.', 'info');
  };

  const handleCopyCurrentSelectionOrPage = async () => {
    const highlighted = getSelectedTextWithin(rootContainerRef.current) || (window.getSelection()?.toString().trim() || '');
    if (highlighted) {
      lastCopiedTextRef.current = highlighted;
      const ok = await copyTextToClipboardSafe(highlighted);
      if (ok) {
        onNotify?.('Copied highlighted text to clipboard!', 'success');
      } else {
        onNotify?.('Copy ready — press and hold highlighted text to copy on your device.', 'info');
      }
      return;
    }

    const targetPage = Math.max(1, currentPage || 1);
    let pageText = (extractedPages?.[targetPage - 1] || '').trim();
    if (!pageText && pdfDocRef.current) {
      try {
        const page = await pdfDocRef.current.getPage(targetPage);
        const tc = await page.getTextContent();
        const raw = tc.items
          .map((it) => ('str' in it && typeof it.str === 'string' ? it.str : ''))
          .filter(Boolean)
          .join(' ');
        pageText = sanitizeExtractedText(raw);
      } catch {
        pageText = '';
      }
    }

    if (!pageText) {
      onNotify?.(`No selectable text found on Page ${targetPage}. Drag across text first if available.`, 'info');
      return;
    }

    lastCopiedTextRef.current = pageText;
    const ok = await copyTextToClipboardSafe(pageText);
    if (ok) {
      onNotify?.(`Copied Page ${targetPage} text to clipboard!`, 'success');
    } else {
      onNotify?.('Could not access system clipboard automatically.', 'error');
    }
  };

  const handleCopyAllPages = async () => {
    const all = (extractedPages && extractedPages.length > 0)
      ? extractedPages.map((p) => p || '').join('\n\n').trim()
      : '';
    if (all) {
      const ok = await copyTextToClipboardSafe(all);
      if (ok) {
        onNotify?.('Copied full document text (all pages) to clipboard!', 'success');
        return;
      }
    }
    if (!pdfDocRef.current) return;
    try {
      let combined = '';
      const totalCount = pdfDocRef.current.numPages;
      for (let i = 1; i <= totalCount; i++) {
        const page = await pdfDocRef.current.getPage(i);
        const tc = await page.getTextContent();
        const raw = tc.items.map((it) => ('str' in it && typeof it.str === 'string' ? it.str : '')).join(' ');
        combined += `--- Page ${i} ---\n${sanitizeExtractedText(raw)}\n\n`;
      }
      const cleanAll = sanitizeExtractedText(combined);
      const ok2 = await copyTextToClipboardSafe(cleanAll);
      if (ok2) {
        onNotify?.('Copied full document text (all pages) to clipboard!', 'success');
      } else {
        onNotify?.('Could not copy to clipboard.', 'error');
      }
    } catch {
      onNotify?.('Could not extract full document text.', 'error');
    }
  };

  const handleCopySelected = async () => {
    if (selectedIds.length > 0) {
      const copied = studioRef.current.copyAnnotation(selectedPage, selectedIds[0]);
      if (copied) {
        onNotify?.('Copied annotation — tap Paste to duplicate.', 'success');
        return;
      }
    }
    await handleCopyCurrentSelectionOrPage();
  };

  const handlePasteToCurrentPage = async () => {
    const targetPage = Math.max(1, currentPage || 1);
    const pasted = studioRef.current.pasteAnnotation(targetPage, 18, 18);
    if (pasted) {
      setSelectedPage(targetPage);
      setSelectedIds([pasted.id]);
      setStudioTick((t) => t + 1);
      onNotify?.(`Pasted annotation onto Page ${targetPage}.`, 'success');
      return;
    }

    let clipText = '';
    try {
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        clipText = (await navigator.clipboard.readText()).trim();
      }
    } catch {
      clipText = '';
    }
    if (!clipText) {
      clipText = lastCopiedTextRef.current;
    }
    if (!clipText) {
      onNotify?.('Highlight & Copy text (or a shape) first before pasting.', 'info');
      return;
    }

    if (showStudioTools && activeTool === 'type') {
      studioRef.current.configureTypingLayout({
        autoLineSpacingEnabled: autoDoubleSpace,
        lineSpacingMultiplier: lineSpacing,
        textAlign,
        snapToMarginGrid: false,
      });
      const created = studioRef.current.upsertInlineTextBlock(targetPage, {
        text: clipText,
        x: 64,
        y: 84,
        width: 440,
        height: 44,
        fontSize: typingFontSize || 13,
        maskBackground: false,
      });
      setSelectedPage(targetPage);
      if (created) {
        setSelectedIds([created.id]);
      }
      setStudioTick((t) => t + 1);
      onNotify?.(`Pasted copied text onto Page ${targetPage}!`, 'success');
      return;
    }

    onNotify?.('Copied text is in your clipboard — paste into any note/message, or turn Edit PDF: ON to paste onto the page.', 'info');
  };

  const handleDeleteSelected = () => {
    if (selectedIds.length === 0) return;
    selectedIds.forEach((id) => {
      studioRef.current.deleteAnnotation(selectedPage, id);
    });
    setSelectedIds([]);
    setStudioTick((t) => t + 1);
  };

  const handleUndo = () => {
    const undone = studioRef.current.undo();
    if (undone) {
      setSelectedIds([]);
      setStudioTick((t) => t + 1);
    }
  };

  const handleRedo = () => {
    const redone = studioRef.current.redo();
    if (redone) {
      setSelectedIds([]);
      setStudioTick((t) => t + 1);
    }
  };

  // Build baked PDF blob with permanent redactions, ink strokes, underlines/strikethroughs, sticky notes, stamps, signatures, measurements, filled form fields, cursive & print text, highlights, and shapes
  const buildBakedEditedPdfBlob = async (): Promise<Blob> => {
    const bytes = await fileBlob.arrayBuffer();
    const outDoc = await PDFDocument.load(bytes);
    const font = await outDoc.embedFont(StandardFonts.Helvetica);
    const boldFont = await outDoc.embedFont(StandardFonts.HelveticaBold);

    const dataUrlToBytes = (dataUrl: string): Uint8Array => {
      const base64 = dataUrl.split(',')[1] || '';
      const bin = atob(base64);
      const arr = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) arr[k] = bin.charCodeAt(k);
      return arr;
    };

    const pageCount = outDoc.getPageCount();
    for (let i = 0; i < pageCount; i++) {
      const pageNum = i + 1;
      let page = outDoc.getPage(i);
      const { width: pdfW, height: pdfH } = page.getSize();

      // 1. PERMANENT REDACTION: Rasterize affected page with solid #000000 blackout so underlying text is 100% destroyed!
      const pageRedactions = redactionBoxes.filter((r) => r.pageNumber === pageNum);
      if (pageRedactions.length > 0 && pdfDoc) {
        try {
          const srcPage = await pdfDoc.getPage(pageNum);
          const scale = 2.0;
          const vp = srcPage.getViewport({ scale, rotation: 0 });
          const rCanvas = document.createElement('canvas');
          rCanvas.width = Math.max(1, Math.floor(vp.width));
          rCanvas.height = Math.max(1, Math.floor(vp.height));
          const rCtx = rCanvas.getContext('2d');
          if (rCtx) {
            rCtx.fillStyle = '#ffffff';
            rCtx.fillRect(0, 0, rCanvas.width, rCanvas.height);
            await srcPage.render({ canvasContext: rCtx, viewport: vp, canvas: rCanvas, background: '#ffffff' }).promise;
            const sx = rCanvas.width / Math.max(1, pdfW);
            const sy = rCanvas.height / Math.max(1, pdfH);
            rCtx.fillStyle = '#000000';
            for (const rb of pageRedactions) {
              rCtx.fillRect(rb.x * sx, rb.y * sy, rb.width * sx, rb.height * sy);
            }
            const jpegDataUrl = rCanvas.toDataURL('image/jpeg', 0.94);
            const jpgImg = await outDoc.embedJpg(dataUrlToBytes(jpegDataUrl));
            outDoc.removePage(i);
            page = outDoc.insertPage(i, [pdfW, pdfH]);
            page.drawImage(jpgImg, { x: 0, y: 0, width: pdfW, height: pdfH });
          }
        } catch (redErr) {
          console.warn('Raster redaction fallback to opaque overlay:', redErr);
          for (const rb of pageRedactions) {
            page.drawRectangle({
              x: rb.x,
              y: Math.max(0, pdfH - rb.y - rb.height),
              width: rb.width,
              height: rb.height,
              color: rgb(0, 0, 0),
              opacity: 1,
            });
          }
        }
      }

      const anns = studioRef.current.getPageAnnotations(pageNum);
      const blocks = studioRef.current.getPageTextBlocks(pageNum);

      // 2. Highlights & Shapes
      for (const ann of anns) {
        if (ann.kind === 'highlight') {
          const [r, g, b] = hexToRgbTuple(ann.color);
          page.drawRectangle({
            x: ann.x,
            y: Math.max(0, pdfH - ann.y - ann.height),
            width: ann.width,
            height: ann.height,
            color: rgb(r, g, b),
            opacity: ann.opacity,
          });
        } else {
          const hasFill = ann.fillColor !== 'transparent' && ann.fillOpacity > 0;
          const hasStroke = ann.strokeColor !== 'transparent' && ann.strokeWidth > 0;
          const fillRgb = hasFill ? hexToRgbTuple(ann.fillColor) : null;
          const strokeRgb = hasStroke ? hexToRgbTuple(ann.strokeColor) : null;

          if (ann.geometry === 'ellipse') {
            page.drawEllipse({
              x: ann.x + ann.width / 2,
              y: pdfH - ann.y - ann.height / 2,
              xScale: ann.width / 2,
              yScale: ann.height / 2,
              color: fillRgb ? rgb(fillRgb[0], fillRgb[1], fillRgb[2]) : undefined,
              opacity: fillRgb ? ann.fillOpacity : undefined,
              borderColor: strokeRgb ? rgb(strokeRgb[0], strokeRgb[1], strokeRgb[2]) : undefined,
              borderWidth: hasStroke ? ann.strokeWidth : 0,
            });
          } else {
            page.drawRectangle({
              x: ann.x,
              y: Math.max(0, pdfH - ann.y - ann.height),
              width: ann.width,
              height: ann.height,
              color: fillRgb ? rgb(fillRgb[0], fillRgb[1], fillRgb[2]) : undefined,
              opacity: fillRgb ? ann.fillOpacity : undefined,
              borderColor: strokeRgb ? rgb(strokeRgb[0], strokeRgb[1], strokeRgb[2]) : undefined,
              borderWidth: hasStroke ? ann.strokeWidth : 0,
            });
          }
        }
      }

      // 3. Underlines & Strikethroughs
      for (const mk of textMarkups.filter((m) => m.pageNumber === pageNum)) {
        const [r, g, b] = hexToRgbTuple(mk.color);
        const yPt = mk.kind === 'underline' ? mk.y + mk.height * 0.9 : mk.y + mk.height * 0.52;
        page.drawLine({
          start: { x: mk.x, y: Math.max(0, pdfH - yPt) },
          end: { x: mk.x + mk.width, y: Math.max(0, pdfH - yPt) },
          thickness: 1.8,
          color: rgb(r, g, b),
        });
      }

      // 4. Apple Pencil Pressure Ink Strokes & Auto-Straightened Shapes
      for (const st of inkStrokes.filter((s) => s.pageNumber === pageNum)) {
        const [r, g, b] = hexToRgbTuple(st.color);
        const col = rgb(r, g, b);
        const snapped = st.autoStraightened;
        if (snapped?.type === 'line') {
          page.drawLine({
            start: { x: snapped.x1, y: pdfH - snapped.y1 },
            end: { x: snapped.x2, y: pdfH - snapped.y2 },
            thickness: st.baseWidth,
            color: col,
          });
        } else if (snapped?.type === 'rect') {
          page.drawRectangle({
            x: snapped.x,
            y: Math.max(0, pdfH - snapped.y - snapped.h),
            width: snapped.w,
            height: snapped.h,
            borderColor: col,
            borderWidth: st.baseWidth,
          });
        } else if (snapped?.type === 'ellipse') {
          page.drawEllipse({
            x: snapped.cx,
            y: pdfH - snapped.cy,
            xScale: snapped.rx,
            yScale: snapped.ry,
            borderColor: col,
            borderWidth: st.baseWidth,
          });
        } else {
          for (let k = 1; k < st.points.length; k++) {
            const p0 = st.points[k - 1];
            const p1 = st.points[k];
            const avgP = (p0.pressure + p1.pressure) * 0.5;
            page.drawLine({
              start: { x: p0.x, y: pdfH - p0.y },
              end: { x: p1.x, y: pdfH - p1.y },
              thickness: Math.max(0.8, st.baseWidth * (0.45 + avgP * 1.15)),
              color: col,
            });
          }
        }
      }

      // 5. Sticky Notes
      for (const note of stickyNotes.filter((n) => n.pageNumber === pageNum)) {
        const [r, g, b] = hexToRgbTuple(note.color);
        const noteText = (note.text || '').replace(/[^\x20-\x7E\n]/g, '').trim();
        const boxW = noteText ? 156 : 22;
        const boxH = noteText ? 56 : 22;
        page.drawRectangle({
          x: note.x,
          y: Math.max(4, pdfH - note.y - boxH),
          width: boxW,
          height: boxH,
          color: rgb(r, g, b),
          borderColor: rgb(0.7, 0.52, 0.1),
          borderWidth: 1,
        });
        if (noteText) {
          const lines = noteText.slice(0, 140).match(/.{1,26}/g) || [];
          lines.slice(0, 4).forEach((ln: string, idx: number) => {
            page.drawText(ln, {
              x: note.x + 6,
              y: Math.max(8, pdfH - note.y - 14 - idx * 11),
              size: 8.5,
              font,
              color: rgb(0.15, 0.15, 0.15),
            });
          });
        }
      }

      // 6. Stamps
      for (const st of stampItems.filter((s) => s.pageNumber === pageNum)) {
        const [r, g, b] = hexToRgbTuple(st.color);
        const col = rgb(r, g, b);
        const safeText = st.text.replace(/[^\x20-\x7E]/g, '').toUpperCase();
        page.drawRectangle({
          x: st.x,
          y: Math.max(4, pdfH - st.y - st.height),
          width: st.width,
          height: st.height,
          borderColor: col,
          borderWidth: 2,
          rotate: degrees(-st.rotationDeg),
        });
        page.drawText(safeText, {
          x: st.x + 10,
          y: Math.max(8, pdfH - st.y - st.height * 0.55),
          size: 13,
          font: boldFont,
          color: col,
          rotate: degrees(-st.rotationDeg),
        });
        if (st.dateText) {
          page.drawText(st.dateText.replace(/[^\x20-\x7E]/g, ''), {
            x: st.x + 14,
            y: Math.max(6, pdfH - st.y - st.height * 0.85),
            size: 8,
            font,
            color: col,
            rotate: degrees(-st.rotationDeg),
          });
        }
      }

      // 7. Placed Reusable Signatures (PNG)
      for (const sig of signaturePlacements.filter((s) => s.pageNumber === pageNum)) {
        try {
          const pngImg = await outDoc.embedPng(dataUrlToBytes(sig.dataUrl));
          page.drawImage(pngImg, {
            x: sig.x,
            y: Math.max(0, pdfH - sig.y - sig.height),
            width: sig.width,
            height: sig.height,
          });
        } catch (sigErr) {
          console.warn('Could not embed signature PNG:', sigErr);
        }
      }

      // 8. Measurements
      for (const m of measurements.filter((mm) => mm.pageNumber === pageNum)) {
        const col = rgb(0.01, 0.52, 0.78);
        if (m.kind === 'distance') {
          page.drawLine({
            start: { x: m.x1, y: pdfH - m.y1 },
            end: { x: m.x2, y: pdfH - m.y2 },
            thickness: 1.5,
            color: col,
          });
        } else {
          page.drawRectangle({
            x: Math.min(m.x1, m.x2),
            y: Math.max(0, pdfH - Math.max(m.y1, m.y2)),
            width: Math.abs(m.x2 - m.x1),
            height: Math.abs(m.y2 - m.y1),
            borderColor: col,
            borderWidth: 1.5,
            color: col,
            opacity: 0.12,
          });
        }
        const label = formatPdfMeasurement(m).replace(/[^\x20-\x7E]/g, '');
        page.drawText(label, {
          x: (m.x1 + m.x2) / 2,
          y: Math.max(8, pdfH - (m.y1 + m.y2) / 2 + 4),
          size: 9,
          font: boldFont,
          color: col,
        });
      }

      // 9. Easy Form Filler Fields (Blank lines in Print/Cursive, Auto-Check ✓, Auto-Bubble ●, Signatures)
      for (const field of detectedFormFields.filter((f) => f.pageNumber === pageNum)) {
        const [fr, fg, fb] = hexColorToPdfRgb(field.color);
        if (field.kind === 'checkbox' || field.kind === 'bubble') {
          if (!field.checked) continue;
          const useBubble = field.kind === 'bubble' || formFillerMarkStyle === 'bubble';
          if (useBubble) {
            page.drawEllipse({
              x: field.x + field.width / 2,
              y: pdfH - field.y - field.height / 2,
              xScale: Math.max(3, field.width * 0.36),
              yScale: Math.max(3, field.height * 0.36),
              color: rgb(fr, fg, fb),
            });
          } else {
            const x0 = field.x + field.width * 0.18;
            const y0 = pdfH - (field.y + field.height * 0.55);
            const xm = field.x + field.width * 0.42;
            const ym = pdfH - (field.y + field.height * 0.82);
            const x1 = field.x + field.width * 0.85;
            const y1 = pdfH - (field.y + field.height * 0.2);
            page.drawLine({ start: { x: x0, y: y0 }, end: { x: xm, y: ym }, thickness: 2, color: rgb(fr, fg, fb) });
            page.drawLine({ start: { x: xm, y: ym }, end: { x: x1, y: y1 }, thickness: 2, color: rgb(fr, fg, fb) });
          }
        } else if (field.kind === 'signature' && field.signatureDataUrl) {
          try {
            const pngImg = await outDoc.embedPng(dataUrlToBytes(field.signatureDataUrl));
            page.drawImage(pngImg, {
              x: field.x,
              y: Math.max(0, pdfH - field.y - field.height),
              width: field.width,
              height: field.height,
            });
          } catch {}
        } else if (field.kind === 'text' && field.value.trim()) {
          const isCursive = field.fontFamily && field.fontFamily !== 'sans' && field.fontFamily !== 'Helvetica';
          if (isCursive) {
            const rendered = renderStyledTextToPngDataUrl(field.value.trim(), {
              fontFamily: field.fontFamily,
              fontSizePt: Math.max(10, Math.min(18, field.height * 0.8)),
              maxWidthPt: Math.max(40, field.width),
              color: field.color || '#0F172A',
            });
            if (rendered) {
              const pngImg = await outDoc.embedPng(dataUrlToBytes(rendered.dataUrl));
              page.drawImage(pngImg, {
                x: field.x,
                y: Math.max(0, pdfH - field.y - Math.min(field.height + 4, rendered.heightPt)),
                width: Math.min(field.width, rendered.widthPt),
                height: Math.min(field.height + 4, rendered.heightPt),
              });
              continue;
            }
          }
          const safeVal = field.value.replace(/[^\x20-\x7E]/g, '').trim();
          const fSize = Math.max(9, Math.min(14, field.height * 0.72));
          page.drawText(safeVal, {
            x: field.x + 2,
            y: Math.max(8, pdfH - field.y - field.height * 0.8),
            size: fSize,
            font,
            color: rgb(fr, fg, fb),
          });
        }
      }

      // 10. Direct Typed Text Blocks (Print or Cursive, Colored!)
      for (const block of blocks) {
        if (block.maskBackground) {
          const maskW = Math.max(block.maskWidth || block.width, 16);
          const maskH = Math.max(block.maskHeight || block.height, block.fontSize * 1.25);
          page.drawRectangle({
            x: Math.max(0, block.x - 1),
            y: Math.max(0, pdfH - block.y - maskH - 1),
            width: maskW + 2,
            height: maskH + 2,
            color: rgb(1, 1, 1),
            opacity: 1,
          });
        }

        if (!block.text.trim()) continue;

        const isCursiveBlock =
          block.fontFamily &&
          block.fontFamily !== 'sans' &&
          block.fontFamily !== 'Helvetica' &&
          !block.fontFamily.startsWith('Helvetica');
        if (isCursiveBlock) {
          const rendered = renderStyledTextToPngDataUrl(block.text.trim(), {
            fontFamily: block.fontFamily,
            fontSizePt: block.fontSize,
            maxWidthPt: Math.max(80, block.width),
            color: block.color || '#0F172A',
          });
          if (rendered) {
            try {
              const pngImg = await outDoc.embedPng(dataUrlToBytes(rendered.dataUrl));
              page.drawImage(pngImg, {
                x: block.x,
                y: Math.max(4, pdfH - block.y - rendered.heightPt),
                width: rendered.widthPt,
                height: rendered.heightPt,
              });
              continue;
            } catch {}
          }
        }

        const [br, bg, bb] = hexColorToPdfRgb(block.color);
        const safeBlockText = block.text.replace(/[^\x20-\x7E\n]/g, '');
        const words = safeBlockText.split(/\s+/);
        const lines: string[] = [];
        let current = '';
        for (const word of words) {
          const candidate = current ? `${current} ${word}` : word;
          const w = font.widthOfTextAtSize(candidate, block.fontSize);
          if (w > block.width && current) {
            lines.push(current);
            current = word;
          } else {
            current = candidate;
          }
        }
        if (current) lines.push(current);

        let cursorY = block.y + block.fontSize * 0.92;
        for (const line of lines) {
          const lineWidth = font.widthOfTextAtSize(line, block.fontSize);
          let drawX = block.x;
          if (block.textAlign === 'center') {
            drawX = block.x + Math.max(0, (block.width - lineWidth) / 2);
          } else if (block.textAlign === 'right') {
            drawX = block.x + Math.max(0, block.width - lineWidth);
          }
          page.drawText(line, {
            x: drawX,
            y: Math.max(12, pdfH - cursorY),
            size: block.fontSize,
            font,
            color: rgb(br, bg, bb),
          });
          cursorY += block.lineHeight;
        }
      }
    }

    const savedBytes = await outDoc.save();
    return new Blob([new Uint8Array(savedBytes).buffer], { type: 'application/pdf' });
  };

  const handleSaveEditedPdfInPlace = async () => {
    if (totalAnnotationCount === 0) {
      onNotify?.('Add annotations, form answers, signatures, or redactions first.', 'info');
      return;
    }
    setIsExportingAnnotated(true);
    try {
      const outBlob = await buildBakedEditedPdfBlob();
      if (onSaveEditedPdf) {
        onSaveEditedPdf(outBlob);
        studioRef.current.clearPageContent();
        setSelectedIds([]);
        setInkStrokes([]);
        setTextMarkups([]);
        setStickyNotes([]);
        setStampItems([]);
        setSignaturePlacements([]);
        setRedactionBoxes([]);
        setMeasurements([]);
        setDetectedFormFields([]);
        setFormFillerActive(false);
        setStudioTick((t) => t + 1);
        onNotify?.('Saved all edits, form fields, signatures & redactions directly into the PDF!', 'success');
      } else {
        await handleExportAnnotatedPdf();
      }
    } catch (err) {
      console.error('Failed to save edited PDF:', err);
      onNotify?.('Failed to save PDF edits.', 'error');
    } finally {
      setIsExportingAnnotated(false);
    }
  };

  useEffect(() => {
    if (!onProvideLatestBlobRef) return;
    onProvideLatestBlobRef.current = async () => {
      if (totalAnnotationCount === 0) return fileBlob;
      try {
        return await buildBakedEditedPdfBlob();
      } catch (err) {
        console.warn('Fallback to base PDF blob during Save As bake:', err);
        return fileBlob;
      }
    };
    return () => {
      if (onProvideLatestBlobRef) {
        onProvideLatestBlobRef.current = null;
      }
    };
  });

  // Export lossless annotated PDF via pdf-lib
  const handleExportAnnotatedPdf = async () => {
    if (totalAnnotationCount === 0) {
      if (onRequestSaveAs) {
        onRequestSaveAs(fileBlob, fileName);
        return;
      }
      onNotify?.('Click any text on the PDF page to edit or add highlights first.', 'info');
      return;
    }
    setIsExportingAnnotated(true);
    try {
      const outBlob = await buildBakedEditedPdfBlob();
      const outName = fileName.toLowerCase().endsWith('.pdf')
        ? `edited_${fileName}`
        : `edited_${fileName}.pdf`;
      if (onRequestSaveAs) {
        onRequestSaveAs(outBlob, outName);
      } else {
        triggerDownload(outBlob, outName);
        onNotify?.('Downloaded edited PDF successfully.', 'success');
      }
    } catch (err) {
      console.error('Annotated PDF export failed:', err);
      onNotify?.('Failed to export edited PDF.', 'error');
    } finally {
      setIsExportingAnnotated(false);
    }
  };

  return (
    <div ref={rootContainerRef} className="w-full max-w-full min-w-0 flex flex-col items-center space-y-3">
      {/* Top Bar: Page Status + Book-Style Reading Comfort + Study Bookmarks + View Mode */}
      <div className="w-full max-w-5xl min-w-0 bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-2.5 sm:px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-600 font-medium">
              {numPages > 0 ? (
                <>
                  Page <strong className="text-slate-900">{Math.max(1, currentPage)}</strong> /{' '}
                  <strong className="text-slate-900">{numPages}</strong> ({progressPct}%)
                </>
              ) : (
                fileName
              )}
            </span>

            {/* V8 Book-Style Reading Comfort Modes on the PDF Side */}
            <div className="flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200">
              {READING_THEMES.map((styleKey) => (
                <button
                  key={styleKey}
                  type="button"
                  onClick={() => handleSelectReadingStyle(styleKey)}
                  className={`px-2 py-0.5 rounded-md font-semibold transition-all cursor-pointer ${
                    readingStyle === styleKey
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {READING_THEME_STYLES[styleKey].label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Save Where I Left Off */}
            <button
              type="button"
              onClick={handleSaveStudyBookmark}
              className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-semibold cursor-pointer"
              title="Save your current reading page & position"
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Save Spot</span>
            </button>

            {resumeBookmark && (
              <button
                type="button"
                onClick={() => handleResumeStudyBookmark(resumeBookmark)}
                className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                title={`Jump back to ${resumeBookmark.label}`}
              >
                <BookmarkCheck className="w-3.5 h-3.5" />
                <span>Resume p.{resumeBookmark.pageNumber}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowStudyDrawer((v) => !v)}
              className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                showStudyDrawer
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              <span>Bookmarks &amp; Highlights ({studyBookmarks.length + allHighlights.length})</span>
            </button>

            {allHighlights.length > 0 && (
              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-950">
                <Highlighter className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span className="text-[11px] font-bold tabular-nums">
                  {focusedHighlightId
                    ? `${focusedHighlightIdx + 1}/${Math.max(1, filteredPdfHighlights.length)}`
                    : `${allHighlights.length} HL`}
                </span>
                <button
                  type="button"
                  onClick={() => handleStepPdfHighlight(-1)}
                  className="px-1.5 py-0.5 rounded bg-white hover:bg-amber-100 border border-amber-200 text-[10px] font-bold cursor-pointer"
                  title="Previous highlighted word/sentence"
                >
                  ←
                </button>
                <button
                  type="button"
                  onClick={() => handleStepPdfHighlight(1)}
                  className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold cursor-pointer"
                  title="Transport to next highlighted word/sentence"
                >
                  Next →
                </button>
                {focusedHighlightId && (
                  <button
                    type="button"
                    onClick={() => setFocusedHighlightId(null)}
                    className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer"
                    title="Done — stay at this exact highlighted word"
                  >
                    Done
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowThumbnailsDrawer((v) => !v)}
              className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                showThumbnailsDrawer
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
              title="Visual page thumbnails sidebar"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Pages</span>
            </button>

            <button
              type="button"
              onClick={() => void handleRunOfflineOcr('page')}
              disabled={isRunningPdfOcr}
              className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-violet-50 hover:bg-violet-100 disabled:opacity-50 text-violet-800 border border-violet-200 font-semibold cursor-pointer"
              title="Run 100% offline OCR on this PDF page or create a Searchable OCR PDF"
            >
              <ScanText className="w-3.5 h-3.5 text-violet-600" />
              <span>{isRunningPdfOcr ? pdfOcrProgress || 'OCR...' : 'Offline OCR'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleStudioBar}
              className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg border font-semibold cursor-pointer ${
                showStudioTools
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Annotate Studio</span>
            </button>

            {onOpenWatermark && (
              <button
                type="button"
                onClick={onOpenWatermark}
                className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 font-semibold cursor-pointer"
                title="Add custom text or logo watermark to PDF pages"
              >
                <Stamp className="w-3.5 h-3.5 text-cyan-600" />
                <span>Watermark</span>
              </button>
            )}

            {onRequestSaveAs && (
              <button
                type="button"
                onClick={() => onRequestSaveAs(fileBlob, fileName)}
                className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer shadow-xs"
                title="Convert or Save As in any format"
              >
                <HardDrive className="w-3.5 h-3.5" />
                <span>Save As / Convert</span>
              </button>
            )}

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void handleCopyCurrentSelectionOrPage()}
              className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-800 hover:text-blue-700 border border-slate-300 font-semibold cursor-pointer"
              title="Copy highlighted text (or current page text) to clipboard"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </button>

            <button
              type="button"
              onClick={handleToggleEditPdfMode}
              className={`inline-flex items-center space-x-1 px-3 py-1 rounded-lg font-bold shadow-xs cursor-pointer transition-all ${
                showStudioTools && activeTool === 'type' && (viewMode === 'scroll' || viewMode === 'single')
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white ring-2 ring-emerald-300'
                  : 'bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-300'
              }`}
              title="Toggle Edit PDF mode ON or OFF"
            >
              <Type className="w-4 h-4" />
              <span>
                {showStudioTools && activeTool === 'type' && (viewMode === 'scroll' || viewMode === 'single')
                  ? 'Edit PDF: ON'
                  : 'Edit PDF: OFF'}
              </span>
            </button>

            {totalAnnotationCount > 0 && (
              <button
                type="button"
                onClick={handleSaveEditedPdfInPlace}
                disabled={isExportingAnnotated}
                className="inline-flex items-center space-x-1 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-bold shadow-xs cursor-pointer"
                title="Apply and save all annotations, form fills, signatures & redactions directly into this PDF"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isExportingAnnotated ? 'Saving…' : `Apply Edits (${totalAnnotationCount})`}</span>
              </button>
            )}

            <div className="flex items-center bg-slate-100 rounded-lg p-0.5 border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode('scroll')}
                className={`px-2 py-0.5 rounded-md font-semibold transition-all cursor-pointer ${
                  viewMode === 'scroll' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Continuous Scroll Reader"
              >
                Scroll
              </button>
              <button
                type="button"
                onClick={() => setViewMode('single')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold transition-all cursor-pointer ${
                  viewMode === 'single' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Single Page Focus Mode"
              >
                <FileText className="w-3 h-3" />
                <span>Single</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('reflow')}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold transition-all cursor-pointer ${
                  viewMode === 'reflow' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Liquid Mode — Text Reflow optimized for iPhone & mobile screens"
              >
                <BookOpen className="w-3 h-3" />
                <span>Reflow</span>
              </button>
              {(safeNativeBlobUrl || blobUrl) && (
                <button
                  type="button"
                  onClick={() => setViewMode('native')}
                  className={`px-2 py-0.5 rounded-md font-semibold transition-all cursor-pointer ${
                    viewMode === 'native' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Native
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Reading Progress Bar */}
        {numPages > 0 && (
          <div className="w-full h-1 bg-slate-100">
            <div
              className="h-full bg-blue-600 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}

        {/* Collapsible Study Bookmarks & Highlights Panel */}
        {showStudyDrawer && (
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700">Saved Study Spots ({studyBookmarks.length})</span>
                <div className="flex items-center space-x-1.5">
                  <input
                    type="text"
                    value={bookmarkNote}
                    onChange={(e) => setBookmarkNote(e.target.value)}
                    placeholder="Add note for current page..."
                    className="px-2 py-1 rounded-md border border-slate-200 bg-white text-xs w-44 focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={handleSaveStudyBookmark}
                    className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </div>
              {studyBookmarks.length === 0 ? (
                <p className="text-slate-500">No saved spots yet. Click Save Spot anytime to mark where you left off.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {studyBookmarks.map((bm) => (
                    <div
                      key={bm.id}
                      className="inline-flex items-center space-x-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 shadow-2xs"
                    >
                      <button
                        type="button"
                        onClick={() => handleResumeStudyBookmark(bm)}
                        className="text-left hover:text-blue-700 cursor-pointer"
                      >
                        <span className="font-bold text-slate-800">{bm.label}</span>
                        {bm.studyNote && <span className="text-slate-500 ml-1.5">• {bm.studyNote}</span>}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveBookmark(bm.id)}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                        title="Remove bookmark"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-700">
                  Highlighted Word Finder ({filteredPdfHighlights.length} of {allHighlights.length})
                </span>
                {allHighlights.length > 0 && (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={pdfHighlightSearchQuery}
                      onChange={(e) => setPdfHighlightSearchQuery(e.target.value)}
                      placeholder="Filter highlighted words..."
                      className="px-2 py-1 rounded-md border border-slate-200 bg-white text-xs w-36 focus:outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleStepPdfHighlight(-1)}
                      className="px-2 py-1 rounded-md bg-white hover:bg-slate-100 border border-slate-200 font-bold cursor-pointer"
                      title="Previous highlight"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStepPdfHighlight(1)}
                      className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
                      title="Transport to next highlighted word"
                    >
                      Next →
                    </button>
                    {focusedHighlightId && (
                      <button
                        type="button"
                        onClick={() => setFocusedHighlightId(null)}
                        className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                        title="Done — leave me at this exact spot"
                      >
                        Done
                      </button>
                    )}
                  </div>
                )}
              </div>
              {allHighlights.length === 0 ? (
                <p className="text-slate-500">
                  Open <strong>PDF Studio</strong> and tap or drag with the Highlight tool to save jumpable highlights with automatic word capture.
                </p>
              ) : filteredPdfHighlights.length === 0 ? (
                <p className="text-slate-500">No highlights match "{pdfHighlightSearchQuery}".</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {filteredPdfHighlights.map((hl, idx) => (
                    <button
                      key={hl.id}
                      type="button"
                      onClick={() => handleJumpToHighlight(hl.id)}
                      className={`inline-flex items-center space-x-1.5 border rounded-lg px-2.5 py-1.5 cursor-pointer transition-all ${
                        focusedHighlightId === hl.id
                          ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-300'
                          : 'bg-white hover:bg-blue-50 border-slate-200'
                      }`}
                    >
                      <span className="text-[10px] font-bold text-slate-500">#{idx + 1}</span>
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-slate-300 shrink-0"
                        style={{ backgroundColor: hl.color }}
                      />
                      <span className="font-semibold text-slate-800">p.{hl.pageNumber}</span>
                      <span className="text-slate-600 max-w-[180px] truncate">{hl.label || 'Highlight'}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Offline OCR Result Panel */}
        {ocrResultText !== null && (
          <div className="border-t border-violet-200 bg-violet-50/90 px-4 py-3 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-violet-950">
                <ScanText className="w-4 h-4 text-violet-600" />
                <span>On-Device Offline OCR Output (Page {currentPage})</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyTextToClipboardSafe(ocrResultText);
                    onNotify?.(ok ? 'Copied OCR text to clipboard!' : 'Could not copy OCR text.', ok ? 'success' : 'error');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-violet-100 border border-violet-300 text-violet-900 font-bold cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy OCR Text</span>
                </button>
                <button
                  type="button"
                  disabled={isRunningPdfOcr}
                  onClick={() => void handleRunOfflineOcr('searchable-pdf')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-bold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Make Full PDF Searchable (OCR Layer)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOcrResultText(null)}
                  className="p-1 rounded-lg text-violet-700 hover:bg-violet-200/70 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <textarea
              readOnly
              rows={4}
              value={ocrResultText}
              className="w-full rounded-lg border border-violet-200 bg-white p-2 text-xs text-slate-800 font-mono focus:outline-none"
            />
          </div>
        )}

        {/* Interactive Easy Form Filler Floating Stepper Bar */}
        {formFillerActive && (
          <div className="border-t border-indigo-200 bg-indigo-50/95 px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-bold">
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  Easy Form Filler •{' '}
                  {detectedFormFields.length > 0
                    ? `Field ${Math.max(1, detectedFormFields.findIndex((f) => f.id === activeFormFieldId) + 1)} / ${detectedFormFields.length}`
                    : '0 fields'}
                </span>
              </span>
              <button
                type="button"
                onClick={() => handleStepFormField(-1)}
                disabled={detectedFormFields.length === 0}
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-100 disabled:opacity-40 border border-indigo-200 text-indigo-900 font-bold cursor-pointer"
              >
                ← Prev
              </button>
              <button
                type="button"
                onClick={() => handleStepFormField(1)}
                disabled={detectedFormFields.length === 0}
                className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-bold cursor-pointer"
              >
                Next Field →
              </button>
              <div className="flex items-center bg-white border border-indigo-200 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setFormFillerMarkStyle('check')}
                  className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                    formFillerMarkStyle === 'check' ? 'bg-indigo-600 text-white' : 'text-slate-600'
                  }`}
                >
                  Check ✓
                </button>
                <button
                  type="button"
                  onClick={() => setFormFillerMarkStyle('bubble')}
                  className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                    formFillerMarkStyle === 'bubble' ? 'bg-indigo-600 text-white' : 'text-slate-600'
                  }`}
                >
                  Bubble ●
                </button>
              </div>
              <select
                value={formFillerFont}
                onChange={(e) => {
                  const nextFont = e.target.value;
                  setFormFillerFont(nextFont);
                  setDetectedFormFields((prev) => prev.map((f) => ({ ...f, fontFamily: nextFont })));
                }}
                className="px-2 py-1 rounded-lg border border-indigo-200 bg-white text-slate-800 font-semibold"
                title="Form text font (Print or Cursive)"
              >
                {CURSIVE_FONT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {/* Form Filler Colored Fonts */}
              <div className="flex flex-wrap items-center bg-white border border-indigo-200 rounded-lg px-1.5 py-1 gap-1" title="Form font color">
                <span className="text-[10px] font-extrabold pr-0.5 select-none" style={{ color: formFillerColor === '#FFFFFF' ? '#475569' : formFillerColor }}>
                  A
                </span>
                {BASIC_FONT_COLORS.map((c) => (
                  <button
                    key={`ff-col-${c.hex}`}
                    type="button"
                    onClick={() => {
                      setFormFillerColor(c.hex);
                      setDetectedFormFields((prev) => prev.map((f) => ({ ...f, color: c.hex })));
                    }}
                    title={`Form font color: ${c.label}`}
                    aria-label={`Form font color: ${c.label}`}
                    className={`w-4 h-4 rounded-full border cursor-pointer transition-transform ${
                      formFillerColor.toUpperCase() === c.hex.toUpperCase()
                        ? 'ring-2 ring-indigo-500 scale-115 border-slate-900'
                        : 'border-slate-300 hover:scale-110'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
                <label
                  className="w-4 h-4 rounded-full border border-slate-300 bg-gradient-to-tr from-rose-500 via-amber-400 to-blue-600 cursor-pointer overflow-hidden shrink-0"
                  title="Custom form font color"
                >
                  <input
                    type="color"
                    value={formFillerColor}
                    onChange={(e) => {
                      const nextHex = e.target.value;
                      setFormFillerColor(nextHex);
                      setDetectedFormFields((prev) => prev.map((f) => ({ ...f, color: nextHex })));
                    }}
                    className="opacity-0 w-full h-full cursor-pointer"
                  />
                </label>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const pNum = Math.max(1, currentPage || 1);
                  const customField: DetectedFormField = {
                    id: `ff-custom-${Date.now()}`,
                    pageNumber: pNum,
                    kind: 'text',
                    label: 'Custom Answer',
                    x: 96,
                    y: 140 + (detectedFormFields.length % 10) * 34,
                    width: 210,
                    height: 22,
                    value: '',
                    checked: false,
                    markStyle: 'check',
                    fontFamily: formFillerFont,
                    color: formFillerColor,
                  };
                  setDetectedFormFields((prev) => [...prev, customField]);
                  setActiveFormFieldId(customField.id);
                }}
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-100 border border-indigo-200 text-indigo-800 font-bold cursor-pointer"
              >
                + Add Blank Field
              </button>
              <button
                type="button"
                disabled={isDetectingFormFields}
                onClick={() =>
                  void runEasyFormFieldDetection(
                    {
                      autoCheckboxes: true,
                      autoBubbles: true,
                      defaultMarkStyle: formFillerMarkStyle,
                      fontFamily: formFillerFont,
                      fontColor: formFillerColor,
                      printedNamePreset: loadSavedPrintedName(),
                      autoFillDate: true,
                    },
                    currentPage
                  )
                }
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-100 border border-indigo-200 text-indigo-800 font-bold cursor-pointer"
              >
                {isDetectingFormFields ? 'Scanning...' : `Scan Page ${currentPage}`}
              </button>
              <button
                type="button"
                onClick={() => void handleSaveEditedPdfInPlace()}
                disabled={isExportingAnnotated || filledFormFieldCount === 0}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-bold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Bake Filled Form ({filledFormFieldCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setFormFillerActive(false)}
                className="p-1 rounded-lg text-indigo-800 hover:bg-indigo-200/70 cursor-pointer"
                title="Close Easy Form Filler"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* V8 PDF Studio Annotation Toolbar */}
        {showStudioTools && (
          <div className="border-t border-slate-200 bg-slate-50/90 px-3.5 py-2.5 space-y-2.5 text-xs">
            {/* Primary Tool Picker */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: 'select', label: 'Select', icon: MousePointer2 },
                    { id: 'pen', label: 'Pen / Pencil', icon: PenTool },
                    { id: 'highlight', label: 'Highlight', icon: Highlighter },
                    { id: 'underline', label: 'Underline', icon: Underline },
                    { id: 'strikethrough', label: 'Strike', icon: Strikethrough },
                    { id: 'sticky-note', label: 'Note', icon: StickyNote },
                    { id: 'rectangle', label: 'Rect', icon: RectangleHorizontal },
                    { id: 'square', label: 'Square', icon: Square },
                    { id: 'circle', label: 'Circle', icon: Circle },
                    { id: 'quick-box', label: '1-Click Box', icon: CheckSquare },
                    { id: 'quick-circle', label: '1-Click Circle', icon: CircleDot },
                    { id: 'type', label: 'Type / Cursive', icon: Type },
                    { id: 'signature', label: 'Sign', icon: Wand2 },
                    { id: 'stamp', label: 'Stamp', icon: Stamp },
                    { id: 'redact', label: 'Redact', icon: ShieldAlert },
                    { id: 'measure', label: 'Measure', icon: Ruler },
                  ] as const
                ).map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => activateStudioTool(tool.id)}
                      className={`inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg font-semibold border transition-all cursor-pointer ${
                        activeTool === tool.id
                          ? tool.id === 'redact'
                            ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                            : 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{tool.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Clipboard, Undo & Export */}
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={handleUndo}
                  className="inline-flex items-center space-x-1 px-2 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold cursor-pointer"
                  title="Undo last shape or highlight"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  className="inline-flex items-center space-x-1 px-2 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold cursor-pointer"
                  title="Redo previously undone change"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Redo</span>
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void handleCopySelected()}
                  className="inline-flex items-center space-x-1 px-2 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold cursor-pointer"
                  title="Copy highlighted text, current page text, or selected shape"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handlePasteToCurrentPage()}
                  className="inline-flex items-center space-x-1 px-2 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold cursor-pointer"
                  title="Paste copied shape or text onto current page"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Paste</span>
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  disabled={selectedIds.length === 0}
                  className="inline-flex items-center space-x-1 px-2 py-1.5 rounded-lg bg-white hover:bg-red-50 disabled:opacity-40 border border-slate-200 text-red-600 font-semibold cursor-pointer"
                  title="Delete selected item"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleExportAnnotatedPdf}
                  disabled={isExportingAnnotated || totalAnnotationCount === 0}
                  className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-semibold shadow-xs cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {isExportingAnnotated ? 'Exporting…' : `Export PDF (${totalAnnotationCount})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onPrint) {
                      onPrint();
                    } else {
                      handleExportAnnotatedPdf();
                    }
                  }}
                  className="inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-xs cursor-pointer"
                  title="Print all pages of document"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print All Pages</span>
                </button>
              </div>
            </div>

            {/* Contextual Tool Options */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/80">
              {activeTool === 'highlight' && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-600">Highlight Color:</span>
                  {HIGHLIGHT_SWATCHES.map((sw) => (
                    <button
                      key={sw.hex}
                      type="button"
                      onClick={() => setHighlightColor(sw.hex)}
                      className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                        highlightColor === sw.hex ? 'border-slate-900 scale-110' : 'border-slate-300'
                      }`}
                      style={{ backgroundColor: sw.hex }}
                      title={sw.name}
                    />
                  ))}
                  <input
                    type="text"
                    value={highlightLabel}
                    onChange={(e) => setHighlightLabel(e.target.value)}
                    placeholder="Optional label (e.g. Exam Topic)"
                    className="px-2 py-1 rounded-md border border-slate-200 bg-white text-xs w-48 focus:outline-none focus:border-blue-500"
                  />
                  <span className="text-slate-500">Drag across any PDF page to highlight.</span>
                </div>
              )}

              {(activeTool === 'rectangle' ||
                activeTool === 'square' ||
                activeTool === 'circle' ||
                activeTool === 'quick-box' ||
                activeTool === 'quick-circle') && (
                <div className="flex flex-wrap items-center gap-2.5 w-full">
                  {/* Shape Border Color (All Basic Colors + Custom) */}
                  <div className="flex flex-wrap items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1">
                    <span className="font-semibold text-slate-600 text-[11px] mr-0.5">Border:</span>
                    {SHAPE_COLORS.map((c) => (
                      <button
                        key={`pdf-border-${c.hex}`}
                        type="button"
                        onClick={() => {
                          setShapeStrokeColor(c.hex);
                          handleRecolorSelectedShapes({ strokeColor: c.hex });
                        }}
                        className={`w-5 h-5 rounded-full border-2 cursor-pointer transition-transform ${
                          shapeStrokeColor.toUpperCase() === c.hex.toUpperCase()
                            ? 'border-slate-900 scale-115 ring-1 ring-blue-400'
                            : 'border-slate-300 shadow-xs hover:scale-105'
                        }`}
                        style={{ backgroundColor: c.hex }}
                        title={`Border color: ${c.name}`}
                        aria-label={`Shape border color: ${c.name}`}
                      />
                    ))}
                    <label
                      className="w-5 h-5 rounded-full border border-slate-300 bg-gradient-to-tr from-rose-500 via-amber-400 to-blue-600 cursor-pointer overflow-hidden ml-0.5 shrink-0"
                      title="Custom border color"
                    >
                      <input
                        type="color"
                        value={shapeStrokeColor}
                        onChange={(e) => {
                          const nextHex = e.target.value;
                          setShapeStrokeColor(nextHex);
                          handleRecolorSelectedShapes({ strokeColor: nextHex });
                        }}
                        className="opacity-0 w-full h-full cursor-pointer"
                      />
                    </label>
                  </div>

                  {/* Shape Fill Mode (Clear / Tint / Solid) */}
                  <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5 gap-0.5">
                    {(
                      [
                        { id: 'transparent', label: 'Clear' },
                        { id: 'tinted', label: 'Tint' },
                        { id: 'solid', label: 'Solid' },
                      ] as const
                    ).map((mode) => (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => {
                          setShapeFillMode(mode.id);
                          const nextOpacity = mode.id === 'solid' ? 0.92 : mode.id === 'tinted' ? 0.22 : 0;
                          handleRecolorSelectedShapes({
                            fillColor: mode.id === 'transparent' ? 'transparent' : shapeFillColor,
                            fillOpacity: nextOpacity,
                          });
                        }}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                          shapeFillMode === mode.id
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>

                  {/* Shape Fill Color (All Basic Colors + Custom) */}
                  <div className="flex flex-wrap items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1">
                    <span className="font-semibold text-slate-600 text-[11px] mr-0.5">Fill:</span>
                    {SHAPE_COLORS.map((c) => (
                      <button
                        key={`pdf-fill-${c.hex}`}
                        type="button"
                        onClick={() => {
                          setShapeFillColor(c.hex);
                          const nextMode = shapeFillMode === 'transparent' ? 'tinted' : shapeFillMode;
                          if (shapeFillMode === 'transparent') setShapeFillMode('tinted');
                          handleRecolorSelectedShapes({
                            fillColor: c.hex,
                            fillOpacity: nextMode === 'solid' ? 0.92 : 0.22,
                          });
                        }}
                        className={`w-5 h-5 rounded-full border-2 cursor-pointer transition-transform ${
                          !shapeTransparentFill && shapeFillColor.toUpperCase() === c.hex.toUpperCase()
                            ? 'border-slate-900 scale-115 ring-1 ring-blue-400'
                            : 'border-slate-300 shadow-xs hover:scale-105'
                        }`}
                        style={{ backgroundColor: c.hex }}
                        title={`Fill color: ${c.name}`}
                        aria-label={`Shape fill color: ${c.name}`}
                      />
                    ))}
                    <label
                      className="w-5 h-5 rounded-full border border-slate-300 bg-gradient-to-tr from-rose-500 via-amber-400 to-blue-600 cursor-pointer overflow-hidden ml-0.5 shrink-0"
                      title="Custom fill color"
                    >
                      <input
                        type="color"
                        value={shapeFillColor}
                        onChange={(e) => {
                          const nextHex = e.target.value;
                          setShapeFillColor(nextHex);
                          const nextMode = shapeFillMode === 'transparent' ? 'tinted' : shapeFillMode;
                          if (shapeFillMode === 'transparent') setShapeFillMode('tinted');
                          handleRecolorSelectedShapes({
                            fillColor: nextHex,
                            fillOpacity: nextMode === 'solid' ? 0.92 : 0.22,
                          });
                        }}
                        className="opacity-0 w-full h-full cursor-pointer"
                      />
                    </label>
                  </div>

                  {/* Sticky Adjustable Form Size Controls for Squares / 1-Click Boxes */}
                  {(activeTool === 'square' || activeTool === 'quick-box') && (
                    <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1">
                      <span className="font-semibold text-slate-700">Square Size:</span>
                      <button
                        type="button"
                        onClick={() => handleAdjustSquareSize(formShapeSizes.squareSize - 4)}
                        className="w-6 h-6 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        title="Decrease square size"
                        aria-label="Decrease square size"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="range"
                        min={FORM_SHAPE_MIN_PT}
                        max={240}
                        value={Math.min(240, formShapeSizes.squareSize)}
                        onChange={(e) => handleAdjustSquareSize(Number(e.target.value))}
                        className="w-24 accent-blue-600 cursor-pointer"
                        aria-label="Square form size slider"
                      />
                      <button
                        type="button"
                        onClick={() => handleAdjustSquareSize(formShapeSizes.squareSize + 4)}
                        className="w-6 h-6 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        title="Increase square size"
                        aria-label="Increase square size"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={FORM_SHAPE_MIN_PT}
                        max={FORM_SHAPE_MAX_HEIGHT_PT}
                        value={formShapeSizes.squareSize}
                        onChange={(e) => handleAdjustSquareSize(Number(e.target.value))}
                        className="w-14 px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 font-mono text-slate-800 text-center tabular-nums"
                        aria-label="Square size in points"
                      />
                      <span className="text-slate-500 font-mono">pt</span>
                      <button
                        type="button"
                        onClick={() => handleRestoreDefaultFormSize('square')}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          formShapeSizes.squareSize !== DEFAULT_FORM_SHAPE_SIZES.squareSize
                            ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                        title={`Restore square/box size to initial default (${DEFAULT_FORM_SHAPE_SIZES.squareSize}pt)`}
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Restore Default</span>
                      </button>
                    </div>
                  )}

                  {/* Sticky Adjustable Form Size Controls for Circles / Ovals / 1-Click Circles */}
                  {(activeTool === 'circle' || activeTool === 'quick-circle') && (
                    <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1">
                      <span className="font-semibold text-slate-700">Circle Size:</span>
                      <button
                        type="button"
                        onClick={() =>
                          handleAdjustCircleSize(
                            formShapeSizes.circleWidth - 4,
                            formShapeSizes.circleHeight - 4
                          )
                        }
                        className="w-6 h-6 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        title="Decrease circle size"
                        aria-label="Decrease circle size"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="range"
                        min={FORM_SHAPE_MIN_PT}
                        max={240}
                        value={Math.min(240, Math.max(formShapeSizes.circleWidth, formShapeSizes.circleHeight))}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          handleAdjustCircleSize(v, v);
                        }}
                        className="w-24 accent-blue-600 cursor-pointer"
                        aria-label="Circle form size slider"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          handleAdjustCircleSize(
                            formShapeSizes.circleWidth + 4,
                            formShapeSizes.circleHeight + 4
                          )
                        }
                        className="w-6 h-6 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        title="Increase circle size"
                        aria-label="Increase circle size"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <span className="text-slate-500 font-semibold ml-0.5">W</span>
                      <input
                        type="number"
                        min={FORM_SHAPE_MIN_PT}
                        max={FORM_SHAPE_MAX_WIDTH_PT}
                        value={formShapeSizes.circleWidth}
                        onChange={(e) =>
                          handleAdjustCircleSize(
                            Number(e.target.value),
                            activeTool === 'quick-circle'
                              ? Number(e.target.value)
                              : formShapeSizes.circleHeight
                          )
                        }
                        className="w-14 px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 font-mono text-slate-800 text-center tabular-nums"
                        aria-label="Circle width in points"
                      />
                      {activeTool === 'circle' && (
                        <>
                          <span className="text-slate-500 font-semibold">H</span>
                          <input
                            type="number"
                            min={FORM_SHAPE_MIN_PT}
                            max={FORM_SHAPE_MAX_HEIGHT_PT}
                            value={formShapeSizes.circleHeight}
                            onChange={(e) =>
                              handleAdjustCircleSize(formShapeSizes.circleWidth, Number(e.target.value))
                            }
                            className="w-14 px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 font-mono text-slate-800 text-center tabular-nums"
                            aria-label="Circle height in points"
                          />
                        </>
                      )}
                      <span className="text-slate-500 font-mono">pt</span>
                      <button
                        type="button"
                        onClick={() => handleRestoreDefaultFormSize('circle')}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          formShapeSizes.circleWidth !== DEFAULT_FORM_SHAPE_SIZES.circleWidth ||
                          formShapeSizes.circleHeight !== DEFAULT_FORM_SHAPE_SIZES.circleHeight
                            ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                        title={`Restore circle size to initial default (${DEFAULT_FORM_SHAPE_SIZES.circleWidth}pt)`}
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Restore Default</span>
                      </button>
                    </div>
                  )}

                  {/* Sticky Adjustable Form Size Controls for Rectangles */}
                  {activeTool === 'rectangle' && (
                    <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1">
                      <span className="font-semibold text-slate-700">Rect Size:</span>
                      <span className="text-slate-500 font-semibold">W</span>
                      <button
                        type="button"
                        onClick={() =>
                          handleAdjustRectSize(formShapeSizes.rectWidth - 10, formShapeSizes.rectHeight)
                        }
                        className="w-6 h-6 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        title="Decrease rectangle width"
                        aria-label="Decrease rectangle width"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={FORM_SHAPE_MIN_PT}
                        max={FORM_SHAPE_MAX_WIDTH_PT}
                        value={formShapeSizes.rectWidth}
                        onChange={(e) =>
                          handleAdjustRectSize(Number(e.target.value), formShapeSizes.rectHeight)
                        }
                        className="w-14 px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 font-mono text-slate-800 text-center tabular-nums"
                        aria-label="Rectangle width in points"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          handleAdjustRectSize(formShapeSizes.rectWidth + 10, formShapeSizes.rectHeight)
                        }
                        className="w-6 h-6 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        title="Increase rectangle width"
                        aria-label="Increase rectangle width"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <span className="text-slate-500 font-semibold ml-1">H</span>
                      <button
                        type="button"
                        onClick={() =>
                          handleAdjustRectSize(formShapeSizes.rectWidth, formShapeSizes.rectHeight - 4)
                        }
                        className="w-6 h-6 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        title="Decrease rectangle height"
                        aria-label="Decrease rectangle height"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={FORM_SHAPE_MIN_PT}
                        max={FORM_SHAPE_MAX_HEIGHT_PT}
                        value={formShapeSizes.rectHeight}
                        onChange={(e) =>
                          handleAdjustRectSize(formShapeSizes.rectWidth, Number(e.target.value))
                        }
                        className="w-14 px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 font-mono text-slate-800 text-center tabular-nums"
                        aria-label="Rectangle height in points"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          handleAdjustRectSize(formShapeSizes.rectWidth, formShapeSizes.rectHeight + 4)
                        }
                        className="w-6 h-6 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        title="Increase rectangle height"
                        aria-label="Increase rectangle height"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <span className="text-slate-500 font-mono">pt</span>
                      <button
                        type="button"
                        onClick={() => handleRestoreDefaultFormSize('rectangle')}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          formShapeSizes.rectWidth !== DEFAULT_FORM_SHAPE_SIZES.rectWidth ||
                          formShapeSizes.rectHeight !== DEFAULT_FORM_SHAPE_SIZES.rectHeight
                            ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                        title={`Restore rectangle size to initial default (${DEFAULT_FORM_SHAPE_SIZES.rectWidth}×${DEFAULT_FORM_SHAPE_SIZES.rectHeight}pt)`}
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Restore Default</span>
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 pl-2 border-l border-slate-300">
                    <button
                      type="button"
                      onClick={() => handleUniformFormAlignOnPage('all')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs cursor-pointer"
                      title="Align all Squares & Circles into a uniform left column and left-align Top Line with Question 2+ lines below it (unlocked — move anything freely)"
                    >
                      <AlignLeft className="w-3.5 h-3.5" />
                      <span>Uniform Form Align (Shapes & Left Text)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUniformFormAlignOnPage('shapes-only')}
                      className="px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 font-semibold cursor-pointer"
                      title="Align all Squares and Circles on this page into a uniform column and size (unlocked)"
                    >
                      Align Squares & Circles
                    </button>
                    {preUniformPdfSnapshot && (
                      <button
                        type="button"
                        onClick={handleRestorePreUniformPdfLayout}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-950 font-bold cursor-pointer"
                        title="Restore previous freeform positions"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Restore Free Layout</span>
                      </button>
                    )}
                  </div>

                  <span className="text-slate-500">
                    {activeTool === 'quick-box' || activeTool === 'quick-circle'
                      ? 'Tap anywhere to stamp at your saved size. Uniform alignment is optional & never locks shapes.'
                      : 'Tap to stamp at your saved size, or drag to draw & lock in a new size.'}
                  </span>
                </div>
              )}

              {activeTool === 'pen' && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-semibold text-slate-700">Apple Pencil / Ink:</span>
                  <div className="flex flex-wrap items-center gap-1 bg-white border border-slate-200 rounded-lg px-1.5 py-1">
                    {BASIC_FONT_COLORS.map((c) => (
                      <button
                        key={`pen-${c.hex}`}
                        type="button"
                        onClick={() => setPenColor(c.hex)}
                        className={`w-5 h-5 rounded-full border-2 cursor-pointer transition-transform ${
                          penColor.toUpperCase() === c.hex.toUpperCase()
                            ? 'border-slate-900 scale-115 ring-1 ring-blue-400'
                            : 'border-slate-300 hover:scale-105'
                        }`}
                        style={{ backgroundColor: c.hex }}
                        title={`Ink color: ${c.label}`}
                        aria-label={`Ink color ${c.label}`}
                      />
                    ))}
                    <label
                      className="w-5 h-5 rounded-full border border-slate-300 bg-gradient-to-tr from-rose-500 via-amber-400 to-blue-600 cursor-pointer overflow-hidden ml-0.5 shrink-0"
                      title="Custom ink color"
                    >
                      <input
                        type="color"
                        value={penColor}
                        onChange={(e) => setPenColor(e.target.value)}
                        className="opacity-0 w-full h-full cursor-pointer"
                      />
                    </label>
                  </div>
                  <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                    <span>Width:</span>
                    <input
                      type="range"
                      min={1}
                      max={8}
                      step={0.4}
                      value={penWidth}
                      onChange={(e) => setPenWidth(Number(e.target.value))}
                      className="w-20 accent-blue-600"
                    />
                    <span className="font-mono text-[11px]">{penWidth.toFixed(1)}pt</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setAutoStraightenPen((v) => !v)}
                    className={`px-2.5 py-1 rounded-lg border font-bold cursor-pointer ${
                      autoStraightenPen
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Auto-Straighten Shapes: {autoStraightenPen ? 'ON' : 'OFF'}
                  </button>
                  <span className="text-slate-500">
                    Pressure-sensitive for Apple Pencil &amp; stylus. Draw rough lines, boxes, or circles to auto-snap!
                  </span>
                </div>
              )}

              {(activeTool === 'underline' || activeTool === 'strikethrough') && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-700">
                    {activeTool === 'underline' ? 'Underline' : 'Strikethrough'} Color:
                  </span>
                  <div className="flex flex-wrap items-center gap-1 bg-white border border-slate-200 rounded-lg px-1.5 py-1">
                    {BASIC_FONT_COLORS.map((c) => (
                      <button
                        key={`mk-${c.hex}`}
                        type="button"
                        onClick={() => setMarkupColor(c.hex)}
                        title={c.label}
                        className={`w-5 h-5 rounded-full border-2 cursor-pointer transition-transform ${
                          markupColor.toUpperCase() === c.hex.toUpperCase()
                            ? 'border-slate-900 scale-115 ring-1 ring-blue-400'
                            : 'border-slate-300 hover:scale-105'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                    <label
                      className="w-5 h-5 rounded-full border border-slate-300 bg-gradient-to-tr from-rose-500 via-amber-400 to-blue-600 cursor-pointer overflow-hidden ml-0.5 shrink-0"
                      title="Custom markup color"
                    >
                      <input
                        type="color"
                        value={markupColor}
                        onChange={(e) => setMarkupColor(e.target.value)}
                        className="opacity-0 w-full h-full cursor-pointer"
                      />
                    </label>
                  </div>
                  <span className="text-slate-500">Tap any text line or drag across words to mark up.</span>
                </div>
              )}

              {activeTool === 'sticky-note' && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-semibold text-slate-700">Sticky Note Color:</span>
                  {['#FEF08A', '#BBF7D0', '#BFDBFE', '#FBCFE8'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setStickyNoteColor(hex)}
                      className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                        stickyNoteColor === hex ? 'border-slate-900 scale-110' : 'border-slate-300'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <span className="text-slate-500">Tap anywhere on the page to drop a draggable sticky note.</span>
                </div>
              )}

              {activeTool === 'signature' && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenSignatureModal?.()}
                    className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
                  >
                    Open Signature Library / Draw New
                  </button>
                  {armedSignature && (
                    <>
                      <div className="h-8 px-2 bg-white border border-slate-200 rounded-lg flex items-center">
                        <img src={armedSignature.dataUrl} alt="Armed signature" className="max-h-6 object-contain" />
                      </div>
                      <button
                        type="button"
                        onClick={() => handlePlaceSignature(Math.max(1, currentPage || 1), 280, 560)}
                        className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
                      >
                        Drop on Page {Math.max(1, currentPage || 1)}
                      </button>
                    </>
                  )}
                  <span className="text-slate-500">
                    Or tap anywhere on the PDF page to stamp your reusable signature.
                  </span>
                </div>
              )}

              {activeTool === 'stamp' && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-700">Stamp:</span>
                  {STAMP_PRESETS.map((preset, idx) => (
                    <button
                      key={preset.text}
                      type="button"
                      onClick={() => {
                        setActiveStampPresetIdx(idx);
                        setCustomStampText('');
                      }}
                      className={`px-2 py-0.5 rounded border font-black text-[10px] tracking-wider cursor-pointer ${
                        activeStampPresetIdx === idx && !customStampText
                          ? 'ring-2 ring-blue-500 bg-white'
                          : 'bg-white/70 opacity-80 hover:opacity-100'
                      }`}
                      style={{ borderColor: preset.color, color: preset.color }}
                    >
                      {preset.text}
                    </button>
                  ))}
                  <input
                    type="text"
                    value={customStampText}
                    onChange={(e) => setCustomStampText(e.target.value)}
                    placeholder="Custom stamp text..."
                    className="px-2 py-1 rounded-md border border-slate-200 bg-white text-xs w-36"
                  />
                  <label className="inline-flex items-center gap-1 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stampIncludeDate}
                      onChange={(e) => setStampIncludeDate(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>Date</span>
                  </label>
                </div>
              )}

              {activeTool === 'redact' && (
                <div className="flex flex-wrap items-center gap-2 text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                  <span className="font-bold">Permanent Blackout Redaction:</span>
                  <span>
                    Drag across sensitive text or numbers. Clicking Apply Edits / Export permanently rasterizes redacted pages so hidden text cannot be copied or recovered.
                  </span>
                </div>
              )}

              {activeTool === 'measure' && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-semibold text-slate-700">Measurement Tool:</span>
                  <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => setMeasureKind('distance')}
                      className={`px-2.5 py-0.5 rounded font-bold cursor-pointer ${
                        measureKind === 'distance' ? 'bg-sky-600 text-white' : 'text-slate-600'
                      }`}
                    >
                      Distance
                    </button>
                    <button
                      type="button"
                      onClick={() => setMeasureKind('area')}
                      className={`px-2.5 py-0.5 rounded font-bold cursor-pointer ${
                        measureKind === 'area' ? 'bg-sky-600 text-white' : 'text-slate-600'
                      }`}
                    >
                      Area
                    </button>
                  </div>
                  <select
                    value={measureUnit}
                    onChange={(e) => setMeasureUnit(e.target.value as MeasureUnit)}
                    className="px-2 py-1 rounded-md border border-slate-200 bg-white font-semibold text-slate-700"
                  >
                    <option value="in">Inches (in)</option>
                    <option value="cm">Centimeters (cm)</option>
                    <option value="mm">Millimeters (mm)</option>
                    <option value="ft">Feet (ft)</option>
                    <option value="pt">Points (pt)</option>
                  </select>
                  <label className="inline-flex items-center gap-1 font-semibold text-slate-700">
                    <span>Scale ×</span>
                    <input
                      type="number"
                      min={0.01}
                      max={10000}
                      step={0.5}
                      value={measureScale}
                      onChange={(e) => setMeasureScale(Math.max(0.01, Number(e.target.value) || 1))}
                      className="w-16 px-1.5 py-0.5 rounded border border-slate-200 bg-white font-mono text-center"
                    />
                  </label>
                  <span className="text-slate-500">Drag on the page to measure {measureKind}.</span>
                </div>
              )}

              {activeTool === 'type' && (
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={typingFontFamily}
                    onChange={(e) => setTypingFontFamily(e.target.value)}
                    className="px-2.5 py-1 rounded-md border border-indigo-200 bg-indigo-50/70 font-semibold text-indigo-900"
                    title="Choose Standard Print or Cursive font for typing on PDF"
                  >
                    {CURSIVE_FONT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {/* Colored Fonts Swatches for Direct PDF Typing */}
                  <div className="flex flex-wrap items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-1" title="Font Color">
                    <span className="text-[11px] font-extrabold pr-0.5 select-none" style={{ color: typingFontColor === '#FFFFFF' ? '#475569' : typingFontColor }}>
                      A
                    </span>
                    {BASIC_FONT_COLORS.map((c) => (
                      <button
                        key={`type-col-${c.hex}`}
                        type="button"
                        onClick={() => setTypingFontColor(c.hex)}
                        title={`Font color: ${c.label}`}
                        aria-label={`Font color: ${c.label}`}
                        className={`w-5 h-5 rounded-full border-2 cursor-pointer transition-transform ${
                          typingFontColor.toUpperCase() === c.hex.toUpperCase()
                            ? 'border-slate-900 scale-115 ring-1 ring-blue-400'
                            : 'border-slate-300 hover:scale-105'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                    <label
                      className="w-5 h-5 rounded-full border border-slate-300 bg-gradient-to-tr from-rose-500 via-amber-400 to-blue-600 cursor-pointer overflow-hidden ml-0.5 shrink-0"
                      title="Custom font color"
                    >
                      <input
                        type="color"
                        value={typingFontColor}
                        onChange={(e) => setTypingFontColor(e.target.value)}
                        className="opacity-0 w-full h-full cursor-pointer"
                      />
                    </label>
                  </div>
                  <label className="inline-flex items-center space-x-1.5 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoDoubleSpace}
                      onChange={(e) => setAutoDoubleSpace(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>Auto Double-Space</span>
                  </label>
                  <select
                    value={lineSpacing}
                    onChange={(e) => setLineSpacing(Number(e.target.value))}
                    className="px-2 py-1 rounded-md border border-slate-200 bg-white font-semibold text-slate-700"
                    title="Line spacing multiplier"
                  >
                    <option value={1.0}>1.0x Single</option>
                    <option value={1.5}>1.5x Spacing</option>
                    <option value={2.0}>2.0x Double</option>
                    <option value={2.5}>2.5x Wide</option>
                    <option value={3.0}>3.0x Triple</option>
                  </select>
                  <select
                    value={typingFontSize}
                    onChange={(e) => setTypingFontSize(Number(e.target.value))}
                    className="px-2 py-1 rounded-md border border-slate-200 bg-white font-semibold text-slate-700"
                    title="Font size"
                  >
                    <option value={11}>11pt</option>
                    <option value={13}>13pt</option>
                    <option value={16}>16pt</option>
                    <option value={20}>20pt</option>
                  </select>
                  <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5">
                    {(
                      [
                        { id: 'left', icon: AlignLeft },
                        { id: 'center', icon: AlignCenter },
                        { id: 'right', icon: AlignRight },
                        { id: 'justify', icon: AlignJustify },
                      ] as const
                    ).map((al) => {
                      const Icon = al.icon;
                      return (
                        <button
                          key={al.id}
                          type="button"
                          onClick={() => setTextAlign(al.id)}
                          className={`p-1 rounded-md cursor-pointer ${
                            textAlign === al.id ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                          }`}
                          title={`Align ${al.id}`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </button>
                      );
                    })}
                  </div>
                  <label className="inline-flex items-center space-x-1.5 font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={snapMarginGrid}
                      onChange={(e) => setSnapMarginGrid(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>Snap Margin</span>
                  </label>
                  <span className="text-slate-500">Click anywhere on the PDF page to edit & type in Print or Cursive.</span>
                </div>
              )}

              {activeTool === 'select' && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSelectAllShapesOnCurrentPage}
                    className="px-2.5 py-1 rounded-md bg-white hover:bg-slate-100 border border-slate-200 font-semibold text-slate-700 cursor-pointer"
                  >
                    Select Page Shapes
                  </button>
                  {selectedShapeObjects.length >= 1 && (() => {
                    const primary = selectedShapeObjects[0];
                    const curW = Math.round(primary.width);
                    const curH = Math.round(primary.height);
                    const applySelectedDims = (nextW: number, nextH: number) => {
                      const clampedW = clampFormShapeDimension(nextW, FORM_SHAPE_MAX_WIDTH_PT);
                      const clampedH = clampFormShapeDimension(nextH, FORM_SHAPE_MAX_HEIGHT_PT);
                      selectedShapeObjects.forEach((sh) => {
                        studioRef.current.resizeShape(selectedPage, sh.id, {
                          width: clampedW,
                          height: clampedH,
                        });
                      });
                      setFormShapeSizes((prev) => {
                        if (primary.geometry === 'ellipse') {
                          return { ...prev, circleWidth: clampedW, circleHeight: clampedH };
                        }
                        if (Math.abs(clampedW - clampedH) <= 2) {
                          return {
                            ...prev,
                            squareSize: clampFormShapeDimension(clampedW, FORM_SHAPE_MAX_HEIGHT_PT),
                          };
                        }
                        return { ...prev, rectWidth: clampedW, rectHeight: clampedH };
                      });
                      setStudioTick((t) => t + 1);
                    };

                    return (
                      <>
                        <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1">
                          <span className="font-semibold text-slate-700">Size:</span>
                          <span className="text-slate-500 font-semibold">W</span>
                          <button
                            type="button"
                            onClick={() => applySelectedDims(curW - 4, curH)}
                            className="w-6 h-6 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                            aria-label="Decrease selected shape width"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            min={FORM_SHAPE_MIN_PT}
                            max={FORM_SHAPE_MAX_WIDTH_PT}
                            value={curW}
                            onChange={(e) => applySelectedDims(Number(e.target.value), curH)}
                            className="w-14 px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 font-mono text-slate-800 text-center tabular-nums"
                            aria-label="Selected shape width"
                          />
                          <button
                            type="button"
                            onClick={() => applySelectedDims(curW + 4, curH)}
                            className="w-6 h-6 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                            aria-label="Increase selected shape width"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <span className="text-slate-500 font-semibold ml-0.5">H</span>
                          <button
                            type="button"
                            onClick={() => applySelectedDims(curW, curH - 4)}
                            className="w-6 h-6 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                            aria-label="Decrease selected shape height"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            min={FORM_SHAPE_MIN_PT}
                            max={FORM_SHAPE_MAX_HEIGHT_PT}
                            value={curH}
                            onChange={(e) => applySelectedDims(curW, Number(e.target.value))}
                            className="w-14 px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 font-mono text-slate-800 text-center tabular-nums"
                            aria-label="Selected shape height"
                          />
                          <button
                            type="button"
                            onClick={() => applySelectedDims(curW, curH + 4)}
                            className="w-6 h-6 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                            aria-label="Increase selected shape height"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <span className="text-slate-500 font-mono">pt</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSnapSelectedShape('square')}
                          className="px-2.5 py-1 rounded-md bg-white hover:bg-blue-50 border border-slate-200 font-semibold text-slate-700 cursor-pointer"
                        >
                          Snap Square
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSnapSelectedShape('circle')}
                          className="px-2.5 py-1 rounded-md bg-white hover:bg-blue-50 border border-slate-200 font-semibold text-slate-700 cursor-pointer"
                        >
                          Snap Circle
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRestoreDefaultFormSize('all')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 border border-amber-300 font-semibold text-amber-800 cursor-pointer"
                          title="Restore selected shape and form shape tools back to default size"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Restore Default</span>
                        </button>
                      </>
                    );
                  })()}
                  {selectedShapeObjects.length >= 2 && (
                    <div className="flex flex-wrap items-center gap-1 pl-2 border-l border-slate-300">
                      <span className="font-semibold text-slate-500 mr-1">
                        Align ({selectedShapeObjects.length}):
                      </span>
                      {(
                        [
                          { id: 'align-left', label: 'Left' },
                          { id: 'align-top', label: 'Top' },
                          { id: 'distribute-vertical', label: 'Dist. Vertical' },
                          { id: 'distribute-horizontal', label: 'Dist. Horiz.' },
                          { id: 'match-size', label: 'Match Size' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleAlignSelectedShapes(m.id)}
                          className="px-2 py-1 rounded-md bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 font-semibold cursor-pointer"
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {selectedShapeObjects.length === 0 && (
                    <span className="text-slate-500">
                      Click a shape to move or resize (resizing remembers your preferred size). Shift+click multiple shapes to align form boxes.
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Visual Page Thumbnails Drawer */}
      <PdfPageThumbnailsDrawer
        isOpen={showThumbnailsDrawer}
        pdfDoc={pdfDoc}
        numPages={numPages}
        currentPage={Math.max(1, currentPage || 1)}
        onClose={() => setShowThumbnailsDrawer(false)}
        onJumpToPage={(pageNum) => {
          jumpToPageAndOffset(pageNum);
          setShowThumbnailsDrawer(false);
        }}
        onOpenPageManager={onOpenPageManager}
      />

      {/* Main Viewer Body */}
      {viewMode === 'reflow' ? (
        <PdfLiquidReflowView
          pdfDoc={pdfDoc}
          numPages={numPages}
          readingStyle={readingStyle}
          onJumpToOriginalPage={(pageNum: number) => {
            setViewMode('scroll');
            jumpToPageAndOffset(pageNum);
          }}
          onRunOfflineOcr={() => void handleRunOfflineOcr('page')}
          isRunningOcr={isRunningPdfOcr}
          onCopyText={(txt: string) => {
            void navigator.clipboard?.writeText(txt);
            onNotify?.('Copied text to clipboard!', 'success');
          }}
        />
      ) : useDesktopNativeIframe ? (
        <div className="w-full max-w-5xl bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden flex flex-col">
          <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700">Native Browser PDF View — {fileName}</span>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => {
                  if (isVaultEncrypted && onDownloadVaultEncrypted) {
                    onDownloadVaultEncrypted();
                    return;
                  }
                  triggerDownload(fileBlob, fileName);
                  onNotify?.(`Saved "${fileName}" to your Downloads folder!`, 'success');
                }}
                className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isVaultEncrypted ? 'Download Encrypted PDF' : 'Download Native PDF'}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('scroll')}
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold cursor-pointer"
              >
                Back to HD Scroll Reader
              </button>
            </div>
          </div>
          <iframe
            src={safeNativeBlobUrl}
            title={fileName}
            style={{ filter: readingFilter }}
            className="w-full h-[78vh] border-0 transition-all duration-200"
          />
        </div>
      ) : loading ? (
        <div className="bg-white rounded-2xl shadow-lg border border-slate-200 px-10 py-16 flex flex-col items-center space-y-3">
          <RefreshCw className="w-7 h-7 text-blue-600 animate-spin" />
          <p className="text-sm font-semibold text-slate-800">Opening PDF…</p>
        </div>
      ) : pdfPasswordRequired ? (
        <div className="bg-white rounded-2xl shadow-lg border border-amber-200 p-8 text-center space-y-4 max-w-md w-full">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto text-amber-600">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">Password-Protected PDF</h3>
            <p className="text-xs text-slate-500 mt-1">
              <strong>{fileName}</strong> is encrypted. Enter its password to unlock and view it.
            </p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!pdfPasswordInput.trim()) {
                setPdfPasswordError('Please enter the PDF password.');
                return;
              }
              setPdfPasswordError('');
              setSubmittedPdfPassword(pdfPasswordInput);
            }}
            className="space-y-3"
          >
            <input
              type="password"
              value={pdfPasswordInput}
              onChange={(e) => setPdfPasswordInput(e.target.value)}
              placeholder="Enter PDF password..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-blue-600"
              autoFocus
            />
            {pdfPasswordError && <p className="text-xs text-red-600 font-semibold">{pdfPasswordError}</p>}
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="submit"
                className="flex-1 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold cursor-pointer"
              >
                Unlock PDF
              </button>
              {fileBlob && (
                <button
                  type="button"
                  onClick={() => {
                    if (isVaultEncrypted && onDownloadVaultEncrypted) {
                      onDownloadVaultEncrypted();
                      return;
                    }
                    triggerDownload(fileBlob, fileName);
                    onNotify?.(`Downloaded encrypted "${fileName}" — remains password-protected.`, 'success');
                  }}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-semibold inline-flex items-center justify-center space-x-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isVaultEncrypted ? 'Download Encrypted PDF' : 'Download Encrypted'}</span>
                </button>
              )}
            </div>
          </form>
        </div>
      ) : error || !pdfDoc ? (
        <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-10 text-center space-y-3 max-w-md">
          <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
          <p className="text-sm font-semibold text-slate-800">{error || 'Unable to display PDF.'}</p>
          {fileBlob && (
            <button
              type="button"
              onClick={() => {
                if (isVaultEncrypted && onDownloadVaultEncrypted) {
                  onDownloadVaultEncrypted();
                  return;
                }
                triggerDownload(fileBlob, fileName);
                onNotify?.(`Saved "${fileName}" to your Downloads folder!`, 'success');
              }}
              className="px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-semibold cursor-pointer"
            >
              {isVaultEncrypted ? 'Download Encrypted PDF' : 'Download PDF to Open Natively'}
            </button>
          )}
        </div>
      ) : (
        <div
          className="w-full flex flex-col items-center space-y-6 pb-10"
          onPointerDown={(e) => {
            const target = e.target as HTMLElement | null;
            if (target?.closest('[data-pdf-floating-stepper="true"]')) return;
            if (searchHighlightVisible) {
              onDismissSearchHighlight?.();
            }
            if (focusedHighlightId) {
              setFocusedHighlightId(null);
            }
          }}
        >
          {viewMode === 'single' && numPages > 1 && (
            <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl px-3 py-2 flex items-center justify-between shadow-xs text-xs">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => onPageChangeRef.current(Math.max(1, currentPage - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 font-bold cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous Page</span>
              </button>
              <span className="font-bold text-slate-700">
                Single Page Mode — Page {Math.max(1, currentPage)} of {numPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= numPages}
                onClick={() => onPageChangeRef.current(Math.min(numPages, currentPage + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white font-bold cursor-pointer"
              >
                <span>Next Page</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
          {viewMode === 'native' && (
            <div className="w-full max-w-5xl bg-blue-50/90 border border-blue-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-col">
                <span className="font-bold text-blue-950">Native Mobile PDF View</span>
                <span className="text-[11px] text-blue-700">
                  Clean continuous document view with selectable text, or open directly in your device&apos;s PDF app.
                </span>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => {
                    if (isVaultEncrypted && onDownloadVaultEncrypted) {
                      onDownloadVaultEncrypted();
                      return;
                    }
                    triggerDownload(fileBlob, fileName);
                    onNotify?.(`Saving "${fileName}" to your phone's Downloads folder!`, 'success');
                  }}
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isVaultEncrypted ? 'Download Encrypted PDF' : 'Open / Save in Phone PDF App'}</span>
                </button>
              </div>
            </div>
          )}
          {(() => {
            const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
            const slotBaseW = viewportW < 768 ? Math.max(280, viewportW - 36) : Math.min(840, viewportW - 96);
            const slotWidth = Math.round(slotBaseW * (zoomLevel / 100));
            const totalSlots = Math.min(numPages, Math.max(mountedPageCount, Math.min(numPages, 3)));
            const isStudioActiveForPages = showStudioTools && viewMode !== 'native';
            const pageNumbersToRender =
              viewMode === 'single'
                ? [Math.max(1, Math.min(numPages || 1, currentPage || 1))]
                : Array.from({ length: totalSlots }, (_, idx) => idx + 1);
            return pageNumbersToRender.map((pNum) => {
              const idx = pNum - 1;
              const isTtsTargetPage = Boolean(
                ttsFollowAlong?.active && (ttsFollowAlong.targetPageNumber || 1) === pNum
              );
              const isInWindow =
                viewMode === 'single' ? true : visiblePages.has(pNum) || isTtsTargetPage;
              const rawAnnotations = studioRef.current.getPageAnnotations(pNum);
              const rawTextBlocks = studioRef.current.getPageTextBlocks(pNum);
              const pageAnnotations = rawAnnotations.length > 0 ? rawAnnotations : EMPTY_ANNOTATIONS;
              const pageTextBlocks = rawTextBlocks.length > 0 ? rawTextBlocks : EMPTY_TEXT_BLOCKS;
              return (
                <div
                  key={`${fileName}-${fileBlob.size}-slot-${pNum}`}
                  data-page-number={pNum}
                  ref={getPageSlotRef(pNum)}
                  className="w-full flex flex-col items-center"
                >
                  {isInWindow ? (
                    <PdfPageCanvas
                      pdf={pdfDoc}
                      renderQueue={renderQueueRef.current!}
                      pageNumber={pNum}
                      totalPages={numPages}
                      defaultAspectRatio={defaultAspectRatio}
                      inWindow={isInWindow}
                      zoomLevel={zoomLevel}
                      rotation={rotation}
                      readingFilter={readingFilter}
                      studioActive={isStudioActiveForPages && isInWindow}
                      activeTool={isStudioActiveForPages && isInWindow ? activeTool : 'select'}
                      annotations={pageAnnotations}
                      textBlocks={pageTextBlocks}
                      selectedIds={selectedPage === pNum && selectedIds.length > 0 ? selectedIds : EMPTY_IDS}
                      focusedHighlightId={focusedHighlightId}
                      highlightColor={highlightColor}
                      highlightLabel={highlightLabel}
                      shapeStrokeColor={shapeStrokeColor}
                      shapeFillColor={shapeFillColor}
                      shapeFillOpacity={shapeFillOpacity}
                      shapeTransparentFill={shapeTransparentFill}
                      formShapeSizes={formShapeSizes}
                      typingFontSize={typingFontSize}
                      typingFontFamily={typingFontFamily}
                      typingFontColor={typingFontColor}
                      penColor={penColor}
                      penWidth={penWidth}
                      autoStraightenPen={autoStraightenPen}
                      markupColor={markupColor}
                      measureKind={measureKind}
                      measureUnit={measureUnit}
                      measureScale={measureScale}
                      inkStrokes={inkStrokes.filter((s) => s.pageNumber === pNum)}
                      textMarkups={textMarkups.filter((m) => m.pageNumber === pNum)}
                      stickyNotes={stickyNotes.filter((n) => n.pageNumber === pNum)}
                      stampItems={stampItems.filter((s) => s.pageNumber === pNum)}
                      signaturePlacements={signaturePlacements.filter((s) => s.pageNumber === pNum)}
                      redactionBoxes={redactionBoxes.filter((r) => r.pageNumber === pNum)}
                      measurements={measurements.filter((m) => m.pageNumber === pNum)}
                      formFields={detectedFormFields.filter((f) => f.pageNumber === pNum)}
                      activeFormFieldId={activeFormFieldId}
                      formFillerActive={formFillerActive}
                      formFillerMarkStyle={formFillerMarkStyle}
                      onRegisterPageSurface={handleRegisterPageSurface}
                      onAddInkStroke={handleAddInkStroke}
                      onDeleteInkStroke={handleDeleteInkStroke}
                      onAddTextMarkup={handleAddTextMarkup}
                      onDeleteTextMarkup={handleDeleteTextMarkup}
                      onAddStickyNote={handleAddStickyNote}
                      onUpdateStickyNote={handleUpdateStickyNote}
                      onDeleteStickyNote={handleDeleteStickyNote}
                      onPlaceStamp={handlePlaceStamp}
                      onUpdateStamp={handleUpdateStamp}
                      onDeleteStamp={handleDeleteStamp}
                      onPlaceSignature={handlePlaceSignature}
                      onUpdateSignature={handleUpdateSignature}
                      onDeleteSignature={handleDeleteSignature}
                      onAddRedaction={handleAddRedaction}
                      onDeleteRedaction={handleDeleteRedaction}
                      onAddMeasurement={handleAddMeasurement}
                      onDeleteMeasurement={handleDeleteMeasurement}
                      onUpdateFormField={handleUpdateFormField}
                      onFocusFormField={handleFocusFormField}
                      onStepFormField={handleStepFormField}
                      onStampFormSignatureField={handleStampFormSignatureField}
                      onSelectAnnotation={handleSelectAnnotation}
                      onClearSelection={handleClearSelection}
                      onCreateDragAnnotation={handleCreateDragAnnotation}
                      onQuickPlaceShape={handleQuickPlaceShape}
                      onUpsertInlineTextBlock={handleUpsertInlineTextBlock}
                      onMoveAnnotation={handleMoveAnnotation}
                      onResizeShape={handleResizeShape}
                      extractedText={extractedPages?.[idx]}
                      signature={signatures.length > 0 ? signatures.find((s) => s.page === pNum) : undefined}
                      onPageRendered={handlePageRendered}
                      onNotify={onNotify}
                      registerPageElement={registerPageElement}
                      qualityRate={qualityRate}
                      currentPage={currentPage}
                      renderEpoch={renderEpoch}
                      isFastScrollingRef={isFastScrollingRef}
                      searchHighlightQuery={searchHighlightVisible ? searchQuery : ''}
                      activeSearchOccurrenceOnPage={
                        searchHighlightVisible &&
                        activeSearchOccurrence &&
                        activeSearchOccurrence.pageNumber === pNum
                          ? activeSearchOccurrence.occurrenceOnPage
                          : -1
                      }
                      searchScrollNonce={pageSearchScrollNonce}
                      totalSearchMatches={searchOccurrences.length}
                      globalSearchMatchIdx={activeSearchOccurrence ? activeSearchOccurrence.safeIdx : 0}
                      onStepSearchMatch={onStepSearchMatch}
                      onDismissSearchHighlight={onDismissSearchHighlight}
                      totalHighlightsCount={
                        filteredPdfHighlights.length > 0 ? filteredPdfHighlights.length : allHighlights.length
                      }
                      focusedHighlightIdx={focusedHighlightIdx}
                      onStepHighlight={handleStepPdfHighlight}
                      onDismissFocusedHighlight={() => setFocusedHighlightId(null)}
                      onCopyAllPages={handleCopyAllPages}
                      ttsFollowAlong={ttsFollowAlong}
                      onAutoDisableFollowAlong={onAutoDisableFollowAlong}
                    />
                  ) : (
                    <div
                      className={`bg-white rounded-2xl shadow-md border border-slate-200 overflow-hidden ${zoomLevel > 100 ? '' : 'max-w-full'}`}
                    >
                      <div className="px-4 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                        Page {pNum} of {numPages}
                      </div>
                      <div
                        className="bg-white flex items-center justify-center text-xs text-slate-300"
                        style={{
                          width: `${slotWidth}px`,
                          maxWidth: zoomLevel > 100 ? 'none' : '100%',
                          aspectRatio: String(defaultAspectRatio),
                        }}
                      >
                        Page {pNum}
                      </div>
                    </div>
                  )}
                </div>
              );
            });
          })()}
        </div>
      )}
    </div>
  );
};

interface PdfViewerErrorBoundaryState {
  hasError: boolean;
}

export class PdfViewerErrorBoundary extends React.Component<
  { children: React.ReactNode; resetKey?: string },
  PdfViewerErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode; resetKey?: string }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): PdfViewerErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidUpdate(prevProps: { resetKey?: string }) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  override componentDidCatch(error: unknown) {
    console.error('PdfViewer recovered from error:', error);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-8 text-center space-y-3 max-w-md mx-auto my-8">
          <AlertCircle className="w-8 h-8 text-amber-500 mx-auto" />
          <p className="text-sm font-semibold text-slate-800">
            The PDF viewer ran low on memory and recovered safely.
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold cursor-pointer"
          >
            Reload PDF View
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
