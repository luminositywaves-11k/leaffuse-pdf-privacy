// LeafFuse PDF Studio Engine (v8) — Unified TypeScript Engine
// Implements PDFStudioModule, BookReaderModule, and LeafFuseStudioController
// while keeping CorePDFEngine (documentEngine.ts) and TTSEngine (ttsEngine.ts) untouched.

import JSZip from 'jszip';

export const PDF_STUDIO_DPI = 72;

export type ReadingPageStyle = 'modern' | 'vintage' | 'sepia' | 'night';

export type ShapePresetType = 'rectangle' | 'square' | 'circle' | 'oval' | 'box';
export type ShapeGeometry = 'rectangle' | 'ellipse';
export type FormAlignMode =
  | 'align-left'
  | 'align-top'
  | 'distribute-vertical'
  | 'distribute-horizontal'
  | 'match-size';
export type TypingTextAlign = 'left' | 'center' | 'right' | 'justify';

export interface ReadingPreferences {
  pageStyle: ReadingPageStyle;
  textScale: number;
  showReadingProgressBar: boolean;
}

export interface StudyBookmark {
  id: string;
  documentId: string;
  pageNumber: number;
  scrollOffsetY: number;
  label: string;
  studyNote: string;
  isResumePoint: boolean;
  savedAt: string;
}

export interface PdfShapeAnnotation {
  id: string;
  kind: 'shape';
  pageNumber: number;
  shapePreset: ShapePresetType;
  geometry: ShapeGeometry;
  x: number;
  y: number;
  width: number;
  height: number;
  lockAspectRatio: boolean;
  fillColor: string;
  fillOpacity: number;
  strokeColor: string;
  strokeWidth: number;
  alignedMode?: 'free' | 'right-of-question' | 'below-question';
}

export interface PdfHighlightAnnotation {
  id: string;
  kind: 'highlight';
  pageNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  opacity: number;
  label: string;
}

export type PdfStudioAnnotation = PdfShapeAnnotation | PdfHighlightAnnotation;

export interface PdfTypedTextBlock {
  id: string;
  pageNumber: number;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontFamily: string;
  color?: string;
  lineHeight: number;
  lineSpacingMultiplier: number;
  textAlign: TypingTextAlign;
  maskBackground?: boolean;
  sourceLineId?: string;
  maskWidth?: number;
  maskHeight?: number;
}

export interface QuickShapeDefaults {
  type: ShapePresetType;
  size: number;
  width: number;
  height: number;
  fillColor: string;
  fillOpacity: number;
  strokeColor: string;
  strokeWidth: number;
  autoSnap: boolean;
  snapGapInches: number;
  snapThresholdInches: number;
}

export interface FormShapeSizePrefs {
  squareSize: number; // default 22pt (Square & 1-Click Box)
  circleWidth: number; // default 22pt (Circle & 1-Click Circle)
  circleHeight: number; // default 22pt
  ovalWidth: number; // default 64pt (Oval)
  ovalHeight: number; // default 28pt
  rectWidth: number; // default 110pt (Rectangle)
  rectHeight: number; // default 28pt
}

export const DEFAULT_FORM_SHAPE_SIZES: FormShapeSizePrefs = {
  squareSize: 22,
  circleWidth: 22,
  circleHeight: 22,
  ovalWidth: 64,
  ovalHeight: 28,
  rectWidth: 110,
  rectHeight: 28,
};

export const FORM_SHAPE_MIN_PT = 10;
export const FORM_SHAPE_MAX_WIDTH_PT = 460;
export const FORM_SHAPE_MAX_HEIGHT_PT = 360;

export function clampFormShapeDimension(value: number, maxPt = FORM_SHAPE_MAX_WIDTH_PT): number {
  if (!Number.isFinite(value)) return DEFAULT_FORM_SHAPE_SIZES.squareSize;
  return Math.max(FORM_SHAPE_MIN_PT, Math.min(maxPt, Math.round(value)));
}

const FORM_SHAPE_SIZES_STORAGE_KEY = 'leaffuse_studio_form_shape_sizes_v1';

export function loadFormShapeSizePrefs(): FormShapeSizePrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_FORM_SHAPE_SIZES };
  try {
    const raw = window.localStorage.getItem(FORM_SHAPE_SIZES_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_FORM_SHAPE_SIZES };
    const parsed = JSON.parse(raw) as Partial<FormShapeSizePrefs>;
    return {
      squareSize:
        typeof parsed.squareSize === 'number'
          ? clampFormShapeDimension(parsed.squareSize, FORM_SHAPE_MAX_HEIGHT_PT)
          : DEFAULT_FORM_SHAPE_SIZES.squareSize,
      circleWidth:
        typeof parsed.circleWidth === 'number'
          ? clampFormShapeDimension(parsed.circleWidth, FORM_SHAPE_MAX_WIDTH_PT)
          : DEFAULT_FORM_SHAPE_SIZES.circleWidth,
      circleHeight:
        typeof parsed.circleHeight === 'number'
          ? clampFormShapeDimension(parsed.circleHeight, FORM_SHAPE_MAX_HEIGHT_PT)
          : DEFAULT_FORM_SHAPE_SIZES.circleHeight,
      ovalWidth:
        typeof parsed.ovalWidth === 'number'
          ? clampFormShapeDimension(parsed.ovalWidth, FORM_SHAPE_MAX_WIDTH_PT)
          : DEFAULT_FORM_SHAPE_SIZES.ovalWidth,
      ovalHeight:
        typeof parsed.ovalHeight === 'number'
          ? clampFormShapeDimension(parsed.ovalHeight, FORM_SHAPE_MAX_HEIGHT_PT)
          : DEFAULT_FORM_SHAPE_SIZES.ovalHeight,
      rectWidth:
        typeof parsed.rectWidth === 'number'
          ? clampFormShapeDimension(parsed.rectWidth, FORM_SHAPE_MAX_WIDTH_PT)
          : DEFAULT_FORM_SHAPE_SIZES.rectWidth,
      rectHeight:
        typeof parsed.rectHeight === 'number'
          ? clampFormShapeDimension(parsed.rectHeight, FORM_SHAPE_MAX_HEIGHT_PT)
          : DEFAULT_FORM_SHAPE_SIZES.rectHeight,
    };
  } catch {
    return { ...DEFAULT_FORM_SHAPE_SIZES };
  }
}

export function saveFormShapeSizePrefs(prefs: FormShapeSizePrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FORM_SHAPE_SIZES_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export interface TypingLayoutSettings {
  autoLineSpacingEnabled: boolean;
  lineSpacingMultiplier: number;
  paragraphGapPt: number;
  textAlign: TypingTextAlign;
  snapToMarginGrid: boolean;
  leftMarginPt: number;
}

export interface QuestionAnchor {
  x: number;
  y: number;
  width?: number;
  height?: number;
}

interface HistoryEntry {
  action: 'add';
  pageNumber: number;
  item: PdfStudioAnnotation;
}

const BOOKMARKS_STORAGE_KEY = 'leaffuse_studio_v8_bookmarks';

function loadPersistedBookmarks(): Map<string, StudyBookmark[]> {
  const map = new Map<string, StudyBookmark[]>();
  if (typeof window === 'undefined') return map;
  try {
    const raw = window.localStorage.getItem(BOOKMARKS_STORAGE_KEY);
    if (!raw) return map;
    const parsed = JSON.parse(raw) as Record<string, StudyBookmark[]>;
    for (const [docId, items] of Object.entries(parsed)) {
      if (Array.isArray(items)) {
        map.set(docId, items);
      }
    }
  } catch {
    // ignore corrupted storage
  }
  return map;
}

function savePersistedBookmarks(map: Map<string, StudyBookmark[]>): void {
  if (typeof window === 'undefined') return;
  try {
    const obj: Record<string, StudyBookmark[]> = {};
    for (const [k, v] of map.entries()) {
      obj[k] = v;
    }
    window.localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // ignore quota errors
  }
}

export class PDFStudioModule {
  public allowedFileExtensions: string[] = ['.pdf'];
  public readingPreferences: ReadingPreferences = {
    pageStyle: 'modern',
    textScale: 1.0,
    showReadingProgressBar: true,
  };
  public annotationsByPage = new Map<number, PdfStudioAnnotation[]>();
  public textBlocksByPage = new Map<number, PdfTypedTextBlock[]>();
  public studyBookmarksByDoc = loadPersistedBookmarks();
  public history: HistoryEntry[] = [];
  public redoStack: HistoryEntry[] = [];
  public clipboard: PdfStudioAnnotation | null = null;

  public quickShapeDefaults: QuickShapeDefaults = {
    type: 'box',
    size: 22,
    width: 22,
    height: 22,
    fillColor: 'transparent',
    fillOpacity: 0,
    strokeColor: '#111827',
    strokeWidth: 2,
    autoSnap: true,
    snapGapInches: 0.25,
    snapThresholdInches: 2.0,
  };

  public typingLayoutSettings: TypingLayoutSettings = {
    autoLineSpacingEnabled: true,
    lineSpacingMultiplier: 2.0,
    paragraphGapPt: 14,
    textAlign: 'left',
    snapToMarginGrid: true,
    leftMarginPt: 54,
  };

  private _getPageList(pageNumber: number): PdfStudioAnnotation[] {
    if (!this.annotationsByPage.has(pageNumber)) {
      this.annotationsByPage.set(pageNumber, []);
    }
    return this.annotationsByPage.get(pageNumber)!;
  }

  private _getTextBlockList(pageNumber: number): PdfTypedTextBlock[] {
    if (!this.textBlocksByPage.has(pageNumber)) {
      this.textBlocksByPage.set(pageNumber, []);
    }
    return this.textBlocksByPage.get(pageNumber)!;
  }

  getPageAnnotations(pageNumber: number): PdfStudioAnnotation[] {
    return [...this._getPageList(pageNumber)];
  }

  getAllHighlights(): PdfHighlightAnnotation[] {
    const out: PdfHighlightAnnotation[] = [];
    for (const list of this.annotationsByPage.values()) {
      for (const item of list) {
        if (item.kind === 'highlight') out.push(item);
      }
    }
    return out.sort((a, b) => a.pageNumber - b.pageNumber || a.y - b.y);
  }

  getPageTextBlocks(pageNumber: number): PdfTypedTextBlock[] {
    return [...this._getTextBlockList(pageNumber)];
  }

  clearPageContent(): void {
    this.annotationsByPage.clear();
    this.textBlocksByPage.clear();
    this.history = [];
    this.redoStack = [];
  }

  // --- Book-style reading features on the PDF side ---
  setReadingStyle(pageStyle: ReadingPageStyle): ReadingPreferences {
    const valid: ReadingPageStyle[] = ['modern', 'vintage', 'sepia', 'night'];
    this.readingPreferences.pageStyle = valid.includes(pageStyle) ? pageStyle : 'modern';
    return { ...this.readingPreferences };
  }

  setReadingScale(scale: number): ReadingPreferences {
    this.readingPreferences.textScale = Math.max(0.5, Math.min(3.0, Number(scale) || 1.0));
    return { ...this.readingPreferences };
  }

  // --- Study Bookmark / Save Where You Left Off ---
  saveStudyBookmark(
    documentId: string,
    {
      pageNumber,
      scrollOffsetY = 0,
      label = 'Study Checkpoint',
      studyNote = '',
      isResumePoint = true,
    }: {
      pageNumber: number;
      scrollOffsetY?: number;
      label?: string;
      studyNote?: string;
      isResumePoint?: boolean;
    }
  ): StudyBookmark {
    if (!this.studyBookmarksByDoc.has(documentId)) {
      this.studyBookmarksByDoc.set(documentId, []);
    }
    const list = this.studyBookmarksByDoc.get(documentId)!;
    if (isResumePoint) {
      list.forEach((b) => {
        b.isResumePoint = false;
      });
    }
    const bookmark: StudyBookmark = {
      id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      documentId,
      pageNumber: Math.max(1, Number(pageNumber) || 1),
      scrollOffsetY: Math.max(0, Number(scrollOffsetY) || 0),
      label: label || `Page ${pageNumber}`,
      studyNote,
      isResumePoint: Boolean(isResumePoint),
      savedAt: new Date().toISOString(),
    };
    list.push(bookmark);
    savePersistedBookmarks(this.studyBookmarksByDoc);
    return bookmark;
  }

  getStudyBookmarks(documentId: string): StudyBookmark[] {
    return (this.studyBookmarksByDoc.get(documentId) || [])
      .slice()
      .sort((a, b) => a.pageNumber - b.pageNumber);
  }

  resumeWhereLeftOff(documentId: string): StudyBookmark | null {
    const list = this.studyBookmarksByDoc.get(documentId) || [];
    if (list.length === 0) return null;
    const primary = list.find((b) => b.isResumePoint);
    return primary || list[list.length - 1];
  }

  removeStudyBookmark(documentId: string, bookmarkId: string): StudyBookmark[] {
    const list = this.studyBookmarksByDoc.get(documentId) || [];
    const idx = list.findIndex((b) => b.id === bookmarkId);
    if (idx !== -1) {
      list.splice(idx, 1);
      savePersistedBookmarks(this.studyBookmarksByDoc);
    }
    return this.getStudyBookmarks(documentId);
  }

  // --- Shapes: Rectangles/Squares & Circles/Skinny-Wide Ovals ---
  addShape(
    pageNumber: number,
    {
      type = 'rectangle',
      x,
      y,
      width,
      height,
      lockAspectRatio = false,
      fillColor = '#FFEB3B',
      fillOpacity = 0.25,
      strokeColor = '#D32F2F',
      strokeWidth = 2,
      transparentFill = false,
      noBorder = false,
    }: {
      type?: ShapePresetType;
      x: number;
      y: number;
      width: number;
      height: number;
      lockAspectRatio?: boolean;
      fillColor?: string;
      fillOpacity?: number;
      strokeColor?: string;
      strokeWidth?: number;
      transparentFill?: boolean;
      noBorder?: boolean;
    }
  ): PdfShapeAnnotation {
    const isSquare = type === 'square' || (type === 'rectangle' && lockAspectRatio);
    const finalWidth = Math.max(8, Number(width) || 40);
    const finalHeight = isSquare ? finalWidth : Math.max(8, Number(height) || 40);
    const normalizedGeometry: ShapeGeometry =
      type === 'circle' || type === 'oval' ? 'ellipse' : 'rectangle';

    const item: PdfShapeAnnotation = {
      id: `shape_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      kind: 'shape',
      pageNumber,
      shapePreset: type,
      geometry: normalizedGeometry,
      x,
      y,
      width: finalWidth,
      height: finalHeight,
      lockAspectRatio: Boolean(lockAspectRatio),
      fillColor: transparentFill ? 'transparent' : fillColor,
      fillOpacity: transparentFill ? 0 : fillOpacity,
      strokeColor: noBorder ? 'transparent' : strokeColor,
      strokeWidth: noBorder ? 0 : strokeWidth,
    };

    this._getPageList(pageNumber).push(item);
    this.history.push({ action: 'add', pageNumber, item });
    this.redoStack = [];
    return item;
  }

  resizeShape(
    pageNumber: number,
    shapeId: string,
    {
      width,
      height,
      makeSquare = false,
      makeCircle = false,
    }: {
      width?: number;
      height?: number;
      makeSquare?: boolean;
      makeCircle?: boolean;
    } = {}
  ): PdfShapeAnnotation | null {
    const list = this._getPageList(pageNumber);
    const shape = list.find(
      (item): item is PdfShapeAnnotation => item.id === shapeId && item.kind === 'shape'
    );
    if (!shape) return null;
    if (width !== undefined) shape.width = Math.max(8, Number(width));
    if (height !== undefined) shape.height = Math.max(8, Number(height));
    if (makeSquare || makeCircle) {
      const side = Math.max(shape.width, shape.height);
      shape.width = side;
      shape.height = side;
      shape.shapePreset = makeSquare ? 'square' : 'circle';
    } else if (shape.geometry === 'ellipse' && Math.abs(shape.width - shape.height) > 2) {
      shape.shapePreset = 'oval';
    } else if (shape.geometry === 'rectangle' && Math.abs(shape.width - shape.height) > 2) {
      shape.shapePreset = 'rectangle';
    }
    return shape;
  }

  moveAnnotation(pageNumber: number, annotationId: string, x: number, y: number): void {
    const item = this._getPageList(pageNumber).find((i) => i.id === annotationId);
    if (item) {
      item.x = Math.max(0, x);
      item.y = Math.max(0, y);
    }
  }

  updateShapeColors(
    pageNumber: number,
    annotationIds: string[],
    patch: { strokeColor?: string; fillColor?: string; fillOpacity?: number }
  ): boolean {
    if (!annotationIds.length) return false;
    const idSet = new Set(annotationIds);
    let updated = false;
    for (const item of this._getPageList(pageNumber)) {
      if (item.kind === 'shape' && idSet.has(item.id)) {
        if (patch.strokeColor !== undefined) item.strokeColor = patch.strokeColor;
        if (patch.fillColor !== undefined) item.fillColor = patch.fillColor;
        if (patch.fillOpacity !== undefined) item.fillOpacity = patch.fillOpacity;
        updated = true;
      }
    }
    return updated;
  }

  deleteAnnotation(pageNumber: number, annotationId: string): boolean {
    const list = this._getPageList(pageNumber);
    const idx = list.findIndex((i) => i.id === annotationId);
    if (idx !== -1) {
      list.splice(idx, 1);
      return true;
    }
    const blocks = this._getTextBlockList(pageNumber);
    const bIdx = blocks.findIndex((b) => b.id === annotationId);
    if (bIdx !== -1) {
      blocks.splice(bIdx, 1);
      return true;
    }
    return false;
  }

  // --- Highlighting ---
  addHighlight(
    pageNumber: number,
    {
      x,
      y,
      width,
      height,
      color = '#FFF59D',
      opacity = 0.45,
      label = '',
    }: {
      x: number;
      y: number;
      width: number;
      height: number;
      color?: string;
      opacity?: number;
      label?: string;
    }
  ): PdfHighlightAnnotation {
    const item: PdfHighlightAnnotation = {
      id: `hl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      kind: 'highlight',
      x,
      y,
      width: Math.max(12, width),
      height: Math.max(10, height),
      color,
      opacity,
      label,
      pageNumber,
    };
    this._getPageList(pageNumber).push(item);
    this.history.push({ action: 'add', pageNumber, item });
    this.redoStack = [];
    return item;
  }

  jumpToHighlight(highlightId: string): {
    pageNumber: number;
    x: number;
    y: number;
    item: PdfStudioAnnotation;
  } | null {
    for (const [pageNumber, items] of this.annotationsByPage.entries()) {
      const match = items.find((item) => item.id === highlightId);
      if (match) {
        return { pageNumber, x: match.x, y: match.y, item: match };
      }
    }
    return null;
  }

  // --- One-click form shape placement + question alignment ---
  setQuickShapeSize(
    sizePt: number,
    customWidthPt: number | null = null,
    customHeightPt: number | null = null
  ): QuickShapeDefaults {
    const cleanSize = Math.max(8, Math.min(FORM_SHAPE_MAX_WIDTH_PT, Number(sizePt) || 22));
    this.quickShapeDefaults.size = cleanSize;
    this.quickShapeDefaults.width = customWidthPt
      ? Math.max(8, Math.min(FORM_SHAPE_MAX_WIDTH_PT, Number(customWidthPt)))
      : cleanSize;
    this.quickShapeDefaults.height = customHeightPt
      ? Math.max(8, Math.min(FORM_SHAPE_MAX_HEIGHT_PT, Number(customHeightPt)))
      : cleanSize;
    return { ...this.quickShapeDefaults };
  }

  quickPlaceFormShape(
    pageNumber: number,
    clickX: number,
    clickY: number,
    {
      type = this.quickShapeDefaults.type,
      size = this.quickShapeDefaults.size,
      width = null,
      height = null,
      questionAnchor = null,
      preferredPlacement = 'auto',
      gapInches = this.quickShapeDefaults.snapGapInches,
      strokeColor = this.quickShapeDefaults.strokeColor,
      strokeWidth = this.quickShapeDefaults.strokeWidth,
      fillColor = this.quickShapeDefaults.fillColor,
      fillOpacity = this.quickShapeDefaults.fillOpacity,
    }: {
      type?: ShapePresetType;
      size?: number;
      width?: number | null;
      height?: number | null;
      questionAnchor?: QuestionAnchor | null;
      preferredPlacement?: 'auto' | 'right' | 'below';
      gapInches?: number;
      strokeColor?: string;
      strokeWidth?: number;
      fillColor?: string;
      fillOpacity?: number;
    } = {}
  ): PdfShapeAnnotation {
    const w = width || (type === 'rectangle' ? size * 2.5 : size);
    const h = height || size;
    const gapPt = gapInches * PDF_STUDIO_DPI;
    const maxSnapPt = this.quickShapeDefaults.snapThresholdInches * PDF_STUDIO_DPI;
    let finalX = clickX - w / 2;
    let finalY = clickY - h / 2;
    let alignedMode: 'free' | 'right-of-question' | 'below-question' = 'free';

    if (this.quickShapeDefaults.autoSnap && questionAnchor) {
      const qRight = questionAnchor.x + (questionAnchor.width || 0);
      const qBottom = questionAnchor.y + (questionAnchor.height || 14);
      const qMidY = questionAnchor.y + (questionAnchor.height || 14) / 2;
      const distRight = Math.abs(clickX - qRight);
      const distBelow = Math.abs(clickY - qBottom);
      const useRight =
        preferredPlacement === 'right' ||
        (preferredPlacement === 'auto' &&
          clickX >= qRight - 12 &&
          distRight <= maxSnapPt &&
          Math.abs(clickY - qMidY) <= 28);
      const useBelow =
        !useRight &&
        (preferredPlacement === 'below' ||
          (preferredPlacement === 'auto' && clickY >= qBottom - 8 && distBelow <= maxSnapPt));

      if (useRight) {
        finalX = qRight + gapPt;
        finalY = qMidY - h / 2;
        alignedMode = 'right-of-question';
      } else if (useBelow) {
        finalX = questionAnchor.x;
        finalY = qBottom + gapPt;
        alignedMode = 'below-question';
      }
    }

    const shapeType: ShapePresetType = type === 'box' ? 'square' : type;
    const created = this.addShape(pageNumber, {
      type: shapeType,
      x: Math.max(0, Math.round(finalX * 100) / 100),
      y: Math.max(0, Math.round(finalY * 100) / 100),
      width: w,
      height: h,
      fillColor,
      fillOpacity,
      strokeColor,
      strokeWidth,
      transparentFill: fillColor === 'transparent',
    });
    created.alignedMode = alignedMode;
    return created;
  }

  alignFormShapes(
    pageNumber: number,
    shapeIds: string[],
    mode: FormAlignMode = 'align-left',
    spacingPt = 18
  ): PdfShapeAnnotation[] {
    const list = this._getPageList(pageNumber);
    const targets = list.filter(
      (item): item is PdfShapeAnnotation => shapeIds.includes(item.id) && item.kind === 'shape'
    );
    if (targets.length < 2) return targets;

    if (mode === 'align-left') {
      const minX = Math.min(...targets.map((t) => t.x));
      targets.forEach((t) => {
        t.x = minX;
      });
    } else if (mode === 'align-top') {
      const minY = Math.min(...targets.map((t) => t.y));
      targets.forEach((t) => {
        t.y = minY;
      });
    } else if (mode === 'distribute-vertical') {
      targets.sort((a, b) => a.y - b.y);
      let cursorY = targets[0].y;
      targets.forEach((t) => {
        t.y = cursorY;
        cursorY += t.height + spacingPt;
      });
    } else if (mode === 'distribute-horizontal') {
      targets.sort((a, b) => a.x - b.x);
      let cursorX = targets[0].x;
      targets.forEach((t) => {
        t.x = cursorX;
        cursorX += t.width + spacingPt;
      });
    } else if (mode === 'match-size') {
      const ref = targets[0];
      targets.forEach((t) => {
        t.width = ref.width;
        t.height = ref.height;
      });
    }
    return targets;
  }

  // --- Typing alignment & automatic paragraph double-spacing ---
  configureTypingLayout({
    autoLineSpacingEnabled,
    lineSpacingMultiplier,
    paragraphGapPt,
    textAlign,
    snapToMarginGrid,
    leftMarginPt,
  }: Partial<TypingLayoutSettings> = {}): TypingLayoutSettings {
    if (typeof autoLineSpacingEnabled === 'boolean') {
      this.typingLayoutSettings.autoLineSpacingEnabled = autoLineSpacingEnabled;
    }
    if (lineSpacingMultiplier !== undefined) {
      this.typingLayoutSettings.lineSpacingMultiplier = Math.max(
        1.0,
        Math.min(3.0, Number(lineSpacingMultiplier) || 2.0)
      );
    }
    if (paragraphGapPt !== undefined) {
      this.typingLayoutSettings.paragraphGapPt = Math.max(
        0,
        Math.min(72, Number(paragraphGapPt) || 14)
      );
    }
    if (textAlign) {
      this.typingLayoutSettings.textAlign = ['left', 'center', 'right', 'justify'].includes(
        textAlign
      )
        ? textAlign
        : 'left';
    }
    if (typeof snapToMarginGrid === 'boolean') {
      this.typingLayoutSettings.snapToMarginGrid = snapToMarginGrid;
    }
    if (leftMarginPt !== undefined) {
      this.typingLayoutSettings.leftMarginPt = Math.max(18, Number(leftMarginPt) || 54);
    }
    return { ...this.typingLayoutSettings };
  }

  addTypedParagraphs(
    pageNumber: number,
    rawText: string,
    {
      x = this.typingLayoutSettings.leftMarginPt,
      y = 72,
      width = 480,
      fontSize = 13,
      fontFamily = 'Helvetica',
    }: {
      x?: number;
      y?: number;
      width?: number;
      fontSize?: number;
      fontFamily?: string;
    } = {}
  ): PdfTypedTextBlock[] {
    const paragraphs = String(rawText || '')
      .split(/\n+/)
      .filter((p) => p.trim().length > 0);
    const multiplier = this.typingLayoutSettings.autoLineSpacingEnabled
      ? this.typingLayoutSettings.lineSpacingMultiplier
      : 1.15;
    const effectiveLineHeight = Math.round(fontSize * multiplier * 100) / 100;
    const paraSpacing = this.typingLayoutSettings.autoLineSpacingEnabled
      ? Math.max(this.typingLayoutSettings.paragraphGapPt, effectiveLineHeight * 0.5)
      : 8;
    const alignedX = this.typingLayoutSettings.snapToMarginGrid
      ? this.typingLayoutSettings.leftMarginPt
      : x;

    let currentY = y;
    const createdBlocks: PdfTypedTextBlock[] = [];
    const pageBlocks = this._getTextBlockList(pageNumber);

    for (const text of paragraphs) {
      const estimatedLines = Math.max(
        1,
        Math.ceil((text.length * (fontSize * 0.52)) / Math.max(120, width))
      );
      const blockHeight = estimatedLines * effectiveLineHeight;
      const block: PdfTypedTextBlock = {
        id: `txt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        pageNumber,
        text,
        x: alignedX,
        y: currentY,
        width,
        height: blockHeight,
        fontSize,
        fontFamily,
        lineHeight: effectiveLineHeight,
        lineSpacingMultiplier: multiplier,
        textAlign: this.typingLayoutSettings.textAlign,
      };
      pageBlocks.push(block);
      createdBlocks.push(block);
      currentY += blockHeight + paraSpacing;
    }
    return createdBlocks;
  }

  moveTextBlock(pageNumber: number, blockId: string, x: number, y: number): void {
    const block = this._getTextBlockList(pageNumber).find((b) => b.id === blockId);
    if (block) {
      block.x = Math.max(0, x);
      block.y = Math.max(0, y);
    }
  }

  upsertInlineTextBlock(
    pageNumber: number,
    {
      id,
      sourceLineId,
      text,
      x,
      y,
      width = 360,
      height,
      fontSize = 12,
      fontFamily = 'Helvetica',
      color = '#0F172A',
      maskBackground = false,
      maskWidth,
      maskHeight,
    }: {
      id?: string;
      sourceLineId?: string;
      text: string;
      x: number;
      y: number;
      width?: number;
      height?: number;
      fontSize?: number;
      fontFamily?: string;
      color?: string;
      maskBackground?: boolean;
      maskWidth?: number;
      maskHeight?: number;
    }
  ): PdfTypedTextBlock | null {
    const pageBlocks = this._getTextBlockList(pageNumber);
    const existing = pageBlocks.find(
      (b) => (id && b.id === id) || (sourceLineId && b.sourceLineId === sourceLineId)
    );

    // If it's a brand new free-placed block and text is empty, don't create it
    if (!existing && !maskBackground && !text.trim()) {
      return null;
    }
    // If it was a free-placed block (not masking original PDF text) and user erased all text, remove it
    if (existing && !existing.maskBackground && !maskBackground && !text.trim()) {
      const idx = pageBlocks.findIndex((b) => b.id === existing.id);
      if (idx !== -1) pageBlocks.splice(idx, 1);
      return null;
    }

    const multiplier = 1.25;
    const effectiveLineHeight = Math.round(fontSize * multiplier * 100) / 100;
    const linesCount = Math.max(1, text.split('\n').length);
    const computedHeight = height || Math.max(effectiveLineHeight, linesCount * effectiveLineHeight);

    if (existing) {
      existing.text = text;
      existing.x = x;
      existing.y = y;
      existing.width = Math.max(40, width);
      existing.height = computedHeight;
      existing.fontSize = fontSize;
      existing.fontFamily = fontFamily;
      existing.color = color;
      existing.lineHeight = effectiveLineHeight;
      if (maskBackground) existing.maskBackground = true;
      if (maskWidth !== undefined) existing.maskWidth = maskWidth;
      if (maskHeight !== undefined) existing.maskHeight = maskHeight;
      return existing;
    }

    const block: PdfTypedTextBlock = {
      id: id || `txt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      pageNumber,
      text,
      x,
      y,
      width: Math.max(40, width),
      height: computedHeight,
      fontSize,
      fontFamily,
      color,
      lineHeight: effectiveLineHeight,
      lineSpacingMultiplier: multiplier,
      textAlign: this.typingLayoutSettings.textAlign,
      maskBackground,
      sourceLineId,
      maskWidth: maskWidth ?? width,
      maskHeight: maskHeight ?? computedHeight,
    };
    pageBlocks.push(block);
    return block;
  }

  copyAnnotation(pageNumber: number, annotationId: string): PdfStudioAnnotation | null {
    const items = this._getPageList(pageNumber);
    const found = items.find((i) => i.id === annotationId);
    if (found) {
      this.clipboard = JSON.parse(JSON.stringify(found)) as PdfStudioAnnotation;
    }
    return this.clipboard;
  }

  pasteAnnotation(
    targetPageNumber: number,
    offsetX = 16,
    offsetY = 16
  ): PdfStudioAnnotation | null {
    if (!this.clipboard) return null;
    const copy = JSON.parse(JSON.stringify(this.clipboard)) as PdfStudioAnnotation;
    copy.id = `${copy.kind}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    copy.pageNumber = targetPageNumber;
    copy.x += offsetX;
    copy.y += offsetY;
    this._getPageList(targetPageNumber).push(copy);
    this.history.push({ action: 'add', pageNumber: targetPageNumber, item: copy });
    return copy;
  }

  undo(): HistoryEntry | null {
    const last = this.history.pop();
    if (!last) return null;
    const list = this._getPageList(last.pageNumber);
    const idx = list.findIndex((i) => i.id === last.item.id);
    if (idx !== -1) list.splice(idx, 1);
    this.redoStack.push(last);
    return last;
  }

  redo(): HistoryEntry | null {
    const next = this.redoStack.pop();
    if (!next) return null;
    const list = this._getPageList(next.pageNumber);
    if (next.action === 'add') {
      if (!list.some((i) => i.id === next.item.id)) {
        list.push(next.item);
      }
    } else if (next.action === 'delete') {
      const idx = list.findIndex((i) => i.id === next.item.id);
      if (idx !== -1) list.splice(idx, 1);
    } else if (next.action === 'move') {
      const item = list.find((i) => i.id === next.item.id);
      if (item) {
        item.x = next.item.x;
        item.y = next.item.y;
      } else {
        list.push(next.item);
      }
    }
    this.history.push(next);
    return next;
  }
}

// --- Book Reader Module (isolated ebook reader side) ---
export interface ParsedBookChapter {
  title: string;
  paragraphs: string[];
}

export interface LoadedBookDocument {
  id: string;
  title: string;
  filename: string;
  format: string;
  chapters: ParsedBookChapter[];
  totalWords: number;
}

export class BookReaderModule {
  public supportedBookFormats: string[] = ['.epub', '.mobi', '.azw3', '.fb2', '.txt'];
  public theme: ReadingPageStyle = 'modern';
  public fontSize = 18;
  public allowPdfShapeAndHighlightTools = false;

  canOpenFile(filename = ''): boolean {
    const lower = String(filename).toLowerCase();
    return this.supportedBookFormats.some((ext) => lower.endsWith(ext));
  }

  setTheme(theme: ReadingPageStyle): ReadingPageStyle {
    const valid: ReadingPageStyle[] = ['modern', 'vintage', 'sepia', 'night'];
    this.theme = valid.includes(theme) ? theme : 'modern';
    return this.theme;
  }

  setFontSize(size: number): number {
    this.fontSize = Math.max(12, Math.min(36, Number(size) || 18));
    return this.fontSize;
  }

  getCapabilities() {
    return {
      supportedBookFormats: [...this.supportedBookFormats],
      readingThemes: ['modern', 'vintage', 'sepia', 'night'] as ReadingPageStyle[],
      fontSize: this.fontSize,
      pdfShapeToolsEnabled: this.allowPdfShapeAndHighlightTools,
      pdfHighlightToolsEnabled: this.allowPdfShapeAndHighlightTools,
    };
  }
}

function htmlToCleanParagraphs(html: string): { title: string; paragraphs: string[] } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style, nav').forEach((el) => el.remove());

  const titleEl = doc.querySelector('h1, h2, title');
  const title = titleEl?.textContent?.replace(/\s+/g, ' ').trim() || '';

  const blocks = Array.from(doc.querySelectorAll('h1, h2, h3, p, li, blockquote, div'));
  const paragraphs: string[] = [];
  const seen = new Set<string>();

  for (const el of blocks) {
    // Skip wrapper divs that contain child paragraph elements
    if (el.tagName === 'DIV' && el.querySelector('p, div, h1, h2, h3')) continue;
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (txt.length >= 2 && !seen.has(txt)) {
      seen.add(txt);
      paragraphs.push(txt);
    }
  }

  if (paragraphs.length === 0) {
    const bodyText = (doc.body?.textContent || '')
      .split(/\n{2,}/)
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    paragraphs.push(...bodyText);
  }

  return { title, paragraphs };
}

/**
 * Parses .epub, .fb2, .txt, and gracefully extracts readable text from .mobi / .azw3
 * completely client-side (100% offline).
 */
export async function parseEbookFile(file: File): Promise<LoadedBookDocument> {
  const lower = file.name.toLowerCase();
  const baseTitle = file.name.replace(/\.[^.]+$/, '');
  const format = lower.split('.').pop()?.toUpperCase() || 'BOOK';

  if (lower.endsWith('.epub')) {
    const zip = await JSZip.loadAsync(file);
    let bookTitle = baseTitle;
    const chapterPaths: string[] = [];

    const containerXml = await zip.file('META-INF/container.xml')?.async('string');
    if (containerXml) {
      const parser = new DOMParser();
      const cDoc = parser.parseFromString(containerXml, 'application/xml');
      const opfPath = cDoc.querySelector('rootfile')?.getAttribute('full-path');
      if (opfPath) {
        const opfStr = await zip.file(opfPath)?.async('string');
        if (opfStr) {
          const opfDoc = parser.parseFromString(opfStr, 'application/xml');
          const dcTitle = opfDoc.querySelector('title')?.textContent?.trim();
          if (dcTitle) bookTitle = dcTitle;

          const baseDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
          const manifest = new Map<string, string>();
          opfDoc.querySelectorAll('manifest item').forEach((item) => {
            const id = item.getAttribute('id');
            const href = item.getAttribute('href');
            if (id && href) manifest.set(id, `${baseDir}${href}`);
          });
          opfDoc.querySelectorAll('spine itemref').forEach((ref) => {
            const idref = ref.getAttribute('idref');
            const path = idref ? manifest.get(idref) : undefined;
            if (path) chapterPaths.push(decodeURIComponent(path));
          });
        }
      }
    }

    if (chapterPaths.length === 0) {
      Object.keys(zip.files)
        .filter((k) => /\.(xhtml|html|htm)$/i.test(k) && !k.includes('__MACOSX'))
        .sort()
        .forEach((k) => chapterPaths.push(k));
    }

    const chapters: ParsedBookChapter[] = [];
    for (let i = 0; i < chapterPaths.length; i++) {
      const entry = zip.file(chapterPaths[i]);
      if (!entry) continue;
      const html = await entry.async('string');
      const { title, paragraphs } = htmlToCleanParagraphs(html);
      if (paragraphs.length > 0) {
        chapters.push({
          title: title || `Chapter ${chapters.length + 1}`,
          paragraphs,
        });
      }
    }

    if (chapters.length === 0) {
      chapters.push({
        title: bookTitle,
        paragraphs: ['No readable text chapters were found inside this EPUB archive.'],
      });
    }

    const totalWords = chapters.reduce(
      (sum, ch) => sum + ch.paragraphs.reduce((s, p) => s + p.split(/\s+/).filter(Boolean).length, 0),
      0
    );

    return {
      id: `book_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: bookTitle,
      filename: file.name,
      format,
      chapters,
      totalWords,
    };
  }

  if (lower.endsWith('.fb2')) {
    const xmlStr = await file.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlStr, 'application/xml');
    const title = doc.querySelector('book-title')?.textContent?.trim() || baseTitle;
    const sections = Array.from(doc.querySelectorAll('body > section'));
    const chapters: ParsedBookChapter[] = [];

    if (sections.length > 0) {
      sections.forEach((sec, idx) => {
        const chTitle = sec.querySelector('title')?.textContent?.replace(/\s+/g, ' ').trim() || `Section ${idx + 1}`;
        const paragraphs = Array.from(sec.querySelectorAll('p'))
          .map((p) => (p.textContent || '').replace(/\s+/g, ' ').trim())
          .filter(Boolean);
        if (paragraphs.length > 0) {
          chapters.push({ title: chTitle, paragraphs });
        }
      });
    } else {
      const paragraphs = Array.from(doc.querySelectorAll('p'))
        .map((p) => (p.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      chapters.push({ title, paragraphs: paragraphs.length ? paragraphs : [xmlStr.slice(0, 5000)] });
    }

    const totalWords = chapters.reduce(
      (sum, ch) => sum + ch.paragraphs.reduce((s, p) => s + p.split(/\s+/).filter(Boolean).length, 0),
      0
    );
    return {
      id: `book_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title,
      filename: file.name,
      format,
      chapters,
      totalWords,
    };
  }

  if (lower.endsWith('.txt')) {
    const raw = await file.text();
    const allParas = raw
      .replace(/\r\n/g, '\n')
      .split(/\n{2,}/)
      .map((p) => p.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    // Split long TXT books into clean readable sections (~40 paragraphs each)
    const chapters: ParsedBookChapter[] = [];
    const perChapter = 40;
    for (let i = 0; i < allParas.length; i += perChapter) {
      const slice = allParas.slice(i, i + perChapter);
      chapters.push({
        title: chapters.length === 0 ? baseTitle : `Section ${chapters.length + 1}`,
        paragraphs: slice,
      });
    }
    if (chapters.length === 0) {
      chapters.push({ title: baseTitle, paragraphs: ['Empty text file.'] });
    }

    const totalWords = allParas.reduce((sum, p) => sum + p.split(/\s+/).filter(Boolean).length, 0);
    return {
      id: `book_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: baseTitle,
      filename: file.name,
      format,
      chapters,
      totalWords,
    };
  }

  // .mobi / .azw3 binary fallback: extract readable text spans cleanly offline
  const buffer = await file.arrayBuffer();
  const decoded = new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(buffer));
  const stripped = decoded
    .replace(/<[^>]+>/g, '\n')
    .replace(/[^\x20-\x7E\u00A0-\u024F\n]/g, ' ')
    .split(/\n+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 24 && /[a-zA-Z]{3,}/.test(s));

  const paragraphs =
    stripped.length > 0
      ? stripped.slice(0, 1200)
      : [
          `Opened "${file.name}" (${format}). If this file is DRM-protected or compressed with PalmDOC/KF8, convert it to EPUB or TXT for full chapter formatting.`,
        ];

  const totalWords = paragraphs.reduce((sum, p) => sum + p.split(/\s+/).filter(Boolean).length, 0);
  return {
    id: `book_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: baseTitle,
    filename: file.name,
    format,
    chapters: [{ title: baseTitle, paragraphs }],
    totalWords,
  };
}

export class LeafFuseStudioController {
  public activeTab: 'pdf' | 'book-reader' = 'pdf';
  public pdfStudio = new PDFStudioModule();
  public bookReader = new BookReaderModule();

  switchTab(tabName: 'pdf' | 'book-reader') {
    this.activeTab = tabName === 'book-reader' ? 'book-reader' : 'pdf';
    return {
      activeTab: this.activeTab,
      acceptedFileExtensions:
        this.activeTab === 'pdf'
          ? this.pdfStudio.allowedFileExtensions
          : this.bookReader.supportedBookFormats,
      pdfToolsAvailable: this.activeTab === 'pdf',
      readingPreferences: this.pdfStudio.readingPreferences,
      bookReaderCapabilities: this.bookReader.getCapabilities(),
    };
  }
}

export const READING_THEME_STYLES: Record<
  ReadingPageStyle,
  {
    label: string;
    containerClass: string;
    pageFilter: string;
    cardClass: string;
    textClass: string;
    mutedClass: string;
  }
> = {
  modern: {
    label: 'Modern',
    containerClass: 'bg-white text-slate-900',
    pageFilter: 'none',
    cardClass: 'bg-white border-slate-200',
    textClass: 'text-slate-900',
    mutedClass: 'text-slate-500',
  },
  vintage: {
    label: 'Vintage',
    containerClass: 'bg-[#f4ecd8] text-[#3b2f1e]',
    pageFilter: 'sepia(0.32) contrast(0.96) brightness(0.98)',
    cardClass: 'bg-[#f7f0de] border-[#dccba8]',
    textClass: 'text-[#3b2f1e]',
    mutedClass: 'text-[#7a6445]',
  },
  sepia: {
    label: 'Sepia',
    containerClass: 'bg-[#efe2c6] text-[#433422]',
    pageFilter: 'sepia(0.58) contrast(0.95) brightness(0.96)',
    cardClass: 'bg-[#f3e6cc] border-[#d6c29b]',
    textClass: 'text-[#433422]',
    mutedClass: 'text-[#7c6544]',
  },
  night: {
    label: 'Night',
    containerClass: 'bg-slate-950 text-slate-100',
    pageFilter: 'invert(0.91) hue-rotate(180deg) contrast(0.95)',
    cardClass: 'bg-slate-900 border-slate-700',
    textClass: 'text-slate-100',
    mutedClass: 'text-slate-400',
  },
};
