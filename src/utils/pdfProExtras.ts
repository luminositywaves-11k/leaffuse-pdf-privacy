// src/utils/pdfProExtras.ts
// Offline Pro PDF Studio data models & pure utilities:
// - Apple Pencil / pointer pressure-sensitive Ink strokes + Auto-Straighten shape recognizer
// - Underline & Strikethrough text markups
// - Sticky Notes
// - Stamps (Approved, Confidential, Draft, Reviewed, Paid, Final, Urgent, Custom)
// - Reusable Signature Library (localStorage) + Placed Signatures
// - Permanent Redaction Blackout Boxes
// - Distance & Area Measurement Tools (calibrated units & scale)
// - Liquid Mode Text Reflow builder
// - Automatic Last Reading Position persistence

export interface InkPoint {
  x: number; // PDF points
  y: number; // PDF points
  pressure: number; // 0.1..1.0 (Apple Pencil / PointerEvent.pressure)
}

export type PdfInkPoint = InkPoint;

export type AutoStraightenedShape =
  | {
      type: 'line';
      kind: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      snappedPoints: InkPoint[];
    }
  | {
      type: 'rect';
      kind: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      snappedPoints: InkPoint[];
      rectBounds: { x: number; y: number; width: number; height: number };
    }
  | {
      type: 'ellipse';
      kind: 'ellipse';
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      snappedPoints: InkPoint[];
      rectBounds: { x: number; y: number; width: number; height: number };
    };

export interface PdfInkStroke {
  id: string;
  pageNumber: number;
  points: InkPoint[];
  color: string;
  baseWidth: number;
  opacity?: number;
  autoStraightened?: AutoStraightenedShape;
  autoStraightenedKind?: 'line' | 'rect' | 'ellipse';
  rectBounds?: { x: number; y: number; width: number; height: number };
}

export interface PdfTextMarkup {
  id: string;
  pageNumber: number;
  kind: 'underline' | 'strikethrough';
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  thickness?: number;
}

export interface PdfStickyNote {
  id: string;
  pageNumber: number;
  x: number;
  y: number;
  color: string;
  title?: string;
  body?: string;
  text?: string;
  isOpen?: boolean;
  createdAt?: number;
}

export interface PdfStampItem {
  id: string;
  pageNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  subtext?: string;
  dateText?: string;
  color: string;
  rotationDeg: number;
}

export interface PdfSignaturePlacement {
  id: string;
  pageNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
  dataUrl: string;
  label?: string;
}

export interface PdfRedactionBox {
  id: string;
  pageNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
  reason?: string;
}

export type MeasureUnit = 'in' | 'cm' | 'mm' | 'ft' | 'pt';

export interface PdfMeasurementItem {
  id: string;
  pageNumber: number;
  kind: 'distance' | 'area';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  unit: MeasureUnit;
  scaleFactor: number; // e.g. 1 = true PDF 72dpi scale
  color?: string;
}

export interface SavedSignatureItem {
  id: string;
  label: string;
  dataUrl: string;
  kind: 'drawn' | 'cursive' | 'printed';
  createdAt: number;
}

export const STAMP_PRESETS = [
  { id: 'approved', text: 'APPROVED', color: '#059669' },
  { id: 'confidential', text: 'CONFIDENTIAL', color: '#DC2626' },
  { id: 'draft', text: 'DRAFT', color: '#2563EB' },
  { id: 'reviewed', text: 'REVIEWED', color: '#7C3AED' },
  { id: 'paid', text: 'PAID', color: '#047857' },
  { id: 'final', text: 'FINAL', color: '#0F172A' },
  { id: 'urgent', text: 'URGENT', color: '#EA580C' },
  { id: 'void', text: 'VOID', color: '#B91C1C' },
] as const;

export const CURSIVE_FONT_OPTIONS = [
  { id: 'sans', label: 'Standard Print', value: 'Helvetica, sans-serif', cssFamily: 'system-ui, -apple-system, sans-serif' },
  { id: 'font-cursive-dancing', label: 'Dancing Script', value: '"Dancing Script", cursive', cssFamily: '"Dancing Script", cursive' },
  { id: 'font-cursive-caveat', label: 'Caveat Hand', value: '"Caveat", cursive', cssFamily: '"Caveat", cursive' },
  { id: 'font-cursive-vibes', label: 'Great Vibes', value: '"Great Vibes", cursive', cssFamily: '"Great Vibes", cursive' },
  { id: 'font-cursive-satisfy', label: 'Satisfy Script', value: '"Satisfy", cursive', cssFamily: '"Satisfy", cursive' },
] as const;

export interface BasicFontColorOption {
  hex: string;
  label: string;
}

/**
 * Complete set of basic font & ink colors shared across Composer, PDF Typing,
 * Easy Form Filler, Signatures, Annotations, and Watermarks.
 */
export const BASIC_FONT_COLORS: readonly BasicFontColorOption[] = [
  { hex: '#0F172A', label: 'Black' },
  { hex: '#64748B', label: 'Gray' },
  { hex: '#DC2626', label: 'Red' },
  { hex: '#EA580C', label: 'Orange' },
  { hex: '#CA8A04', label: 'Yellow' },
  { hex: '#16A34A', label: 'Green' },
  { hex: '#0891B2', label: 'Teal' },
  { hex: '#2563EB', label: 'Blue' },
  { hex: '#1E3A8A', label: 'Navy' },
  { hex: '#7C3AED', label: 'Purple' },
  { hex: '#DB2777', label: 'Pink' },
  { hex: '#92400E', label: 'Brown' },
  { hex: '#FFFFFF', label: 'White' },
] as const;

/**
 * Converts a CSS hex color string (#RRGGBB or #RGB) to normalized 0..1 RGB components for pdf-lib.
 */
export function hexColorToPdfRgb(hex?: string | null): [number, number, number] {
  if (!hex) return [0.06, 0.09, 0.16];
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const n = parseInt(clean, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return [r, g, b];
  }
  return [0.06, 0.09, 0.16];
}

/**
 * Recognizes if a freehand pen stroke is nearly a straight line, a closed circle/oval,
 * or a closed rectangle, and snaps it cleanly when Auto-Straighten is ON.
 */
export function tryAutoStraightenStroke(points: InkPoint[]): AutoStraightenedShape | null {
  if (points.length < 4) return null;

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  let pathLength = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
    if (i > 0) {
      pathLength += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
    }
  }

  const bw = maxX - minX;
  const bh = maxY - minY;
  const diag = Math.hypot(bw, bh);
  if (diag < 16 || pathLength < 16) return null;

  const first = points[0];
  const last = points[points.length - 1];
  const endDist = Math.hypot(last.x - first.x, last.y - first.y);

  // 1. Straight line check: path length closely matches chord length & low perpendicular deviation
  if (endDist > 18 && pathLength / endDist < 1.14) {
    let maxPerp = 0;
    const dx = last.x - first.x;
    const dy = last.y - first.y;
    for (const p of points) {
      const perp = Math.abs(dy * p.x - dx * p.y + last.x * first.y - last.y * first.x) / endDist;
      if (perp > maxPerp) maxPerp = perp;
    }
    if (maxPerp <= Math.max(8, endDist * 0.08)) {
      // Snap nearly horizontal/vertical lines cleanly to exact 0°/90°
      let ex = last.x;
      let ey = last.y;
      const angleDeg = Math.abs((Math.atan2(ey - first.y, ex - first.x) * 180) / Math.PI);
      if (angleDeg < 6 || angleDeg > 174) ey = first.y;
      else if (Math.abs(angleDeg - 90) < 6) ex = first.x;
      return {
        type: 'line',
        kind: 'line',
        x1: first.x,
        y1: first.y,
        x2: ex,
        y2: ey,
        snappedPoints: [
          { x: first.x, y: first.y, pressure: 0.55 },
          { x: ex, y: ey, pressure: 0.55 },
        ],
      };
    }
  }

  // 2. Closed shape check (Circle/Oval vs Rectangle)
  if (bw >= 18 && bh >= 18 && endDist <= Math.max(28, diag * 0.32)) {
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const rx = bw / 2;
    const ry = bh / 2;

    // Measure radial consistency for ellipse fit vs box perimeter fit
    let ellipseErrSum = 0;
    let rectErrSum = 0;
    for (const p of points) {
      const normR = Math.hypot((p.x - cx) / Math.max(1, rx), (p.y - cy) / Math.max(1, ry));
      ellipseErrSum += Math.abs(normR - 1);

      const dEdge = Math.min(
        Math.abs(p.x - minX),
        Math.abs(p.x - maxX),
        Math.abs(p.y - minY),
        Math.abs(p.y - maxY)
      );
      rectErrSum += dEdge / Math.max(1, Math.min(rx, ry));
    }
    const meanEllipseErr = ellipseErrSum / points.length;
    const meanRectErr = rectErrSum / points.length;

    if (meanEllipseErr < 0.22 && meanEllipseErr < meanRectErr * 1.05) {
      const snappedPoints: InkPoint[] = [];
      const steps = 40;
      for (let i = 0; i <= steps; i++) {
        const theta = (i / steps) * Math.PI * 2;
        snappedPoints.push({
          x: cx + Math.cos(theta) * rx,
          y: cy + Math.sin(theta) * ry,
          pressure: 0.55,
        });
      }
      return {
        type: 'ellipse',
        kind: 'ellipse',
        cx,
        cy,
        rx,
        ry,
        snappedPoints,
        rectBounds: { x: minX, y: minY, width: bw, height: bh },
      };
    }

    if (meanRectErr < 0.22) {
      return {
        type: 'rect',
        kind: 'rect',
        x: minX,
        y: minY,
        w: bw,
        h: bh,
        snappedPoints: [
          { x: minX, y: minY, pressure: 0.55 },
          { x: maxX, y: minY, pressure: 0.55 },
          { x: maxX, y: maxY, pressure: 0.55 },
          { x: minX, y: maxY, pressure: 0.55 },
          { x: minX, y: minY, pressure: 0.55 },
        ],
        rectBounds: { x: minX, y: minY, width: bw, height: bh },
      };
    }
  }

  return null;
}

/**
 * Formats a measurement (distance or rectangular area) from PDF points (72 pt = 1 inch).
 */
export function formatPdfMeasurement(item: PdfMeasurementItem): string {
  const dxPt = Math.abs(item.x2 - item.x1);
  const dyPt = Math.abs(item.y2 - item.y1);
  const scale = item.scaleFactor > 0 ? item.scaleFactor : 1;

  const ptToUnit = (pts: number): number => {
    const inches = (pts / 72) * scale;
    switch (item.unit) {
      case 'in':
        return inches;
      case 'ft':
        return inches / 12;
      case 'cm':
        return inches * 2.54;
      case 'mm':
        return inches * 25.4;
      case 'pt':
      default:
        return pts * scale;
    }
  };

  if (item.kind === 'distance') {
    const distPt = Math.hypot(dxPt, dyPt);
    const val = ptToUnit(distPt);
    return `${val.toFixed(item.unit === 'mm' || item.unit === 'pt' ? 1 : 2)} ${item.unit}`;
  } else {
    const w = ptToUnit(dxPt);
    const h = ptToUnit(dyPt);
    const area = w * h;
    return `${area.toFixed(item.unit === 'mm' || item.unit === 'pt' ? 1 : 2)} ${item.unit}²`;
  }
}

/**
 * Renders cursive or styled text onto a crisp transparent high-DPI PNG data URL
 * so pdf-lib can embed genuine cursive handwriting fonts identically in every PDF viewer.
 */
export function renderStyledTextToPngDataUrl(
  textOrOptions:
    | string
    | {
        text: string;
        fontFamilyCss: string;
        fontSizePx: number;
        color: string;
        widthPt: number;
        textAlign?: 'left' | 'center' | 'right' | 'justify';
      },
  extraOpts?: {
    fontFamily?: string;
    fontSizePt?: number;
    maxWidthPt?: number;
    color?: string;
    textAlign?: 'left' | 'center' | 'right' | 'justify';
  }
): { dataUrl: string; widthPt: number; heightPt: number } | null {
  const options =
    typeof textOrOptions === 'string'
      ? {
          text: textOrOptions,
          fontFamilyCss: extraOpts?.fontFamily || '"Dancing Script", cursive',
          fontSizePx: extraOpts?.fontSizePt || 14,
          color: extraOpts?.color || '#0f172a',
          widthPt: extraOpts?.maxWidthPt || 240,
          textAlign: extraOpts?.textAlign,
        }
      : textOrOptions;

  const clean = options.text.trim();
  if (!clean) return null;

  const dpr = 3;
  const maxW = Math.max(80, Math.round(options.widthPt * dpr));
  const fSize = Math.max(12, Math.round(options.fontSizePx * dpr));
  const lineH = Math.round(fSize * 1.38);

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.font = `${fSize}px ${options.fontFamilyCss}`;
  const paragraphs = clean.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let cur = '';
    for (const w of words) {
      const cand = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(cand).width > maxW - 8 && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = cand;
      }
    }
    if (cur) lines.push(cur);
  }

  const totalH = Math.max(lineH + 8, lines.length * lineH + 10);
  canvas.width = maxW;
  canvas.height = totalH;
  const drawCtx = canvas.getContext('2d');
  if (!drawCtx) return null;

  drawCtx.clearRect(0, 0, canvas.width, canvas.height);
  drawCtx.fillStyle = options.color || '#0f172a';
  drawCtx.font = `${fSize}px ${options.fontFamilyCss}`;
  drawCtx.textBaseline = 'top';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lw = drawCtx.measureText(line).width;
    let dx = 4;
    if (options.textAlign === 'center') dx = Math.max(4, (maxW - lw) / 2);
    else if (options.textAlign === 'right') dx = Math.max(4, maxW - lw - 4);
    drawCtx.fillText(line, dx, 4 + i * lineH);
  }

  return {
    dataUrl: canvas.toDataURL('image/png'),
    widthPt: maxW / dpr,
    heightPt: totalH / dpr,
  };
}

// ============================================================================
// Reusable Signatures & Printed Name Persistence (100% Offline localStorage)
// ============================================================================

const SIG_STORAGE_KEY = 'leaffuse_saved_signatures_v2';
const LEGACY_SIG_KEY = 'leaffuse_saved_signatures';
const PRINTED_NAME_KEY = 'leaffuse_saved_printed_name';

export function loadSavedSignatures(): SavedSignatureItem[] {
  try {
    const raw = localStorage.getItem(SIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
    // Migrate legacy string[] saved signatures if present
    const legacyRaw = localStorage.getItem(LEGACY_SIG_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      if (Array.isArray(legacy)) {
        const migrated: SavedSignatureItem[] = legacy
          .filter((item) => typeof item === 'string' && item.startsWith('data:image'))
          .map((dataUrl, i) => ({
            id: `sig-legacy-${i}-${Date.now()}`,
            label: `Saved Signature ${i + 1}`,
            dataUrl,
            kind: 'drawn',
            createdAt: Date.now() - i * 1000,
          }));
        localStorage.setItem(SIG_STORAGE_KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
  } catch {}
  return [];
}

export function saveSignatureToLibrary(item: Omit<SavedSignatureItem, 'id' | 'createdAt'>): SavedSignatureItem[] {
  const existing = loadSavedSignatures();
  const next: SavedSignatureItem[] = [
    {
      ...item,
      id: `sig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: Date.now(),
    },
    ...existing,
  ].slice(0, 20);
  try {
    localStorage.setItem(SIG_STORAGE_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function removeSignatureFromLibrary(id: string): SavedSignatureItem[] {
  const next = loadSavedSignatures().filter((s) => s.id !== id);
  try {
    localStorage.setItem(SIG_STORAGE_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function loadSavedPrintedName(): string {
  try {
    return localStorage.getItem(PRINTED_NAME_KEY) || '';
  } catch {
    return '';
  }
}

export function savePrintedName(name: string): void {
  try {
    localStorage.setItem(PRINTED_NAME_KEY, name.trim());
  } catch {}
}

// ============================================================================
// Remember Last Reading Position Persistence (Per Document ID)
// ============================================================================

const LAST_PAGE_PREFIX = 'leaffuse_last_page_';

export function saveLastReadingPage(docId: string | undefined, page: number): void {
  if (!docId || page < 1) return;
  try {
    localStorage.setItem(`${LAST_PAGE_PREFIX}${docId}`, String(Math.floor(page)));
  } catch {}
}

export function loadLastReadingPage(docId: string | undefined): number | null {
  if (!docId) return null;
  try {
    const raw = localStorage.getItem(`${LAST_PAGE_PREFIX}${docId}`);
    if (!raw) return null;
    const n = parseInt(raw, 10);
    return Number.isFinite(n) && n >= 1 ? n : null;
  } catch {
    return null;
  }
}

// ============================================================================
// Liquid Mode / Text Reflow Builder (Mobile-Friendly Continuous Reading)
// ============================================================================

export interface ReflowPageSection {
  pageNumber: number;
  blocks: { kind: 'heading' | 'paragraph' | 'list'; text: string }[];
}

export function buildReflowSectionsFromPages(pageTexts: string[]): ReflowPageSection[] {
  return pageTexts.map((raw, idx) => {
    const cleaned = (raw || '').replace(/\r\n?/g, '\n').trim();
    if (!cleaned) {
      return {
        pageNumber: idx + 1,
        blocks: [{ kind: 'paragraph', text: '(Scanned or visual page — run Offline OCR to reflow text.)' }],
      };
    }

    const rawParas = cleaned
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    const blocks: { kind: 'heading' | 'paragraph' | 'list'; text: string }[] = [];
    for (const para of rawParas) {
      const singleLine = para.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
      if (!singleLine) continue;

      if (/^([•\-–—*]|\d+[.)])\s+/.test(singleLine)) {
        blocks.push({ kind: 'list', text: singleLine });
      } else if (
        singleLine.length <= 72 &&
        !/[.!?]$/.test(singleLine) &&
        (singleLine === singleLine.toUpperCase() || /^[A-Z0-9]/.test(singleLine))
      ) {
        blocks.push({ kind: 'heading', text: singleLine });
      } else {
        blocks.push({ kind: 'paragraph', text: singleLine });
      }
    }

    return { pageNumber: idx + 1, blocks };
  });
}
