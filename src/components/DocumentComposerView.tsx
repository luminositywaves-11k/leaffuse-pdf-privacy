/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Download,
  Eye,
  FilePlus2,
  FileText,
  FolderOpen,
  Heading1,
  Heading2,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Layers,
  List,
  ListOrdered,
  Lock,
  Minus,
  Pencil,
  Plus,
  Printer,
  RectangleHorizontal,
  Redo2,
  RotateCcw,
  Save,
  SeparatorHorizontal,
  Shapes,
  Square,
  Trash2,
  Type,
  Underline,
  Undo2,
  Volume2,
  X,
} from 'lucide-react';
import {
  COMPOSER_FONT_OPTIONS,
  COMPOSER_MARGINS,
  COMPOSER_PAGE_DIMENSIONS,
  ComposerDocumentDraft,
  ComposerFontFamily,
  ComposerFormat,
  ComposerFormShape,
  ComposerFormShapeType,
  ComposerMarginPreset,
  ComposerPageSize,
  ComposerTextAlign,
  buildComposedDocumentFile,
  createSampleShelfInventoryFormDraft,
  resolveComposerFontByCss,
} from '../utils/composerExport';
import {
  DEFAULT_FORM_SHAPE_SIZES,
  FORM_SHAPE_MAX_HEIGHT_PT,
  FORM_SHAPE_MAX_WIDTH_PT,
  FORM_SHAPE_MIN_PT,
  FormShapeSizePrefs,
  clampFormShapeDimension,
  loadFormShapeSizePrefs,
  saveFormShapeSizePrefs,
} from '../utils/pdfStudioEngine';
import { triggerDownload } from '../utils/documentEngine';
import { BASIC_FONT_COLORS } from '../utils/pdfProExtras';

interface DocumentComposerViewProps {
  initialDraft: ComposerDocumentDraft;
  sessionKey: number;
  isActiveTab?: boolean;
  savedSnapshot?: ComposerDocumentDraft | null;
  subLibraries: string[];
  onBackToLibrary: () => void;
  onDraftChange?: (draft: ComposerDocumentDraft) => void;
  onRevertToSaved?: (docId: string) => Promise<ComposerDocumentDraft | null>;
  onSaveDraft: (
    draft: ComposerDocumentDraft,
    options: { openInViewer?: boolean; openSaveAs?: boolean }
  ) => Promise<string | null>;
  onPrintDraft?: (
    draft: ComposerDocumentDraft,
    currentPage: number,
    totalPages: number
  ) => Promise<void> | void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const FONT_SIZES = [9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 36];
const LINE_SPACINGS = [
  { value: 1.0, label: '1.0 (Single)' },
  { value: 1.15, label: '1.15' },
  { value: 1.5, label: '1.5' },
  { value: 2.0, label: '2.0 (Double)' },
];
const PARAGRAPH_SPACINGS = [
  { value: 4, label: 'Compact (4pt)' },
  { value: 10, label: 'Normal (10pt)' },
  { value: 18, label: 'Relaxed (18pt)' },
  { value: 26, label: 'Wide (26pt)' },
];
const INK_COLORS = BASIC_FONT_COLORS;

const ALLOWED_TAGS = new Set([
  'div',
  'p',
  'br',
  'b',
  'strong',
  'i',
  'em',
  'u',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'span',
  'hr',
  'blockquote',
  'font',
]);

function cloneSafeNode(node: Node, targetDoc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) {
    return targetDoc.createTextNode(node.textContent || '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (!ALLOWED_TAGS.has(tag)) {
    const frag = targetDoc.createDocumentFragment();
    el.childNodes.forEach((child) => {
      const cloned = cloneSafeNode(child, targetDoc);
      if (cloned) frag.appendChild(cloned);
    });
    return frag;
  }

  const cleanEl = targetDoc.createElement(tag);
  if (tag === 'hr' || el.getAttribute('data-page-break') === 'true') {
    cleanEl.setAttribute('data-page-break', 'true');
    cleanEl.setAttribute('contenteditable', 'false');
    cleanEl.className = 'my-6 border-t-2 border-dashed border-blue-300';
    return cleanEl;
  }

  const align = el.style?.textAlign || el.getAttribute('align') || '';
  if (['left', 'center', 'right', 'justify'].includes(align.toLowerCase())) {
    cleanEl.style.textAlign = align.toLowerCase();
  }
  const color = el.style?.color || (tag === 'font' ? el.getAttribute('color') || '' : '');
  if (color && /^(#[0-9a-f]{3,6}|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\))$/i.test(color.trim())) {
    cleanEl.style.color = color.trim();
  }
  if (el.style?.fontWeight === 'bold' || el.style?.fontWeight === '700') {
    cleanEl.style.fontWeight = 'bold';
  }
  if (el.style?.fontStyle === 'italic') {
    cleanEl.style.fontStyle = 'italic';
  }
  if (el.style?.textDecoration?.includes('underline')) {
    cleanEl.style.textDecoration = 'underline';
  }
  const attrFontId = el.getAttribute('data-font-id') as ComposerFontFamily | null;
  const resolvedFontId =
    (attrFontId && COMPOSER_FONT_OPTIONS.some((f) => f.id === attrFontId) ? attrFontId : undefined) ||
    resolveComposerFontByCss(el.style?.fontFamily || (tag === 'font' ? el.getAttribute('face') : ''));
  if (resolvedFontId) {
    const matchedOpt = COMPOSER_FONT_OPTIONS.find((f) => f.id === resolvedFontId);
    if (matchedOpt) {
      cleanEl.setAttribute('data-font-id', matchedOpt.id);
      cleanEl.style.fontFamily = matchedOpt.cssFamily;
    }
  }

  el.childNodes.forEach((child) => {
    const cloned = cloneSafeNode(child, targetDoc);
    if (cloned) cleanEl.appendChild(cloned);
  });
  return cleanEl;
}

function populateEditorSafely(container: HTMLDivElement, htmlContent: string, plainTextFallback: string) {
  while (container.firstChild) {
    container.removeChild(container.firstChild);
  }
  if (htmlContent && htmlContent.trim()) {
    const parser = new DOMParser();
    const parsed = parser.parseFromString(`<div>${htmlContent}</div>`, 'text/html');
    const sourceRoot = parsed.body.firstElementChild;
    if (sourceRoot) {
      const frag = document.createDocumentFragment();
      sourceRoot.childNodes.forEach((child) => {
        const cloned = cloneSafeNode(child, document);
        if (cloned) frag.appendChild(cloned);
      });
      container.appendChild(frag);
      return;
    }
  }
  if (plainTextFallback && plainTextFallback.trim()) {
    const frag = document.createDocumentFragment();
    const lines = plainTextFallback.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const p = document.createElement('div');
      if (line) {
        p.textContent = line;
      } else {
        p.appendChild(document.createElement('br'));
      }
      frag.appendChild(p);
    }
    container.appendChild(frag);
  }
}

function fastCountWords(text: string): number {
  let count = 0;
  let inWord = false;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const isSpace = code === 32 || code === 10 || code === 13 || code === 9 || code === 160;
    if (!isSpace) {
      if (!inWord) {
        count++;
        inWord = true;
      }
    } else {
      inWord = false;
    }
  }
  return count;
}

function placeCaretAtEnd(el: HTMLDivElement) {
  try {
    el.focus({ preventScroll: true });
    const selection = window.getSelection();
    if (!selection) return;
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  } catch {
    try {
      el.focus({ preventScroll: true });
    } catch {}
  }
}

function draftsDiffer(a: ComposerDocumentDraft, b: ComposerDocumentDraft): boolean {
  const normText = (s?: string) => (s || '').replace(/\r\n/g, '\n').trim();
  return (
    (a.title || '').trim() !== (b.title || '').trim() ||
    (a.author || '').trim() !== (b.author || '').trim() ||
    Boolean(a.showHeader) !== Boolean(b.showHeader) ||
    (a.paginatePages ?? true) !== (b.paginatePages ?? true) ||
    (a.format || 'pdf') !== (b.format || 'pdf') ||
    (a.folder || 'Main Library') !== (b.folder || 'Main Library') ||
    (a.fontFamily || 'helvetica') !== (b.fontFamily || 'helvetica') ||
    (a.fontSize || 12) !== (b.fontSize || 12) ||
    (a.textAlign || 'left') !== (b.textAlign || 'left') ||
    (a.lineSpacing || 1.5) !== (b.lineSpacing || 1.5) ||
    (a.paragraphSpacing ?? 10) !== (b.paragraphSpacing ?? 10) ||
    (a.marginPreset || 'normal') !== (b.marginPreset || 'normal') ||
    (a.pageSize || 'letter') !== (b.pageSize || 'letter') ||
    normText(a.plainText) !== normText(b.plainText) ||
    (a.htmlContent || '').trim() !== (b.htmlContent || '').trim() ||
    (a.formTextLeftOffsetPt || 0) !== (b.formTextLeftOffsetPt || 0) ||
    JSON.stringify(a.formShapes || []) !== JSON.stringify(b.formShapes || [])
  );
}

export const DocumentComposerView: React.FC<DocumentComposerViewProps> = ({
  initialDraft,
  sessionKey,
  isActiveTab = true,
  savedSnapshot,
  subLibraries,
  onBackToLibrary,
  onDraftChange,
  onRevertToSaved,
  onSaveDraft,
  onPrintDraft,
  onNotify,
}) => {
  const [docId, setDocId] = useState<string | undefined>(initialDraft.docId);
  const [title, setTitle] = useState<string>(initialDraft.title || '');
  const [author, setAuthor] = useState<string>(initialDraft.author || '');
  const [showHeader, setShowHeader] = useState<boolean>(initialDraft.showHeader ?? false);
  const [paginatePages, setPaginatePages] = useState<boolean>(initialDraft.paginatePages ?? true);
  const [format, setFormat] = useState<ComposerFormat>(initialDraft.format || 'pdf');
  const [folder, setFolder] = useState<string>(initialDraft.folder || 'Main Library');
  const [fontFamily, setFontFamily] = useState<ComposerFontFamily>(initialDraft.fontFamily || 'helvetica');
  const [fontSize, setFontSize] = useState<number>(initialDraft.fontSize || 12);
  const [textAlign, setTextAlign] = useState<ComposerTextAlign>(initialDraft.textAlign || 'left');
  const [lineSpacing, setLineSpacing] = useState<number>(initialDraft.lineSpacing || 1.5);
  const [paragraphSpacing, setParagraphSpacing] = useState<number>(initialDraft.paragraphSpacing ?? 10);
  const [marginPreset, setMarginPreset] = useState<ComposerMarginPreset>(initialDraft.marginPreset || 'normal');
  const [pageSize, setPageSize] = useState<ComposerPageSize>(initialDraft.pageSize || 'letter');
  const [inkColor, setInkColor] = useState<string>('#0F172A');

  // Always opens immediately editable unless user explicitly clicks "Turn Off Editing"
  const [isEditingEnabled, setIsEditingEnabled] = useState<boolean>(true);
  const [isComposerSpeaking, setIsComposerSpeaking] = useState<boolean>(false);
  const [wordCount, setWordCount] = useState<number>(0);
  const [charCount, setCharCount] = useState<number>(0);
  const [isEmptyPage, setIsEmptyPage] = useState<boolean>(!(initialDraft.plainText || '').trim());
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isPreparingPrint, setIsPreparingPrint] = useState<boolean>(false);
  const [isReverting, setIsReverting] = useState<boolean>(false);
  const [lastSavedLabel, setLastSavedLabel] = useState<string>(
    savedSnapshot?.updatedAt || initialDraft.updatedAt || ''
  );
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(() =>
    savedSnapshot ? draftsDiffer(initialDraft, savedSnapshot) : false
  );

  const [showFontMenu, setShowFontMenu] = useState<boolean>(false);
  const [showShapesTray, setShowShapesTray] = useState<boolean>(false);
  const [formShapes, setFormShapes] = useState<ComposerFormShape[]>(() =>
    Array.isArray(initialDraft.formShapes) ? initialDraft.formShapes : []
  );
  const [formTextLeftOffsetPt, setFormTextLeftOffsetPt] = useState<number>(
    initialDraft.formTextLeftOffsetPt || 0
  );
  const [preUniformSnapshot, setPreUniformSnapshot] = useState<{
    shapes: ComposerFormShape[];
    htmlContent: string;
    plainText: string;
    textAlign: ComposerTextAlign;
    formTextLeftOffsetPt: number;
  } | null>(null);
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [activeShapeTool, setActiveShapeTool] = useState<ComposerFormShapeType>('square');
  const [tapToStampEnabled, setTapToStampEnabled] = useState<boolean>(false);
  const [shapeStrokeColor, setShapeStrokeColor] = useState<string>('#0F172A');
  const [shapeFillColor, setShapeFillColor] = useState<string>('#2563EB');
  const [shapeStrokeWidth, setShapeStrokeWidth] = useState<number>(1.5);
  const [shapeFillMode, setShapeFillMode] = useState<'transparent' | 'tinted' | 'solid'>('transparent');
  const shapeFillTransparent = shapeFillMode === 'transparent';
  const [formShapeSizes, setFormShapeSizes] = useState<FormShapeSizePrefs>(() =>
    loadFormShapeSizePrefs()
  );
  const [pageRenderWidthPx, setPageRenderWidthPx] = useState<number>(612);
  const [pageRenderHeightPx, setPageRenderHeightPx] = useState<number>(792);
  const [currentViewPage, setCurrentViewPage] = useState<number>(1);
  const [pageJumpInput, setPageJumpInput] = useState<string>('1');

  const savedSelectionRangeRef = useRef<Range | null>(null);
  const pageCardRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const latestHtmlRef = useRef<string>(initialDraft.htmlContent || '');
  const latestPlainTextRef = useRef<string>(initialDraft.plainText || '');
  const wasActiveTabRef = useRef<boolean>(isActiveTab);
  const formShapesRef = useRef<ComposerFormShape[]>(formShapes);
  const formTextLeftOffsetPtRef = useRef<number>(formTextLeftOffsetPt);
  const autosaveTimerRef = useRef<number | null>(null);
  const isDirtyRef = useRef<boolean>(false);
  const buildCurrentDraftRef = useRef<() => ComposerDocumentDraft>(() => initialDraft);
  const onDraftChangeRef = useRef<typeof onDraftChange>(onDraftChange);
  const shapeDragRef = useRef<{
    mode: 'move' | 'resize';
    shapeId: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origXPt: number;
    origYPt: number;
    origWidthPt: number;
    origHeightPt: number;
    shapeType: ComposerFormShapeType;
  } | null>(null);

  formShapesRef.current = formShapes;
  formTextLeftOffsetPtRef.current = formTextLeftOffsetPt;

  useEffect(() => {
    saveFormShapeSizePrefs(formShapeSizes);
  }, [formShapeSizes]);

  useEffect(() => {
    const el = pageCardRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const syncBounds = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 120) setPageRenderWidthPx(rect.width);
      if (rect.height > 120) setPageRenderHeightPx(rect.height);
    };
    syncBounds();
    const obs = new ResizeObserver(syncBounds);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    onDraftChangeRef.current = onDraftChange;
  }, [onDraftChange]);

  const applyDraftToView = (draft: ComposerDocumentDraft, baseline?: ComposerDocumentDraft | null) => {
    setDocId(draft.docId);
    setTitle(draft.title || '');
    setAuthor(draft.author || '');
    setShowHeader(draft.showHeader ?? false);
    setPaginatePages(draft.paginatePages ?? true);
    setFormat(draft.format || 'pdf');
    setFolder(draft.folder || 'Main Library');
    setFontFamily(draft.fontFamily || 'helvetica');
    setFontSize(draft.fontSize || 12);
    setTextAlign(draft.textAlign || 'left');
    setLineSpacing(draft.lineSpacing || 1.5);
    setParagraphSpacing(draft.paragraphSpacing ?? 10);
    setMarginPreset(draft.marginPreset || 'normal');
    setPageSize(draft.pageSize || 'letter');
    const nextShapes = Array.isArray(draft.formShapes) ? draft.formShapes : [];
    setFormShapes(nextShapes);
    formShapesRef.current = nextShapes;
    const nextOffset = draft.formTextLeftOffsetPt || 0;
    setFormTextLeftOffsetPt(nextOffset);
    formTextLeftOffsetPtRef.current = nextOffset;
    setSelectedShapeId(null);
    setCurrentViewPage(1);
    setPageJumpInput('1');
    setLastSavedLabel(baseline?.updatedAt || draft.updatedAt || '');
    setIsEditingEnabled(true);

    const dirty = baseline ? draftsDiffer(draft, baseline) : false;
    setHasUnsavedChanges(dirty);
    isDirtyRef.current = dirty;

    latestHtmlRef.current = draft.htmlContent || '';
    latestPlainTextRef.current = draft.plainText || '';

    const el = editorRef.current;
    if (el) {
      populateEditorSafely(el, draft.htmlContent || '', draft.plainText || '');
      latestHtmlRef.current = el.innerHTML;
      latestPlainTextRef.current = el.innerText;
      const text = (el.textContent || '').trim();
      setIsEmptyPage(text.length === 0);
      setCharCount(text.length);
      setWordCount(text ? fastCountWords(text) : 0);
      // Place cursor immediately on the locked white page without scrolling above the top tabs
      window.setTimeout(() => {
        if (editorRef.current) {
          placeCaretAtEnd(editorRef.current);
        }
      }, 40);
    }
  };

  // Hydrate white page ONLY when a new document/session is opened (never mid-typing)
  useEffect(() => {
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    applyDraftToView(initialDraft, savedSnapshot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey]);

  const buildCurrentDraft = (): ComposerDocumentDraft => {
    const el = editorRef.current;
    const htmlContent = el ? el.innerHTML : latestHtmlRef.current;
    const plainText = el ? el.innerText : latestPlainTextRef.current;
    if (el) {
      latestHtmlRef.current = htmlContent;
      latestPlainTextRef.current = plainText;
    }
    return {
      docId,
      title: title.trim() || 'Untitled_Document',
      author: author.trim(),
      showHeader,
      paginatePages,
      format,
      folder: folder || 'Main Library',
      fontFamily,
      fontSize,
      textAlign,
      lineSpacing,
      paragraphSpacing,
      marginPreset,
      pageSize,
      htmlContent,
      plainText,
      formShapes: formShapesRef.current,
      formTextLeftOffsetPt: formTextLeftOffsetPtRef.current,
      updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
  };

  buildCurrentDraftRef.current = buildCurrentDraft;

  // Debounced live working-draft persistence so switching tabs or closing/reopening keeps edits intact
  const scheduleLiveDraftPersist = () => {
    setHasUnsavedChanges(true);
    isDirtyRef.current = true;
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      onDraftChangeRef.current?.(buildCurrentDraftRef.current());
    }, 250);
  };

  // Flush live draft immediately whenever user clicks off the Composer tab while keeping the view mounted
  useEffect(() => {
    if (wasActiveTabRef.current && !isActiveTab) {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      if (isDirtyRef.current) {
        onDraftChangeRef.current?.(buildCurrentDraftRef.current());
      }
    }
    wasActiveTabRef.current = isActiveTab;
  }, [isActiveTab]);

  // Flush live draft immediately if user hides tab, closes browser, or component unmounts
  useEffect(() => {
    const flushNow = () => {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      if (isDirtyRef.current) {
        onDraftChangeRef.current?.(buildCurrentDraftRef.current());
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('pagehide', flushNow);
    window.addEventListener('beforeunload', flushNow);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      flushNow();
      window.removeEventListener('pagehide', flushNow);
      window.removeEventListener('beforeunload', flushNow);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const updateMetricsFromEditor = () => {
    const el = editorRef.current;
    if (!el) return;
    latestHtmlRef.current = el.innerHTML;
    latestPlainTextRef.current = el.innerText;
    // Use textContent + single-pass counter so 200-page typing/pasting never forces slow synchronous reflow
    const rawText = el.textContent || '';
    const trimmed = rawText.trim();
    setIsEmptyPage(trimmed.length === 0);
    setCharCount(trimmed.length);
    setWordCount(trimmed ? fastCountWords(trimmed) : 0);
    scheduleLiveDraftPersist();
  };

  const handleEditorPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (!isEditingEnabled) return;
    const el = editorRef.current;
    if (!el) return;
    const plain = e.clipboardData?.getData('text/plain') || '';
    // For large multi-page pastes (>12,000 chars), insert cleanly in one DocumentFragment batch
    // so 200-page Word/Google Docs pastes never freeze or stop partway
    if (plain.length > 12000) {
      e.preventDefault();
      const lines = plain.replace(/\r\n/g, '\n').split('\n');
      const frag = document.createDocumentFragment();
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const div = document.createElement('div');
        if (line) {
          div.textContent = line;
        } else {
          div.appendChild(document.createElement('br'));
        }
        frag.appendChild(div);
      }
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        const lastChild = frag.lastChild;
        range.insertNode(frag);
        if (lastChild) {
          const nextRange = document.createRange();
          nextRange.selectNodeContents(lastChild);
          nextRange.collapse(false);
          sel.removeAllRanges();
          sel.addRange(nextRange);
        }
      } else {
        el.appendChild(frag);
        placeCaretAtEnd(el);
      }
      updateMetricsFromEditor();
      onNotify?.(
        `Pasted ${fastCountWords(plain).toLocaleString()} words downward — all pages kept in one document.`,
        'success'
      );
    }
  };

  const applyFormatCommand = (command: string, value?: string) => {
    if (!isEditingEnabled) return;
    const el = editorRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    try {
      document.execCommand(command, false, value);
    } catch {}
    updateMetricsFromEditor();
  };

  const applyAlignment = (align: ComposerTextAlign) => {
    if (!isEditingEnabled) return;
    setTextAlign(align);
    const el = editorRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const cmdMap: Record<ComposerTextAlign, string> = {
      left: 'justifyLeft',
      center: 'justifyCenter',
      right: 'justifyRight',
      justify: 'justifyFull',
    };
    try {
      document.execCommand(cmdMap[align], false);
    } catch {}
    scheduleLiveDraftPersist();
  };

  const insertPageBreak = () => {
    if (!isEditingEnabled) return;
    const el = editorRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const hr = document.createElement('hr');
    hr.setAttribute('data-page-break', 'true');
    hr.setAttribute('contenteditable', 'false');
    hr.className = 'my-6 border-t-2 border-dashed border-blue-300';

    const nextPara = document.createElement('div');
    nextPara.appendChild(document.createElement('br'));

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(nextPara);
      range.insertNode(hr);
      const newRange = document.createRange();
      newRange.setStart(nextPara, 0);
      newRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(newRange);
    } else {
      el.appendChild(hr);
      el.appendChild(nextPara);
    }
    updateMetricsFromEditor();
    onNotify?.('Inserted page break', 'info');
  };

  const handleToggleEditing = () => {
    const next = !isEditingEnabled;
    setIsEditingEnabled(next);
    if (next) {
      window.setTimeout(() => {
        if (editorRef.current) placeCaretAtEnd(editorRef.current);
      }, 30);
      onNotify?.('Editing turned ON — cursor ready on the page.', 'info');
    } else {
      editorRef.current?.blur();
      onNotify?.('Editing turned OFF — page is locked read-only.', 'info');
    }
  };

  const handleSaveAction = async (options: { openInViewer?: boolean; openSaveAs?: boolean } = {}) => {
    if (isSaving) return;
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    setIsSaving(true);
    try {
      const currentDraft = buildCurrentDraft();
      const savedId = await onSaveDraft(currentDraft, options);
      if (savedId) {
        setDocId(savedId);
      }
      setLastSavedLabel(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      setHasUnsavedChanges(false);
      isDirtyRef.current = false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleRevertChanges = async () => {
    if (isReverting || !savedSnapshot) return;
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    setIsReverting(true);
    try {
      let restored: ComposerDocumentDraft | null = savedSnapshot;
      if (docId && onRevertToSaved) {
        const fromApp = await onRevertToSaved(docId);
        if (fromApp) restored = fromApp;
      }
      if (restored) {
        applyDraftToView(restored, restored);
        onNotify?.('Reverted all changes back to last saved version.', 'success');
      }
    } finally {
      setIsReverting(false);
    }
  };

  const handleResetBlankPage = () => {
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    const el = editorRef.current;
    if (el) {
      while (el.firstChild) el.removeChild(el.firstChild);
    }
    latestHtmlRef.current = '';
    latestPlainTextRef.current = '';
    const freshBlank: ComposerDocumentDraft = {
      title: '',
      author: '',
      showHeader: false,
      paginatePages,
      format,
      folder: folder || 'Main Library',
      fontFamily,
      fontSize,
      textAlign,
      lineSpacing,
      paragraphSpacing,
      marginPreset,
      pageSize,
      htmlContent: '',
      plainText: '',
      formShapes: [],
      formTextLeftOffsetPt: 0,
    };
    setDocId(undefined);
    setTitle('');
    setAuthor('');
    setShowHeader(false);
    setFormShapes([]);
    formShapesRef.current = [];
    setFormTextLeftOffsetPt(0);
    formTextLeftOffsetPtRef.current = 0;
    setPreUniformSnapshot(null);
    setSelectedShapeId(null);
    setWordCount(0);
    setCharCount(0);
    setIsEmptyPage(true);
    setIsEditingEnabled(true);
    setHasUnsavedChanges(false);
    isDirtyRef.current = false;
    setLastSavedLabel('');
    onDraftChangeRef.current?.(freshBlank);
    window.setTimeout(() => {
      if (editorRef.current) placeCaretAtEnd(editorRef.current);
    }, 30);
    onNotify?.('Started a fresh blank white page.', 'info');
  };

  const openWritingStyleMenu = () => {
    if (!isEditingEnabled) return;
    setShowShapesTray(false);
    // Save active editor selection so selecting a font can style highlighted words inline
    const el = editorRef.current;
    const sel = window.getSelection();
    if (el && sel && sel.rangeCount > 0 && el.contains(sel.anchorNode) && !sel.isCollapsed) {
      savedSelectionRangeRef.current = sel.getRangeAt(0).cloneRange();
    } else {
      savedSelectionRangeRef.current = null;
    }
    setShowFontMenu((prev) => !prev);
  };

  const getPreferredDimsForType = (
    shapeType: ComposerFormShapeType,
    prefs: FormShapeSizePrefs = formShapeSizes
  ): { widthPt: number; heightPt: number } => {
    if (shapeType === 'square') {
      return { widthPt: prefs.squareSize, heightPt: prefs.squareSize };
    }
    if (shapeType === 'circle') {
      const d = prefs.circleWidth;
      return { widthPt: d, heightPt: d };
    }
    if (shapeType === 'oval') {
      return { widthPt: prefs.ovalWidth, heightPt: prefs.ovalHeight };
    }
    return { widthPt: prefs.rectWidth, heightPt: prefs.rectHeight };
  };

  const commitShapesUpdate = (updater: (prev: ComposerFormShape[]) => ComposerFormShape[]) => {
    setFormShapes((prev) => {
      const next = updater(prev);
      formShapesRef.current = next;
      return next;
    });
    scheduleLiveDraftPersist();
  };

  const persistShapeSizeForType = (
    shapeType: ComposerFormShapeType,
    widthPt: number,
    heightPt: number
  ) => {
    setFormShapeSizes((prev) => {
      if (shapeType === 'square') {
        const s = clampFormShapeDimension(widthPt, FORM_SHAPE_MAX_HEIGHT_PT);
        return { ...prev, squareSize: s };
      }
      if (shapeType === 'circle') {
        const d = clampFormShapeDimension(widthPt, FORM_SHAPE_MAX_HEIGHT_PT);
        return { ...prev, circleWidth: d, circleHeight: d };
      }
      if (shapeType === 'oval') {
        return {
          ...prev,
          ovalWidth: clampFormShapeDimension(widthPt, FORM_SHAPE_MAX_WIDTH_PT),
          ovalHeight: clampFormShapeDimension(heightPt, FORM_SHAPE_MAX_HEIGHT_PT),
        };
      }
      return {
        ...prev,
        rectWidth: clampFormShapeDimension(widthPt, FORM_SHAPE_MAX_WIDTH_PT),
        rectHeight: clampFormShapeDimension(heightPt, FORM_SHAPE_MAX_HEIGHT_PT),
      };
    });
  };

  const handleAdjustActiveShapeSize = (
    shapeType: ComposerFormShapeType,
    newWidthPt: number,
    newHeightPt: number
  ) => {
    const isEqualSides = shapeType === 'square' || shapeType === 'circle';
    const clampedW = clampFormShapeDimension(
      newWidthPt,
      isEqualSides ? FORM_SHAPE_MAX_HEIGHT_PT : FORM_SHAPE_MAX_WIDTH_PT
    );
    const clampedH = isEqualSides
      ? clampedW
      : clampFormShapeDimension(newHeightPt, FORM_SHAPE_MAX_HEIGHT_PT);

    persistShapeSizeForType(shapeType, clampedW, clampedH);

    // Live-resize the currently selected shape if it matches this type
    if (selectedShapeId) {
      const target = formShapesRef.current.find((s) => s.id === selectedShapeId);
      if (target && target.type === shapeType) {
        commitShapesUpdate((prev) =>
          prev.map((s) =>
            s.id === selectedShapeId ? { ...s, widthPt: clampedW, heightPt: clampedH } : s
          )
        );
      }
    }
  };

  const handleRestoreDefaultShapeSize = (shapeType: ComposerFormShapeType) => {
    const def = getPreferredDimsForType(shapeType, DEFAULT_FORM_SHAPE_SIZES);
    handleAdjustActiveShapeSize(shapeType, def.widthPt, def.heightPt);
    onNotify?.(
      `Restored ${shapeType} size to default (${def.widthPt}×${def.heightPt} pt).`,
      'info'
    );
  };

  const addFormShapeAt = (
    shapeType: ComposerFormShapeType,
    xPtOverride?: number,
    yPtOverride?: number
  ) => {
    if (!isEditingEnabled) return;
    setActiveShapeTool(shapeType);
    const { widthPt, heightPt } = getPreferredDimsForType(shapeType);
    const pageDimCur = COMPOSER_PAGE_DIMENSIONS[pageSize] || COMPOSER_PAGE_DIMENSIONS.letter;
    const marginCur = (COMPOSER_MARGINS[marginPreset] || COMPOSER_MARGINS.normal).pt;

    let xPt: number;
    let yPt: number;
    if (typeof xPtOverride === 'number' && typeof yPtOverride === 'number') {
      xPt = Math.max(8, Math.min(pageDimCur.widthPt - widthPt - 8, xPtOverride - widthPt / 2));
      yPt = Math.max(8, yPtOverride - heightPt / 2);
    } else {
      const count = formShapesRef.current.length;
      const colOffset = (count % 3) * 28;
      const rowOffset = Math.floor(count / 3) * Math.max(36, heightPt + 14);
      xPt = Math.min(pageDimCur.widthPt - widthPt - 16, marginCur + colOffset);
      yPt = marginCur + 34 + rowOffset;
    }

    const newShape: ComposerFormShape = {
      id: `shape-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: shapeType,
      xPt: Math.round(xPt),
      yPt: Math.round(yPt),
      widthPt,
      heightPt,
      strokeColor: shapeStrokeColor,
      strokeWidthPt: shapeStrokeWidth,
      fillTransparent: shapeFillMode === 'transparent',
      fillColor: shapeFillColor,
      fillOpacity: shapeFillMode === 'solid' ? 0.92 : 0.22,
    };

    commitShapesUpdate((prev) => [...prev, newShape]);
    setSelectedShapeId(newShape.id);
    // Dismiss mobile soft keyboard so the user immediately sees & can drag the shape
    editorRef.current?.blur();
  };

  const duplicateSelectedShape = (shape: ComposerFormShape) => {
    const pageDimCur = COMPOSER_PAGE_DIMENSIONS[pageSize] || COMPOSER_PAGE_DIMENSIONS.letter;
    const dup: ComposerFormShape = {
      ...shape,
      id: `shape-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      xPt: Math.min(pageDimCur.widthPt - shape.widthPt - 8, shape.xPt + 18),
      yPt: shape.yPt + Math.max(18, Math.round(shape.heightPt * 0.65)),
    };
    commitShapesUpdate((prev) => [...prev, dup]);
    setSelectedShapeId(dup.id);
  };

  const deleteShapeById = (shapeId: string) => {
    commitShapesUpdate((prev) => prev.filter((s) => s.id !== shapeId));
    setSelectedShapeId((cur) => (cur === shapeId ? null : cur));
  };

  /**
   * Normalizes top-level editor nodes into discrete block elements and returns non-empty line blocks.
   */
  const getNormalizedEditorLineBlocks = (): HTMLElement[] => {
    const el = editorRef.current;
    if (!el) return [];

    // Ensure raw text nodes or <br>-separated lines are wrapped in <div> blocks so each line is addressable
    const hasOnlyInlineOrText = Array.from(el.childNodes).some(
      (n) =>
        n.nodeType === Node.TEXT_NODE && (n.textContent || '').trim().length > 0
    );
    if (hasOnlyInlineOrText && el.children.length === 0) {
      const rawLines = (el.innerText || '').split('\n');
      populateEditorSafely(el, '', rawLines.join('\n'));
    }

    const blocks: HTMLElement[] = [];
    Array.from(el.children).forEach((child) => {
      const htmlEl = child as HTMLElement;
      const tag = htmlEl.tagName.toLowerCase();
      if (tag === 'hr' || htmlEl.getAttribute('data-page-break') === 'true') return;
      if (tag === 'ul' || tag === 'ol') {
        Array.from(htmlEl.children).forEach((li) => {
          if ((li.textContent || '').trim().length > 0) {
            blocks.push(li as HTMLElement);
          }
        });
      } else if ((htmlEl.textContent || '').trim().length > 0) {
        blocks.push(htmlEl);
      }
    });
    return blocks;
  };

  const trimLeadingIndentFromBlock = (blockEl: HTMLElement) => {
    blockEl.style.textAlign = 'left';
    blockEl.style.marginLeft = '0px';
    blockEl.style.paddingLeft = '0px';
    blockEl.style.textIndent = '0px';

    // Strip ragged leading spaces or tabs from the first text node on the line
    const walker = document.createTreeWalker(blockEl, NodeFilter.SHOW_TEXT);
    const firstText = walker.nextNode() as Text | null;
    if (firstText && firstText.nodeValue) {
      firstText.nodeValue = firstText.nodeValue.replace(/^[\s\u00a0\t]+/, '');
    }
  };

  /**
   * Optional Uniform Form Alignment (Unlocked — user can still move any shape or edit any line freely):
   * - Aligns all Squares & Circles into a uniform left column and uniform size.
   * - Shifts all form text to the left and aligns the Top Line (Question 1) with the lines just below it on Question 2+
   *   (leaving the bottom line unforced if there are 3+ lines).
   */
  const handleUniformFormAlign = (
    mode: 'all' | 'shapes-only' | 'text-only' | 'even-spacing' = 'all'
  ) => {
    if (!isEditingEnabled) return;
    const el = editorRef.current;

    // Save snapshot before aligning so the user is never locked in and can restore in 1 click
    setPreUniformSnapshot({
      shapes: formShapesRef.current.map((s) => ({ ...s })),
      htmlContent: el ? el.innerHTML : '',
      plainText: el ? el.innerText : '',
      textAlign,
      formTextLeftOffsetPt: formTextLeftOffsetPtRef.current,
    });

    const marginCur = (COMPOSER_MARGINS[marginPreset] || COMPOSER_MARGINS.normal).pt;
    const sqSize = formShapeSizes.squareSize;
    const cirSize = formShapeSizes.circleWidth;
    const uniformColWidth = Math.max(sqSize, cirSize);

    const lineBlocks = getNormalizedEditorLineBlocks();
    // We align from the Top Line (index 0) down through Question 2 and lines below it,
    // without worrying about forcing the very bottom line when there are 3+ lines.
    const alignableLineBlocks =
      lineBlocks.length >= 3 ? lineBlocks.slice(0, lineBlocks.length - 1) : lineBlocks;

    if (mode === 'all' || mode === 'text-only') {
      setTextAlign('left');
      alignableLineBlocks.forEach((blk) => {
        trimLeadingIndentFromBlock(blk);
      });

      const hasCheckShapes = formShapesRef.current.some(
        (s) => s.type === 'square' || s.type === 'circle' || s.type === 'oval'
      );
      const nextOffsetPt =
        mode === 'all' && hasCheckShapes ? Math.round(uniformColWidth + 12) : formTextLeftOffsetPtRef.current;
      setFormTextLeftOffsetPt(nextOffsetPt);
      formTextLeftOffsetPtRef.current = nextOffsetPt;
    }

    if (mode === 'all' || mode === 'shapes-only' || mode === 'even-spacing') {
      const currentShapes = [...formShapesRef.current];
      const checkShapes = currentShapes
        .filter((s) => s.type === 'square' || s.type === 'circle' || s.type === 'oval')
        .sort((a, b) => a.yPt - b.yPt);

      if (checkShapes.length > 0) {
        const pageRect = pageCardRef.current?.getBoundingClientRect();
        const lineTopPts: number[] = [];

        if (mode === 'all' && pageRect && alignableLineBlocks.length > 0) {
          alignableLineBlocks.forEach((blk) => {
            const r = blk.getBoundingClientRect();
            const topPt = Math.max(marginCur, Math.round((r.top - pageRect.top) / pxPerPt));
            lineTopPts.push(topPt);
          });
        }

        const uniformLeftXPt =
          mode === 'shapes-only' || mode === 'even-spacing'
            ? Math.max(12, Math.min(...checkShapes.map((s) => s.xPt)))
            : marginCur;

        const baseTopYPt =
          lineTopPts.length > 0
            ? lineTopPts[0]
            : Math.max(marginCur, checkShapes[0]?.yPt || marginCur + 24);
        const verticalStepPt = Math.max(30, uniformColWidth + 14);

        const updatedCheckById = new Map<string, ComposerFormShape>();
        checkShapes.forEach((shape, idx) => {
          const isCircle = shape.type === 'circle' || shape.type === 'oval';
          const targetW = isCircle ? cirSize : sqSize;
          const targetH = isCircle ? cirSize : sqSize;

          let targetYPt = shape.yPt;
          if (mode === 'all' && idx < lineTopPts.length) {
            targetYPt = Math.max(8, lineTopPts[idx] - 2);
          } else if (mode === 'even-spacing' || (mode === 'all' && lineTopPts.length === 0)) {
            targetYPt = baseTopYPt + idx * verticalStepPt;
          } else if (mode === 'all' && idx >= lineTopPts.length) {
            const lastLineY = lineTopPts[lineTopPts.length - 1] || baseTopYPt;
            targetYPt = lastLineY + (idx - lineTopPts.length + 1) * verticalStepPt;
          }

          updatedCheckById.set(shape.id, {
            ...shape,
            type: isCircle ? 'circle' : 'square',
            xPt: Math.round(uniformLeftXPt),
            yPt: Math.round(targetYPt),
            widthPt: targetW,
            heightPt: targetH,
          });
        });

        commitShapesUpdate((prev) =>
          prev.map((s) => updatedCheckById.get(s.id) || s)
        );
      }
    }

    updateMetricsFromEditor();
    if (mode === 'all') {
      onNotify?.(
        'Uniform Form Alignment applied: Squares & Circles aligned in a uniform left column and Top Line aligned with Question 2+ below it. Nothing is locked — drag or edit freely anytime!',
        'success'
      );
    } else if (mode === 'shapes-only') {
      onNotify?.(
        'Aligned all Squares & Circles into a uniform column and size (unlocked — drag any shape freely).',
        'info'
      );
    } else if (mode === 'even-spacing') {
      onNotify?.(
        'Distributed Squares & Circles with uniform vertical spacing (unlocked).',
        'info'
      );
    } else {
      onNotify?.(
        'Shifted form text left and aligned Top Line with Question 2+ lines below it (unlocked).',
        'info'
      );
    }
  };

  const handleRestorePreUniformLayout = () => {
    if (!preUniformSnapshot || !isEditingEnabled) return;
    setFormShapes(preUniformSnapshot.shapes);
    formShapesRef.current = preUniformSnapshot.shapes;
    setTextAlign(preUniformSnapshot.textAlign);
    setFormTextLeftOffsetPt(preUniformSnapshot.formTextLeftOffsetPt);
    formTextLeftOffsetPtRef.current = preUniformSnapshot.formTextLeftOffsetPt;
    if (editorRef.current) {
      populateEditorSafely(
        editorRef.current,
        preUniformSnapshot.htmlContent,
        preUniformSnapshot.plainText
      );
    }
    setPreUniformSnapshot(null);
    updateMetricsFromEditor();
    onNotify?.('Restored previous freeform layout — all shapes and text remain unlocked.', 'info');
  };

  const handleClearTextLeftOffset = () => {
    setFormTextLeftOffsetPt(0);
    formTextLeftOffsetPtRef.current = 0;
    scheduleLiveDraftPersist();
    onNotify?.('Cleared left checkbox text offset — text now starts flush at the page margin.', 'info');
  };

  /**
   * Loads a sample Daily Shelf Stocking & Aisle Inventory Checklist Form with:
   * - Built-in vector Squares (checkboxes) and built-in vector Circles (shift status bubbles)
   * - Top Line (Question 1) left-aligned with Question 2 and subsequent questions below it
   * - Built-in vector Edged Rectangle field box to enter the Number of Shelves Stocked
   * - Optional immediate PDF download + Library save
   */
  const handleLoadSampleShelfInventoryForm = async (downloadPdfImmediately = false) => {
    const sq = Math.max(14, Math.min(28, formShapeSizes.squareSize || 18));
    const cir = Math.max(14, Math.min(28, formShapeSizes.circleWidth || 18));
    const marginCur = COMPOSER_MARGINS.normal.pt;

    const sampleDraft = createSampleShelfInventoryFormDraft({
      docId,
      folder: folder || 'Main Library',
      squareSizePt: sq,
      circleSizePt: cir,
    });

    applyDraftToView(sampleDraft, savedSnapshot);
    setShowShapesTray(true);
    onDraftChangeRef.current?.(sampleDraft);

    // After DOM renders the sample lines, fine-tune each built-in Square, Circle, and Edged Rectangle vertical Y to match its rendered line
    window.setTimeout(() => {
      const pageRect = pageCardRef.current?.getBoundingClientRect();
      const blocks = getNormalizedEditorLineBlocks();
      if (pageRect && blocks.length >= 8) {
        const currentPxPerPt = Math.max(0.35, pageRect.width / 612);
        commitShapesUpdate((prev) =>
          prev.map((sh, idx) => {
            if (idx < 8 && blocks[idx]) {
              const r = blocks[idx].getBoundingClientRect();
              const lineTopPt = Math.max(marginCur, Math.round((r.top - pageRect.top) / currentPxPerPt));
              return { ...sh, yPt: lineTopPt };
            }
            if (sh.type === 'rectangle' && blocks[7]) {
              const r = blocks[7].getBoundingClientRect();
              const lineTopPt = Math.max(marginCur, Math.round((r.top - pageRect.top) / currentPxPerPt));
              return { ...sh, yPt: Math.max(marginCur, lineTopPt - 2) };
            }
            return sh;
          })
        );
      }
    }, 60);

    if (downloadPdfImmediately) {
      try {
        const built = await buildComposedDocumentFile(sampleDraft);
        triggerDownload(built.blob, built.filename);
        await onSaveDraft(sampleDraft, { openSaveAs: true });
      } catch {
        onNotify?.('Loaded Sample Shelf Stocking Checklist Form onto the page!', 'success');
      }
    } else {
      onNotify?.(
        'Loaded Sample Shelf Stocking & Inventory Checklist with the app’s built-in vector Squares, Circles, and Shelves-Stocked Rectangle box (unlocked & editable)!',
        'success'
      );
    }
  };

  const applyWritingStyle = (targetFontId: ComposerFontFamily) => {
    const opt = COMPOSER_FONT_OPTIONS.find((f) => f.id === targetFontId) || COMPOSER_FONT_OPTIONS[0];
    setShowFontMenu(false);
    const el = editorRef.current;
    const savedRange = savedSelectionRangeRef.current;
    savedSelectionRangeRef.current = null;

    // If the user highlighted specific words on a line, apply the writing style directly to those words
    if (el && savedRange && !savedRange.collapsed && el.contains(savedRange.commonAncestorContainer)) {
      try {
        el.focus({ preventScroll: true });
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(savedRange);
          const span = document.createElement('span');
          span.setAttribute('data-font-id', opt.id);
          span.style.fontFamily = opt.cssFamily;
          if (opt.visualScale !== 1) {
            span.style.fontSize = `${Math.round(opt.visualScale * 100)}%`;
          }
          const extracted = savedRange.extractContents();
          span.appendChild(extracted);
          savedRange.insertNode(span);
          const nextRange = document.createRange();
          nextRange.selectNodeContents(span);
          nextRange.collapse(false);
          sel.removeAllRanges();
          sel.addRange(nextRange);
          updateMetricsFromEditor();
          onNotify?.(`Applied ${opt.shortLabel} to selected text`, 'info');
          return;
        }
      } catch {}
    }

    // Otherwise apply the writing style cleanly across the entire page right away
    setFontFamily(opt.id);
    scheduleLiveDraftPersist();
    onNotify?.(`Writing style switched to ${opt.label}`, 'info');
  };

  const activeFontOption = COMPOSER_FONT_OPTIONS.find((f) => f.id === fontFamily) || COMPOSER_FONT_OPTIONS[0];
  const activeMargin = COMPOSER_MARGINS[marginPreset] || COMPOSER_MARGINS.normal;
  const activePageDim = COMPOSER_PAGE_DIMENSIONS[pageSize] || COMPOSER_PAGE_DIMENSIONS.letter;
  const estimatedPages = Math.max(
    1,
    Math.ceil(Math.max(1, wordCount) / Math.max(180, Math.round(450 / Math.max(1, lineSpacing))))
  );

  const pagePaddingCss = `clamp(${Math.max(16, Math.round(activeMargin.px * 0.42))}px, 4.5vw, ${activeMargin.px}px)`;
  const effectiveBodyFontPx = Math.round(fontSize * 1.333 * activeFontOption.visualScale);
  const pxPerPt = Math.max(0.35, pageRenderWidthPx / activePageDim.widthPt);
  const singlePageHeightPx = Math.max(360, Math.round(activePageDim.heightPt * pxPerPt));
  const renderedPageCount = paginatePages
    ? Math.max(1, Math.ceil(Math.max(1, pageRenderHeightPx - 8) / singlePageHeightPx))
    : 1;
  const displayTotalPages = paginatePages ? renderedPageCount : estimatedPages;

  useEffect(() => {
    if (!paginatePages) {
      setCurrentViewPage(1);
      setPageJumpInput('1');
      return;
    }
    let rafId: number | null = null;
    const updateVisiblePage = () => {
      rafId = null;
      const card = pageCardRef.current;
      if (!card) return;
      const rect = card.getBoundingClientRect();
      const offsetIntoCard = Math.max(0, 180 - rect.top);
      const calc = Math.min(renderedPageCount, Math.max(1, Math.floor(offsetIntoCard / singlePageHeightPx) + 1));
      setCurrentViewPage((prev) => (prev === calc ? prev : calc));
      setPageJumpInput((prev) => (prev === String(calc) ? prev : String(calc)));
    };
    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateVisiblePage);
      }
    };
    updateVisiblePage();
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('scroll', onScroll);
    };
  }, [paginatePages, renderedPageCount, singlePageHeightPx]);

  const scrollToPageNumber = (targetPage: number) => {
    const clamped = Math.max(1, Math.min(renderedPageCount, targetPage));
    setCurrentViewPage(clamped);
    setPageJumpInput(String(clamped));
    if (clamped === 1) {
      pageCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const anchor = pageCardRef.current?.querySelector(`[data-composer-page-anchor="${clamped}"]`) as HTMLElement | null;
    if (anchor) {
      anchor.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (pageCardRef.current) {
      const rect = pageCardRef.current.getBoundingClientRect();
      window.scrollTo({
        top: Math.max(0, window.scrollY + rect.top + (clamped - 1) * singlePageHeightPx - 140),
        behavior: 'smooth',
      });
    }
  };

  const handleTogglePaginatePages = () => {
    const next = !paginatePages;
    setPaginatePages(next);
    setTimeout(() => {
      const updatedDraft = { ...buildCurrentDraftRef.current(), paginatePages: next };
      onDraftChangeRef.current?.(updatedDraft);
      setHasUnsavedChanges(true);
      isDirtyRef.current = true;
    }, 0);
    onNotify?.(
      next
        ? 'Pages turned ON — broken into separate downward pages for reading & selective page printing (saves as one document).'
        : 'Pages turned OFF — continuous single-flow sheet (still saves everything into one document).',
      'info'
    );
  };

  const handlePrintComposedDocument = async () => {
    if (!onPrintDraft || isPreparingPrint) return;
    setIsPreparingPrint(true);
    try {
      const draft = buildCurrentDraftRef.current();
      await onPrintDraft(draft, currentViewPage, displayTotalPages);
    } finally {
      setIsPreparingPrint(false);
    }
  };

  const selectedShape = selectedShapeId
    ? formShapes.find((s) => s.id === selectedShapeId) || null
    : null;
  const inspectorShapeType: ComposerFormShapeType = selectedShape?.type || activeShapeTool;
  const inspectorDims = getPreferredDimsForType(inspectorShapeType);
  const inspectorDefaultDims = getPreferredDimsForType(inspectorShapeType, DEFAULT_FORM_SHAPE_SIZES);
  const inspectorIsCustomSize =
    inspectorDims.widthPt !== inspectorDefaultDims.widthPt ||
    inspectorDims.heightPt !== inspectorDefaultDims.heightPt;

  const handleShapePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    shape: ComposerFormShape,
    mode: 'move' | 'resize'
  ) => {
    if (!isEditingEnabled) return;
    e.stopPropagation();
    e.preventDefault();
    editorRef.current?.blur();
    setSelectedShapeId(shape.id);
    setActiveShapeTool(shape.type);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    shapeDragRef.current = {
      mode,
      shapeId: shape.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origXPt: shape.xPt,
      origYPt: shape.yPt,
      origWidthPt: shape.widthPt,
      origHeightPt: shape.heightPt,
      shapeType: shape.type,
    };
  };

  const handleShapePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = shapeDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dxPt = (e.clientX - drag.startClientX) / pxPerPt;
    const dyPt = (e.clientY - drag.startClientY) / pxPerPt;

    if (drag.mode === 'move') {
      const nextX = Math.max(
        4,
        Math.min(activePageDim.widthPt - drag.origWidthPt - 4, Math.round(drag.origXPt + dxPt))
      );
      const nextY = Math.max(4, Math.round(drag.origYPt + dyPt));
      setFormShapes((prev) => {
        const next = prev.map((s) =>
          s.id === drag.shapeId ? { ...s, xPt: nextX, yPt: nextY } : s
        );
        formShapesRef.current = next;
        return next;
      });
    } else {
      const isEqualSides = drag.shapeType === 'square' || drag.shapeType === 'circle';
      if (isEqualSides) {
        const delta = Math.abs(dxPt) >= Math.abs(dyPt) ? dxPt : dyPt;
        const nextSide = clampFormShapeDimension(
          drag.origWidthPt + delta,
          Math.min(FORM_SHAPE_MAX_HEIGHT_PT, Math.round(activePageDim.widthPt - drag.origXPt - 6))
        );
        setFormShapes((prev) => {
          const next = prev.map((s) =>
            s.id === drag.shapeId ? { ...s, widthPt: nextSide, heightPt: nextSide } : s
          );
          formShapesRef.current = next;
          return next;
        });
      } else {
        const nextW = clampFormShapeDimension(
          drag.origWidthPt + dxPt,
          Math.min(FORM_SHAPE_MAX_WIDTH_PT, Math.round(activePageDim.widthPt - drag.origXPt - 6))
        );
        const nextH = clampFormShapeDimension(drag.origHeightPt + dyPt, FORM_SHAPE_MAX_HEIGHT_PT);
        setFormShapes((prev) => {
          const next = prev.map((s) =>
            s.id === drag.shapeId ? { ...s, widthPt: nextW, heightPt: nextH } : s
          );
          formShapesRef.current = next;
          return next;
        });
      }
    }
  };

  const handleShapePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = shapeDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    shapeDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    if (drag.mode === 'resize') {
      const updated = formShapesRef.current.find((s) => s.id === drag.shapeId);
      if (updated) {
        persistShapeSizeForType(updated.type, updated.widthPt, updated.heightPt);
      }
    }
    scheduleLiveDraftPersist();
  };

  const handlePageCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isEditingEnabled) return;
    if (tapToStampEnabled && pageCardRef.current) {
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('[data-composer-shape="true"]')) return;
      const rect = pageCardRef.current.getBoundingClientRect();
      const clickXPt = (e.clientX - rect.left) / pxPerPt;
      const clickYPt = (e.clientY - rect.top) / pxPerPt;
      addFormShapeAt(activeShapeTool, clickXPt, clickYPt);
      return;
    }
    if (selectedShapeId) {
      const targetEl = e.target as HTMLElement | null;
      if (!targetEl?.closest('[data-composer-shape="true"]')) {
        setSelectedShapeId(null);
      }
    }
    if (e.target === e.currentTarget) {
      editorRef.current?.focus({ preventScroll: true });
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-slate-200/75 w-full max-w-full overflow-x-hidden">
      {/* Row 1: Docked Static Document Header & Controls (Locked cleanly below top nav tabs) */}
      <div className="relative bg-white border-b border-slate-200 shadow-xs shrink-0">
        <div className="px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100">
          <div className="flex items-center flex-wrap gap-1.5 sm:gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={onBackToLibrary}
              className="flex items-center space-x-1 text-slate-600 hover:text-slate-900 text-xs bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-lg border border-slate-200 font-semibold cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Library</span>
            </button>

            <div className="flex items-center space-x-1.5 min-w-[130px] flex-1 max-w-xs">
              <FileText className="w-4 h-4 text-purple-600 shrink-0" />
              <input
                type="text"
                value={title}
                readOnly={!isEditingEnabled}
                onChange={(e) => {
                  setTitle(e.target.value);
                  scheduleLiveDraftPersist();
                }}
                placeholder="Untitled Document"
                aria-label="Document title"
                className={`w-full border rounded-lg px-2.5 py-1 text-xs font-bold text-slate-900 focus:outline-none ${
                  isEditingEnabled
                    ? 'bg-slate-50 hover:bg-white focus:bg-white border-slate-200 focus:border-blue-600'
                    : 'bg-slate-100 border-slate-200 text-slate-600 cursor-default'
                }`}
              />
            </div>

            <div className="flex items-center space-x-1">
              <FolderOpen className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <select
                aria-label="Save to folder"
                value={folder}
                disabled={!isEditingEnabled}
                onChange={(e) => {
                  setFolder(e.target.value);
                  scheduleLiveDraftPersist();
                }}
                className="bg-slate-50 hover:bg-blue-50 disabled:opacity-60 border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-800 focus:outline-none focus:border-blue-600 cursor-pointer max-w-[135px]"
                title="Choose Library or Subfolder"
              >
                {subLibraries.map((lib) => (
                  <option key={lib} value={lib}>
                    {lib}
                  </option>
                ))}
              </select>
            </div>

            <select
              aria-label="Document format"
              value={format}
              disabled={!isEditingEnabled}
              onChange={(e) => {
                setFormat(e.target.value as ComposerFormat);
                scheduleLiveDraftPersist();
              }}
              className="bg-purple-50 disabled:opacity-60 border border-purple-200 rounded-lg px-2 py-1 text-[11px] font-bold text-purple-900 focus:outline-none focus:border-purple-600 cursor-pointer"
              title="Output file format"
            >
              <option value="pdf">.PDF</option>
              <option value="docx">.DOCX (Word)</option>
              <option value="rtf">.RTF (Notes)</option>
              <option value="txt">.TXT (Text)</option>
            </select>
          </div>

          {/* Primary Document Actions: Pages ON/OFF, Editing ON/OFF, Revert, New Page, Save, Save As, Print, Preview */}
          <div className="flex items-center flex-wrap gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleTogglePaginatePages}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border flex items-center space-x-1 cursor-pointer transition-colors ${
                paginatePages
                  ? 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-300'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
              }`}
              title={
                paginatePages
                  ? 'Pages are ON — click to switch to a continuous flow sheet. Save/Save As always saves all content into one document.'
                  : 'Pages are OFF (continuous flow) — click to turn Pages ON so you can view page numbers and print specific pages.'
              }
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{paginatePages ? `Pages: ON (${renderedPageCount})` : 'Pages: OFF'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleEditing}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border flex items-center space-x-1 cursor-pointer transition-colors ${
                isEditingEnabled
                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300'
                  : 'bg-amber-100 hover:bg-amber-200 text-amber-900 border-amber-300'
              }`}
              title={
                isEditingEnabled
                  ? 'Full-page editing is active — click to turn OFF editing and lock the page'
                  : 'Editing is OFF (read-only) — click to turn ON full-page editing'
              }
            >
              {isEditingEnabled ? (
                <>
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Editing: ON</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>Editing: OFF</span>
                </>
              )}
            </button>

            {savedSnapshot && (
              <button
                type="button"
                disabled={!hasUnsavedChanges || isReverting || isSaving}
                onClick={() => void handleRevertChanges()}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border flex items-center space-x-1 transition-colors ${
                  hasUnsavedChanges
                    ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300 cursor-pointer shadow-xs'
                    : 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
                }`}
                title="Revert all changes back to the last explicitly saved version (works even after reopening the app)"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isReverting ? 'Reverting…' : 'Revert Changes'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleResetBlankPage}
              className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center space-x-1 cursor-pointer"
              title="Start a brand-new blank page"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">New Page</span>
            </button>

            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSaveAction({ openInViewer: false })}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-xs flex items-center space-x-1 cursor-pointer"
              title="Commit and save current edits as one document in Library"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Saving…' : 'Save'}</span>
            </button>

            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSaveAction({ openSaveAs: true })}
              className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg text-xs font-bold flex items-center space-x-1 cursor-pointer"
              title="Save As one document to Device Downloads or another Subfolder"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Save As</span>
            </button>

            {onPrintDraft && (
              <button
                type="button"
                disabled={isPreparingPrint}
                onClick={() => void handlePrintComposedDocument()}
                className="px-2.5 py-1.5 bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold shadow-xs flex items-center space-x-1 cursor-pointer"
                title="Print all pages or choose specific pages / page ranges"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isPreparingPrint ? 'Preparing…' : 'Print'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSaveAction({ openInViewer: true })}
              className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-xs flex items-center space-x-1 cursor-pointer"
              title="Save and preview rendered PDF/document in Viewer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Preview</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
                  onNotify?.('Text-to-Speech is not supported in this browser.', 'error');
                  return;
                }
                if (isComposerSpeaking) {
                  window.speechSynthesis.cancel();
                  setIsComposerSpeaking(false);
                  onNotify?.('Stopped reading.', 'info');
                  return;
                }
                const text = editorRef.current?.innerText?.trim() || '';
                if (!text) {
                  onNotify?.('No text in composer to read aloud.', 'info');
                  return;
                }
                window.speechSynthesis.cancel();
                const utterance = new SpeechSynthesisUtterance(text);
                utterance.onend = () => setIsComposerSpeaking(false);
                utterance.onerror = () => setIsComposerSpeaking(false);
                setIsComposerSpeaking(true);
                window.speechSynthesis.speak(utterance);
                onNotify?.('Reading composed text aloud...', 'success');
              }}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1 cursor-pointer shadow-xs ${
                isComposerSpeaking
                  ? 'bg-amber-600 hover:bg-amber-700 text-white animate-pulse'
                  : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300'
              }`}
              title="Listen to composed text aloud through device speakers"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>{isComposerSpeaking ? 'Stop Reading' : 'Listen Aloud'}</span>
            </button>
          </div>
        </div>

        {/* Row 2: Compact Mobile-Friendly Formatting, Fonts, Alignment & Spacing Toolbar */}
        <div
          className={`px-3 sm:px-5 py-1.5 bg-slate-50/90 flex items-center gap-1.5 overflow-x-auto sm:flex-wrap text-xs transition-opacity ${
            isEditingEnabled ? '' : 'opacity-45 pointer-events-none select-none'
          }`}
        >
          {/* Form Shapes Button (Squares, Rectangles, Circles, Ovals) — immediately visible on mobile */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowFontMenu(false);
                setShowShapesTray((prev) => !prev);
              }}
              aria-label="Open Form Shapes tools"
              aria-expanded={showShapesTray}
              className={`flex items-center space-x-1.5 border rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                showShapesTray || tapToStampEnabled
                  ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                  : 'bg-blue-50 hover:bg-blue-100 border-blue-300 text-blue-900'
              }`}
              title="Add adjustable Form Squares, Rectangles, Circles, and Ovals directly onto your blank page"
            >
              <Shapes className={`w-3.5 h-3.5 shrink-0 ${showShapesTray || tapToStampEnabled ? 'text-white' : 'text-blue-600'}`} />
              <span>Form Shapes</span>
              {formShapes.length > 0 && (
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums ${
                    showShapesTray || tapToStampEnabled
                      ? 'bg-white/20 text-white'
                      : 'bg-blue-600 text-white'
                  }`}
                >
                  {formShapes.length}
                </span>
              )}
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                  showShapesTray ? 'rotate-180 text-white' : showShapesTray || tapToStampEnabled ? 'text-white' : 'text-blue-500'
                }`}
              />
            </button>
          </div>

          {/* Quick 1-Click Uniform Form Alignment & Sample Shelf Form Buttons */}
          <div className="shrink-0 flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleUniformFormAlign('all')}
              className="flex items-center space-x-1 border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap"
              title="Uniformly align all Squares & Circles into a clean left column and shift Top Line & Question 2+ text uniformly left (unlocked — move anything freely anytime)"
            >
              <AlignLeft className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>Uniform Form Align</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLoadSampleShelfInventoryForm(false)}
              className="flex items-center space-x-1 border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap"
              title="Load sample Daily Shelf Stocking & Aisle Inventory Checklist Form with checkboxes and shelves-stocked field"
            >
              <Check className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
              <span>Sample Shelf Form</span>
            </button>
          </div>

          {/* Visual Writing Style / Font Picker Button (toggles inline zero-clipping picker tray) */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={openWritingStyleMenu}
              aria-label="Choose writing style"
              aria-expanded={showFontMenu}
              className={`flex items-center space-x-1.5 border rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer min-w-[132px] justify-between transition-colors ${
                showFontMenu
                  ? 'bg-purple-600 text-white border-purple-700 shadow-xs'
                  : 'bg-white hover:bg-blue-50 border-slate-200 hover:border-blue-300 text-slate-800'
              }`}
              title="Tap to open Writing Styles (applies to whole page, or highlight words first to mix styles)"
            >
              <span className="flex items-center space-x-1.5 min-w-0">
                <Type className={`w-3.5 h-3.5 shrink-0 ${showFontMenu ? 'text-white' : 'text-purple-600'}`} />
                <span
                  className="truncate text-[13px]"
                  style={{ fontFamily: activeFontOption.cssFamily }}
                >
                  {activeFontOption.shortLabel}
                </span>
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                  showFontMenu ? 'rotate-180 text-white' : 'text-slate-400'
                }`}
              />
            </button>
          </div>

          {/* Font Size */}
          <div className="flex items-center bg-white border border-slate-200 rounded-lg overflow-hidden shrink-0">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setFontSize((s) => Math.max(8, s - 1));
                scheduleLiveDraftPersist();
              }}
              className="px-1.5 py-1 hover:bg-slate-100 text-slate-600 cursor-pointer"
              title="Decrease font size"
            >
              <Minus className="w-3 h-3" />
            </button>
            <select
              aria-label="Font size"
              value={fontSize}
              onChange={(e) => {
                setFontSize(Number(e.target.value));
                scheduleLiveDraftPersist();
              }}
              className="bg-transparent px-1.5 py-1 text-xs font-bold text-slate-800 focus:outline-none cursor-pointer"
              title="Font Size (pt)"
            >
              {!FONT_SIZES.includes(fontSize) && <option value={fontSize}>{fontSize} pt</option>}
              {FONT_SIZES.map((sz) => (
                <option key={sz} value={sz}>
                  {sz} pt
                </option>
              ))}
            </select>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setFontSize((s) => Math.min(48, s + 1));
                scheduleLiveDraftPersist();
              }}
              className="px-1.5 py-1 hover:bg-slate-100 text-slate-600 cursor-pointer"
              title="Increase font size"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          {/* Inline Bold / Italic / Underline + Headings */}
          <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5 space-x-0.5 shrink-0">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormatCommand('bold')}
              className="p-1.5 hover:bg-slate-100 rounded-md text-slate-800 cursor-pointer"
              title="Bold"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormatCommand('italic')}
              className="p-1.5 hover:bg-slate-100 rounded-md text-slate-800 cursor-pointer"
              title="Italic"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormatCommand('underline')}
              className="p-1.5 hover:bg-slate-100 rounded-md text-slate-800 cursor-pointer"
              title="Underline"
            >
              <Underline className="w-3.5 h-3.5" />
            </button>
            <span className="w-px h-4 bg-slate-200 mx-0.5" />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormatCommand('formatBlock', 'H1')}
              className="p-1.5 hover:bg-slate-100 rounded-md text-slate-800 cursor-pointer"
              title="Heading 1"
            >
              <Heading1 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormatCommand('formatBlock', 'H2')}
              className="p-1.5 hover:bg-slate-100 rounded-md text-slate-800 cursor-pointer"
              title="Heading 2"
            >
              <Heading2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormatCommand('formatBlock', 'DIV')}
              className="px-1.5 py-1 hover:bg-slate-100 rounded-md text-[10px] font-bold text-slate-700 cursor-pointer"
              title="Normal Body Text"
            >
              Body
            </button>
          </div>

          {/* Colored Fonts — All Basic Colors + Custom */}
          <div className="flex items-center bg-white border border-slate-200 rounded-lg px-1.5 py-1 gap-1 shrink-0" title="Font Color">
            <span className="text-[10px] font-extrabold text-slate-600 pr-0.5 select-none" style={{ color: inkColor === '#FFFFFF' ? '#475569' : inkColor }}>
              A
            </span>
            {INK_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setInkColor(c.hex);
                  applyFormatCommand('foreColor', c.hex);
                }}
                title={`Font color: ${c.label}`}
                aria-label={`Font color: ${c.label}`}
                className={`w-4 h-4 rounded-full border cursor-pointer transition-transform ${
                  inkColor.toUpperCase() === c.hex.toUpperCase()
                    ? 'ring-2 ring-blue-500 scale-115 border-slate-900'
                    : 'border-slate-300 hover:scale-110'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
            <label
              className="w-5 h-5 rounded-full border border-slate-300 bg-gradient-to-tr from-rose-500 via-amber-400 to-blue-600 cursor-pointer flex items-center justify-center overflow-hidden ml-0.5 shrink-0"
              title="Custom font color"
            >
              <input
                type="color"
                value={inkColor}
                onChange={(e) => {
                  const nextHex = e.target.value;
                  setInkColor(nextHex);
                  applyFormatCommand('foreColor', nextHex);
                }}
                className="opacity-0 w-full h-full cursor-pointer"
                aria-label="Custom font color"
              />
            </label>
          </div>

          {/* Page / Text Alignment */}
          <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5 space-x-0.5 shrink-0">
            {(
              [
                { id: 'left', icon: AlignLeft, label: 'Align Left' },
                { id: 'center', icon: AlignCenter, label: 'Align Center' },
                { id: 'right', icon: AlignRight, label: 'Align Right' },
                { id: 'justify', icon: AlignJustify, label: 'Justify' },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyAlignment(opt.id)}
                  title={opt.label}
                  className={`p-1.5 rounded-md cursor-pointer transition-colors ${
                    textAlign === opt.id
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              );
            })}
          </div>

          {/* Lists & Indent */}
          <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5 space-x-0.5 shrink-0">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormatCommand('insertUnorderedList')}
              className="p-1.5 hover:bg-slate-100 rounded-md text-slate-700 cursor-pointer"
              title="Bullet List"
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormatCommand('insertOrderedList')}
              className="p-1.5 hover:bg-slate-100 rounded-md text-slate-700 cursor-pointer"
              title="Numbered List"
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormatCommand('outdent')}
              className="p-1.5 hover:bg-slate-100 rounded-md text-slate-700 cursor-pointer"
              title="Decrease Indent"
            >
              <IndentDecrease className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormatCommand('indent')}
              className="p-1.5 hover:bg-slate-100 rounded-md text-slate-700 cursor-pointer"
              title="Increase Indent"
            >
              <IndentIncrease className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Line Spacing */}
          <label className="flex items-center space-x-1 bg-white border border-slate-200 rounded-lg px-2 py-1 shrink-0">
            <span className="text-[10px] font-bold text-slate-500 uppercase">Line</span>
            <select
              aria-label="Line spacing"
              value={lineSpacing}
              onChange={(e) => {
                setLineSpacing(Number(e.target.value));
                scheduleLiveDraftPersist();
              }}
              className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
              title="Line Spacing"
            >
              {LINE_SPACINGS.map((ls) => (
                <option key={ls.value} value={ls.value}>
                  {ls.label}
                </option>
              ))}
            </select>
          </label>

          {/* Paragraph Spacing */}
          <label className="flex items-center space-x-1 bg-white border border-slate-200 rounded-lg px-2 py-1 shrink-0">
            <span className="text-[10px] font-bold text-slate-500 uppercase">Para</span>
            <select
              aria-label="Paragraph spacing"
              value={paragraphSpacing}
              onChange={(e) => {
                setParagraphSpacing(Number(e.target.value));
                scheduleLiveDraftPersist();
              }}
              className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
              title="Space After Paragraph"
            >
              {PARAGRAPH_SPACINGS.map((ps) => (
                <option key={ps.value} value={ps.value}>
                  {ps.label}
                </option>
              ))}
            </select>
          </label>

          {/* Page Margins */}
          <label className="flex items-center space-x-1 bg-white border border-slate-200 rounded-lg px-2 py-1 shrink-0">
            <span className="text-[10px] font-bold text-slate-500 uppercase">Margins</span>
            <select
              aria-label="Page margins"
              value={marginPreset}
              onChange={(e) => {
                setMarginPreset(e.target.value as ComposerMarginPreset);
                scheduleLiveDraftPersist();
              }}
              className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
              title="Page Margins"
            >
              {Object.entries(COMPOSER_MARGINS).map(([key, info]) => (
                <option key={key} value={key}>
                  {info.label}
                </option>
              ))}
            </select>
          </label>

          {/* Page Size */}
          <label className="flex items-center space-x-1 bg-white border border-slate-200 rounded-lg px-2 py-1 shrink-0">
            <span className="text-[10px] font-bold text-slate-500 uppercase">Page</span>
            <select
              aria-label="Page size"
              value={pageSize}
              onChange={(e) => {
                setPageSize(e.target.value as ComposerPageSize);
                scheduleLiveDraftPersist();
              }}
              className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
              title="Paper Size"
            >
              {Object.entries(COMPOSER_PAGE_DIMENSIONS).map(([key, info]) => (
                <option key={key} value={key}>
                  {info.label}
                </option>
              ))}
            </select>
          </label>

          {/* Page Break, Header Toggle & Undo/Redo */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={insertPageBreak}
            className="px-2 py-1 bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-300 rounded-lg text-[11px] font-semibold text-slate-700 flex items-center space-x-1 cursor-pointer shrink-0"
            title="Insert a new page break"
          >
            <SeparatorHorizontal className="w-3.5 h-3.5 text-blue-600" />
            <span>Page Break</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowHeader((prev) => !prev);
              scheduleLiveDraftPersist();
            }}
            className={`px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer shrink-0 ${
              showHeader
                ? 'bg-purple-50 border-purple-300 text-purple-800'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
            title="Toggle optional Title & Author header at top of white page"
          >
            Header: {showHeader ? 'ON' : 'OFF'}
          </button>

          <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5 space-x-0.5 shrink-0">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormatCommand('undo')}
              className="p-1.5 hover:bg-slate-100 rounded-md text-slate-600 cursor-pointer"
              title="Undo"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFormatCommand('redo')}
              className="p-1.5 hover:bg-slate-100 rounded-md text-slate-600 cursor-pointer"
              title="Redo"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Inline Visual Writing Style Tray — docked in normal flow so it ALWAYS opens cleanly on iOS & Android even with keyboard up */}
        {showFontMenu && isEditingEnabled && (
          <div className="bg-white border-t border-purple-200 px-3 sm:px-5 py-2.5 shadow-inner">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="text-[11px] font-bold text-purple-900 flex items-center space-x-1.5">
                <Type className="w-3.5 h-3.5 text-purple-600" />
                <span>Writing Styles — tap any style (highlight words first to mix styles)</span>
              </div>
              <button
                type="button"
                onClick={() => setShowFontMenu(false)}
                className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                aria-label="Close writing styles"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 max-h-[240px] overflow-y-auto pr-0.5">
              {COMPOSER_FONT_OPTIONS.map((opt) => {
                const isSelected = fontFamily === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => applyWritingStyle(opt.id)}
                    className={`text-left px-2.5 py-2 rounded-xl flex items-center justify-between gap-1.5 transition-colors cursor-pointer border ${
                      isSelected
                        ? 'bg-purple-50 text-purple-950 border-purple-400 ring-1 ring-purple-300'
                        : 'bg-slate-50/70 hover:bg-blue-50 text-slate-800 border-slate-200'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div
                        className="truncate leading-tight text-slate-900"
                        style={{
                          fontFamily: opt.cssFamily,
                          fontSize: `${Math.round(15 * opt.visualScale)}px`,
                        }}
                      >
                        {opt.shortLabel}
                      </div>
                      <div className="text-[10px] text-slate-500 font-medium truncate">
                        {opt.category}
                      </div>
                    </div>
                    <div className="flex items-center space-x-1 shrink-0">
                      <span
                        className="text-slate-600 px-1.5 py-0.5 bg-white rounded border border-slate-200/80"
                        style={{
                          fontFamily: opt.cssFamily,
                          fontSize: `${Math.round(13 * opt.visualScale)}px`,
                        }}
                      >
                        Aa
                      </span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-purple-600 shrink-0" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {/* Inline Form Shapes Creator Tray — docked in normal flow for zero clipping on mobile */}
        {showShapesTray && isEditingEnabled && (
          <div className="bg-white border-t border-blue-200 px-3 sm:px-5 py-3 shadow-inner space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 flex items-center space-x-1.5">
                <Shapes className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Form Shapes — Tap a shape to place on page, then drag or resize</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTapToStampEnabled((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                    tapToStampEnabled
                      ? 'bg-blue-600 text-white border-blue-700'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                  title="When ON, tapping anywhere on the white page drops the selected shape right where you tap"
                >
                  Tap Page to Stamp: {tapToStampEnabled ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowShapesTray(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                  aria-label="Close form shapes tray"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 4 Primary Form Shape Insert Buttons */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  {
                    type: 'square' as ComposerFormShapeType,
                    label: 'Square',
                    sizeText: `${formShapeSizes.squareSize}×${formShapeSizes.squareSize} pt`,
                    icon: Square,
                  },
                  {
                    type: 'rectangle' as ComposerFormShapeType,
                    label: 'Rectangle',
                    sizeText: `${formShapeSizes.rectWidth}×${formShapeSizes.rectHeight} pt`,
                    icon: RectangleHorizontal,
                  },
                  {
                    type: 'circle' as ComposerFormShapeType,
                    label: 'Circle',
                    sizeText: `${formShapeSizes.circleWidth}×${formShapeSizes.circleWidth} pt`,
                    icon: Circle,
                  },
                  {
                    type: 'oval' as ComposerFormShapeType,
                    label: 'Oval',
                    sizeText: `${formShapeSizes.ovalWidth}×${formShapeSizes.ovalHeight} pt`,
                    icon: Circle,
                  },
                ]
              ).map((item) => {
                const Icon = item.icon;
                const isActive = inspectorShapeType === item.type;
                return (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => addFormShapeAt(item.type)}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-blue-50 border-blue-500 text-blue-950 ring-1 ring-blue-300'
                        : 'bg-slate-50 hover:bg-blue-50/70 border-slate-200 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center space-x-2 min-w-0">
                      {item.type === 'oval' ? (
                        <span className="w-5 h-3 rounded-full border-2 border-blue-600 shrink-0 inline-block" />
                      ) : (
                        <Icon className="w-4 h-4 text-blue-600 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold leading-tight">+ {item.label}</div>
                        <div className="text-[10px] text-slate-500 font-mono tabular-nums">
                          {item.sizeText}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Sticky Adjustable Size Controls + Restore Default + Color/Fill */}
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-bold text-slate-700 capitalize">
                  {inspectorShapeType} Size:
                </span>

                {inspectorShapeType === 'square' || inspectorShapeType === 'circle' ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleAdjustActiveShapeSize(
                          inspectorShapeType,
                          inspectorDims.widthPt - 4,
                          inspectorDims.widthPt - 4
                        )
                      }
                      className="w-7 h-7 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 flex items-center justify-center font-bold text-slate-700 cursor-pointer"
                      title="Decrease size"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="range"
                      min={FORM_SHAPE_MIN_PT}
                      max={240}
                      value={Math.min(240, inspectorDims.widthPt)}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        handleAdjustActiveShapeSize(inspectorShapeType, v, v);
                      }}
                      className="w-24 sm:w-32 accent-blue-600 cursor-pointer"
                      aria-label={`${inspectorShapeType} size slider`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleAdjustActiveShapeSize(
                          inspectorShapeType,
                          inspectorDims.widthPt + 4,
                          inspectorDims.widthPt + 4
                        )
                      }
                      className="w-7 h-7 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 flex items-center justify-center font-bold text-slate-700 cursor-pointer"
                      title="Increase size"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min={FORM_SHAPE_MIN_PT}
                      max={FORM_SHAPE_MAX_HEIGHT_PT}
                      value={inspectorDims.widthPt}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        handleAdjustActiveShapeSize(inspectorShapeType, v, v);
                      }}
                      className="w-14 px-1.5 py-1 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-800 text-center tabular-nums"
                      aria-label={`${inspectorShapeType} size in points`}
                    />
                    <span className="text-[11px] text-slate-500">pt</span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] font-semibold text-slate-500">W</span>
                      <button
                        type="button"
                        onClick={() =>
                          handleAdjustActiveShapeSize(
                            inspectorShapeType,
                            inspectorDims.widthPt - 10,
                            inspectorDims.heightPt
                          )
                        }
                        className="w-7 h-7 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        title="Decrease width"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={FORM_SHAPE_MIN_PT}
                        max={FORM_SHAPE_MAX_WIDTH_PT}
                        value={inspectorDims.widthPt}
                        onChange={(e) =>
                          handleAdjustActiveShapeSize(
                            inspectorShapeType,
                            Number(e.target.value),
                            inspectorDims.heightPt
                          )
                        }
                        className="w-14 px-1.5 py-1 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-800 text-center tabular-nums"
                        aria-label={`${inspectorShapeType} width in points`}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          handleAdjustActiveShapeSize(
                            inspectorShapeType,
                            inspectorDims.widthPt + 10,
                            inspectorDims.heightPt
                          )
                        }
                        className="w-7 h-7 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        title="Increase width"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="text-[11px] font-semibold text-slate-500">H</span>
                      <button
                        type="button"
                        onClick={() =>
                          handleAdjustActiveShapeSize(
                            inspectorShapeType,
                            inspectorDims.widthPt,
                            inspectorDims.heightPt - 4
                          )
                        }
                        className="w-7 h-7 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        title="Decrease height"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={FORM_SHAPE_MIN_PT}
                        max={FORM_SHAPE_MAX_HEIGHT_PT}
                        value={inspectorDims.heightPt}
                        onChange={(e) =>
                          handleAdjustActiveShapeSize(
                            inspectorShapeType,
                            inspectorDims.widthPt,
                            Number(e.target.value)
                          )
                        }
                        className="w-14 px-1.5 py-1 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold text-slate-800 text-center tabular-nums"
                        aria-label={`${inspectorShapeType} height in points`}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          handleAdjustActiveShapeSize(
                            inspectorShapeType,
                            inspectorDims.widthPt,
                            inspectorDims.heightPt + 4
                          )
                        }
                        className="w-7 h-7 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        title="Increase height"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  disabled={!inspectorIsCustomSize}
                  onClick={() => handleRestoreDefaultShapeSize(inspectorShapeType)}
                  className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold bg-white hover:bg-amber-50 text-amber-900 border-amber-300 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  title="Reset this form shape back to its default size"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Restore Default</span>
                </button>
              </div>

              {/* Shape Border Color, Fill Color, Stroke Width & Fill Style */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center bg-white border border-slate-200 rounded-lg px-2 py-1 gap-1">
                  <span className="text-[10px] font-bold text-slate-600 mr-0.5">Border:</span>
                  {INK_COLORS.map((c) => (
                    <button
                      key={`border-${c.hex}`}
                      type="button"
                      onClick={() => {
                        setShapeStrokeColor(c.hex);
                        if (selectedShapeId) {
                          commitShapesUpdate((prev) =>
                            prev.map((s) =>
                              s.id === selectedShapeId ? { ...s, strokeColor: c.hex } : s
                            )
                          );
                        }
                      }}
                      title={`Border color: ${c.label}`}
                      aria-label={`Shape border color: ${c.label}`}
                      className={`w-4 h-4 rounded-full border cursor-pointer transition-transform ${
                        shapeStrokeColor.toUpperCase() === c.hex.toUpperCase()
                          ? 'ring-2 ring-blue-500 scale-115 border-slate-900'
                          : 'border-slate-300 hover:scale-110'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                  <label
                    className="w-4 h-4 rounded-full border border-slate-300 bg-gradient-to-tr from-rose-500 via-amber-400 to-blue-600 cursor-pointer overflow-hidden ml-0.5 shrink-0"
                    title="Custom border color"
                  >
                    <input
                      type="color"
                      value={shapeStrokeColor}
                      onChange={(e) => {
                        const nextHex = e.target.value;
                        setShapeStrokeColor(nextHex);
                        if (selectedShapeId) {
                          commitShapesUpdate((prev) =>
                            prev.map((s) =>
                              s.id === selectedShapeId ? { ...s, strokeColor: nextHex } : s
                            )
                          );
                        }
                      }}
                      className="opacity-0 w-full h-full cursor-pointer"
                    />
                  </label>
                </div>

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
                        if (selectedShapeId) {
                          commitShapesUpdate((prev) =>
                            prev.map((s) =>
                              s.id === selectedShapeId
                                ? {
                                    ...s,
                                    fillTransparent: mode.id === 'transparent',
                                    fillColor: s.fillColor || shapeFillColor,
                                    fillOpacity: mode.id === 'solid' ? 0.92 : 0.22,
                                  }
                                : s
                            )
                          );
                        }
                      }}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        shapeFillMode === mode.id
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center bg-white border border-slate-200 rounded-lg px-2 py-1 gap-1">
                  <span className="text-[10px] font-bold text-slate-600 mr-0.5">Fill:</span>
                  {INK_COLORS.map((c) => (
                    <button
                      key={`fill-${c.hex}`}
                      type="button"
                      onClick={() => {
                        setShapeFillColor(c.hex);
                        const nextMode = shapeFillMode === 'transparent' ? 'tinted' : shapeFillMode;
                        if (shapeFillMode === 'transparent') setShapeFillMode('tinted');
                        if (selectedShapeId) {
                          commitShapesUpdate((prev) =>
                            prev.map((s) =>
                              s.id === selectedShapeId
                                ? {
                                    ...s,
                                    fillTransparent: false,
                                    fillColor: c.hex,
                                    fillOpacity: nextMode === 'solid' ? 0.92 : 0.22,
                                  }
                                : s
                            )
                          );
                        }
                      }}
                      title={`Fill color: ${c.label}`}
                      aria-label={`Shape fill color: ${c.label}`}
                      className={`w-4 h-4 rounded-full border cursor-pointer transition-transform ${
                        !shapeFillTransparent && shapeFillColor.toUpperCase() === c.hex.toUpperCase()
                          ? 'ring-2 ring-blue-500 scale-115 border-slate-900'
                          : 'border-slate-300 hover:scale-110'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                  <label
                    className="w-4 h-4 rounded-full border border-slate-300 bg-gradient-to-tr from-rose-500 via-amber-400 to-blue-600 cursor-pointer overflow-hidden ml-0.5 shrink-0"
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
                        if (selectedShapeId) {
                          commitShapesUpdate((prev) =>
                            prev.map((s) =>
                              s.id === selectedShapeId
                                ? {
                                    ...s,
                                    fillTransparent: false,
                                    fillColor: nextHex,
                                    fillOpacity: nextMode === 'solid' ? 0.92 : 0.22,
                                  }
                                : s
                            )
                          );
                        }
                      }}
                      className="opacity-0 w-full h-full cursor-pointer"
                    />
                  </label>
                </div>

                <select
                  aria-label="Shape border thickness"
                  value={shapeStrokeWidth}
                  onChange={(e) => {
                    const nextW = Number(e.target.value);
                    setShapeStrokeWidth(nextW);
                    if (selectedShapeId) {
                      commitShapesUpdate((prev) =>
                        prev.map((s) =>
                          s.id === selectedShapeId ? { ...s, strokeWidthPt: nextW } : s
                        )
                      );
                    }
                  }}
                  className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-700 cursor-pointer"
                >
                  <option value={1}>Thin (1pt)</option>
                  <option value={1.5}>Medium (1.5pt)</option>
                  <option value={2.5}>Bold (2.5pt)</option>
                </select>
              </div>
            </div>

            {/* Uniform Form Alignment & Sample Shelf Stocking Form Section (Optional & Unlocked) */}
            <div className="p-2.5 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center space-x-1.5 font-bold text-emerald-950">
                  <AlignLeft className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>
                    Uniform Form Alignment (Optional — Unlocked: drag any shape or edit any line freely anytime)
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-white border border-emerald-300 text-[10px] font-bold text-emerald-800">
                  Layout: Unlocked & Free to Move
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleUniformFormAlign('all')}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs flex items-center space-x-1.5 cursor-pointer"
                  title="Align all Squares & Circles into a uniform left column and shift all form text left so the Top Line aligns with Question 2+ below it"
                >
                  <AlignLeft className="w-3.5 h-3.5" />
                  <span>Uniform Form Align (Squares, Circles & Left Text)</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleUniformFormAlign('shapes-only')}
                  className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-900 font-semibold cursor-pointer"
                  title="Align all Squares and Circles to a uniform vertical column and uniform size without moving text"
                >
                  Align Squares & Circles Only
                </button>

                <button
                  type="button"
                  onClick={() => handleUniformFormAlign('even-spacing')}
                  className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-900 font-semibold cursor-pointer"
                  title="Space all Squares & Circles evenly from top to bottom"
                >
                  Even Vertical Spacing
                </button>

                <button
                  type="button"
                  onClick={() => handleUniformFormAlign('text-only')}
                  className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-900 font-semibold cursor-pointer"
                  title="Shift form text left and align Top Line with Question 2 and lines below it (bottom line left untouched)"
                >
                  Align Top Line & Q2+ Text Left
                </button>

                {formTextLeftOffsetPt > 0 && (
                  <button
                    type="button"
                    onClick={handleClearTextLeftOffset}
                    className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 font-semibold cursor-pointer"
                    title="Remove the left checkbox gutter offset so text sits flush with the page margin"
                  >
                    Flush Text to Margin
                  </button>
                )}

                {preUniformSnapshot && (
                  <button
                    type="button"
                    onClick={handleRestorePreUniformLayout}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-950 font-bold flex items-center space-x-1 cursor-pointer"
                    title="Undo uniform alignment and restore your previous freeform shape & text positions"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restore Previous Layout</span>
                  </button>
                )}

                <span className="w-px h-5 bg-emerald-200 mx-1 hidden sm:inline-block" />

                <button
                  type="button"
                  onClick={() => void handleLoadSampleShelfInventoryForm(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-xs flex items-center space-x-1 cursor-pointer"
                  title="Load a sample Shelf Stocking & Inventory Checklist Form with checkboxes and a field to enter the number of shelves stocked"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Load Sample Shelf Checklist</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleLoadSampleShelfInventoryForm(true)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold shadow-xs flex items-center space-x-1 cursor-pointer"
                  title="Load and immediately download the Sample Shelf Stocking Checklist Form as a PDF"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Sample Shelf Form PDF</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main Blank White Page Canvas — unlimited downward growth, zero horizontal drift */}
      <div className="flex-1 w-full overflow-x-clip px-2 sm:px-6 md:px-10 py-4 sm:py-6 flex flex-col items-center touch-pan-y">
        {paginatePages && renderedPageCount > 1 && (
          <div className="w-full max-w-[816px] mb-3 px-3 py-1.5 bg-white/95 border border-indigo-200 rounded-xl shadow-xs flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center space-x-2">
              <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 font-bold">
                Page {currentViewPage} of {renderedPageCount}
              </span>
              <span className="text-[11px] text-slate-500 hidden sm:inline">
                Saves as 1 document • Print any page range
              </span>
            </div>
            <div className="flex items-center space-x-1.5">
              <button
                type="button"
                disabled={currentViewPage <= 1}
                onClick={() => scrollToPageNumber(currentViewPage - 1)}
                className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 font-semibold flex items-center cursor-pointer"
                title="Previous page"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = parseInt(pageJumpInput, 10);
                  if (!Number.isNaN(parsed)) scrollToPageNumber(parsed);
                }}
                className="flex items-center space-x-1"
              >
                <input
                  type="number"
                  min={1}
                  max={renderedPageCount}
                  value={pageJumpInput}
                  onChange={(e) => setPageJumpInput(e.target.value)}
                  aria-label="Go to page number"
                  className="w-14 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-center text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  className="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                >
                  Go
                </button>
              </form>
              <button
                type="button"
                disabled={currentViewPage >= renderedPageCount}
                onClick={() => scrollToPageNumber(currentViewPage + 1)}
                className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 font-semibold flex items-center cursor-pointer"
                title="Next page"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <div
          ref={pageCardRef}
          className={`w-full max-w-[816px] bg-white shadow-xl border rounded-sm flex flex-col relative overflow-x-clip ${
            isEditingEnabled ? 'border-slate-200/90' : 'border-amber-300/90 bg-slate-50/40'
          } ${tapToStampEnabled ? 'cursor-crosshair' : ''}`}
          style={{
            minHeight: `${singlePageHeightPx}px`,
            padding: pagePaddingCss,
          }}
          onClick={handlePageCardClick}
        >
          {/* Visual Page Break Markers when Pages: ON (non-blocking, continuous downward flow) */}
          {paginatePages && (
            <div className="pointer-events-none absolute inset-0 z-[5]" aria-hidden="true">
              <span className="absolute top-2 right-3 text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50/90 px-2 py-0.5 rounded border border-slate-200/80">
                Page 1{renderedPageCount > 1 ? ` of ${renderedPageCount}` : ''}
              </span>
              {Array.from(
                {
                  length:
                    renderedPageCount <= 300
                      ? Math.max(0, renderedPageCount - 1)
                      : Math.min(120, Math.max(0, renderedPageCount - 1)),
                },
                (_, idx) => {
                  const baseStart =
                    renderedPageCount <= 300
                      ? 2
                      : Math.max(2, Math.min(renderedPageCount - 119, currentViewPage - 60));
                  const pageNum = baseStart + idx;
                  if (pageNum > renderedPageCount) return null;
                  const topPx = (pageNum - 1) * singlePageHeightPx;
                  return (
                    <div
                      key={pageNum}
                      data-composer-page-anchor={pageNum}
                      style={{ top: `${topPx}px` }}
                      className="absolute left-0 right-0 border-t-2 border-dashed border-indigo-300/80 flex items-center justify-between px-3 pt-1"
                    >
                      <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 bg-indigo-50/95 px-2 py-0.5 rounded border border-indigo-200 shadow-2xs">
                        Page {pageNum} of {renderedPageCount}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-400 bg-white/90 px-1.5 py-0.5 rounded">
                        Page Break
                      </span>
                    </div>
                  );
                }
              )}
            </div>
          )}
          {/* Optional Inline Title & Author Header */}
          {showHeader && (
            <div className="pb-4 mb-5 border-b border-slate-200 space-y-1">
              <input
                type="text"
                value={title}
                readOnly={!isEditingEnabled}
                onChange={(e) => {
                  setTitle(e.target.value);
                  scheduleLiveDraftPersist();
                }}
                placeholder="Document Title"
                style={{
                  fontFamily: activeFontOption.cssFamily,
                  fontSize: `${Math.min(36, Math.round((fontSize + 10) * activeFontOption.visualScale))}px`,
                }}
                className="w-full font-bold text-slate-900 bg-transparent focus:outline-none placeholder:text-slate-300"
              />
              <input
                type="text"
                value={author}
                readOnly={!isEditingEnabled}
                onChange={(e) => {
                  setAuthor(e.target.value);
                  scheduleLiveDraftPersist();
                }}
                placeholder="Author or subtitle (optional)"
                style={{
                  fontFamily: activeFontOption.cssFamily,
                  fontSize: `${Math.max(13, Math.round(fontSize * activeFontOption.visualScale))}px`,
                }}
                className="w-full italic text-slate-500 bg-transparent focus:outline-none placeholder:text-slate-300"
              />
            </div>
          )}

          {/* Direct On-Page WYSIWYG Editable White Surface */}
          <div className="relative flex-1 flex flex-col">
            {isEmptyPage && formShapes.length === 0 && (
              <div
                className="pointer-events-none select-none absolute top-0 left-0 right-0 text-slate-300"
                style={{
                  fontFamily: activeFontOption.cssFamily,
                  fontSize: `${effectiveBodyFontPx}px`,
                  lineHeight: lineSpacing,
                  textAlign,
                  paddingLeft:
                    formTextLeftOffsetPt > 0
                      ? `${Math.round(formTextLeftOffsetPt * pxPerPt)}px`
                      : undefined,
                }}
              >
                {isEditingEnabled
                  ? 'Start typing directly on your blank white page…'
                  : 'Editing is turned OFF — click "Editing: OFF" above to edit this page.'}
              </div>
            )}
            <div
              ref={editorRef}
              contentEditable={isEditingEnabled && !tapToStampEnabled}
              suppressContentEditableWarning
              spellCheck={isEditingEnabled}
              onInput={updateMetricsFromEditor}
              onPaste={handleEditorPaste}
              onKeyDown={(e) => {
                if (!isEditingEnabled) return;
                if (e.key === 'Tab') {
                  e.preventDefault();
                  applyFormatCommand(e.shiftKey ? 'outdent' : 'indent');
                } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                  e.preventDefault();
                  void handleSaveAction({ openInViewer: false });
                }
              }}
              aria-label="Blank white document editor"
              className={`flex-1 w-full min-h-[560px] focus:outline-none text-slate-900 break-words [&_h1]:text-[1.55em] [&_h1]:font-bold [&_h1]:mb-2 [&_h2]:text-[1.28em] [&_h2]:font-bold [&_h2]:mb-1.5 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:mb-[var(--composer-para-gap)] [&_div]:mb-[var(--composer-para-gap)] ${
                tapToStampEnabled
                  ? 'cursor-crosshair select-none'
                  : isEditingEnabled
                  ? 'cursor-text'
                  : 'cursor-default select-text'
              }`}
              style={
                {
                  fontFamily: activeFontOption.cssFamily,
                  fontSize: `${effectiveBodyFontPx}px`,
                  lineHeight: lineSpacing,
                  textAlign,
                  paddingLeft:
                    formTextLeftOffsetPt > 0
                      ? `${Math.round(formTextLeftOffsetPt * pxPerPt)}px`
                      : undefined,
                  '--composer-para-gap': `${paragraphSpacing}px`,
                } as React.CSSProperties
              }
            />
          </div>

          {/* Interactive Vector Form Shapes Layer (Squares, Rectangles, Circles, Ovals) */}
          {formShapes.length > 0 && (
            <div className="pointer-events-none absolute inset-0 z-10 overflow-x-clip">
              {formShapes.map((shape) => {
                const isSelected = selectedShapeId === shape.id;
                const leftPx = shape.xPt * pxPerPt;
                const topPx = shape.yPt * pxPerPt;
                const widthPx = Math.max(12, shape.widthPt * pxPerPt);
                const heightPx = Math.max(12, shape.heightPt * pxPerPt);
                const strokePx = Math.max(1.25, shape.strokeWidthPt * pxPerPt);
                const isRounded = shape.type === 'circle' || shape.type === 'oval';
                const flipBarBelow = topPx < 44;
                const alignBarRight = leftPx + 136 > pageRenderWidthPx;

                return (
                  <div
                    key={shape.id}
                    data-composer-shape="true"
                    onPointerDown={(e) => handleShapePointerDown(e, shape, 'move')}
                    onPointerMove={handleShapePointerMove}
                    onPointerUp={handleShapePointerUp}
                    onPointerCancel={handleShapePointerUp}
                    style={{
                      left: `${leftPx}px`,
                      top: `${topPx}px`,
                      width: `${widthPx}px`,
                      height: `${heightPx}px`,
                      touchAction: 'none',
                    }}
                    className={`pointer-events-auto absolute select-none ${
                      isEditingEnabled ? 'cursor-move' : 'cursor-default'
                    }`}
                  >
                    {/* Actual rendered vector form shape geometry (SVG Square, Rectangle, Circle, Oval) */}
                    <svg
                      width={widthPx}
                      height={heightPx}
                      viewBox={`0 0 ${widthPx} ${heightPx}`}
                      className={`w-full h-full overflow-visible block ${
                        isSelected ? 'ring-2 ring-blue-500 ring-offset-2' : ''
                      }`}
                    >
                      {isRounded ? (
                        <ellipse
                          cx={widthPx / 2}
                          cy={heightPx / 2}
                          rx={Math.max(2, (widthPx - strokePx) / 2)}
                          ry={Math.max(2, (heightPx - strokePx) / 2)}
                          fill={
                            shape.fillTransparent
                              ? 'transparent'
                              : shape.fillColor || shape.strokeColor || '#0F172A'
                          }
                          fillOpacity={shape.fillTransparent ? 0 : shape.fillOpacity ?? 0.22}
                          stroke={shape.strokeColor || '#0F172A'}
                          strokeWidth={strokePx}
                        />
                      ) : (
                        <rect
                          x={strokePx / 2}
                          y={strokePx / 2}
                          width={Math.max(2, widthPx - strokePx)}
                          height={Math.max(2, heightPx - strokePx)}
                          rx={0}
                          ry={0}
                          fill={
                            shape.fillTransparent
                              ? 'transparent'
                              : shape.fillColor || shape.strokeColor || '#0F172A'
                          }
                          fillOpacity={shape.fillTransparent ? 0 : shape.fillOpacity ?? 0.22}
                          stroke={shape.strokeColor || '#0F172A'}
                          strokeWidth={strokePx}
                        />
                      )}
                    </svg>

                    {/* Selected Controls: Size badge + Duplicate + Delete + Touch Resize Corner */}
                    {isSelected && isEditingEnabled && (
                      <>
                        <div
                          onPointerDown={(e) => e.stopPropagation()}
                          className={`absolute ${flipBarBelow ? 'top-full mt-2' : '-top-9'} ${
                            alignBarRight ? 'right-0' : 'left-0'
                          } flex items-center gap-1 bg-slate-900 text-white rounded-lg px-1.5 py-1 shadow-lg text-[10px] font-semibold whitespace-nowrap z-20`}
                        >
                          <span className="font-mono tabular-nums px-1">
                            {shape.widthPt}×{shape.heightPt}pt
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              duplicateSelectedShape(shape);
                            }}
                            className="p-1 hover:bg-white/20 rounded cursor-pointer"
                            title="Duplicate shape"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteShapeById(shape.id);
                            }}
                            className="p-1 hover:bg-red-500/80 rounded text-red-300 hover:text-white cursor-pointer"
                            title="Delete shape"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>

                        {/* Generous Bottom-Right Corner Resize Handle */}
                        <div
                          data-composer-shape="true"
                          onPointerDown={(e) => handleShapePointerDown(e, shape, 'resize')}
                          onPointerMove={handleShapePointerMove}
                          onPointerUp={handleShapePointerUp}
                          onPointerCancel={handleShapePointerUp}
                          style={{ touchAction: 'none' }}
                          title="Drag corner to resize shape"
                          className="absolute -right-3 -bottom-3 w-7 h-7 flex items-center justify-center cursor-nwse-resize z-20"
                        >
                          <span className="w-4 h-4 rounded-full bg-blue-600 border-2 border-white shadow-md block" />
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Live Document Status Bar below white page */}
        <div className="w-full max-w-[816px] mt-3 px-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <div className="flex items-center flex-wrap gap-2.5 font-medium">
            <span>{activePageDim.label}</span>
            <span>•</span>
            <span>
              {paginatePages
                ? `Page ${currentViewPage} of ${renderedPageCount} (Pages ON)`
                : `Continuous Flow · Est. ${estimatedPages} page(s) (Pages OFF)`}
            </span>
            <span>•</span>
            <span>{wordCount.toLocaleString()} words</span>
            <span>•</span>
            <span>{charCount.toLocaleString()} chars</span>
          </div>
          <div className="flex items-center flex-wrap gap-2">
            <span className="font-semibold text-slate-600">Folder: {folder}</span>
            <span>•</span>
            {!isEditingEnabled ? (
              <span className="text-amber-700 font-bold">Read-Only Locked</span>
            ) : hasUnsavedChanges ? (
              <span className="text-amber-700 font-semibold">
                Draft auto-saved (stays open across tabs) — Click Save to commit
              </span>
            ) : lastSavedLabel ? (
              <span className="text-emerald-700 font-semibold">
                Saved {lastSavedLabel} • Re-editable anytime in Composer
              </span>
            ) : (
              <span>Auto-saves while open • Re-editable anytime in Composer</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
