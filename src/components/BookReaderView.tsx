// src/components/BookReaderView.tsx
// Standalone-grade Universal Book & eReader Studio ("Folio") for LeafFuse Pro.
// Features natural 1:1 finger-tracking stacked-sheet page turns with realistic cast shadows,
// Full-Screen standalone Book App mode with left-side navigation (Open Books, Saved Books,
// All Library Books, Upload New Book, Reading Preferences, Minimize, Return to PDF Viewer),
// warm editorial Linen/Parchment/Ivory/Night paper themes, Book (L->R / R->L) & Up & Down scroll,
// and full inline picture/illustration rendering across all 71 supported formats.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Upload,
  ChevronLeft,
  ChevronRight,
  Search,
  Layers,
  Bookmark,
  BookmarkCheck,
  Image as ImageIcon,
  ZoomIn,
  X,
  ArrowUpDown,
  Maximize2,
  Minimize2,
  Menu,
  Library,
  Clock,
  Trash2,
  SlidersHorizontal,
  ArrowLeft,
  Volume2,
  FileText,
  Check,
  Sparkles,
  Highlighter,
  Eraser,
  Eye,
  EyeOff,
  Square,
  ArrowDownCircle,
  LayoutGrid,
  List,
  Power,
  Headphones,
  BookMarked,
  Globe,
} from 'lucide-react';
import {
  UNIVERSAL_READER_FORMATS,
  isSafeImageSrc,
  parseUniversalBookFile,
  type BookContentBlock,
  type ParsedBookDocument,
} from '../utils/bookFormatsEngine';
import { paginateChapterBlocks, type BookRenderedPage } from '../utils/bookPagination';
import {
  TTS_SPEED_OPTIONS,
  buildTtsChunks,
  findBestVoiceForLanguage,
  getFollowAlongState,
  getVoicesForLanguage,
  loadTtsAutoPageTurnEnabled,
  loadTtsAutoScrollEnabled,
  loadTtsFollowAlongMode,
  loadTtsStopOnExitBook,
  saveTtsAutoPageTurnEnabled,
  saveTtsAutoScrollEnabled,
  saveTtsFollowAlongMode,
  saveTtsStopOnExitBook,
  startBackgroundTtsSession,
  stopBackgroundTtsSession,
  tokenizeReadableWords,
  type TtsFollowAlongMode,
  type TtsLanguageOption,
  type TtsSpeed,
} from '../utils/ttsEngine';

export type ReaderPaperTheme = 'linen' | 'parchment' | 'ivory' | 'night';
export type ReaderLayoutMode = 'book' | 'scroll';
export type ReaderBookDirection = 'ltr' | 'rtl';
export type ReaderFontFamily = 'serif' | 'sans' | 'mono';
export type ShelfFormatFilter = 'all' | 'ebooks' | 'pdf' | 'in-progress';
export type BookAppSection =
  | 'reading'
  | 'open'
  | 'saved'
  | 'all'
  | 'bookmarks'
  | 'highlights'
  | 'settings';
export type HighlighterColorId = 'yellow' | 'glacier' | 'mint' | 'rose' | 'peach';

export interface ExternalBookRequest {
  file: Blob;
  name: string;
  key: string;
  docId?: string;
  initialSearchQuery?: string;
}

export interface BookLibraryEntry {
  id: string;
  name: string;
  type: string;
  size: string;
  updatedAt: string;
  subfolder?: string;
  pageCount?: number;
  thumbnailUrl?: string;
  isDedicatedBook?: boolean;
}

interface BookReaderViewProps {
  onNotify?: (message: string, type?: 'success' | 'info' | 'error') => void;
  onSpeakChapterText?: (text: string) => void;
  externalBook?: ExternalBookRequest | null;
  libraryBooks?: BookLibraryEntry[];
  onResolveLibraryBlob?: (docId: string) => Promise<Blob | null>;
  onImportBookToLibrary?: (
    file: File
  ) => Promise<{ id: string; blob: Blob; name: string } | null>;
  onReturnToPdfViewer?: () => void;
  hasOpenPdfInViewer?: boolean;
  onStopAudio?: () => void;
  ttsLangCode?: string;
  supportedLanguages?: TtsLanguageOption[];
  onTtsLanguageChange?: (langCode: string) => void;
  speechRate?: TtsSpeed;
  onSpeechRateChange?: (speed: TtsSpeed) => void;
  availableVoices?: SpeechSynthesisVoice[];
  selectedVoiceURI?: string;
  onVoiceChange?: (voiceURI: string) => void;
  onRefreshVoices?: () => void;
}

const DEFAULT_BOOK_TTS_LANGUAGES: TtsLanguageOption[] = [
  { code: 'en', name: 'English', flag: '🇺🇸', ttsLang: 'en-US' },
  { code: 'es', name: 'Español (Spanish)', flag: '🇪🇸', ttsLang: 'es-ES' },
  { code: 'it', name: 'Italiano (Italian)', flag: '🇮🇹', ttsLang: 'it-IT' },
  { code: 'fr', name: 'Français (French)', flag: '🇫🇷', ttsLang: 'fr-FR' },
  { code: 'de', name: 'Deutsch (German)', flag: '🇩🇪', ttsLang: 'de-DE' },
  { code: 'ru', name: 'Русский (Russian)', flag: '🇷🇺', ttsLang: 'ru-RU' },
  { code: 'vi', name: 'Tiếng Việt (Vietnamese)', flag: '🇻🇳', ttsLang: 'vi-VN' },
  { code: 'zh', name: '中文 (Chinese)', flag: '🇨🇳', ttsLang: 'zh-CN' },
  { code: 'ja', name: '日本語 (Japanese)', flag: '🇯🇵', ttsLang: 'ja-JP' },
  { code: 'pt', name: 'Português (Portuguese)', flag: '🇵🇹', ttsLang: 'pt-PT' },
  { code: 'ar', name: 'العربية (Arabic)', flag: '🇸🇦', ttsLang: 'ar-SA' },
];

interface SavedPlaceEntry {
  chapter: number;
  page: number;
  progressPct?: number;
  updatedAt?: number;
}

interface OpenBookRecord {
  id: string; // docId when linked to library, otherwise `local:${name}`
  name: string;
  title: string;
  format: string;
  size?: string;
  openedAt: number;
  progressPct: number;
  chapterIndex: number;
  pageIndex: number;
}

interface PageTargetSnapshot {
  chapterIndex: number;
  pageIndex: number;
  chapterTitle: string;
  blocks: BookContentBlock[];
  pageCountInChapter: number;
  totalChapters: number;
  progressPct: number;
}

interface PageSlideState {
  mode: 'dragging' | 'animating';
  step: 'next' | 'prev';
  topX: number;
  transitionMs: number;
  commit: boolean;
  target: PageTargetSnapshot;
}

interface PageBookmarkRecord {
  id: string;
  bookId: string;
  bookTitle: string;
  chapterIndex: number;
  pageIndex: number;
  chapterTitle: string;
  snippet: string;
  createdAt: number;
}

interface BookHighlightRecord {
  id: string;
  bookId: string;
  bookTitle: string;
  chapterIndex: number;
  pageIndex: number;
  text: string;
  color: HighlighterColorId;
  createdAt: number;
}

const SAVED_POSITIONS_KEY = 'leaffuse_book_reader_positions_v2';
const LEGACY_POSITIONS_KEY = 'leaffuse_book_reader_positions';
const READER_PREFS_KEY = 'leaffuse_book_reader_prefs_v2';
const OPEN_BOOKS_KEY = 'leaffuse_folio_open_books_v1';
const SAVED_BOOKS_KEY = 'leaffuse_folio_saved_books_v1';
const PAGE_BOOKMARKS_KEY = 'leaffuse_folio_page_bookmarks_v1';
const BOOK_HIGHLIGHTS_KEY = 'leaffuse_folio_highlights_v1';
const BOOKMARK_RIBBON_HIDDEN_KEY = 'leaffuse_folio_bookmark_ribbon_hidden_v1';

const HIGHLIGHTER_COLORS: Record<
  HighlighterColorId,
  { label: string; swatch: string; bgLight: string; bgDark: string }
> = {
  yellow: {
    label: 'Fluorescent Yellow',
    swatch: '#FFF04D',
    bgLight: 'rgba(255, 240, 56, 0.62)',
    bgDark: 'rgba(250, 224, 52, 0.36)',
  },
  glacier: {
    label: 'Glacier Blue',
    swatch: '#6CE5FF',
    bgLight: 'rgba(104, 225, 255, 0.52)',
    bgDark: 'rgba(86, 208, 255, 0.36)',
  },
  mint: {
    label: 'Mint Green',
    swatch: '#6EE7B7',
    bgLight: 'rgba(110, 231, 183, 0.48)',
    bgDark: 'rgba(74, 222, 165, 0.32)',
  },
  rose: {
    label: 'Soft Rose',
    swatch: '#FDA4AF',
    bgLight: 'rgba(253, 164, 175, 0.48)',
    bgDark: 'rgba(251, 113, 133, 0.32)',
  },
  peach: {
    label: 'Warm Peach',
    swatch: '#FDBA74',
    bgLight: 'rgba(253, 186, 116, 0.50)',
    bgDark: 'rgba(251, 146, 60, 0.32)',
  },
};

function loadPageBookmarks(): PageBookmarkRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PAGE_BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadBookHighlights(): BookHighlightRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BOOK_HIGHLIGHTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadBookmarkRibbonHidden(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(BOOKMARK_RIBBON_HIDDEN_KEY) === 'true';
  } catch {
    return false;
  }
}

// Split a prose chunk into readable sentences for one-tap mobile highlighting
function splitIntoTappableSentences(text: string): string[] {
  const matches = text.match(/[^.!?]+(?:[.!?]+["”’')\]]*|\s*$)/g);
  if (!matches || matches.length === 0) return [text];
  return matches;
}

// Curated literary cloth-bound cover tones (muted, refined editorial colors)
const COVER_PALETTES = [
  { bg: '#6E3B2B', accent: '#E8C9B0', spine: '#4F281C' }, // Burnished Sienna
  { bg: '#2F4840', accent: '#CFE0D8', spine: '#1E302A' }, // Deep Pine
  { bg: '#334155', accent: '#CBD5E1', spine: '#1E293B' }, // Slate Indigo
  { bg: '#6B532E', accent: '#EFE2C6', spine: '#4B391E' }, // Antique Ochre
  { bg: '#543548', accent: '#E4CEDB', spine: '#3B2331' }, // Mulberry Ink
  { bg: '#3E362E', accent: '#DDD4C8', spine: '#28221D' }, // Warm Walnut
];

function getCoverPalette(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return COVER_PALETTES[hash % COVER_PALETTES.length];
}

function getFileExtBadge(name: string, fallbackFormat?: string): string {
  const m = name.match(/\.([a-z0-9]+)$/i);
  if (m) return m[1].toUpperCase();
  if (fallbackFormat) return fallbackFormat.slice(0, 6).toUpperCase();
  return 'BOOK';
}

function stripExtension(name: string): string {
  return name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || name;
}

function getBookInitials(title: string): string {
  const words = title
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'BK';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function loadSavedPositions(): Record<string, SavedPlaceEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const rawV2 = window.localStorage.getItem(SAVED_POSITIONS_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Record<string, SavedPlaceEntry>;
      if (parsed && typeof parsed === 'object') return parsed;
    }
    const rawLegacy = window.localStorage.getItem(LEGACY_POSITIONS_KEY);
    if (rawLegacy) {
      const parsed = JSON.parse(rawLegacy) as Record<string, number>;
      if (parsed && typeof parsed === 'object') {
        const migrated: Record<string, SavedPlaceEntry> = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'number') migrated[k] = { chapter: v, page: 0 };
        }
        return migrated;
      }
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

function loadReaderPrefs(): {
  layoutMode: ReaderLayoutMode;
  bookDirection: ReaderBookDirection;
  pageTurnAnimated: boolean;
  paperTheme: ReaderPaperTheme;
  fontSize: number;
  fontFamily: ReaderFontFamily;
  focusRulerEnabled: boolean;
} {
  const defaults = {
    layoutMode: 'book' as ReaderLayoutMode,
    bookDirection: 'ltr' as ReaderBookDirection,
    pageTurnAnimated: true,
    paperTheme: 'linen' as ReaderPaperTheme,
    fontSize: 18,
    fontFamily: 'serif' as ReaderFontFamily,
    focusRulerEnabled: false,
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(READER_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<typeof defaults>;
    const validTheme: ReaderPaperTheme =
      parsed.paperTheme === 'parchment' ||
      parsed.paperTheme === 'ivory' ||
      parsed.paperTheme === 'night' ||
      parsed.paperTheme === 'linen'
        ? parsed.paperTheme
        : 'linen';
    const validFont: ReaderFontFamily =
      parsed.fontFamily === 'sans' || parsed.fontFamily === 'mono' || parsed.fontFamily === 'serif'
        ? parsed.fontFamily
        : 'serif';
    return {
      layoutMode: parsed.layoutMode === 'scroll' ? 'scroll' : 'book',
      bookDirection: parsed.bookDirection === 'rtl' ? 'rtl' : 'ltr',
      pageTurnAnimated:
        typeof parsed.pageTurnAnimated === 'boolean' ? parsed.pageTurnAnimated : true,
      paperTheme: validTheme,
      fontSize:
        typeof parsed.fontSize === 'number' && parsed.fontSize >= 13 && parsed.fontSize <= 32
          ? parsed.fontSize
          : 18,
      fontFamily: validFont,
      focusRulerEnabled: Boolean(parsed.focusRulerEnabled),
    };
  } catch {
    return defaults;
  }
}

function loadOpenBooks(): OpenBookRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OPEN_BOOKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadSavedBookIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SAVED_BOOKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const PAPER_THEMES: Record<
  ReaderPaperTheme,
  {
    label: string;
    bg: string;
    text: string;
    muted: string;
    border: string;
    swatch: string;
    isDark: boolean;
  }
> = {
  linen: {
    label: 'Linen',
    bg: '#F3ECE1',
    text: '#251D17',
    muted: '#6E5F52',
    border: '#E2D6C5',
    swatch: '#F3ECE1',
    isDark: false,
  },
  parchment: {
    label: 'Parchment',
    bg: '#ECE0CC',
    text: '#2B2016',
    muted: '#6D5B47',
    border: '#DAC9AF',
    swatch: '#ECE0CC',
    isDark: false,
  },
  ivory: {
    label: 'Ivory',
    bg: '#FAF8F4',
    text: '#1E1D1B',
    muted: '#64605B',
    border: '#E7E3DC',
    swatch: '#FAF8F4',
    isDark: false,
  },
  night: {
    label: 'Night',
    bg: '#1B1917',
    text: '#DDD6CA',
    muted: '#9A9083',
    border: '#322D28',
    swatch: '#1B1917',
    isDark: true,
  },
};

export const BookReaderView: React.FC<BookReaderViewProps> = ({
  onNotify,
  onSpeakChapterText,
  externalBook,
  libraryBooks = [],
  onResolveLibraryBlob,
  onImportBookToLibrary,
  onReturnToPdfViewer,
  hasOpenPdfInViewer = false,
  onStopAudio,
  ttsLangCode: propTtsLangCode,
  supportedLanguages: propSupportedLanguages,
  onTtsLanguageChange,
  speechRate: propSpeechRate,
  onSpeechRateChange,
  availableVoices: propAvailableVoices,
  selectedVoiceURI: propSelectedVoiceURI,
  onVoiceChange,
  onRefreshVoices,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const bookViewportRef = useRef<HTMLDivElement>(null);
  const scrollModeRef = useRef<HTMLDivElement>(null);
  const lastExternalKeyRef = useRef<string | null>(null);
  const activeBookRef = useRef<ParsedBookDocument | null>(null);
  const slideFinishTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const hudHintTimerRef = useRef<number | null>(null);
  const localBlobCacheRef = useRef<Map<string, Blob>>(new Map());

  const gestureRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    startTime: number;
    lockedHorizontal: boolean;
    lockedVertical: boolean;
    step: 'next' | 'prev' | null;
  } | null>(null);

  const initialPrefs = useMemo(() => loadReaderPrefs(), []);

  // App Shell State: Normal embedded tab vs Full-Screen standalone Book App
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [activeSection, setActiveSection] = useState<BookAppSection>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showReaderHud, setShowReaderHud] = useState(false);
  const [showCenterTapHint, setShowCenterTapHint] = useState(false);
  const [showChapterSheet, setShowChapterSheet] = useState(false);
  const [showSettingsSheet, setShowSettingsSheet] = useState(false);
  const [showHighlighterSheet, setShowHighlighterSheet] = useState(false);
  const [showBookmarkSheet, setShowBookmarkSheet] = useState(false);
  const [showSearchSheet, setShowSearchSheet] = useState(false);
  const [inBookSearchQuery, setInBookSearchQuery] = useState('');
  const [activeSearchMatchIdx, setActiveSearchMatchIdx] = useState(0);
  const [searchHighlightVisible, setSearchHighlightVisible] = useState(false);
  const [bookSearchScrollNonce, setBookSearchScrollNonce] = useState(0);
  const pendingExternalSearchRef = useRef<string>('');
  const [shelfSearch, setShelfSearch] = useState('');

  // Highlighter & Page Bookmark State
  const [highlighterMode, setHighlighterMode] = useState(false);
  const [highlighterColor, setHighlighterColor] = useState<HighlighterColorId>('yellow');
  const [highlighterTool, setHighlighterTool] = useState<'highlight' | 'erase'>('highlight');
  const [pageBookmarks, setPageBookmarks] = useState<PageBookmarkRecord[]>(() =>
    loadPageBookmarks()
  );
  const [bookHighlights, setBookHighlights] = useState<BookHighlightRecord[]>(() =>
    loadBookHighlights()
  );
  const [bookmarkRibbonHidden, setBookmarkRibbonHidden] = useState<boolean>(() =>
    loadBookmarkRibbonHidden()
  );
  const [highlightFilterQuery, setHighlightFilterQuery] = useState('');
  const [activeBookHighlightId, setActiveBookHighlightId] = useState<string | null>(null);
  const [highlightFinderVisible, setHighlightFinderVisible] = useState(false);

  // Book Document & Reading State
  const [book, setBook] = useState<ParsedBookDocument | null>(null);
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [activeBookFileName, setActiveBookFileName] = useState<string>('');
  const [currentChapterIndex, setCurrentChapterIndex] = useState(0);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);

  // Reading Preferences
  const [paperTheme, setPaperTheme] = useState<ReaderPaperTheme>(initialPrefs.paperTheme);
  const [fontSize, setFontSize] = useState<number>(initialPrefs.fontSize);
  const [fontFamily, setFontFamily] = useState<ReaderFontFamily>(initialPrefs.fontFamily);
  const [focusRulerEnabled, setFocusRulerEnabled] = useState<boolean>(
    initialPrefs.focusRulerEnabled
  );
  const [lineSpacing] = useState<number>(1.72);
  const [layoutMode, setLayoutMode] = useState<ReaderLayoutMode>(initialPrefs.layoutMode);
  const [bookDirection, setBookDirection] = useState<ReaderBookDirection>(
    initialPrefs.bookDirection
  );
  const [pageTurnAnimated, setPageTurnAnimated] = useState<boolean>(
    initialPrefs.pageTurnAnimated
  );
  const [shelfViewMode, setShelfViewMode] = useState<'grid' | 'list'>('grid');
  const [shelfFormatFilter, setShelfFormatFilter] = useState<ShelfFormatFilter>('all');

  // Persistent Book Shelves
  const [openBooks, setOpenBooks] = useState<OpenBookRecord[]>(() => loadOpenBooks());
  const [showCloseAllBookTabsModal, setShowCloseAllBookTabsModal] = useState(false);
  const [savedBookIds, setSavedBookIds] = useState<string[]>(() => loadSavedBookIds());
  const [savedPositions, setSavedPositions] = useState<Record<string, SavedPlaceEntry>>(() =>
    loadSavedPositions()
  );

  // Viewport & Interactive Natural Slide State
  const [stageDims, setStageDims] = useState<{ width: number; height: number }>({
    width: 680,
    height: 620,
  });
  const [slideState, setSlideState] = useState<PageSlideState | null>(null);

  const [formatSearch, setFormatSearch] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resolvedAssets, setResolvedAssets] = useState<Record<string, string>>({});
  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt?: string } | null>(null);

  // Live Follow Along TTS state (Off / Word / Sentence) + Auto-Sync Scroll + Auto Page Turn + Background/Exit Controls
  const [followAlongMode, setFollowAlongMode] = useState<TtsFollowAlongMode>(() =>
    loadTtsFollowAlongMode()
  );
  const [autoScrollEnabled, setAutoScrollEnabled] = useState<boolean>(() =>
    loadTtsAutoScrollEnabled()
  );
  const [autoPageTurnEnabled, setAutoPageTurnEnabled] = useState<boolean>(() =>
    loadTtsAutoPageTurnEnabled()
  );
  const [stopOnExitBook, setStopOnExitBook] = useState<boolean>(() => loadTtsStopOnExitBook());
  const [localBookTtsLang, setLocalBookTtsLang] = useState<string>('en');
  const [localBookSpeechRate, setLocalBookSpeechRate] = useState<TtsSpeed>(1);
  const [localBookVoiceURI, setLocalBookVoiceURI] = useState<string>('');
  const [localBookVoices, setLocalBookVoices] = useState<SpeechSynthesisVoice[]>(() => {
    try {
      return typeof window !== 'undefined' && 'speechSynthesis' in window
        ? window.speechSynthesis.getVoices() || []
        : [];
    } catch {
      return [];
    }
  });
  const [bookTtsSpeaking, setBookTtsSpeaking] = useState(false);
  const [bookTtsWords, setBookTtsWords] = useState<string[]>([]);
  const [bookTtsWordIndex, setBookTtsWordIndex] = useState(0);
  const [bookTtsChapterIdx, setBookTtsChapterIdx] = useState(-1);
  const bookTtsSessionRef = useRef(0);
  const bookTtsFallbackTimerRef = useRef<number | null>(null);
  const userManualBookScrollUntilRef = useRef<number>(0);
  const autoPageTurnRef = useRef(autoPageTurnEnabled);
  autoPageTurnRef.current = autoPageTurnEnabled;
  const bookRefForTts = useRef(book);
  bookRefForTts.current = book;
  const startBookReadAloudRef = useRef<
    ((chapterText: string, chapterIdx: number, visiblePageSeedText?: string, startWordOverride?: number) => void) | null
  >(null);

  const effectiveSupportedLanguages = useMemo(
    () => (propSupportedLanguages && propSupportedLanguages.length > 0 ? propSupportedLanguages : DEFAULT_BOOK_TTS_LANGUAGES),
    [propSupportedLanguages]
  );
  const effectiveTtsLangCode = propTtsLangCode || localBookTtsLang || 'en';
  const effectiveSpeechRate: TtsSpeed = propSpeechRate ?? localBookSpeechRate;
  const effectiveVoiceURI = propSelectedVoiceURI ?? localBookVoiceURI;
  const effectiveVoices = useMemo(
    () => (propAvailableVoices && propAvailableVoices.length > 0 ? propAvailableVoices : localBookVoices),
    [propAvailableVoices, localBookVoices]
  );

  const effectiveTtsLangRef = useRef(effectiveTtsLangCode);
  effectiveTtsLangRef.current = effectiveTtsLangCode;
  const effectiveSpeechRateRef = useRef<TtsSpeed>(effectiveSpeechRate);
  effectiveSpeechRateRef.current = effectiveSpeechRate;
  const effectiveVoiceURIRef = useRef(effectiveVoiceURI);
  effectiveVoiceURIRef.current = effectiveVoiceURI;
  const effectiveVoicesRef = useRef<SpeechSynthesisVoice[]>(effectiveVoices);
  effectiveVoicesRef.current = effectiveVoices;

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const syncVoices = () => {
      try {
        const list = window.speechSynthesis.getVoices();
        if (list && list.length > 0) {
          setLocalBookVoices(list);
          effectiveVoicesRef.current = list;
        }
      } catch {}
    };
    syncVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', syncVoices);
    };
  }, []);

  const activeTheme = PAPER_THEMES[paperTheme];
  const activeFontStack = useMemo(() => {
    if (fontFamily === 'sans') {
      return 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    }
    if (fontFamily === 'mono') {
      return 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    }
    return 'Georgia, "Palatino Linotype", Cambria, serif';
  }, [fontFamily]);

  // Keep Follow Along mode, Auto-Scroll, Auto Page Turn & Exit-Book Audio synced across PDF Viewer and Book Reader
  useEffect(() => {
    const onFollowAlongChange = (evt: Event) => {
      const next = (evt as CustomEvent<TtsFollowAlongMode>).detail;
      if (next === 'off' || next === 'word' || next === 'sentence') {
        setFollowAlongMode(next);
      }
    };
    const onAutoScrollChange = (evt: Event) => {
      const next = Boolean((evt as CustomEvent<boolean>).detail);
      setAutoScrollEnabled(next);
    };
    const onAutoPageTurnChange = (evt: Event) => {
      const next = Boolean((evt as CustomEvent<boolean>).detail);
      setAutoPageTurnEnabled(next);
    };
    const onStopOnExitBookChange = (evt: Event) => {
      const next = Boolean((evt as CustomEvent<boolean>).detail);
      setStopOnExitBook(next);
    };
    window.addEventListener('leaffuse-follow-along-change', onFollowAlongChange);
    window.addEventListener('leaffuse-tts-autoscroll-change', onAutoScrollChange);
    window.addEventListener('leaffuse-tts-autopageturn-change', onAutoPageTurnChange);
    window.addEventListener('leaffuse-tts-stoponexitbook-change', onStopOnExitBookChange);
    return () => {
      window.removeEventListener('leaffuse-follow-along-change', onFollowAlongChange);
      window.removeEventListener('leaffuse-tts-autoscroll-change', onAutoScrollChange);
      window.removeEventListener('leaffuse-tts-autopageturn-change', onAutoPageTurnChange);
      window.removeEventListener('leaffuse-tts-stoponexitbook-change', onStopOnExitBookChange);
    };
  }, []);

  const handleBookFollowAlongChange = useCallback((mode: TtsFollowAlongMode) => {
    setFollowAlongMode(mode);
    saveTtsFollowAlongMode(mode);
  }, []);

  const handleBookAutoScrollChange = useCallback((enabled: boolean) => {
    setAutoScrollEnabled(enabled);
    saveTtsAutoScrollEnabled(enabled);
  }, []);

  const handleBookAutoPageTurnChange = useCallback((enabled: boolean) => {
    setAutoPageTurnEnabled(enabled);
    saveTtsAutoPageTurnEnabled(enabled);
  }, []);

  const handleStopOnExitBookChange = useCallback(
    (enabled: boolean) => {
      setStopOnExitBook(enabled);
      saveTtsStopOnExitBook(enabled);
      onNotify?.(
        enabled
          ? 'Text-to-Speech will turn off automatically upon exiting the book.'
          : 'Text-to-Speech will keep reading even after exiting the book.',
        'info'
      );
    },
    [onNotify]
  );

  const stopBookReadAloud = useCallback(() => {
    bookTtsSessionRef.current += 1;
    if (bookTtsFallbackTimerRef.current !== null) {
      window.clearInterval(bookTtsFallbackTimerRef.current);
      bookTtsFallbackTimerRef.current = null;
    }
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {}
    stopBackgroundTtsSession(false);
    setBookTtsSpeaking(false);
    setBookTtsChapterIdx(-1);
    onStopAudio?.();
  }, [onStopAudio]);

  // Keep Book Reader Text-to-Speech active when app is minimized / backgrounded
  useEffect(() => {
    if (!bookTtsSpeaking) return;
    const keepAudioAliveWhenMinimized = () => {
      try {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
        }
      } catch {}
      startBackgroundTtsSession({
        title: book?.title || 'LeafFuse Book Audio',
        subtitle: book?.chapters[currentChapterIndex]?.title || 'Follow Along Read Aloud',
        onStop: stopBookReadAloud,
        onPlay: () => {
          try {
            window.speechSynthesis?.resume();
          } catch {}
        },
        onPause: () => {
          try {
            window.speechSynthesis?.pause();
          } catch {}
        },
      });
    };
    document.addEventListener('visibilitychange', keepAudioAliveWhenMinimized);
    window.addEventListener('pagehide', keepAudioAliveWhenMinimized);
    window.addEventListener('blur', keepAudioAliveWhenMinimized);
    return () => {
      document.removeEventListener('visibilitychange', keepAudioAliveWhenMinimized);
      window.removeEventListener('pagehide', keepAudioAliveWhenMinimized);
      window.removeEventListener('blur', keepAudioAliveWhenMinimized);
    };
  }, [bookTtsSpeaking, book?.title, book, currentChapterIndex, stopBookReadAloud]);

  // Only clear background polling intervals on unmount — DO NOT force cancel speechSynthesis so minimized playback stays alive!
  useEffect(() => {
    return () => {
      if (bookTtsFallbackTimerRef.current !== null) {
        window.clearInterval(bookTtsFallbackTimerRef.current);
        bookTtsFallbackTimerRef.current = null;
      }
    };
  }, []);

  // Persist reader preferences
  useEffect(() => {
    try {
      window.localStorage.setItem(
        READER_PREFS_KEY,
        JSON.stringify({
          layoutMode,
          bookDirection,
          pageTurnAnimated,
          paperTheme,
          fontSize,
          fontFamily,
          focusRulerEnabled,
        })
      );
    } catch {
      // ignore quota errors
    }
  }, [
    layoutMode,
    bookDirection,
    pageTurnAnimated,
    paperTheme,
    fontSize,
    fontFamily,
    focusRulerEnabled,
  ]);

  // Persist Open Books list
  useEffect(() => {
    try {
      window.localStorage.setItem(OPEN_BOOKS_KEY, JSON.stringify(openBooks));
    } catch {}
  }, [openBooks]);

  // Persist Saved Books list
  useEffect(() => {
    try {
      window.localStorage.setItem(SAVED_BOOKS_KEY, JSON.stringify(savedBookIds));
    } catch {}
  }, [savedBookIds]);

  // Persist Page Bookmarks, Highlights & Bookmark Ribbon Visibility
  useEffect(() => {
    try {
      window.localStorage.setItem(PAGE_BOOKMARKS_KEY, JSON.stringify(pageBookmarks));
    } catch {}
  }, [pageBookmarks]);

  useEffect(() => {
    try {
      window.localStorage.setItem(BOOK_HIGHLIGHTS_KEY, JSON.stringify(bookHighlights));
    } catch {}
  }, [bookHighlights]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        BOOKMARK_RIBBON_HIDDEN_KEY,
        bookmarkRibbonHidden ? 'true' : 'false'
      );
    } catch {}
  }, [bookmarkRibbonHidden]);

  // Lock body scroll when Full-Screen Book App is active
  useEffect(() => {
    if (!isFullScreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullScreen]);

  // Show quiet "Tap the center to bring up the menu" hint briefly on entering Full-Screen reading
  useEffect(() => {
    if (isFullScreen && activeSection === 'reading' && book) {
      setShowCenterTapHint(true);
      if (hudHintTimerRef.current !== null) window.clearTimeout(hudHintTimerRef.current);
      hudHintTimerRef.current = window.setTimeout(() => {
        setShowCenterTapHint(false);
      }, 3200);
    } else {
      setShowCenterTapHint(false);
    }
    return () => {
      if (hudHintTimerRef.current !== null) window.clearTimeout(hudHintTimerRef.current);
    };
  }, [isFullScreen, activeSection, book?.title]);

  // Measure reading stage so pagination fills the screen naturally on mobile & desktop
  useEffect(() => {
    const el = stageContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateDims = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 120 && rect.height > 120) {
        setStageDims({
          width: Math.min(720, Math.round(rect.width)),
          height: Math.max(360, Math.round(rect.height)),
        });
      }
    };
    updateDims();
    const observer = new ResizeObserver(updateDims);
    observer.observe(el);
    return () => observer.disconnect();
  }, [book, layoutMode, isFullScreen, activeSection]);

  const cancelSlideAnimation = useCallback(() => {
    if (slideFinishTimerRef.current !== null) {
      window.clearTimeout(slideFinishTimerRef.current);
      slideFinishTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    gestureRef.current = null;
    setSlideState(null);
  }, []);

  // Clean up timers & parsed book resources on unmount
  useEffect(() => {
    return () => {
      if (slideFinishTimerRef.current !== null) window.clearTimeout(slideFinishTimerRef.current);
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (hudHintTimerRef.current !== null) window.clearTimeout(hudHintTimerRef.current);
      try {
        activeBookRef.current?.dispose?.();
      } catch {}
    };
  }, []);

  const groupedFormats = useMemo(() => {
    const q = formatSearch.trim().toLowerCase();
    const groups: Record<string, typeof UNIVERSAL_READER_FORMATS> = {};
    for (const item of UNIVERSAL_READER_FORMATS) {
      if (
        q &&
        !item.ext.toLowerCase().includes(q) &&
        !item.label.toLowerCase().includes(q) &&
        !item.category.toLowerCase().includes(q)
      ) {
        continue;
      }
      if (!groups[item.category]) groups[item.category] = [];
      groups[item.category].push(item);
    }
    return groups;
  }, [formatSearch]);

  const activeChapter = book?.chapters[currentChapterIndex] ?? null;

  const paginationOpts = useMemo(
    () => ({
      containerWidth: stageDims.width,
      containerHeight: stageDims.height,
      fontSize,
      lineSpacing,
      chromeInsetHeight: isFullScreen ? 86 : 124,
    }),
    [stageDims.width, stageDims.height, fontSize, lineSpacing, isFullScreen]
  );

  // Paginate active chapter + memoize adjacent chapter pagination for instant zero-flicker turns
  const currentChapterPages = useMemo<BookRenderedPage[]>(() => {
    if (!activeChapter) return [];
    return paginateChapterBlocks(activeChapter, paginationOpts);
  }, [activeChapter, paginationOpts]);

  const prevChapterPages = useMemo<BookRenderedPage[]>(() => {
    if (!book || currentChapterIndex <= 0) return [];
    return paginateChapterBlocks(book.chapters[currentChapterIndex - 1], paginationOpts);
  }, [book, currentChapterIndex, paginationOpts]);

  const nextChapterPages = useMemo<BookRenderedPage[]>(() => {
    if (!book || currentChapterIndex >= book.chapters.length - 1) return [];
    return paginateChapterBlocks(book.chapters[currentChapterIndex + 1], paginationOpts);
  }, [book, currentChapterIndex, paginationOpts]);

  const safePageIndex = Math.min(
    currentPageIndex,
    Math.max(0, currentChapterPages.length - 1)
  );

  useEffect(() => {
    if (safePageIndex !== currentPageIndex) {
      setCurrentPageIndex(safePageIndex);
    }
  }, [safePageIndex, currentPageIndex]);

  // Deterministic chapter word-offset layout for glitch-free Follow Along highlighting & Auto-Sync Scroll
  const chapterTtsLayout = useMemo(() => {
    const extractBlockProse = (b: BookContentBlock): string => {
      if (b.type === 'heading' || b.type === 'paragraph' || b.type === 'blockquote') {
        return b.text || '';
      }
      if (b.type === 'list') {
        return (b.items || []).join(' ');
      }
      return '';
    };

    const words: string[] = [];
    const pageBlockWordStarts = new Map<string, number>();
    const scrollBlockWordStarts: number[] = [];
    const pageWordRanges: Array<{ pageIdx: number; startWord: number; endWord: number }> = [];

    if (!activeChapter) {
      return { words, pageBlockWordStarts, scrollBlockWordStarts, pageWordRanges };
    }

    if (layoutMode === 'book' && currentChapterPages.length > 0) {
      for (let pIdx = 0; pIdx < currentChapterPages.length; pIdx++) {
        const page = currentChapterPages[pIdx];
        const pageStart = words.length;
        for (let bIdx = 0; bIdx < page.blocks.length; bIdx++) {
          pageBlockWordStarts.set(`${pIdx}-${bIdx}`, words.length);
          const blockWords = tokenizeReadableWords(extractBlockProse(page.blocks[bIdx]));
          for (const w of blockWords) words.push(w);
        }
        const pageEnd = Math.max(pageStart, words.length - 1);
        pageWordRanges.push({ pageIdx: pIdx, startWord: pageStart, endWord: pageEnd });
      }
      // Also populate scrollBlockWordStarts as a fallback
      let scrollCursor = 0;
      for (const b of activeChapter.blocks || []) {
        scrollBlockWordStarts.push(scrollCursor);
        scrollCursor += tokenizeReadableWords(extractBlockProse(b)).length;
      }
    } else if (activeChapter.blocks && activeChapter.blocks.length > 0) {
      for (let bIdx = 0; bIdx < activeChapter.blocks.length; bIdx++) {
        scrollBlockWordStarts.push(words.length);
        const blockWords = tokenizeReadableWords(extractBlockProse(activeChapter.blocks[bIdx]));
        for (const w of blockWords) words.push(w);
      }
    } else if (activeChapter.content) {
      scrollBlockWordStarts.push(0);
      for (const w of tokenizeReadableWords(activeChapter.content)) words.push(w);
    }

    return { words, pageBlockWordStarts, scrollBlockWordStarts, pageWordRanges };
  }, [activeChapter, layoutMode, currentChapterPages]);

  const startBookReadAloud = useCallback(
    (
      chapterText: string,
      chapterIdx: number,
      visiblePageSeedText?: string,
      startWordOverride?: number
    ) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        onSpeakChapterText?.(chapterText);
        return;
      }
      const layoutWords =
        chapterIdx === currentChapterIndex && chapterTtsLayout.words.length > 0
          ? chapterTtsLayout.words
          : tokenizeReadableWords(chapterText || '');
      if (layoutWords.length === 0) {
        onNotify?.('No readable text found in this chapter.', 'info');
        return;
      }

      // Start right at the current page's exact word offset in Book Mode (or requested resume word)
      let startWordIdx = 0;
      if (typeof startWordOverride === 'number' && startWordOverride >= 0) {
        startWordIdx = Math.min(layoutWords.length - 1, Math.floor(startWordOverride));
      } else if (
        layoutMode === 'book' &&
        chapterIdx === currentChapterIndex &&
        chapterTtsLayout.pageWordRanges[safePageIndex]
      ) {
        startWordIdx = chapterTtsLayout.pageWordRanges[safePageIndex].startWord;
      } else if (visiblePageSeedText) {
        const seedWords = tokenizeReadableWords(visiblePageSeedText).slice(0, 6);
        if (seedWords.length >= 2) {
          const norm = (s: string) =>
            s.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
          const s0 = norm(seedWords[0]);
          const s1 = norm(seedWords[1]);
          for (let i = 0; i < layoutWords.length - 1; i++) {
            if (norm(layoutWords[i]) === s0 && norm(layoutWords[i + 1]) === s1) {
              startWordIdx = i;
              break;
            }
          }
        }
      }

      stopBookReadAloud();
      const sessionId = ++bookTtsSessionRef.current;
      const chunks = buildTtsChunks(layoutWords);
      let chunkIdx = chunks.findIndex(
        (c) => startWordIdx >= c.startWord && startWordIdx <= c.endWord
      );
      if (chunkIdx < 0) chunkIdx = 0;

      const activeLangCode = effectiveTtsLangRef.current || 'en';
      const activeLangOpt =
        effectiveSupportedLanguages.find((l) => l.code === activeLangCode) ||
        effectiveSupportedLanguages[0] ||
        DEFAULT_BOOK_TTS_LANGUAGES[0];
      const activeRate = effectiveSpeechRateRef.current || 1;
      const latestVoices =
        effectiveVoicesRef.current.length > 0
          ? effectiveVoicesRef.current
          : (typeof window !== 'undefined' && 'speechSynthesis' in window
              ? window.speechSynthesis.getVoices() || []
              : []);
      const chosenVoice = findBestVoiceForLanguage(
        latestVoices,
        activeLangOpt.code,
        activeLangOpt.ttsLang,
        effectiveVoiceURIRef.current || undefined
      );

      setBookTtsWords(layoutWords);
      setBookTtsChapterIdx(chapterIdx);
      setBookTtsWordIndex(startWordIdx);
      setBookTtsSpeaking(true);

      const curBook = bookRefForTts.current;
      const curCh = curBook?.chapters[chapterIdx];
      startBackgroundTtsSession({
        title: curBook?.title || 'LeafFuse Book Audio',
        subtitle: curCh?.title || `Section ${chapterIdx + 1}`,
        onStop: stopBookReadAloud,
        onPlay: () => {
          try {
            window.speechSynthesis?.resume();
          } catch {}
        },
        onPause: () => {
          try {
            window.speechSynthesis?.pause();
          } catch {}
        },
      });

      const clearFallback = () => {
        if (bookTtsFallbackTimerRef.current !== null) {
          window.clearInterval(bookTtsFallbackTimerRef.current);
          bookTtsFallbackTimerRef.current = null;
        }
      };

      let sessionHasNativeBoundary = false;

      const speakChunk = (cIdx: number, initialOffsetInChunk: number) => {
        if (bookTtsSessionRef.current !== sessionId) return;
        if (cIdx >= chunks.length) {
          clearFallback();
          const b = bookRefForTts.current;
          const nextChIdx = chapterIdx + 1;
          if (
            autoPageTurnRef.current &&
            b &&
            nextChIdx < b.chapters.length &&
            b.chapters[nextChIdx]?.content
          ) {
            setCurrentChapterIndex(nextChIdx);
            setCurrentPageIndex(0);
            window.setTimeout(() => {
              if (bookTtsSessionRef.current === sessionId && startBookReadAloudRef.current) {
                startBookReadAloudRef.current(b.chapters[nextChIdx].content, nextChIdx);
              }
            }, 90);
            return;
          }
          stopBackgroundTtsSession(false);
          setBookTtsSpeaking(false);
          setBookTtsChapterIdx(-1);
          return;
        }
        const chunk = chunks[cIdx];
        const sliceWords = chunk.words.slice(initialOffsetInChunk);
        const utterText = sliceWords.join(' ').trim();
        const baseWordIndex = chunk.startWord + initialOffsetInChunk;
        if (!utterText) {
          speakChunk(cIdx + 1, 0);
          return;
        }

        const wordOffsets: number[] = [];
        let cursor = 0;
        for (const w of sliceWords) {
          const foundAt = utterText.indexOf(w, cursor);
          if (foundAt >= 0) {
            wordOffsets.push(foundAt);
            cursor = foundAt + w.length;
          } else {
            wordOffsets.push(cursor);
            cursor += w.length + 1;
          }
        }

        const utter = new SpeechSynthesisUtterance(utterText);
        const curRate = effectiveSpeechRateRef.current || activeRate;
        utter.rate = curRate;
        utter.lang = chosenVoice?.lang || activeLangOpt.ttsLang || 'en-US';
        if (chosenVoice) {
          utter.voice = chosenVoice;
        }
        let gotNativeBoundary = false;
        let nativeHighestLocalIdx = 0;
        let currentLocalIdx = 0;
        const startedAt = Date.now();
        const estDurationMs = Math.max(
          1100,
          (utterText.length * 64 + sliceWords.length * 95) / Math.max(0.5, curRate)
        );

        clearFallback();
        bookTtsFallbackTimerRef.current = window.setInterval(() => {
          if (bookTtsSessionRef.current !== sessionId || gotNativeBoundary) {
            clearFallback();
            return;
          }
          const elapsed = Date.now() - startedAt;
          if (sessionHasNativeBoundary && elapsed < 1800) return;
          const frac = Math.min(0.92, elapsed / estDurationMs);
          const timeBasedLocalIdx = Math.floor(frac * sliceWords.length);
          currentLocalIdx = Math.min(
            sliceWords.length - 1,
            Math.max(currentLocalIdx, timeBasedLocalIdx)
          );
          const estIdx = Math.min(chunk.endWord, baseWordIndex + currentLocalIdx);
          setBookTtsWordIndex(estIdx);
        }, 125);

        utter.onboundary = (evt: SpeechSynthesisEvent) => {
          if (bookTtsSessionRef.current !== sessionId) return;
          if (typeof evt.charIndex !== 'number') return;
          if (evt.charIndex > 0) {
            gotNativeBoundary = true;
            sessionHasNativeBoundary = true;
            clearFallback();
          }
          let localIdx = 0;
          for (let i = 0; i < wordOffsets.length; i++) {
            if (wordOffsets[i] <= evt.charIndex + 1) localIdx = i;
            else break;
          }
          nativeHighestLocalIdx = Math.max(nativeHighestLocalIdx, localIdx);
          currentLocalIdx = nativeHighestLocalIdx;
          setBookTtsWordIndex(Math.min(layoutWords.length - 1, baseWordIndex + nativeHighestLocalIdx));
        };

        utter.onend = () => {
          clearFallback();
          if (bookTtsSessionRef.current !== sessionId) return;
          speakChunk(cIdx + 1, 0);
        };

        utter.onerror = () => {
          clearFallback();
          if (bookTtsSessionRef.current !== sessionId) return;
          stopBackgroundTtsSession(false);
          setBookTtsSpeaking(false);
          setBookTtsChapterIdx(-1);
        };

        setBookTtsWordIndex(baseWordIndex);
        try {
          window.speechSynthesis.speak(utter);
        } catch {
          clearFallback();
          stopBackgroundTtsSession(false);
          setBookTtsSpeaking(false);
          setBookTtsChapterIdx(-1);
        }
      };

      onNotify?.(
        followAlongMode === 'off'
          ? `Reading chapter aloud in ${activeLangOpt.name}${autoPageTurnEnabled ? ' (Auto Page Turn ON)' : ''}`
          : `Follow Along (${followAlongMode === 'word' ? 'Word' : 'Sentence'}) · ${activeLangOpt.name} · ${activeRate}x`,
        'info'
      );
      speakChunk(chunkIdx, Math.max(0, startWordIdx - chunks[chunkIdx].startWord));
    },
    [
      autoPageTurnEnabled,
      chapterTtsLayout,
      currentChapterIndex,
      effectiveSupportedLanguages,
      followAlongMode,
      layoutMode,
      onNotify,
      onSpeakChapterText,
      safePageIndex,
      stopBookReadAloud,
    ]
  );

  startBookReadAloudRef.current = startBookReadAloud;

  const handleBookTtsLanguageSelect = useCallback(
    (nextLang: string) => {
      setLocalBookTtsLang(nextLang);
      effectiveTtsLangRef.current = nextLang;
      setLocalBookVoiceURI('');
      effectiveVoiceURIRef.current = '';
      onTtsLanguageChange?.(nextLang);
      if (bookTtsSpeaking && activeChapter?.content) {
        startBookReadAloud(activeChapter.content, currentChapterIndex, undefined, bookTtsWordIndex);
      }
    },
    [activeChapter?.content, bookTtsSpeaking, bookTtsWordIndex, currentChapterIndex, onTtsLanguageChange, startBookReadAloud]
  );

  const handleBookSpeechRateSelect = useCallback(
    (nextRate: TtsSpeed) => {
      setLocalBookSpeechRate(nextRate);
      effectiveSpeechRateRef.current = nextRate;
      onSpeechRateChange?.(nextRate);
      if (bookTtsSpeaking && activeChapter?.content) {
        startBookReadAloud(activeChapter.content, currentChapterIndex, undefined, bookTtsWordIndex);
      }
    },
    [activeChapter?.content, bookTtsSpeaking, bookTtsWordIndex, currentChapterIndex, onSpeechRateChange, startBookReadAloud]
  );

  const handleBookVoiceSelect = useCallback(
    (nextURI: string) => {
      setLocalBookVoiceURI(nextURI);
      effectiveVoiceURIRef.current = nextURI;
      onVoiceChange?.(nextURI);
      if (bookTtsSpeaking && activeChapter?.content) {
        startBookReadAloud(activeChapter.content, currentChapterIndex, undefined, bookTtsWordIndex);
      }
    },
    [activeChapter?.content, bookTtsSpeaking, bookTtsWordIndex, currentChapterIndex, onVoiceChange, startBookReadAloud]
  );

  const handleExitBook = useCallback(
    (returnToPdf = false) => {
      cancelSlideAnimation();
      setShowReaderHud(false);
      setShowChapterSheet(false);
      setShowSettingsSheet(false);
      if (stopOnExitBook && bookTtsSpeaking) {
        stopBookReadAloud();
      }
      if (returnToPdf && onReturnToPdfViewer) {
        setDrawerOpen(false);
        setIsFullScreen(false);
        onReturnToPdfViewer();
      } else {
        setActiveSection('open');
      }
    },
    [bookTtsSpeaking, cancelSlideAnimation, onReturnToPdfViewer, stopBookReadAloud, stopOnExitBook]
  );

  // Position state used for both visual Follow Along highlighting AND Auto-Scroll in regular TTS mode
  const bookTtsPositionState = useMemo(() => {
    if (!bookTtsSpeaking || bookTtsWords.length === 0) return null;
    if (followAlongMode === 'off' && !autoScrollEnabled) return null;
    return getFollowAlongState(bookTtsWords, bookTtsWordIndex, followAlongMode, autoScrollEnabled);
  }, [bookTtsSpeaking, bookTtsWords, bookTtsWordIndex, followAlongMode, autoScrollEnabled]);

  const bookFollowAlongState = useMemo(() => {
    if (!bookTtsPositionState || followAlongMode === 'off') return null;
    return bookTtsPositionState;
  }, [bookTtsPositionState, followAlongMode]);

  // Detect manual user scroll past/off the active spoken word window in Book Reader -> automatically turn off Follow Along & Auto-Scroll
  useEffect(() => {
    if (!bookTtsSpeaking || (followAlongMode === 'off' && !autoScrollEnabled)) return;

    const checkScrolledOffBookWindow = () => {
      if (Date.now() >= userManualBookScrollUntilRef.current) return;
      const el = document.querySelector('[data-tts-scroll-anchor="true"]') as HTMLElement | null;
      if (!el) return;
      const scroller =
        scrollModeRef.current ||
        (el.closest('.overflow-y-auto') as HTMLElement | null) ||
        stageContainerRef.current;

      if (scroller && scroller.scrollHeight > scroller.clientHeight + 8) {
        const cRect = scroller.getBoundingClientRect();
        const eRect = el.getBoundingClientRect();
        const relTop = eRect.top - cRect.top;
        const relBottom = eRect.bottom - cRect.top;
        if (relBottom < 24 || relTop > cRect.height - 24) {
          setFollowAlongMode('off');
          saveTtsFollowAlongMode('off');
          setAutoScrollEnabled(false);
          saveTtsAutoScrollEnabled(false);
        }
      } else {
        const rect = el.getBoundingClientRect();
        const vh = window.innerHeight || 800;
        if (rect.bottom < 32 || rect.top > vh - 32) {
          setFollowAlongMode('off');
          saveTtsFollowAlongMode('off');
          setAutoScrollEnabled(false);
          saveTtsAutoScrollEnabled(false);
        }
      }
    };

    const markManualScroll = () => {
      userManualBookScrollUntilRef.current = Date.now() + 1200;
      checkScrolledOffBookWindow();
    };

    const onScrollMove = () => {
      if (Date.now() < userManualBookScrollUntilRef.current) {
        checkScrolledOffBookWindow();
      }
    };

    const scrollerEl = scrollModeRef.current || stageContainerRef.current;
    window.addEventListener('wheel', markManualScroll, { passive: true });
    window.addEventListener('touchmove', markManualScroll, { passive: true });
    window.addEventListener('scroll', onScrollMove, { passive: true });
    if (scrollerEl) {
      scrollerEl.addEventListener('scroll', onScrollMove, { passive: true });
    }
    return () => {
      window.removeEventListener('wheel', markManualScroll);
      window.removeEventListener('touchmove', markManualScroll);
      window.removeEventListener('scroll', onScrollMove);
      if (scrollerEl) {
        scrollerEl.removeEventListener('scroll', onScrollMove);
      }
    };
  }, [bookTtsSpeaking, followAlongMode, autoScrollEnabled, layoutMode]);

  // Auto Page Turn in Paginated Book Mode when Auto Page Turn toggle is ON
  useEffect(() => {
    if (
      !bookTtsSpeaking ||
      !autoPageTurnEnabled ||
      layoutMode !== 'book' ||
      bookTtsChapterIdx !== currentChapterIndex
    ) {
      return;
    }
    const ranges = chapterTtsLayout.pageWordRanges;
    if (!ranges || ranges.length <= 1) return;
    const target = ranges.find(
      (r) => bookTtsWordIndex >= r.startWord && bookTtsWordIndex <= r.endWord
    );
    if (target && target.pageIdx !== safePageIndex) {
      cancelSlideAnimation();
      setCurrentPageIndex(target.pageIdx);
    }
  }, [
    autoPageTurnEnabled,
    bookTtsChapterIdx,
    bookTtsSpeaking,
    bookTtsWordIndex,
    cancelSlideAnimation,
    chapterTtsLayout.pageWordRanges,
    currentChapterIndex,
    layoutMode,
    safePageIndex,
  ]);

  // Locked-In Smooth Downward Auto-Synchronisation Scrolling in Scroll Mode (or overflowing page container) when Auto-Scroll is ON
  useEffect(() => {
    if (!bookTtsSpeaking || !autoScrollEnabled || !bookTtsPositionState) return;
    if (Date.now() < userManualBookScrollUntilRef.current) return;

    const raf = window.requestAnimationFrame(() => {
      const el = document.querySelector('[data-tts-scroll-anchor="true"]') as HTMLElement | null;
      if (!el) return;
      const scroller =
        scrollModeRef.current ||
        (el.closest('.overflow-y-auto') as HTMLElement | null) ||
        stageContainerRef.current;

      if (scroller && scroller.scrollHeight > scroller.clientHeight + 8) {
        const cRect = scroller.getBoundingClientRect();
        const eRect = el.getBoundingClientRect();
        const relTop = eRect.top - cRect.top;
        const relBottom = eRect.bottom - cRect.top;
        const targetBandTop = cRect.height * 0.34;
        const lowerTrigger = cRect.height * 0.42;

        if (relTop > lowerTrigger && relBottom <= cRect.height + 260) {
          const delta = relTop - targetBandTop;
          if (Math.abs(delta) > 14) {
            scroller.scrollBy({ top: delta, behavior: 'smooth' });
          }
        }
      } else {
        const rect = el.getBoundingClientRect();
        const lowerTrigger = window.innerHeight * 0.45;
        const targetBandTop = window.innerHeight * 0.35;
        if (rect.top > lowerTrigger && rect.top <= window.innerHeight + 220) {
          window.scrollBy({ top: rect.top - targetBandTop, behavior: 'smooth' });
        }
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [
    autoScrollEnabled,
    bookTtsPositionState?.activeWordIndex,
    bookTtsPositionState?.mode,
    bookTtsSpeaking,
  ]);

  // Full-text In-Book Search across ALL chapters & paginated pages
  const inBookSearchMatches = useMemo(() => {
    const rawQ = inBookSearchQuery.trim();
    if (!book || rawQ.length < 2) return [];
    const q = rawQ.toLowerCase();
    const hits: Array<{
      id: string;
      chapterIndex: number;
      chapterTitle: string;
      pageIndex: number;
      snippet: string;
    }> = [];

    const extractBlockText = (b: BookContentBlock): string => {
      if (b.type === 'list') return b.items.join(' ');
      if ('text' in b && typeof b.text === 'string') return b.text;
      if ('caption' in b && typeof b.caption === 'string') return b.caption;
      return '';
    };

    const makeSnippet = (source: string): string => {
      const lower = source.toLowerCase();
      const pos = lower.indexOf(q);
      if (pos === -1) return source.slice(0, 110).trim();
      const start = Math.max(0, pos - 38);
      const end = Math.min(source.length, pos + q.length + 62);
      return `${start > 0 ? '…' : ''}${source.slice(start, end).replace(/\s+/g, ' ').trim()}${
        end < source.length ? '…' : ''
      }`;
    };

    for (let chIdx = 0; chIdx < book.chapters.length; chIdx++) {
      if (hits.length >= 60) break;
      const ch = book.chapters[chIdx];
      const quickHaystack = `${ch.title || ''}\n${ch.content || ''}\n${(ch.blocks || [])
        .map(extractBlockText)
        .join('\n')}`.toLowerCase();
      if (!quickHaystack.includes(q)) continue;

      const chPages =
        chIdx === currentChapterIndex
          ? currentChapterPages
          : paginateChapterBlocks(ch, paginationOpts);

      if (chPages.length > 0) {
        for (let pgIdx = 0; pgIdx < chPages.length; pgIdx++) {
          if (hits.length >= 120) break;
          const pgText = chPages[pgIdx].blocks.map(extractBlockText).join(' ');
          const lowerPg = pgText.toLowerCase();
          let cursor = 0;
          let occOnPage = 0;
          while (cursor < lowerPg.length && hits.length < 120) {
            const pos = lowerPg.indexOf(q, cursor);
            if (pos === -1) break;
            const start = Math.max(0, pos - 38);
            const end = Math.min(pgText.length, pos + q.length + 62);
            const occSnippet = `${start > 0 ? '…' : ''}${pgText
              .slice(start, end)
              .replace(/\s+/g, ' ')
              .trim()}${end < pgText.length ? '…' : ''}`;
            hits.push({
              id: `${chIdx}-${pgIdx}-${occOnPage}`,
              chapterIndex: chIdx,
              chapterTitle: ch.title || `Section ${chIdx + 1}`,
              pageIndex: pgIdx,
              snippet: occSnippet,
            });
            occOnPage++;
            cursor = pos + Math.max(1, q.length);
          }
        }
      } else if ((ch.content || '').toLowerCase().includes(q)) {
        hits.push({
          id: `${chIdx}-0-0`,
          chapterIndex: chIdx,
          chapterTitle: ch.title || `Section ${chIdx + 1}`,
          pageIndex: 0,
          snippet: makeSnippet(ch.content || ''),
        });
      }
    }

    return hits;
  }, [book, inBookSearchQuery, currentChapterIndex, currentChapterPages, paginationOpts]);

  useEffect(() => {
    setActiveSearchMatchIdx(0);
    if (inBookSearchQuery.trim().length >= 2) {
      setSearchHighlightVisible(true);
    } else {
      setSearchHighlightVisible(false);
    }
  }, [inBookSearchQuery, activeBookId]);

  const jumpToInBookMatch = useCallback(
    (matchIdx: number, closeHud = false) => {
      if (inBookSearchMatches.length === 0) return;
      const safeIdx =
        ((matchIdx % inBookSearchMatches.length) + inBookSearchMatches.length) %
        inBookSearchMatches.length;
      const hit = inBookSearchMatches[safeIdx];
      setActiveSearchMatchIdx(safeIdx);
      setSearchHighlightVisible(true);
      setBookSearchScrollNonce((n) => n + 1);
      cancelSlideAnimation();
      setActiveSection('reading');
      setCurrentChapterIndex(hit.chapterIndex);
      setCurrentPageIndex(hit.pageIndex);
      if (closeHud) {
        setShowReaderHud(false);
        setShowSearchSheet(false);
      }
    },
    [inBookSearchMatches, cancelSlideAnimation]
  );

  // When a book is opened from Main Library Search, automatically jump to the first match once matches load
  useEffect(() => {
    const pendingQ = pendingExternalSearchRef.current;
    if (!pendingQ || !book || inBookSearchQuery.trim().toLowerCase() !== pendingQ.toLowerCase()) {
      return;
    }
    if (inBookSearchMatches.length > 0) {
      pendingExternalSearchRef.current = '';
      jumpToInBookMatch(0, false);
    }
  }, [book, inBookSearchQuery, inBookSearchMatches, jumpToInBookMatch]);

  // In continuous scroll or paginated book mode, smoothly scroll the active search match or active highlight into center view
  useEffect(() => {
    if (!searchHighlightVisible) return;
    const timer = window.setTimeout(() => {
      const container =
        layoutMode === 'scroll' ? scrollModeRef.current : bookViewportRef.current;
      if (!container) return;
      const marks = container.querySelectorAll('mark[data-temp-book-search="true"]');
      if (marks.length === 0) return;
      const target = marks[Math.min(activeSearchMatchIdx, marks.length - 1)] || marks[0];
      target?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [bookSearchScrollNonce, currentChapterIndex, safePageIndex, searchHighlightVisible, layoutMode, activeSearchMatchIdx]);

  useEffect(() => {
    if (!highlightFinderVisible || !activeBookHighlightId) return;
    const timer = window.setTimeout(() => {
      const container =
        layoutMode === 'scroll' ? scrollModeRef.current : bookViewportRef.current;
      if (!container) return;
      const el = container.querySelector(
        `mark[data-book-highlight-id="${activeBookHighlightId}"]`
      );
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [activeBookHighlightId, highlightFinderVisible, currentChapterIndex, safePageIndex, layoutMode]);

  const handleLockInBookSearchSpot = useCallback(() => {
    setSearchHighlightVisible(false);
    setHighlightFinderVisible(false);
    setActiveBookHighlightId(null);
    setShowSearchSheet(false);
    setShowReaderHud(false);
  }, []);

  const computeProgressPct = useCallback(
    (chIdx: number, pgIdx: number, pgCountInCh: number, totalCh: number) => {
      if (totalCh <= 0) return 0;
      const frac = (chIdx + (pgIdx + 1) / Math.max(1, pgCountInCh)) / totalCh;
      return Math.max(1, Math.min(100, Math.round(frac * 100)));
    },
    []
  );

  const currentSnapshot = useMemo<PageTargetSnapshot | null>(() => {
    if (!book || !activeChapter) return null;
    const pgCount = Math.max(1, currentChapterPages.length);
    return {
      chapterIndex: currentChapterIndex,
      pageIndex: safePageIndex,
      chapterTitle: activeChapter.title,
      blocks: currentChapterPages[safePageIndex]?.blocks ?? [],
      pageCountInChapter: pgCount,
      totalChapters: book.chapters.length,
      progressPct: computeProgressPct(
        currentChapterIndex,
        safePageIndex,
        pgCount,
        book.chapters.length
      ),
    };
  }, [
    book,
    activeChapter,
    currentChapterIndex,
    safePageIndex,
    currentChapterPages,
    computeProgressPct,
  ]);

  const getAdjacentSnapshot = useCallback(
    (step: 'next' | 'prev'): PageTargetSnapshot | null => {
      if (!book || !activeChapter) return null;
      if (step === 'next') {
        if (safePageIndex < currentChapterPages.length - 1) {
          const nextPg = safePageIndex + 1;
          const pgCount = currentChapterPages.length;
          return {
            chapterIndex: currentChapterIndex,
            pageIndex: nextPg,
            chapterTitle: activeChapter.title,
            blocks: currentChapterPages[nextPg]?.blocks ?? [],
            pageCountInChapter: pgCount,
            totalChapters: book.chapters.length,
            progressPct: computeProgressPct(
              currentChapterIndex,
              nextPg,
              pgCount,
              book.chapters.length
            ),
          };
        }
        if (currentChapterIndex < book.chapters.length - 1) {
          const nextChIdx = currentChapterIndex + 1;
          const nextCh = book.chapters[nextChIdx];
          const pgCount = Math.max(1, nextChapterPages.length);
          return {
            chapterIndex: nextChIdx,
            pageIndex: 0,
            chapterTitle: nextCh.title,
            blocks: nextChapterPages[0]?.blocks ?? [],
            pageCountInChapter: pgCount,
            totalChapters: book.chapters.length,
            progressPct: computeProgressPct(nextChIdx, 0, pgCount, book.chapters.length),
          };
        }
        return null;
      } else {
        if (safePageIndex > 0) {
          const prevPg = safePageIndex - 1;
          const pgCount = currentChapterPages.length;
          return {
            chapterIndex: currentChapterIndex,
            pageIndex: prevPg,
            chapterTitle: activeChapter.title,
            blocks: currentChapterPages[prevPg]?.blocks ?? [],
            pageCountInChapter: pgCount,
            totalChapters: book.chapters.length,
            progressPct: computeProgressPct(
              currentChapterIndex,
              prevPg,
              pgCount,
              book.chapters.length
            ),
          };
        }
        if (currentChapterIndex > 0) {
          const prevChIdx = currentChapterIndex - 1;
          const prevCh = book.chapters[prevChIdx];
          const pgCount = Math.max(1, prevChapterPages.length);
          const lastPg = Math.max(0, pgCount - 1);
          return {
            chapterIndex: prevChIdx,
            pageIndex: lastPg,
            chapterTitle: prevCh.title,
            blocks: prevChapterPages[lastPg]?.blocks ?? [],
            pageCountInChapter: pgCount,
            totalChapters: book.chapters.length,
            progressPct: computeProgressPct(prevChIdx, lastPg, pgCount, book.chapters.length),
          };
        }
        return null;
      }
    },
    [
      book,
      activeChapter,
      safePageIndex,
      currentChapterPages,
      currentChapterIndex,
      nextChapterPages,
      prevChapterPages,
      computeProgressPct,
    ]
  );

  // Auto-save reading spot & update Open Books progress whenever the user turns pages
  useEffect(() => {
    if (!book || !activeBookId || !currentSnapshot) return;
    const progressPct = currentSnapshot.progressPct;
    const entry: SavedPlaceEntry = {
      chapter: currentChapterIndex,
      page: safePageIndex,
      progressPct,
      updatedAt: Date.now(),
    };
    setSavedPositions((prev) => {
      const existing = prev[activeBookId];
      if (
        existing &&
        existing.chapter === entry.chapter &&
        existing.page === entry.page &&
        existing.progressPct === entry.progressPct
      ) {
        return prev;
      }
      const next = {
        ...prev,
        [activeBookId]: entry,
        [book.title]: entry,
      };
      try {
        window.localStorage.setItem(SAVED_POSITIONS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });

    setOpenBooks((prev) =>
      prev.map((item) =>
        item.id === activeBookId
          ? {
              ...item,
              progressPct,
              chapterIndex: currentChapterIndex,
              pageIndex: safePageIndex,
            }
          : item
      )
    );
  }, [book, activeBookId, currentChapterIndex, safePageIndex, currentSnapshot]);

  // Lazily resolve images for current + adjacent chapters
  useEffect(() => {
    if (!book || !book.resolveAssetUrl || !activeChapter) return;
    let cancelled = false;

    const resolveForChapter = async (chIdx: number) => {
      const ch = book.chapters[chIdx];
      if (!ch || !book.resolveAssetUrl) return;
      const pendingKeys: string[] = [];
      for (const block of ch.blocks) {
        if (block.type === 'image' && !block.src && block.assetKey && !resolvedAssets[block.assetKey]) {
          pendingKeys.push(block.assetKey);
        }
      }
      if (pendingKeys.length === 0) return;

      const updates: Record<string, string> = {};
      for (const key of pendingKeys) {
        if (cancelled) return;
        const url = await book.resolveAssetUrl(key);
        if (url && isSafeImageSrc(url)) {
          updates[key] = url;
        }
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        setResolvedAssets((prev) => ({ ...prev, ...updates }));
      }
    };

    void (async () => {
      await resolveForChapter(currentChapterIndex);
      if (!cancelled && currentChapterIndex + 1 < book.chapters.length) {
        await resolveForChapter(currentChapterIndex + 1);
      }
      if (!cancelled && currentChapterIndex - 1 >= 0) {
        await resolveForChapter(currentChapterIndex - 1);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, currentChapterIndex]);

  // Scroll back to top on chapter change in Up & Down scroll mode
  useEffect(() => {
    if (layoutMode === 'scroll' && scrollModeRef.current) {
      scrollModeRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [currentChapterIndex, layoutMode]);

  const registerOpenBook = useCallback(
    (record: OpenBookRecord) => {
      setOpenBooks((prev) => {
        if (prev.some((item) => item.id === record.id)) {
          return prev.map((item) => (item.id === record.id ? record : item));
        }
        return [...prev, record];
      });
    },
    []
  );

  const loadBookBlob = useCallback(
    async (file: Blob, fileName: string, docId?: string, sizeLabel?: string) => {
      setIsLoading(true);
      setErrorMsg(null);
      setLightboxImage(null);
      cancelSlideAnimation();
      try {
        const parsed = await parseUniversalBookFile(file, fileName);
        if (activeBookRef.current && activeBookRef.current !== parsed) {
          try {
            activeBookRef.current.dispose?.();
          } catch {}
        }
        activeBookRef.current = parsed;
        const resolvedId = docId || `local:${fileName}`;
        localBlobCacheRef.current.set(resolvedId, file);

        setResolvedAssets({});
        setBook(parsed);
        setActiveBookId(resolvedId);
        setActiveBookFileName(fileName);

        const savedEntry =
          savedPositions[resolvedId] ?? savedPositions[parsed.title] ?? savedPositions[fileName];
        const targetChapter = savedEntry
          ? Math.min(savedEntry.chapter, Math.max(0, parsed.chapters.length - 1))
          : 0;
        const targetPage = savedEntry?.page ?? 0;

        setCurrentChapterIndex(targetChapter);
        setCurrentPageIndex(targetPage);
        setActiveSection('reading');
        setDrawerOpen(false);
        setShowReaderHud(false);
        setShowChapterSheet(false);
        setShowSettingsSheet(false);
        setShowHighlighterSheet(false);
        setShowBookmarkSheet(false);
        setShowSearchSheet(false);
        setInBookSearchQuery('');
        setHighlighterMode(false);

        registerOpenBook({
          id: resolvedId,
          name: fileName,
          title: parsed.title || stripExtension(fileName),
          format: parsed.format || getFileExtBadge(fileName),
          size: sizeLabel,
          openedAt: Date.now(),
          progressPct: savedEntry?.progressPct ?? 1,
          chapterIndex: targetChapter,
          pageIndex: targetPage,
        });

        const imgSummary =
          parsed.totalImages > 0
            ? ` · ${parsed.totalImages} picture${parsed.totalImages === 1 ? '' : 's'}`
            : '';
        onNotify?.(`Opened "${parsed.title}" (${parsed.format}${imgSummary})`, 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to parse book file.';
        setErrorMsg(msg);
        onNotify?.(msg, 'error');
      } finally {
        setIsLoading(false);
      }
    },
    [cancelSlideAnimation, onNotify, registerOpenBook, savedPositions]
  );

  // Support opening books routed from App.tsx ("Open File" or Local Library)
  useEffect(() => {
    if (!externalBook || externalBook.key === lastExternalKeyRef.current) return;
    lastExternalKeyRef.current = externalBook.key;
    const initialQ = (externalBook.initialSearchQuery || '').trim();
    pendingExternalSearchRef.current = initialQ;
    void loadBookBlob(externalBook.file, externalBook.name, externalBook.docId).then(() => {
      if (initialQ.length >= 2) {
        setInBookSearchQuery(initialQ);
        setSearchHighlightVisible(true);
        setShowSearchSheet(true);
        setShowReaderHud(true);
      } else {
        setInBookSearchQuery('');
        setSearchHighlightVisible(false);
      }
    });
  }, [externalBook, loadBookBlob]);

  const handleOpenBookFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (onImportBookToLibrary) {
      setIsLoading(true);
      try {
        const imported = await onImportBookToLibrary(file);
        if (imported) {
          await loadBookBlob(imported.blob, imported.name, imported.id);
          return;
        }
      } catch {
        // Fallback to direct load if library import encounters an issue
      }
    }
    await loadBookBlob(file, file.name);
  };

  const handleOpenLibraryEntry = async (entry: {
    id: string;
    name: string;
    size?: string;
  }) => {
    // Check in-memory cache first, then App library IndexedDB resolver
    const cached = localBlobCacheRef.current.get(entry.id);
    if (cached) {
      await loadBookBlob(cached, entry.name, entry.id, entry.size);
      return;
    }
    if (onResolveLibraryBlob && !entry.id.startsWith('local:')) {
      setIsLoading(true);
      const blob = await onResolveLibraryBlob(entry.id);
      if (blob) {
        await loadBookBlob(blob, entry.name, entry.id, entry.size);
        return;
      }
      setIsLoading(false);
      onNotify?.(
        `Could not locate file bytes for "${entry.name}". Please re-upload it to open.`,
        'error'
      );
      return;
    }
    onNotify?.(`Please re-select "${entry.name}" from your device to open it.`, 'info');
  };

  const toggleSaveBook = (bookId: string, label?: string) => {
    const exists = savedBookIds.includes(bookId);
    setSavedBookIds((prev) =>
      prev.includes(bookId) ? prev.filter((id) => id !== bookId) : [bookId, ...prev]
    );
    if (label) {
      onNotify?.(
        exists ? `Removed "${label}" from Saved Books.` : `Added "${label}" to Saved Books.`,
        'info'
      );
    }
  };

  const removeFromOpenBooks = (bookId: string, title: string) => {
    const remaining = openBooks.filter((item) => item.id !== bookId);
    setOpenBooks(remaining);
    if (activeBookId === bookId) {
      if (remaining.length > 0) {
        const nextBook = remaining[remaining.length - 1];
        void handleOpenLibraryEntry({
          id: nextBook.id,
          name: nextBook.name,
          size: nextBook.size,
        });
      } else {
        setBook(null);
        setActiveBookId('');
        setActiveSection('all');
      }
    }
    onNotify?.(`Closed tab "${title}".`, 'info');
  };

  const clearAllOpenBookTabs = () => {
    setShowCloseAllBookTabsModal(false);
    if (openBooks.length === 0) return;
    const count = openBooks.length;
    setOpenBooks([]);
    setBook(null);
    setActiveBookId('');
    setActiveSection('all');
    onNotify?.(`Closed all ${count} open book tab${count === 1 ? '' : 's'}. Books remain safely saved in your Library.`, 'info');
  };

  const canGoPrev =
    layoutMode === 'book'
      ? Boolean(getAdjacentSnapshot('prev'))
      : currentChapterIndex > 0;

  const canGoNext =
    !book
      ? false
      : layoutMode === 'book'
      ? Boolean(getAdjacentSnapshot('next'))
      : currentChapterIndex < book.chapters.length - 1;

  // Natural smooth stacked-sheet page turn for buttons, edge taps, and keyboard
  const triggerPageTurn = useCallback(
    (step: 'next' | 'prev') => {
      if (!book || !activeChapter) return;
      if (slideState?.mode === 'animating') return;

      if (layoutMode === 'scroll') {
        const nextIdx =
          step === 'next'
            ? Math.min(book.chapters.length - 1, currentChapterIndex + 1)
            : Math.max(0, currentChapterIndex - 1);
        if (nextIdx === currentChapterIndex) return;
        setCurrentChapterIndex(nextIdx);
        setCurrentPageIndex(0);
        return;
      }

      const target = getAdjacentSnapshot(step);
      if (!target) return;

      if (!pageTurnAnimated) {
        setCurrentChapterIndex(target.chapterIndex);
        setCurrentPageIndex(target.pageIndex);
        return;
      }

      const viewportW = Math.max(300, bookViewportRef.current?.clientWidth || stageDims.width);
      const isLtr = bookDirection === 'ltr';
      const startX = step === 'next' ? 0 : isLtr ? -viewportW : viewportW;
      const destX = step === 'next' ? (isLtr ? -viewportW : viewportW) : 0;
      const durationMs = 440;

      cancelSlideAnimation();
      setSlideState({
        mode: 'animating',
        step,
        topX: startX,
        transitionMs: 0,
        commit: true,
        target,
      });

      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = window.requestAnimationFrame(() => {
          setSlideState({
            mode: 'animating',
            step,
            topX: destX,
            transitionMs: durationMs,
            commit: true,
            target,
          });
        });
      });

      slideFinishTimerRef.current = window.setTimeout(() => {
        setCurrentChapterIndex(target.chapterIndex);
        setCurrentPageIndex(target.pageIndex);
        setSlideState(null);
        slideFinishTimerRef.current = null;
      }, durationMs + 30);
    },
    [
      activeChapter,
      book,
      bookDirection,
      cancelSlideAnimation,
      currentChapterIndex,
      getAdjacentSnapshot,
      layoutMode,
      pageTurnAnimated,
      slideState?.mode,
      stageDims.width,
    ]
  );

  // Keyboard navigation
  useEffect(() => {
    if (!book || activeSection !== 'reading') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key === 'Escape') {
        if (lightboxImage) {
          setLightboxImage(null);
        } else if (drawerOpen) {
          setDrawerOpen(false);
        } else if (showChapterSheet || showSettingsSheet) {
          setShowChapterSheet(false);
          setShowSettingsSheet(false);
        } else if (showReaderHud) {
          setShowReaderHud(false);
        }
        return;
      }
      if (layoutMode !== 'book') return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        triggerPageTurn(bookDirection === 'rtl' ? 'prev' : 'next');
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        triggerPageTurn(bookDirection === 'rtl' ? 'next' : 'prev');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeSection,
    book,
    bookDirection,
    drawerOpen,
    layoutMode,
    lightboxImage,
    showChapterSheet,
    showReaderHud,
    showSettingsSheet,
    triggerPageTurn,
  ]);

  // Real-time 1:1 finger-tracking pointer gesture handlers (matches the video!)
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (layoutMode !== 'book' || !book || lightboxImage) return;
    if (highlighterMode) return; // Pause swipe page-turns while highlighting text
    if (slideState?.mode === 'animating') return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, select, input, mark, [data-reader-hud="true"]')) return;

    gestureRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      startTime: Date.now(),
      lockedHorizontal: false,
      lockedVertical: false,
      step: null,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId || g.lockedVertical) return;

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    g.lastX = e.clientX;

    if (!g.lockedHorizontal) {
      if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx) * 1.2) {
        g.lockedVertical = true;
        return;
      }
      if (Math.abs(dx) > 8 && Math.abs(dx) >= Math.abs(dy)) {
        g.lockedHorizontal = true;
        if (showReaderHud) setShowReaderHud(false);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
      } else {
        return;
      }
    }

    const viewportW = Math.max(300, bookViewportRef.current?.clientWidth || stageDims.width);
    const isLtr = bookDirection === 'ltr';
    const step: 'next' | 'prev' = isLtr
      ? dx < 0
        ? 'next'
        : 'prev'
      : dx > 0
      ? 'next'
      : 'prev';

    const target = getAdjacentSnapshot(step);
    if (!target) {
      // Gentle boundary resistance when at very first or very last page
      setSlideState(null);
      g.step = null;
      return;
    }

    g.step = step;
    let topX = 0;
    if (step === 'next') {
      topX = isLtr
        ? Math.max(-viewportW, Math.min(0, dx))
        : Math.min(viewportW, Math.max(0, dx));
    } else {
      topX = isLtr
        ? Math.min(0, Math.max(-viewportW, -viewportW + dx))
        : Math.max(0, Math.min(viewportW, viewportW + dx));
    }

    setSlideState({
      mode: 'dragging',
      step,
      topX,
      transitionMs: 0,
      commit: false,
      target,
    });
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    gestureRef.current = null;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    const elapsed = Math.max(16, Date.now() - g.startTime);

    // Clean Tap (no drag): edge tap turns page; center tap toggles full-screen HUD & dismisses temporary search/highlight spotlight leaving you right where you are
    if (!g.lockedHorizontal) {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) {
        if (searchHighlightVisible || highlightFinderVisible) {
          setSearchHighlightVisible(false);
          setHighlightFinderVisible(false);
          setActiveBookHighlightId(null);
          return;
        }
        const rect = bookViewportRef.current?.getBoundingClientRect();
        if (!rect) return;
        const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
        if (isFullScreen && relX >= 0.27 && relX <= 0.73) {
          setShowReaderHud((prev) => !prev);
          setShowChapterSheet(false);
          setShowSettingsSheet(false);
          setShowHighlighterSheet(false);
          setShowBookmarkSheet(false);
          setShowSearchSheet(false);
          setShowCenterTapHint(false);
          return;
        }
        if (relX < 0.27) {
          if (showReaderHud) setShowReaderHud(false);
          triggerPageTurn(bookDirection === 'rtl' ? 'next' : 'prev');
        } else if (relX > 0.73) {
          if (showReaderHud) setShowReaderHud(false);
          triggerPageTurn(bookDirection === 'rtl' ? 'prev' : 'next');
        }
      }
      return;
    }

    if (!g.step || !slideState) {
      setSlideState(null);
      return;
    }

    const viewportW = Math.max(300, bookViewportRef.current?.clientWidth || stageDims.width);
    const isLtr = bookDirection === 'ltr';
    const progress = Math.abs(dx) / viewportW;
    const velocityPxPerMs = Math.abs(dx) / elapsed;
    const shouldCommit = progress >= 0.17 || velocityPxPerMs >= 0.34;

    const destX = shouldCommit
      ? g.step === 'next'
        ? isLtr
          ? -viewportW
          : viewportW
        : 0
      : g.step === 'next'
      ? 0
      : isLtr
      ? -viewportW
      : viewportW;

    const remainingFrac = Math.min(1, Math.abs(destX - slideState.topX) / viewportW);
    const durationMs = shouldCommit
      ? Math.max(200, Math.min(430, Math.round(remainingFrac * 440)))
      : Math.max(180, Math.min(300, Math.round(remainingFrac * 300)));

    const capturedTarget = slideState.target;
    setSlideState({
      mode: 'animating',
      step: g.step,
      topX: destX,
      transitionMs: durationMs,
      commit: shouldCommit,
      target: capturedTarget,
    });

    if (slideFinishTimerRef.current !== null) window.clearTimeout(slideFinishTimerRef.current);
    slideFinishTimerRef.current = window.setTimeout(() => {
      if (shouldCommit) {
        setCurrentChapterIndex(capturedTarget.chapterIndex);
        setCurrentPageIndex(capturedTarget.pageIndex);
      }
      setSlideState(null);
      slideFinishTimerRef.current = null;
    }, durationMs + 25);
  };

  const handleStagePointerCancel = () => {
    cancelSlideAnimation();
  };

  const handleSavePlace = () => {
    if (!book || !activeBookId) return;
    const entry: SavedPlaceEntry = {
      chapter: currentChapterIndex,
      page: safePageIndex,
      progressPct: currentSnapshot?.progressPct ?? 1,
      updatedAt: Date.now(),
    };
    setSavedPositions((prev) => {
      const next = { ...prev, [activeBookId]: entry, [book.title]: entry };
      try {
        window.localStorage.setItem(SAVED_POSITIONS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
    if (!savedBookIds.includes(activeBookId)) {
      setSavedBookIds((prev) => [activeBookId, ...prev]);
    }
    onNotify?.(
      `Bookmarked "${book.title}" at Section ${currentChapterIndex + 1}, Page ${safePageIndex + 1}.`,
      'success'
    );
  };

  // Merge all library books + locally uploaded open books for unified browsing
  const unifiedShelfBooks = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        title: string;
        format: string;
        size: string;
        updatedAt: string;
        subfolder?: string;
        thumbnailUrl?: string;
        isDedicatedBook?: boolean;
        progressPct: number;
        isOpen: boolean;
        isSaved: boolean;
        openedAt: number;
      }
    >();

    for (const doc of libraryBooks) {
      const pos = savedPositions[doc.id] ?? savedPositions[stripExtension(doc.name)];
      const openMatch = openBooks.find((o) => o.id === doc.id);
      map.set(doc.id, {
        id: doc.id,
        name: doc.name,
        title: openMatch?.title || stripExtension(doc.name),
        format: openMatch?.format || getFileExtBadge(doc.name),
        size: doc.size,
        updatedAt: doc.updatedAt,
        subfolder: doc.subfolder,
        thumbnailUrl: doc.thumbnailUrl,
        isDedicatedBook: doc.isDedicatedBook,
        progressPct: openMatch?.progressPct ?? pos?.progressPct ?? 0,
        isOpen: Boolean(openMatch),
        isSaved: savedBookIds.includes(doc.id),
        openedAt: openMatch?.openedAt ?? 0,
      });
    }

    for (const ob of openBooks) {
      if (!map.has(ob.id)) {
        map.set(ob.id, {
          id: ob.id,
          name: ob.name,
          title: ob.title,
          format: ob.format,
          size: ob.size || 'Local Book',
          updatedAt: new Date(ob.openedAt).toLocaleDateString(),
          progressPct: ob.progressPct,
          isOpen: true,
          isSaved: savedBookIds.includes(ob.id),
          openedAt: ob.openedAt,
        });
      }
    }

    return Array.from(map.values());
  }, [libraryBooks, openBooks, savedBookIds, savedPositions]);

  const filteredShelfBooks = useMemo(() => {
    const q = shelfSearch.trim().toLowerCase();
    let list = unifiedShelfBooks;
    if (activeSection === 'open') {
      list = list.filter((b) => b.isOpen).sort((a, b) => b.openedAt - a.openedAt);
    } else if (activeSection === 'saved') {
      list = list.filter((b) => b.isSaved);
    } else {
      // All books: prioritize dedicated eBooks & recently opened books first
      list = [...list].sort((a, b) => {
        if (a.openedAt !== b.openedAt) return b.openedAt - a.openedAt;
        if (Boolean(a.isDedicatedBook) !== Boolean(b.isDedicatedBook)) {
          return a.isDedicatedBook ? -1 : 1;
        }
        return 0;
      });
    }
    if (shelfFormatFilter === 'ebooks') {
      list = list.filter(
        (b) =>
          b.isDedicatedBook ||
          /\.(epub|mobi|azw3|fb2|cbz|cbr|txt|md|rtf|docx|html)$/i.test(b.name)
      );
    } else if (shelfFormatFilter === 'pdf') {
      list = list.filter((b) => /\.pdf$/i.test(b.name) || b.format.toUpperCase() === 'PDF');
    } else if (shelfFormatFilter === 'in-progress') {
      list = list.filter((b) => b.progressPct > 0 || b.isOpen);
    }
    if (!q) return list;
    return list.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        b.format.toLowerCase().includes(q) ||
        (b.subfolder || 'Main Library').toLowerCase().includes(q)
    );
  }, [activeSection, shelfFormatFilter, shelfSearch, unifiedShelfBooks]);

  const openBooksCount = useMemo(
    () => unifiedShelfBooks.filter((b) => b.isOpen).length,
    [unifiedShelfBooks]
  );
  const savedBooksCount = useMemo(
    () => unifiedShelfBooks.filter((b) => b.isSaved).length,
    [unifiedShelfBooks]
  );

  const isPageBookmarked = useCallback(
    (chIdx: number, pgIdx: number) => {
      if (!activeBookId) return false;
      return pageBookmarks.some(
        (b) =>
          b.bookId === activeBookId &&
          b.chapterIndex === chIdx &&
          (layoutMode === 'scroll' ? true : b.pageIndex === pgIdx)
      );
    },
    [activeBookId, layoutMode, pageBookmarks]
  );

  const isCurrentPageBookmarked = isPageBookmarked(currentChapterIndex, safePageIndex);

  const currentBookBookmarks = useMemo(
    () =>
      activeBookId
        ? pageBookmarks
            .filter((b) => b.bookId === activeBookId)
            .sort((a, b) => a.chapterIndex - b.chapterIndex || a.pageIndex - b.pageIndex)
        : [],
    [activeBookId, pageBookmarks]
  );

  const toggleCurrentPageBookmark = useCallback(() => {
    if (!book || !activeBookId || !activeChapter) return;
    const existing = pageBookmarks.find(
      (b) =>
        b.bookId === activeBookId &&
        b.chapterIndex === currentChapterIndex &&
        b.pageIndex === safePageIndex
    );
    if (existing) {
      setPageBookmarks((prev) => prev.filter((b) => b.id !== existing.id));
      onNotify?.(`Removed bookmark from Page ${safePageIndex + 1}.`, 'info');
      return;
    }

    // Grab a concise opening snippet from the current page for the Bookmarks list
    let snippet = activeChapter.title;
    const blocks = currentSnapshot?.blocks ?? [];
    for (const blk of blocks) {
      if ((blk.type === 'paragraph' || blk.type === 'heading' || blk.type === 'blockquote') && blk.text.trim()) {
        snippet = blk.text.trim().slice(0, 110);
        break;
      }
    }

    const record: PageBookmarkRecord = {
      id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      bookId: activeBookId,
      bookTitle: book.title,
      chapterIndex: currentChapterIndex,
      pageIndex: safePageIndex,
      chapterTitle: activeChapter.title,
      snippet,
      createdAt: Date.now(),
    };
    setPageBookmarks((prev) => [record, ...prev]);
    onNotify?.(
      bookmarkRibbonHidden
        ? `Bookmarked Page ${safePageIndex + 1} (ribbon hidden).`
        : `Bookmarked Page ${safePageIndex + 1}.`,
      'success'
    );
  }, [
    activeBookId,
    activeChapter,
    book,
    bookmarkRibbonHidden,
    currentChapterIndex,
    currentSnapshot?.blocks,
    onNotify,
    pageBookmarks,
    safePageIndex,
  ]);

  const addOrUpdateHighlight = useCallback(
    (phraseRaw: string, chapterIdx: number, pageIdx: number) => {
      const phrase = phraseRaw.trim();
      if (!phrase || phrase.length < 2 || !book || !activeBookId) return;

      setBookHighlights((prev) => {
        const existingIdx = prev.findIndex(
          (h) => h.bookId === activeBookId && h.chapterIndex === chapterIdx && h.text === phrase
        );
        if (existingIdx >= 0) {
          const existing = prev[existingIdx];
          if (highlighterTool === 'erase' || existing.color === highlighterColor) {
            return prev.filter((_, i) => i !== existingIdx);
          }
          return prev.map((h, i) =>
            i === existingIdx ? { ...h, color: highlighterColor } : h
          );
        }
        if (highlighterTool === 'erase') return prev;
        const next: BookHighlightRecord = {
          id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          bookId: activeBookId,
          bookTitle: book.title,
          chapterIndex: chapterIdx,
          pageIndex: pageIdx,
          text: phrase,
          color: highlighterColor,
          createdAt: Date.now(),
        };
        return [next, ...prev];
      });
    },
    [activeBookId, book, highlighterColor, highlighterTool]
  );

  const highlightCurrentSelection = useCallback(() => {
    const sel = typeof window !== 'undefined' ? window.getSelection() : null;
    const selectedText = sel ? sel.toString().trim() : '';
    if (!selectedText || selectedText.length < 2) {
      onNotify?.(
        'Tap any sentence directly on the page, or select words first, to highlight.',
        'info'
      );
      return;
    }
    addOrUpdateHighlight(selectedText, currentChapterIndex, safePageIndex);
    try {
      sel?.removeAllRanges();
    } catch {}
    onNotify?.(
      `Highlighted in ${HIGHLIGHTER_COLORS[highlighterColor].label}.`,
      'success'
    );
  }, [
    addOrUpdateHighlight,
    currentChapterIndex,
    highlighterColor,
    onNotify,
    safePageIndex,
  ]);

  const currentBookHighlights = useMemo(() => {
    const list = activeBookId
      ? bookHighlights.filter((h) => h.bookId === activeBookId)
      : bookHighlights;
    const sorted = [...list].sort(
      (a, b) => a.chapterIndex - b.chapterIndex || a.pageIndex - b.pageIndex || a.createdAt - b.createdAt
    );
    const q = highlightFilterQuery.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter(
      (h) =>
        h.text.toLowerCase().includes(q) ||
        h.bookTitle.toLowerCase().includes(q) ||
        `page ${h.pageIndex + 1}`.includes(q) ||
        `sec ${h.chapterIndex + 1}`.includes(q)
    );
  }, [activeBookId, bookHighlights, highlightFilterQuery]);

  const jumpToBookmarkOrHighlight = useCallback(
    async (bookId: string, chapterIdx: number, pageIdx: number, highlightId?: string) => {
      if (highlightId) {
        setActiveBookHighlightId(highlightId);
        setHighlightFinderVisible(true);
        setSearchHighlightVisible(false);
      }
      if (activeBookId === bookId && book) {
        cancelSlideAnimation();
        setCurrentChapterIndex(Math.min(chapterIdx, Math.max(0, book.chapters.length - 1)));
        setCurrentPageIndex(Math.max(0, pageIdx));
        setActiveSection('reading');
        setDrawerOpen(false);
        setShowReaderHud(false);
        setShowBookmarkSheet(false);
        return;
      }
      const match = unifiedShelfBooks.find((b) => b.id === bookId);
      if (match) {
        await handleOpenLibraryEntry(match);
        setCurrentChapterIndex(chapterIdx);
        setCurrentPageIndex(Math.max(0, pageIdx));
      }
    },
    [activeBookId, book, cancelSlideAnimation, unifiedShelfBooks]
  );

  const stepActiveBookHighlight = useCallback(
    (delta: number) => {
      if (currentBookHighlights.length === 0) return;
      const curIdx = currentBookHighlights.findIndex((h) => h.id === activeBookHighlightId);
      const baseIdx = curIdx >= 0 ? curIdx : delta >= 0 ? -1 : 0;
      const nextIdx =
        ((baseIdx + delta) % currentBookHighlights.length + currentBookHighlights.length) %
        currentBookHighlights.length;
      const target = currentBookHighlights[nextIdx];
      if (!target) return;
      void jumpToBookmarkOrHighlight(target.bookId, target.chapterIndex, target.pageIndex, target.id);
    },
    [currentBookHighlights, activeBookHighlightId, jumpToBookmarkOrHighlight]
  );

  // Render text with saved persistent highlights + optional one-tap sentence highlighting + deterministic Follow Along TTS
  const renderHighlightedProse = (
    rawText: string,
    chapterIdx: number,
    pageIdx: number,
    blockStartWord?: number
  ): React.ReactNode => {
    if (!rawText) return rawText;
    const chapterHighlights = activeBookId
      ? bookHighlights.filter((h) => h.bookId === activeBookId && h.chapterIndex === chapterIdx)
      : [];

    type Segment = { text: string; highlight?: BookHighlightRecord };
    let segments: Segment[] = [{ text: rawText }];

    if (chapterHighlights.length > 0) {
      // Longest highlights first to prevent partial overlap fragmentation
      const sorted = [...chapterHighlights].sort((a, b) => b.text.length - a.text.length);
      for (const hl of sorted) {
        const nextSegs: Segment[] = [];
        for (const seg of segments) {
          if (seg.highlight || !seg.text.includes(hl.text)) {
            nextSegs.push(seg);
            continue;
          }
          const parts = seg.text.split(hl.text);
          for (let i = 0; i < parts.length; i++) {
            if (parts[i]) nextSegs.push({ text: parts[i] });
            if (i < parts.length - 1) {
              nextSegs.push({ text: hl.text, highlight: hl });
            }
          }
        }
        segments = nextSegs;
      }
    }

    // Compute exact deterministic word offsets for each segment within this block
    const segWordStarts: Array<number | undefined> = [];
    if (typeof blockStartWord === 'number') {
      let wordCursor = blockStartWord;
      for (const seg of segments) {
        segWordStarts.push(wordCursor);
        wordCursor += tokenizeReadableWords(seg.text).length;
      }
    }

    return segments.map((seg, sIdx) => {
      if (seg.highlight) {
        const hl = seg.highlight;
        const swatch = HIGHLIGHTER_COLORS[hl.color] || HIGHLIGHTER_COLORS.yellow;
        const bg = activeTheme.isDark ? swatch.bgDark : swatch.bgLight;
        const isFocusedHl = highlightFinderVisible && activeBookHighlightId === hl.id;
        const hlIdxInBook = currentBookHighlights.findIndex((item) => item.id === hl.id);
        return (
          <mark
            key={`hl-${sIdx}-${hl.id}`}
            data-book-highlight-id={hl.id}
            onClick={(e) => {
              e.stopPropagation();
              if (highlighterMode) {
                addOrUpdateHighlight(hl.text, chapterIdx, pageIdx);
                return;
              }
              setActiveBookHighlightId(hl.id);
              setHighlightFinderVisible(true);
              setSearchHighlightVisible(false);
            }}
            style={{
              backgroundColor: bg,
              color: 'inherit',
              borderRadius: '3px',
              padding: '0 2px',
              WebkitBoxDecorationBreak: 'clone',
              boxDecorationBreak: 'clone',
              outline: isFocusedHl ? '2px solid #D97706' : undefined,
              boxShadow: isFocusedHl ? '0 0 14px rgba(245, 158, 11, 0.7)' : undefined,
            }}
            className="cursor-pointer relative"
            title={
              highlighterMode
                ? highlighterTool === 'erase'
                  ? 'Tap to erase highlight'
                  : 'Tap to change color or remove highlight'
                : 'Tap to open Highlighted Word Finder controls (Next / Done)'
            }
          >
            {seg.text}
            {isFocusedHl && !highlighterMode && (
              <span
                data-reader-hud="true"
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 ml-1.5 px-2 py-0.5 rounded-full bg-[#211B16] text-[#FAF5EC] text-[11px] font-sans font-bold shadow-lg border border-[#E6A678]/60 align-middle select-none z-30"
              >
                <span className="text-[10px] text-[#E6A678] tabular-nums">
                  Highlight {hlIdxInBook >= 0 ? hlIdxInBook + 1 : 1}/{Math.max(1, currentBookHighlights.length)}
                </span>
                {currentBookHighlights.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        stepActiveBookHighlight(-1);
                      }}
                      className="px-1.5 py-0.2 rounded bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                      title="Previous highlighted passage"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        stepActiveBookHighlight(1);
                      }}
                      className="px-2 py-0.2 rounded bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
                      title="Jump to next highlighted word/sentence"
                    >
                      Next →
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setHighlightFinderVisible(false);
                    setActiveBookHighlightId(null);
                  }}
                  className="px-2 py-0.2 rounded bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                  title="Stay right here and close finder"
                >
                  Done
                </button>
              </span>
            )}
          </mark>
        );
      }

      const activeNeedle = searchHighlightVisible ? inBookSearchQuery.trim() : '';
      const renderWithSearchMark = (textChunk: string, keyPrefix: string) => {
        if (activeNeedle.length < 2) {
          return <React.Fragment key={keyPrefix}>{textChunk}</React.Fragment>;
        }
        const lowerChunk = textChunk.toLowerCase();
        const lowerNeedle = activeNeedle.toLowerCase();
        if (!lowerChunk.includes(lowerNeedle)) {
          return <React.Fragment key={keyPrefix}>{textChunk}</React.Fragment>;
        }
        const parts: React.ReactNode[] = [];
        let cursor = 0;
        let idx = lowerChunk.indexOf(lowerNeedle, cursor);
        let matchCount = 0;
        while (idx !== -1) {
          if (idx > cursor) {
            parts.push(
              <React.Fragment key={`${keyPrefix}-t-${matchCount}`}>
                {textChunk.slice(cursor, idx)}
              </React.Fragment>
            );
          }
          const showInlineSearchStepper = matchCount === 0;
          parts.push(
            <mark
              key={`${keyPrefix}-s-${matchCount}`}
              data-temp-book-search="true"
              style={{
                backgroundColor: activeTheme.isDark
                  ? 'rgba(245, 158, 11, 0.48)'
                  : 'rgba(251, 191, 36, 0.65)',
                color: 'inherit',
                borderRadius: '3px',
                padding: '0 2px',
                outline: '1.5px solid rgba(217, 119, 6, 0.75)',
                boxShadow: '0 0 10px rgba(245, 158, 11, 0.45)',
              }}
            >
              {textChunk.slice(idx, idx + activeNeedle.length)}
              {showInlineSearchStepper && inBookSearchMatches.length > 0 && (
                <span
                  data-reader-hud="true"
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1 ml-1.5 px-2 py-0.5 rounded-full bg-[#211B16] text-[#FAF5EC] text-[11px] font-sans font-bold shadow-lg border border-amber-400/70 align-middle select-none z-30"
                >
                  <span className="text-[10px] text-amber-300 tabular-nums">
                    {activeSearchMatchIdx + 1}/{inBookSearchMatches.length}
                  </span>
                  {inBookSearchMatches.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          jumpToInBookMatch(activeSearchMatchIdx - 1, false);
                        }}
                        className="px-1.5 py-0.2 rounded bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                        title="Previous word match"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          jumpToInBookMatch(activeSearchMatchIdx + 1, false);
                        }}
                        className="px-2 py-0.2 rounded bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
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
                      handleLockInBookSearchSpot();
                    }}
                    className="px-2 py-0.2 rounded bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                    title="Done — leave me at this exact spot"
                  >
                    Done
                  </button>
                </span>
              )}
            </mark>
          );
          cursor = idx + activeNeedle.length;
          idx = lowerChunk.indexOf(lowerNeedle, cursor);
          matchCount++;
        }
        if (cursor < textChunk.length) {
          parts.push(
            <React.Fragment key={`${keyPrefix}-end`}>
              {textChunk.slice(cursor)}
            </React.Fragment>
          );
        }
        return <React.Fragment key={keyPrefix}>{parts}</React.Fragment>;
      };

      const renderWithFollowAlongMark = (
        textChunk: string,
        keyPrefix: string,
        segWordStart?: number
      ): React.ReactNode => {
        if (!bookTtsPositionState || bookTtsChapterIdx !== chapterIdx) {
          return <React.Fragment key={keyPrefix}>{textChunk}</React.Fragment>;
        }

        const normalizeToken = (s: string) =>
          s.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

        // Extract positioned word spans in this textChunk using the same tokenizer boundary rules
        const chunkTokens: Array<{ raw: string; norm: string; start: number; end: number }> = [];
        const re = /\S+/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(textChunk)) !== null) {
          const raw = m[0];
          const norm = normalizeToken(raw);
          chunkTokens.push({ raw, norm, start: m.index, end: m.index + raw.length });
        }
        if (chunkTokens.length === 0) {
          return <React.Fragment key={keyPrefix}>{textChunk}</React.Fragment>;
        }

        let bestIdx = -1;
        let sentStartIdx = 0;
        let sentEndIdx = 0;

        if (typeof segWordStart === 'number') {
          // Exact deterministic word-index lookup: prevents duplicate paragraph highlights when scrolling!
          const segWordEnd = segWordStart + chunkTokens.length - 1;
          const activeIdx = bookTtsPositionState.activeWordIndex;
          const sStart = bookTtsPositionState.sentenceStart;
          const sEnd = bookTtsPositionState.sentenceEnd;

          if (bookTtsPositionState.mode === 'sentence') {
            if (sEnd < segWordStart || sStart > segWordEnd) {
              return <React.Fragment key={keyPrefix}>{textChunk}</React.Fragment>;
            }
            sentStartIdx = Math.max(0, sStart - segWordStart);
            sentEndIdx = Math.min(chunkTokens.length - 1, sEnd - segWordStart);
            bestIdx =
              activeIdx >= segWordStart && activeIdx <= segWordEnd
                ? activeIdx - segWordStart
                : sentStartIdx;
          } else {
            if (activeIdx < segWordStart || activeIdx > segWordEnd) {
              return <React.Fragment key={keyPrefix}>{textChunk}</React.Fragment>;
            }
            bestIdx = activeIdx - segWordStart;
            sentStartIdx = Math.max(0, sStart - segWordStart);
            sentEndIdx = Math.min(chunkTokens.length - 1, sEnd - segWordStart);
          }
        } else {
          // Fallback context-phrase matcher when block word offset is unavailable
          const activeWordNorm = normalizeToken(bookTtsPositionState.activeWord);
          const ctxTokens = bookTtsPositionState.contextPhrase
            .split(/\s+/)
            .map(normalizeToken)
            .filter(Boolean);
          const activeCtxIdx =
            bookTtsPositionState.activeWordIndexInContext >= 0 &&
            bookTtsPositionState.activeWordIndexInContext < ctxTokens.length
              ? bookTtsPositionState.activeWordIndexInContext
              : activeWordNorm
                ? ctxTokens.indexOf(activeWordNorm)
                : -1;

          let bestScore = 0;
          for (let i = 0; i < chunkTokens.length; i++) {
            if (activeWordNorm && chunkTokens[i].norm !== activeWordNorm) continue;
            let score = 2;
            if (activeCtxIdx >= 0 && ctxTokens.length > 1) {
              for (let off = -2; off <= 2; off++) {
                if (off === 0) continue;
                const ci = activeCtxIdx + off;
                const ti = i + off;
                if (ci >= 0 && ci < ctxTokens.length && ti >= 0 && ti < chunkTokens.length) {
                  if (chunkTokens[ti].norm === ctxTokens[ci]) score += 3;
                }
              }
            }
            if (score > bestScore) {
              bestScore = score;
              bestIdx = i;
            }
          }
          const minRequired = ctxTokens.length >= 2 ? 5 : 2;
          if (bestIdx < 0 || bestScore < minRequired) {
            return <React.Fragment key={keyPrefix}>{textChunk}</React.Fragment>;
          }
          sentStartIdx = Math.max(0, bestIdx - 4);
          sentEndIdx = Math.min(chunkTokens.length - 1, bestIdx + 4);
        }

        const sentCharStart = chunkTokens[sentStartIdx].start;
        const sentCharEnd = chunkTokens[sentEndIdx].end;
        const wordCharStart = chunkTokens[bestIdx].start;
        const wordCharEnd = chunkTokens[bestIdx].end;

        // When Follow Along Highlight is OFF but Auto-Scroll is ON, render an invisible scroll anchor on the active word
        if (bookTtsPositionState.mode === 'off') {
          return (
            <React.Fragment key={keyPrefix}>
              {textChunk.slice(0, wordCharStart)}
              <span data-tts-scroll-anchor="true">
                {textChunk.slice(wordCharStart, wordCharEnd)}
              </span>
              {textChunk.slice(wordCharEnd)}
            </React.Fragment>
          );
        }

        if (bookTtsPositionState.mode === 'sentence') {
          return (
            <React.Fragment key={keyPrefix}>
              {textChunk.slice(0, sentCharStart)}
              <mark
                data-tts-follow-along="true"
                data-tts-scroll-anchor="true"
                style={{
                  backgroundColor: activeTheme.isDark
                    ? 'rgba(245, 158, 11, 0.36)'
                    : 'rgba(251, 191, 36, 0.42)',
                  color: 'inherit',
                  borderRadius: '4px',
                  padding: '1px 2px',
                  WebkitBoxDecorationBreak: 'clone',
                  boxDecorationBreak: 'clone',
                }}
              >
                {textChunk.slice(sentCharStart, sentCharEnd)}
              </mark>
              {textChunk.slice(sentCharEnd)}
            </React.Fragment>
          );
        }

        // Word mode: subtle sentence tint + bright active word highlight
        return (
          <React.Fragment key={keyPrefix}>
            {textChunk.slice(0, sentCharStart)}
            <span
              style={{
                backgroundColor: activeTheme.isDark
                  ? 'rgba(56, 189, 248, 0.16)'
                  : 'rgba(186, 230, 253, 0.42)',
                borderRadius: '3px',
                WebkitBoxDecorationBreak: 'clone',
                boxDecorationBreak: 'clone',
              }}
            >
              {textChunk.slice(sentCharStart, wordCharStart)}
              <mark
                data-tts-follow-along="true"
                data-tts-scroll-anchor="true"
                style={{
                  backgroundColor: activeTheme.isDark
                    ? 'rgba(251, 191, 36, 0.62)'
                    : 'rgba(251, 191, 36, 0.82)',
                  color: activeTheme.isDark ? '#1A140F' : '#111827',
                  fontWeight: 700,
                  borderRadius: '4px',
                  padding: '0 3px',
                  boxShadow: '0 0 0 1.5px rgba(217, 119, 6, 0.65)',
                }}
              >
                {textChunk.slice(wordCharStart, wordCharEnd)}
              </mark>
              {textChunk.slice(wordCharEnd, sentCharEnd)}
            </span>
            {textChunk.slice(sentCharEnd)}
          </React.Fragment>
        );
      };

      if (!highlighterMode) {
        if (activeNeedle.length >= 2 && seg.text.toLowerCase().includes(activeNeedle.toLowerCase())) {
          return renderWithSearchMark(seg.text, `txt-${sIdx}`);
        }
        return renderWithFollowAlongMark(seg.text, `txt-${sIdx}`, segWordStarts[sIdx]);
      }

      // When Highlighter Mode is active, every sentence is one-tap highlightable on mobile & desktop!
      const sentences = splitIntoTappableSentences(seg.text);
      return (
        <React.Fragment key={`txt-${sIdx}`}>
          {sentences.map((sentence, sentIdx) => (
            <span
              key={`sent-${sIdx}-${sentIdx}`}
              onClick={(e) => {
                // If user actually dragged a custom word selection, let Highlight Selection handle it
                const sel = typeof window !== 'undefined' ? window.getSelection()?.toString().trim() : '';
                if (sel && sel.length >= 2) return;
                e.stopPropagation();
                if (highlighterTool === 'highlight') {
                  addOrUpdateHighlight(sentence, chapterIdx, pageIdx);
                }
              }}
              className={
                highlighterTool === 'highlight'
                  ? 'cursor-pointer hover:bg-amber-300/25 rounded-[2px] transition-colors'
                  : ''
              }
            >
              {sentence}
            </span>
          ))}
        </React.Fragment>
      );
    });
  };

  // Render a single prose/media block with refined literary typesetting
  const renderBlock = (
    block: BookContentBlock,
    idx: number,
    compactForBook = false,
    chapterIdx = currentChapterIndex,
    pageIdx = safePageIndex,
    blockWordStart?: number
  ) => {
    if (block.type === 'heading') {
      const sizeScale =
        block.level === 1 ? 1.42 : block.level === 2 ? 1.24 : block.level === 3 ? 1.12 : 1.05;
      return (
        <h3
          key={idx}
          className="font-bold tracking-tight mt-3 mb-2 text-left"
          style={{
            fontFamily: activeFontStack,
            fontSize: `${Math.round(fontSize * sizeScale)}px`,
            lineHeight: 1.3,
          }}
        >
          {renderHighlightedProse(block.text, chapterIdx, pageIdx, blockWordStart)}
        </h3>
      );
    }

    if (block.type === 'paragraph') {
      return (
        <p
          key={idx}
          className="book-prose whitespace-pre-wrap"
          style={{
            fontFamily: activeFontStack,
            fontSize: `${fontSize}px`,
            lineHeight: lineSpacing,
            textIndent: compactForBook ? '1.35em' : '0',
          }}
        >
          {renderHighlightedProse(block.text, chapterIdx, pageIdx, blockWordStart)}
        </p>
      );
    }

    if (block.type === 'blockquote') {
      return (
        <blockquote
          key={idx}
          className="px-4 py-2 italic opacity-90 whitespace-pre-wrap my-2 rounded-lg"
          style={{
            fontFamily: activeFontStack,
            fontSize: `${Math.max(13, fontSize - 1)}px`,
            lineHeight: lineSpacing,
            backgroundColor: activeTheme.isDark
              ? 'rgba(255,255,255,0.04)'
              : 'rgba(38, 29, 23, 0.04)',
          }}
        >
          {renderHighlightedProse(block.text, chapterIdx, pageIdx, blockWordStart)}
        </blockquote>
      );
    }

    if (block.type === 'list') {
      const ListTag = block.ordered ? 'ol' : 'ul';
      let itemCursor = blockWordStart;
      return (
        <ListTag
          key={idx}
          className={`${block.ordered ? 'list-decimal' : 'list-disc'} pl-6 space-y-1 my-2`}
          style={{ fontFamily: activeFontStack, fontSize: `${fontSize}px`, lineHeight: lineSpacing }}
        >
          {block.items.map((item, i) => {
            const thisItemStart = itemCursor;
            if (typeof itemCursor === 'number') {
              itemCursor += tokenizeReadableWords(item).length;
            }
            return (
              <li key={i}>
                {renderHighlightedProse(item, chapterIdx, pageIdx, thisItemStart)}
              </li>
            );
          })}
        </ListTag>
      );
    }

    if (block.type === 'code') {
      return (
        <pre
          key={idx}
          className="p-3 rounded-lg border overflow-x-auto text-xs font-mono my-2"
          style={{
            borderColor: activeTheme.border,
            backgroundColor: activeTheme.isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)',
          }}
        >
          {block.text}
        </pre>
      );
    }

    if (block.type === 'hr') {
      return (
        <div key={idx} className="my-4 flex items-center justify-center opacity-40 text-sm">
          <span>· · ·</span>
        </div>
      );
    }

    if (block.type === 'table') {
      return (
        <div
          key={idx}
          className="overflow-x-auto my-3 rounded-lg border"
          style={{ borderColor: activeTheme.border }}
        >
          <table className="w-full text-left border-collapse text-sm font-serif">
            <tbody>
              {block.rows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="border-b last:border-b-0"
                  style={{ borderColor: activeTheme.border }}
                >
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-1.5 align-top">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (block.type === 'image') {
      const rawSrc = block.src || (block.assetKey ? resolvedAssets[block.assetKey] : '') || '';
      const safeSrc = isSafeImageSrc(rawSrc) ? rawSrc : '';

      return (
        <figure key={idx} className="my-3 flex flex-col items-center">
          {safeSrc ? (
            <div className="relative group max-w-full">
              <img
                src={safeSrc}
                alt={block.alt || `Illustration ${idx + 1}`}
                loading="lazy"
                draggable={false}
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxImage({ src: safeSrc, alt: block.caption || block.alt });
                }}
                className={`max-w-full w-auto h-auto object-contain rounded-lg shadow-sm cursor-zoom-in bg-white ${
                  compactForBook ? 'max-h-[44vh]' : 'max-h-[76vh]'
                }`}
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxImage({ src: safeSrc, alt: block.caption || block.alt });
                }}
                className="absolute bottom-2 right-2 px-2.5 py-1 rounded-md bg-black/70 text-white text-[11px] font-medium opacity-85 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity inline-flex items-center gap-1 cursor-pointer"
                title="View full-size picture"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                <span>Zoom</span>
              </button>
            </div>
          ) : (
            <div
              className="w-full max-w-md h-36 rounded-lg border border-dashed flex flex-col items-center justify-center gap-1.5 text-xs opacity-60"
              style={{ borderColor: activeTheme.border }}
            >
              <ImageIcon className="w-5 h-5" />
              <span>Loading illustration…</span>
            </div>
          )}
          {block.caption && (
            <figcaption className="mt-1.5 text-xs opacity-70 text-center font-sans max-w-xl">
              {block.caption}
            </figcaption>
          )}
        </figure>
      );
    }

    return null;
  };

  // Translucent physical bookmark ribbon hanging from the top of a bookmarked page
  const renderBookmarkRibbonOverlay = (chIdx: number, pgIdx: number) => {
    if (bookmarkRibbonHidden || !isPageBookmarked(chIdx, pgIdx)) return null;
    return (
      <div
        aria-label="Page bookmarked"
        title="Bookmarked page — translucent so letters underneath stay readable"
        className="pointer-events-none absolute top-0 right-5 sm:right-9 z-20"
        style={{ opacity: 0.44 }}
      >
        <svg
          width="30"
          height="54"
          viewBox="0 0 30 54"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="drop-shadow-xs"
        >
          <path
            d="M2 0H28V52L15 41L2 52V0Z"
            fill={activeTheme.isDark ? '#E06B58' : '#B9382C'}
          />
          <path
            d="M15 0V41"
            stroke="rgba(255,255,255,0.38)"
            strokeWidth="1"
          />
        </svg>
      </div>
    );
  };

  // Render a full paper page sheet (used for both underneath & sliding top layer!)
  const renderPaperPage = (snapshot: PageTargetSnapshot, isFullBleed: boolean) => {
    return (
      <div
        dir={bookDirection === 'rtl' ? 'rtl' : 'ltr'}
        style={{
          backgroundColor: activeTheme.bg,
          color: activeTheme.text,
          borderColor: isFullBleed ? 'transparent' : activeTheme.border,
          userSelect: highlighterMode ? 'text' : undefined,
          WebkitUserSelect: highlighterMode ? 'text' : undefined,
        }}
        className={`relative w-full h-full flex flex-col justify-between ${
          isFullBleed
            ? 'px-5 sm:px-10 md:px-14 pt-5 pb-3'
            : 'rounded-xl border shadow-md px-5 sm:px-9 pt-5 pb-4'
        }`}
      >
        {/* Realistic Translucent Top-of-Page Bookmark Ribbon (see-through so letters are never obscured) */}
        {renderBookmarkRibbonOverlay(snapshot.chapterIndex, snapshot.pageIndex)}

        {/* Focus Reading Ruler guide band when enabled */}
        {focusRulerEnabled && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 top-1/2 -translate-y-1/2 h-14 rounded-xl z-10 border"
            style={{
              backgroundColor: activeTheme.isDark
                ? 'rgba(251, 191, 36, 0.08)'
                : 'rgba(245, 158, 11, 0.09)',
              borderColor: activeTheme.isDark
                ? 'rgba(251, 191, 36, 0.25)'
                : 'rgba(217, 119, 6, 0.22)',
            }}
          />
        )}

        {/* Subtle top running header in full-bleed mode (quiet editorial style) */}
        <div
          dir="ltr"
          style={{ color: activeTheme.muted }}
          className="flex items-center justify-between gap-3 pb-2 text-[11px] tracking-wide shrink-0"
        >
          <span className="truncate font-medium opacity-75">
            {snapshot.chapterTitle || book?.title}
          </span>
          <span className="tabular-nums opacity-70 shrink-0">
            {snapshot.progressPct}%
          </span>
        </div>

        {/* Main Book Page Body */}
        <div className="flex-1 overflow-hidden flex flex-col justify-start space-y-2.5 max-w-[660px] w-full mx-auto">
          {snapshot.blocks.length > 0 ? (
            snapshot.blocks.map((block, idx) =>
              renderBlock(
                block,
                idx,
                true,
                snapshot.chapterIndex,
                snapshot.pageIndex,
                snapshot.chapterIndex === currentChapterIndex
                  ? chapterTtsLayout.pageBlockWordStarts.get(`${snapshot.pageIndex}-${idx}`)
                  : undefined
              )
            )
          ) : (
            <p className="text-sm opacity-55 italic font-serif my-auto text-center">
              End of section
            </p>
          )}
        </div>

        {/* Quiet Page Number Footer */}
        <div
          dir="ltr"
          style={{
            color: activeTheme.muted,
            borderColor: isFullBleed ? 'transparent' : activeTheme.border,
          }}
          className={`pt-2.5 shrink-0 flex items-center justify-between text-[11px] tabular-nums ${
            isFullBleed ? '' : 'mt-3 border-t'
          }`}
        >
          {!isFullBleed ? (
            <>
              <button
                type="button"
                disabled={bookDirection === 'rtl' ? !canGoNext : !canGoPrev}
                onClick={(e) => {
                  e.stopPropagation();
                  triggerPageTurn(bookDirection === 'rtl' ? 'next' : 'prev');
                }}
                className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border hover:bg-black/5 text-xs font-semibold disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                style={{ borderColor: activeTheme.border, color: activeTheme.text }}
              >
                <ChevronLeft className="w-4 h-4" />
                <span>{bookDirection === 'rtl' ? 'Next' : 'Prev'}</span>
              </button>

              <span className="opacity-75">
                Page {snapshot.pageIndex + 1} / {snapshot.pageCountInChapter} · Sec{' '}
                {snapshot.chapterIndex + 1}/{snapshot.totalChapters}
              </span>

              <button
                type="button"
                disabled={bookDirection === 'rtl' ? !canGoPrev : !canGoNext}
                onClick={(e) => {
                  e.stopPropagation();
                  triggerPageTurn(bookDirection === 'rtl' ? 'prev' : 'next');
                }}
                className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border hover:bg-black/5 text-xs font-semibold disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                style={{ borderColor: activeTheme.border, color: activeTheme.text }}
              >
                <span>{bookDirection === 'rtl' ? 'Prev' : 'Next'}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <span className="opacity-65">
                Page {snapshot.pageIndex + 1} of {snapshot.pageCountInChapter}
              </span>
              <span className="opacity-65">
                Section {snapshot.chapterIndex + 1}/{snapshot.totalChapters}
              </span>
            </>
          )}
        </div>
      </div>
    );
  };

  // Interactive Stacked-Sheet Book Stage (shared by both Normal Tab and Full-Screen App!)
  const renderPaginatedBookStage = (isFullBleed: boolean) => {
    if (!currentSnapshot) return null;

    const viewportW = Math.max(300, bookViewportRef.current?.clientWidth || stageDims.width);
    const isLtr = bookDirection === 'ltr';

    // Determine which sheet sits underneath (z-10) and which slides on top (z-20)
    const isSliding = Boolean(slideState);
    const underSnapshot =
      slideState && slideState.step === 'next' ? slideState.target : currentSnapshot;
    const topSnapshot =
      slideState && slideState.step === 'prev' ? slideState.target : currentSnapshot;

    // Progress [0..1] of how exposed the underneath page is (for subtle realistic cast shading)
    let revealFrac = 1;
    if (slideState) {
      const coveredFrac = Math.max(0, Math.min(1, 1 - Math.abs(slideState.topX) / viewportW));
      revealFrac = 1 - coveredFrac * 0.08;
    }

    // Shadow sits on the trailing edge of the top sheet
    const shadowOnRight = isLtr;

    return (
      <div
        ref={bookViewportRef}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerCancel}
        style={{
          touchAction: 'pan-y',
          height: isFullBleed ? '100%' : `${Math.max(480, stageDims.height - 24)}px`,
        }}
        className={`book-paper-stage w-full ${
          isFullBleed ? 'flex-1' : 'max-w-[720px] rounded-xl'
        }`}
      >
        {/* Bottom / Stationary Sheet (revealed underneath when sliding forward, or covered when sliding back) */}
        <div
          className="book-sheet-layer absolute inset-0 z-10"
          style={{
            filter: isSliding ? `brightness(${revealFrac.toFixed(3)})` : undefined,
            transition:
              slideState && slideState.transitionMs > 0
                ? `filter ${slideState.transitionMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
                : 'none',
          }}
        >
          {renderPaperPage(underSnapshot, isFullBleed)}
        </div>

        {/* Top Sliding Paper Sheet (tracks finger 1:1 and glides with natural feathered drop shadow) */}
        {slideState && (
          <div
            className="book-sheet-layer absolute inset-0 z-20"
            style={{
              transform: `translate3d(${slideState.topX}px, 0, 0)`,
              transition:
                slideState.transitionMs > 0
                  ? `transform ${slideState.transitionMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
                  : 'none',
            }}
          >
            {renderPaperPage(topSnapshot, isFullBleed)}

            {/* Subtle crisp paper edge line + realistic vertical cast shadow onto the page below */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0 w-9 ${
                shadowOnRight
                  ? '-right-9 book-edge-shadow-right'
                  : '-left-9 book-edge-shadow-left'
              }`}
            />
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0 w-px ${
                shadowOnRight ? 'right-0' : 'left-0'
              }`}
              style={{
                backgroundColor: activeTheme.isDark
                  ? 'rgba(255,255,255,0.12)'
                  : 'rgba(38, 25, 14, 0.14)',
              }}
            />
          </div>
        )}
      </div>
    );
  };

  // Up & Down continuous scroll reading view
  const renderScrollBookStage = (isFullBleed: boolean) => {
    if (!book || !activeChapter) return null;
    const progressPct = computeProgressPct(currentChapterIndex, 0, 1, book.chapters.length);
    return (
      <div
        ref={scrollModeRef}
        onClick={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest('[data-reader-hud="true"]')) return;
          if (searchHighlightVisible || highlightFinderVisible) {
            setSearchHighlightVisible(false);
            setHighlightFinderVisible(false);
            setActiveBookHighlightId(null);
            return;
          }
          if (!isFullBleed || highlighterMode) return;
          if (target?.closest('button, a, img, mark')) return;
          setShowReaderHud((prev) => !prev);
          setShowCenterTapHint(false);
        }}
        style={{
          backgroundColor: activeTheme.bg,
          color: activeTheme.text,
          userSelect: highlighterMode ? 'text' : undefined,
          WebkitUserSelect: highlighterMode ? 'text' : undefined,
        }}
        className={`relative w-full flex-1 overflow-y-auto ${
          isFullBleed ? 'px-5 sm:px-10 md:px-14 py-6' : 'rounded-xl border shadow-md max-w-[720px] p-5 sm:p-9'
        }`}
      >
        {renderBookmarkRibbonOverlay(currentChapterIndex, safePageIndex)}
        <div className="max-w-[660px] mx-auto space-y-4">
          <div
            style={{ color: activeTheme.muted, borderColor: activeTheme.border }}
            className="pb-3 border-b flex items-center justify-between text-xs"
          >
            <span className="font-semibold truncate">{activeChapter.title}</span>
            <span className="tabular-nums shrink-0">
              Section {currentChapterIndex + 1} / {book.chapters.length} · {progressPct}%
            </span>
          </div>

          <div className="space-y-3.5">
            {(activeChapter.blocks && activeChapter.blocks.length > 0
              ? activeChapter.blocks
              : []
            ).map((block, idx) =>
              renderBlock(
                block,
                idx,
                false,
                currentChapterIndex,
                safePageIndex,
                chapterTtsLayout.scrollBlockWordStarts[idx]
              )
            )}
            {(!activeChapter.blocks || activeChapter.blocks.length === 0) &&
              activeChapter.content && (
                <div
                  className="book-prose whitespace-pre-wrap"
                  style={{ fontSize: `${fontSize}px`, lineHeight: lineSpacing }}
                >
                  {renderHighlightedProse(activeChapter.content, currentChapterIndex, safePageIndex, 0)}
                </div>
              )}
          </div>

          <div
            style={{ borderColor: activeTheme.border }}
            className="pt-6 mt-6 border-t flex items-center justify-between gap-3"
          >
            <button
              type="button"
              disabled={currentChapterIndex === 0}
              onClick={(e) => {
                e.stopPropagation();
                triggerPageTurn('prev');
              }}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border text-xs font-semibold disabled:opacity-35 cursor-pointer"
              style={{ borderColor: activeTheme.border }}
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous Section</span>
            </button>

            <button
              type="button"
              disabled={currentChapterIndex >= book.chapters.length - 1}
              onClick={(e) => {
                e.stopPropagation();
                triggerPageTurn('next');
              }}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border text-xs font-semibold disabled:opacity-35 cursor-pointer"
              style={{ borderColor: activeTheme.border }}
            >
              <span>Next Section</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  // Editorial Book Store & Library Shelf (Center Column — shared in Normal Tab & Standalone Full-Screen App)
  const renderCenterBookShelf = (darkAccentShell: boolean) => {
    const sectionMeta: Record<
      'open' | 'saved' | 'all',
      { heading: string; emptyTitle: string; emptyDesc: string }
    > = {
      open: {
        heading: 'Open Books',
        emptyTitle: 'No open books yet',
        emptyDesc:
          'Any book you open stays right here so you can jump back in anytime until you choose to remove it.',
      },
      saved: {
        heading: 'Saved Books',
        emptyTitle: 'No saved books yet',
        emptyDesc:
          'Tap the bookmark icon on any book in your library or while reading to keep it in Saved Books.',
      },
      all: {
        heading: 'Folio Book Store & Library',
        emptyTitle: 'Your bookshelf is ready',
        emptyDesc:
          'Upload any EPUB, PDF, MOBI, AZW3, FB2, CBZ, DOCX, RTF, TXT, or comic file to read with animated page turns and Follow Along narration.',
      },
    };

    const currentKey =
      activeSection === 'open' || activeSection === 'saved' ? activeSection : 'all';
    const meta = sectionMeta[currentKey];

    const ebookCount = unifiedShelfBooks.filter(
      (b) =>
        b.isDedicatedBook ||
        /\.(epub|mobi|azw3|fb2|cbz|cbr|txt|md|rtf|docx|html)$/i.test(b.name)
    ).length;
    const pdfBookCount = unifiedShelfBooks.filter(
      (b) => /\.pdf$/i.test(b.name) || b.format.toUpperCase() === 'PDF'
    ).length;

    const estimateReadMins = (sizeLabel: string): number => {
      const m = sizeLabel.match(/([\d.]+)\s*(KB|MB|B)/i);
      if (!m) return 8;
      const val = parseFloat(m[1]);
      const unit = m[2].toUpperCase();
      const kb = unit === 'MB' ? val * 1024 : unit === 'B' ? val / 1024 : val;
      return Math.max(3, Math.min(240, Math.round(kb / 12) + 4));
    };

    return (
      <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Editorial Bookstore Showcase Hero Header */}
        <div
          className="rounded-3xl border p-4 sm:p-5 shadow-xs space-y-4"
          style={{
            background: darkAccentShell
              ? 'linear-gradient(135deg, #2A211B 0%, #3C2C22 60%, #4E3424 100%)'
              : 'linear-gradient(135deg, #261D17 0%, #3E2D22 60%, #593A27 100%)',
            borderColor: '#4A382B',
            color: '#FAF5EC',
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#E6A678]">
                <BookMarked className="w-3.5 h-3.5" />
                <span>Personal Reading Room · 71 Formats</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-serif font-bold tracking-tight mt-0.5 text-white">
                {meta.heading}
              </h2>
              <p className="text-xs mt-0.5 tabular-nums text-[#D8CBB9]">
                {filteredShelfBooks.length} {filteredShelfBooks.length === 1 ? 'volume' : 'volumes'} ·{' '}
                {ebookCount} eBooks · {pdfBookCount} PDFs · Background Narration Ready
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-xl bg-black/25 p-1 border border-white/10">
                <button
                  type="button"
                  onClick={() => setShelfViewMode('grid')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    shelfViewMode === 'grid'
                      ? 'bg-[#B5683A] text-white'
                      : 'text-[#D8CBB9] hover:text-white'
                  }`}
                  title="3D Book Cover Grid"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Shelf</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShelfViewMode('list')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    shelfViewMode === 'list'
                      ? 'bg-[#B5683A] text-white'
                      : 'text-[#D8CBB9] hover:text-white'
                  }`}
                  title="List View"
                >
                  <List className="w-3.5 h-3.5" />
                  <span>List</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 shrink-0 cursor-pointer shadow-sm transition-colors"
                style={{ backgroundColor: '#B5683A' }}
              >
                <Upload className="w-4 h-4" />
                <span>Add Book</span>
              </button>
            </div>
          </div>

          {/* Search + Category Filter Chips */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Titles' },
                  { id: 'ebooks', label: 'eBooks & Stories' },
                  { id: 'pdf', label: 'PDF Volumes' },
                  { id: 'in-progress', label: 'In Progress' },
                ] as const
              ).map((chip) => {
                const active = shelfFormatFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setShelfFormatFilter(chip.id)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer transition-all border ${
                      active
                        ? 'bg-[#FAF5EC] text-[#241C16] border-[#FAF5EC] shadow-xs'
                        : 'bg-white/10 text-[#E6D9C7] border-white/15 hover:bg-white/15'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            <div className="relative flex-1 sm:flex-none">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#C8B9A6]" />
              <input
                type="text"
                value={shelfSearch}
                onChange={(e) => setShelfSearch(e.target.value)}
                placeholder="Search title, format, shelf…"
                className="w-full sm:w-56 pl-9 pr-8 min-h-[38px] rounded-xl text-xs border bg-black/25 text-white placeholder-[#C8B9A6] border-white/15 focus:outline-none focus:border-[#E6A678]"
              />
              {shelfSearch && (
                <button
                  type="button"
                  onClick={() => setShelfSearch('')}
                  aria-label="Clear book search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#C8B9A6] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Background Narration Mini Audio Player (keeps running smoothly even after exiting book!) */}
        {bookTtsSpeaking && (
          <div
            className="p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-3 shadow-sm"
            style={{
              backgroundColor: '#211B16',
              borderColor: '#6D432B',
              color: '#FAF5EC',
            }}
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-xl bg-[#B5683A] flex items-center justify-center shrink-0">
                <Headphones className="w-5 h-5 text-white animate-pulse" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-[#E6A678] uppercase tracking-wider">
                  Playing in Background · {followAlongMode === 'off' ? 'Audio' : `${followAlongMode} Follow`}
                </div>
                <div className="text-xs font-serif font-bold truncate text-white">
                  {book?.title || 'Book Read Aloud'} —{' '}
                  {bookTtsWords[bookTtsWordIndex] ? `"${bookTtsWords.slice(Math.max(0, bookTtsWordIndex - 2), bookTtsWordIndex + 4).join(' ')}"` : activeChapter?.title}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleStopOnExitBookChange(!stopOnExitBook)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                  stopOnExitBook
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                }`}
                title="Toggle whether Text-to-Speech turns off automatically upon exiting a book"
              >
                <Power className="w-3.5 h-3.5" />
                <span>Turn Off Automatically Upon Exiting Book: {stopOnExitBook ? 'ON' : 'OFF'}</span>
              </button>

              {book && (
                <button
                  type="button"
                  onClick={() => setActiveSection('reading')}
                  className="px-3 py-1.5 rounded-xl bg-[#B5683A] hover:bg-[#9E572E] text-white text-xs font-semibold cursor-pointer"
                >
                  Open Book
                </button>
              )}

              <button
                type="button"
                onClick={stopBookReadAloud}
                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Stop</span>
              </button>
            </div>
          </div>
        )}

        {/* Continue Active Book Card if one is loaded and user is browsing shelf */}
        {book && activeBookId && (
          <div
            onClick={() => setActiveSection('reading')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') setActiveSection('reading');
            }}
            className="w-full text-left p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-4 transition-colors cursor-pointer"
            style={{
              backgroundColor: darkAccentShell ? '#EFE6D7' : '#F6EFE3',
              borderColor: '#D8C7B1',
            }}
          >
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div
                className="w-12 h-16 rounded-lg flex flex-col items-center justify-center shrink-0 text-white font-serif font-bold text-sm shadow-md relative overflow-hidden"
                style={{ backgroundColor: getCoverPalette(book.title).bg }}
              >
                <div
                  className="absolute inset-y-0 left-0 w-2"
                  style={{ backgroundColor: getCoverPalette(book.title).spine }}
                />
                <span className="pl-1">{getBookInitials(book.title)}</span>
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: '#8A4A2B' }}>
                  Currently Reading
                </div>
                <div className="text-sm font-serif font-bold truncate" style={{ color: '#241C16' }}>
                  {book.title}
                </div>
                <div className="text-xs tabular-nums" style={{ color: '#6E5F52' }}>
                  Section {currentChapterIndex + 1} · Page {safePageIndex + 1} ·{' '}
                  {currentSnapshot?.progressPct ?? 1}% complete
                </div>
              </div>
            </div>
            <span
              className="px-4 py-2 rounded-xl text-xs font-semibold text-white shrink-0 shadow-xs"
              style={{ backgroundColor: '#241C16' }}
            >
              Resume Book
            </span>
          </div>
        )}

        {/* Upgraded Book Store Grid OR Editorial List */}
        {filteredShelfBooks.length > 0 ? (
          shelfViewMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {filteredShelfBooks.map((item) => {
                const palette = getCoverPalette(item.title);
                const isCurrent = activeBookId === item.id;
                const readMins = estimateReadMins(item.size);
                return (
                  <div
                    key={item.id}
                    className="group rounded-2xl border bg-white p-3.5 flex flex-col justify-between gap-3 transition-all hover:shadow-md"
                    style={{
                      borderColor: isCurrent ? '#8A4A2B' : '#E4DBCE',
                      boxShadow: isCurrent ? '0 0 0 1px rgba(138, 74, 43, 0.35)' : undefined,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => void handleOpenLibraryEntry(item)}
                      className="text-left flex flex-col gap-3 cursor-pointer w-full"
                    >
                      {/* Realistic 3D Cloth/Leather Book Cover Display */}
                      <div className="relative flex justify-center pt-1 pb-2 bg-[#FAF6EF] rounded-xl border border-[#EFE7DC]">
                        {item.thumbnailUrl ? (
                          <div className="relative w-28 h-40 rounded-r-lg rounded-l-[3px] overflow-hidden shadow-lg border border-black/15">
                            <img
                              src={item.thumbnailUrl}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-black/35 via-black/10 to-transparent" />
                          </div>
                        ) : (
                          <div
                            className="relative w-28 h-40 rounded-r-lg rounded-l-[4px] shadow-lg overflow-hidden flex flex-col justify-between p-3 text-left transition-transform group-hover:-translate-y-0.5"
                            style={{ backgroundColor: palette.bg, color: palette.accent }}
                          >
                            {/* Sculpted Spine Groove */}
                            <div
                              className="absolute inset-y-0 left-0 w-3 border-r border-white/15"
                              style={{ backgroundColor: palette.spine }}
                            />
                            {/* Top Spine Foil Band */}
                            <div className="pl-2.5 flex items-center justify-between gap-1">
                              <span className="text-[9px] font-mono uppercase tracking-widest opacity-85 px-1.5 py-0.5 rounded bg-black/25">
                                {item.format.slice(0, 5)}
                              </span>
                            </div>
                            {/* Embossed Book Title on Cloth Cover */}
                            <div className="pl-2.5 my-auto">
                              <div className="font-serif font-bold text-xs leading-snug line-clamp-3 text-white drop-shadow-xs">
                                {item.title}
                              </div>
                            </div>
                            {/* Bottom Decorative Rule */}
                            <div className="pl-2.5 pt-1 border-t border-white/20 flex items-center justify-between text-[9px] font-mono opacity-80">
                              <span>{getBookInitials(item.title)}</span>
                              <span>~{readMins}m</span>
                            </div>
                          </div>
                        )}

                        {isCurrent && (
                          <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-[#8A4A2B] text-white text-[10px] font-bold shadow-xs">
                            Reading
                          </span>
                        )}
                      </div>

                      <div className="space-y-1 min-w-0">
                        <h3
                          className="font-serif font-bold text-sm leading-snug line-clamp-2"
                          style={{ color: '#241C16' }}
                        >
                          {item.title}
                        </h3>
                        <div
                          className="text-[11px] flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums"
                          style={{ color: '#6E5F52' }}
                        >
                          <span className="font-semibold text-[#8A4A2B]">{item.format}</span>
                          <span>·</span>
                          <span>{item.size}</span>
                          <span>·</span>
                          <span>~{readMins} min read</span>
                        </div>
                        {item.progressPct > 0 && (
                          <div className="pt-1 space-y-1">
                            <div className="flex items-center justify-between text-[10px] font-semibold text-[#6E5F52] tabular-nums">
                              <span>Progress</span>
                              <span>{item.progressPct}%</span>
                            </div>
                            <div className="w-full h-1.5 rounded-full overflow-hidden bg-[#ECE4D8]">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${item.progressPct}%`,
                                  backgroundColor: '#8A4A2B',
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F0E8DC]">
                      <button
                        type="button"
                        onClick={() => void handleOpenLibraryEntry(item)}
                        className="flex-1 min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer transition-colors text-center"
                        style={{ backgroundColor: isCurrent ? '#8A4A2B' : '#241C16' }}
                      >
                        {item.progressPct > 0 ? 'Continue Reading' : 'Open Book'}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleSaveBook(item.id, item.title)}
                        aria-label={item.isSaved ? 'Remove from Saved Books' : 'Save Book'}
                        title={item.isSaved ? 'Saved in Saved Books' : 'Save to Saved Books'}
                        className="min-w-[38px] min-h-[36px] rounded-xl flex items-center justify-center transition-colors cursor-pointer bg-[#FAF6EF] hover:bg-[#EFE6D7] border border-[#E4DBCE]"
                        style={{ color: item.isSaved ? '#8A4A2B' : '#8A7B6D' }}
                      >
                        {item.isSaved ? (
                          <BookmarkCheck className="w-4 h-4" />
                        ) : (
                          <Bookmark className="w-4 h-4" />
                        )}
                      </button>
                      {activeSection === 'open' && (
                        <button
                          type="button"
                          onClick={() => removeFromOpenBooks(item.id, item.title)}
                          aria-label={`Remove ${item.title} from Open Books`}
                          title="Remove from Open Books"
                          className="min-w-[38px] min-h-[36px] rounded-xl flex items-center justify-center text-[#8A7B6D] hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer border border-[#E4DBCE]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              className="rounded-2xl border overflow-hidden divide-y"
              style={{
                backgroundColor: '#FFFFFF',
                borderColor: '#E4DBCE',
              }}
            >
              {filteredShelfBooks.map((item) => {
                const palette = getCoverPalette(item.title);
                const isCurrent = activeBookId === item.id;
                const readMins = estimateReadMins(item.size);
                return (
                  <div
                    key={item.id}
                    className="p-3.5 sm:p-4 flex items-center gap-3.5 sm:gap-4 transition-colors hover:bg-[#FAF6EF]"
                    style={{ borderColor: '#EFE7DC' }}
                  >
                    {/* Clickable Book Cover + Metadata */}
                    <button
                      type="button"
                      onClick={() => void handleOpenLibraryEntry(item)}
                      className="flex items-center gap-3.5 flex-1 min-w-0 text-left cursor-pointer"
                    >
                      {/* Editorial Cloth-Bound Cover */}
                      {item.thumbnailUrl ? (
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-12 h-16 rounded-lg object-cover shrink-0 border shadow-xs"
                          style={{ borderColor: '#E4DBCE' }}
                        />
                      ) : (
                        <div
                          className="w-12 h-16 rounded-lg shrink-0 shadow-xs relative overflow-hidden flex flex-col items-center justify-center px-1 text-center"
                          style={{ backgroundColor: palette.bg, color: palette.accent }}
                        >
                          <div
                            className="absolute inset-y-0 left-0 w-1.5"
                            style={{ backgroundColor: palette.spine }}
                          />
                          <span className="font-serif font-bold text-sm leading-none pl-1">
                            {getBookInitials(item.title)}
                          </span>
                          <span className="text-[9px] font-mono tracking-wider opacity-85 mt-1 pl-1">
                            {item.format.slice(0, 4)}
                          </span>
                        </div>
                      )}

                      {/* Clean Unboxed Title & Metadata */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="font-serif font-bold text-[15px] leading-snug truncate"
                            style={{ color: '#241C16' }}
                          >
                            {item.title}
                          </span>
                          {isCurrent && (
                            <span
                              className="text-[11px] font-semibold shrink-0"
                              style={{ color: '#8A4A2B' }}
                            >
                              Reading
                            </span>
                          )}
                        </div>

                        <div
                          className="text-xs flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums"
                          style={{ color: '#6E5F52' }}
                        >
                          <span>{item.format}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.size}</span>
                          <span aria-hidden="true">·</span>
                          <span>~{readMins} min</span>
                          {item.progressPct > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{item.progressPct}% read</span>
                            </>
                          )}
                          {item.subfolder && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[140px]">{item.subfolder}</span>
                            </>
                          )}
                        </div>

                        {/* Slim Reading Progress Bar */}
                        {item.progressPct > 0 && (
                          <div
                            className="w-full max-w-[200px] h-1 rounded-full overflow-hidden mt-1"
                            style={{ backgroundColor: '#ECE4D8' }}
                          >
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${item.progressPct}%`,
                                backgroundColor: '#8A4A2B',
                              }}
                            />
                          </div>
                        )}
                      </div>
                    </button>

                    {/* Book Row Actions: Save Bookmark & (in Open Books) Remove */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleSaveBook(item.id, item.title)}
                        aria-label={item.isSaved ? 'Remove from Saved Books' : 'Save Book'}
                        title={item.isSaved ? 'Saved in Saved Books' : 'Save to Saved Books'}
                        className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition-colors cursor-pointer hover:bg-[#EFE6D7]"
                        style={{ color: item.isSaved ? '#8A4A2B' : '#8A7B6D' }}
                      >
                        {item.isSaved ? (
                          <BookmarkCheck className="w-5 h-5" />
                        ) : (
                          <Bookmark className="w-5 h-5" />
                        )}
                      </button>

                      {activeSection === 'open' && (
                        <button
                          type="button"
                          onClick={() => removeFromOpenBooks(item.id, item.title)}
                          aria-label={`Remove ${item.title} from Open Books`}
                          title="Remove from Open Books"
                          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#8A7B6D] hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <div
            className="rounded-2xl border p-8 text-center space-y-3"
            style={{ backgroundColor: '#FFFFFF', borderColor: '#E4DBCE' }}
          >
            <BookOpen className="w-10 h-10 mx-auto" style={{ color: '#8A4A2B' }} />
            <h3 className="text-base font-serif font-bold" style={{ color: '#241C16' }}>
              {meta.emptyTitle}
            </h3>
            <p className="text-xs max-w-md mx-auto leading-relaxed" style={{ color: '#6E5F52' }}>
              {meta.emptyDesc}
            </p>
            <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[44px] px-5 py-2.5 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer"
                style={{ backgroundColor: '#8A4A2B' }}
              >
                <Upload className="w-4 h-4" />
                <span>Upload Book from Device</span>
              </button>
              {currentKey !== 'all' && unifiedShelfBooks.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveSection('all')}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-semibold border cursor-pointer"
                  style={{ borderColor: '#D8C7B1', color: '#241C16' }}
                >
                  Browse All Library Books
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  // Reading Preferences & 71 Formats Pane (for Settings selection in Left Menu)
  const renderReadingSettingsPane = () => (
    <div className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-5 space-y-6">
      <div>
        <h2 className="text-xl sm:text-2xl font-serif font-bold" style={{ color: '#241C16' }}>
          Reading Preferences
        </h2>
        <p className="text-xs mt-0.5" style={{ color: '#6E5F52' }}>
          Customize page paper tone, typeface, automatic page turns, background audio, and reading direction.
        </p>
      </div>

      {/* Paper Tone */}
      <div
        className="rounded-2xl border p-4 sm:p-5 space-y-4"
        style={{ backgroundColor: '#FFFFFF', borderColor: '#E4DBCE' }}
      >
        <div className="space-y-2">
          <div className="text-xs font-bold" style={{ color: '#241C16' }}>
            Paper Color
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {(Object.keys(PAPER_THEMES) as ReaderPaperTheme[]).map((key) => {
              const t = PAPER_THEMES[key];
              const selected = paperTheme === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPaperTheme(key)}
                  className="min-h-[52px] rounded-xl border p-2.5 flex items-center justify-between gap-2 cursor-pointer transition-all"
                  style={{
                    backgroundColor: t.bg,
                    color: t.text,
                    borderColor: selected ? '#8A4A2B' : t.border,
                    boxShadow: selected ? '0 0 0 2px #8A4A2B' : undefined,
                  }}
                >
                  <span className="font-serif font-semibold text-sm">{t.label}</span>
                  {selected && <Check className="w-4 h-4 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Font Size */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFE7DC]">
          <div>
            <div className="text-xs font-bold" style={{ color: '#241C16' }}>
              Text Size
            </div>
            <div className="text-[11px]" style={{ color: '#6E5F52' }}>
              Comfortable typography sizing for long sessions
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.max(13, s - 1))}
              className="min-w-[44px] min-h-[44px] rounded-xl border font-bold text-sm cursor-pointer"
              style={{ borderColor: '#DFD5C7', color: '#241C16' }}
            >
              A-
            </button>
            <span
              className="w-14 text-center text-sm font-semibold tabular-nums"
              style={{ color: '#241C16' }}
            >
              {fontSize}px
            </span>
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.min(32, s + 1))}
              className="min-w-[44px] min-h-[44px] rounded-xl border font-bold text-sm cursor-pointer"
              style={{ borderColor: '#DFD5C7', color: '#241C16' }}
            >
              A+
            </button>
          </div>
        </div>

        {/* Font Family + Focus Reading Ruler */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFE7DC]">
          <div>
            <div className="text-xs font-bold" style={{ color: '#241C16' }}>
              Book Typeface &amp; Focus Ruler
            </div>
            <div className="text-[11px]" style={{ color: '#6E5F52' }}>
              Switch between Editorial Serif, Clean Sans, or Dyslexia-Friendly Mono
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F3ECE1]">
              {(
                [
                  { id: 'serif', label: 'Serif' },
                  { id: 'sans', label: 'Sans' },
                  { id: 'mono', label: 'Mono' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFontFamily(f.id)}
                  className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    fontFamily === f.id ? 'bg-white text-[#241C16] shadow-xs' : 'text-[#6E5F52]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setFocusRulerEnabled((v) => !v)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border"
              style={{
                backgroundColor: focusRulerEnabled ? '#8A4A2B' : '#F3ECE1',
                color: focusRulerEnabled ? '#FFFFFF' : '#241C16',
                borderColor: focusRulerEnabled ? '#8A4A2B' : '#DFD5C7',
              }}
            >
              Focus Ruler: {focusRulerEnabled ? 'On' : 'Off'}
            </button>
          </div>
        </div>

        {/* Auto Page Turn + Background TTS on Exit */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFE7DC]">
          <div>
            <div className="text-xs font-bold" style={{ color: '#241C16' }}>
              Follow Along Auto Page Turn
            </div>
            <div className="text-[11px]" style={{ color: '#6E5F52' }}>
              Automatically turns pages and advances chapters while Text-to-Speech reads aloud
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleBookAutoPageTurnChange(!autoPageTurnEnabled)}
            className="min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border"
            style={{
              backgroundColor: autoPageTurnEnabled ? '#059669' : '#F3ECE1',
              color: autoPageTurnEnabled ? '#FFFFFF' : '#241C16',
              borderColor: autoPageTurnEnabled ? '#059669' : '#DFD5C7',
            }}
          >
            Auto Page Turn: {autoPageTurnEnabled ? 'On' : 'Off'}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFE7DC]">
          <div>
            <div className="text-xs font-bold" style={{ color: '#241C16' }}>
              Turn Off Automatically Upon Exiting Book
            </div>
            <div className="text-[11px]" style={{ color: '#6E5F52' }}>
              When OFF, Text-to-Speech continues reading even after exiting a book or minimizing the app
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleStopOnExitBookChange(!stopOnExitBook)}
            className="min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border"
            style={{
              backgroundColor: stopOnExitBook ? '#8A4A2B' : '#F3ECE1',
              color: stopOnExitBook ? '#FFFFFF' : '#241C16',
              borderColor: stopOnExitBook ? '#8A4A2B' : '#DFD5C7',
            }}
          >
            Turn Off Automatically Upon Exiting Book: {stopOnExitBook ? 'On' : 'Off'}
          </button>
        </div>

        {/* Text-to-Speech Language, Voice, Speed & Follow Along Controls */}
        <div className="pt-3 border-t border-[#EFE7DC] space-y-3">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4" style={{ color: '#8A4A2B' }} />
            <div className="text-xs font-bold" style={{ color: '#241C16' }}>
              Text-to-Speech Language, Speed &amp; Voice
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold" style={{ color: '#241C16' }}>
                Read Aloud Language
              </div>
              <div className="text-[11px]" style={{ color: '#6E5F52' }}>
                Select narration language for Book Reader &amp; Audio
              </div>
            </div>
            <div
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border bg-[#FAF6EF]"
              style={{ borderColor: '#DFD5C7' }}
            >
              <Globe className="w-3.5 h-3.5 text-[#8A4A2B] shrink-0" />
              <select
                value={effectiveTtsLangCode}
                onChange={(e) => handleBookTtsLanguageSelect(e.target.value)}
                aria-label="Book Settings Text-to-Speech Language"
                className="bg-transparent text-xs font-semibold text-[#241C16] focus:outline-none cursor-pointer"
              >
                {effectiveSupportedLanguages.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.flag} {lang.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold" style={{ color: '#241C16' }}>
                Narration Speed &amp; Phone Voice
              </div>
              <div className="text-[11px]" style={{ color: '#6E5F52' }}>
                Adjust speech rate or pick an installed system voice
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F3ECE1]" role="group" aria-label="Book Settings Speech Speed">
                {TTS_SPEED_OPTIONS.map((rate) => {
                  const active = effectiveSpeechRate === rate;
                  return (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => handleBookSpeechRateSelect(rate)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        active ? 'bg-white text-[#241C16] shadow-xs' : 'text-[#6E5F52]'
                      }`}
                    >
                      {rate === 1 ? '1x' : `${rate}x`}
                    </button>
                  );
                })}
              </div>
              {(() => {
                const matched = getVoicesForLanguage(effectiveVoices, effectiveTtsLangCode);
                const langOpt =
                  effectiveSupportedLanguages.find((l) => l.code === effectiveTtsLangCode) ||
                  effectiveSupportedLanguages[0];
                const best = findBestVoiceForLanguage(
                  effectiveVoices,
                  effectiveTtsLangCode,
                  langOpt?.ttsLang || effectiveTtsLangCode,
                  effectiveVoiceURI || undefined
                );
                return (
                  <div
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border bg-[#FAF6EF]"
                    style={{ borderColor: '#DFD5C7' }}
                  >
                    <select
                      value={effectiveVoiceURI || best?.voiceURI || ''}
                      onChange={(e) => handleBookVoiceSelect(e.target.value)}
                      aria-label="Book Settings Phone Voice"
                      className="bg-transparent text-xs font-medium text-[#241C16] focus:outline-none cursor-pointer max-w-[175px]"
                    >
                      {matched.length === 0 ? (
                        <option value="">Default ({langOpt?.ttsLang || effectiveTtsLangCode})</option>
                      ) : (
                        matched.map((v) => (
                          <option key={v.voiceURI} value={v.voiceURI}>
                            {v.name} ({v.lang})
                          </option>
                        ))
                      )}
                    </select>
                    {onRefreshVoices && (
                      <button
                        type="button"
                        onClick={onRefreshVoices}
                        className="text-xs font-semibold text-[#8A4A2B] hover:underline cursor-pointer"
                        title="Refresh device voices"
                      >
                        Sync
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>

        {/* Highlighting Features (Follow Along Highlight + Auto-Scroll + Manual Highlighter Pen & Swatches) */}
        <div className="pt-3 border-t border-[#EFE7DC] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Highlighter className="w-4 h-4" style={{ color: '#8A4A2B' }} />
              <div className="text-xs font-bold" style={{ color: '#241C16' }}>
                Book Highlighting &amp; Follow Along Features
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection('highlights')}
              className="text-xs font-semibold text-[#8A4A2B] hover:underline cursor-pointer"
            >
              View Saved Highlights ({bookHighlights.length}) →
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold" style={{ color: '#241C16' }}>
                Follow Along Highlight Mode
              </div>
              <div className="text-[11px]" style={{ color: '#6E5F52' }}>
                Highlight each spoken word or sentence live during Read Aloud
              </div>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F3ECE1]" role="group" aria-label="Book Settings Follow Along Mode">
              {(['off', 'word', 'sentence'] as const).map((mode) => {
                const active = followAlongMode === mode;
                const label = mode === 'off' ? 'Off' : mode === 'word' ? 'Word' : 'Sentence';
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => handleBookFollowAlongChange(mode)}
                    className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                      active ? 'bg-amber-400 text-[#241C16] shadow-xs' : 'text-[#6E5F52]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold" style={{ color: '#241C16' }}>
                Follow Along Auto-Scroll
              </div>
              <div className="text-[11px]" style={{ color: '#6E5F52' }}>
                Automatically keep spoken words centered as audio progresses
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleBookAutoScrollChange(!autoScrollEnabled)}
              className="min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border"
              style={{
                backgroundColor: autoScrollEnabled ? '#059669' : '#F3ECE1',
                color: autoScrollEnabled ? '#FFFFFF' : '#241C16',
                borderColor: autoScrollEnabled ? '#059669' : '#DFD5C7',
              }}
            >
              Auto-Scroll: {autoScrollEnabled ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold" style={{ color: '#241C16' }}>
                Book Highlighter Pen &amp; Ink Color
              </div>
              <div className="text-[11px]" style={{ color: '#6E5F52' }}>
                Enable tap-to-highlight sentences and pick your preferred ink color or eraser
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = !highlighterMode;
                  setHighlighterMode(next);
                  if (next) setHighlighterTool('highlight');
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border inline-flex items-center gap-1.5"
                style={{
                  backgroundColor: highlighterMode ? '#211B16' : '#F3ECE1',
                  color: highlighterMode ? '#FAF5EC' : '#241C16',
                  borderColor: highlighterMode ? '#8A4A2B' : '#DFD5C7',
                }}
              >
                <Highlighter className="w-3.5 h-3.5" style={{ color: HIGHLIGHTER_COLORS[highlighterColor].swatch }} />
                <span>{highlighterMode ? 'Highlighter: On' : 'Highlighter: Off'}</span>
              </button>
              {(Object.keys(HIGHLIGHTER_COLORS) as HighlighterColorId[]).map((cId) => {
                const c = HIGHLIGHTER_COLORS[cId];
                const selected = highlighterTool === 'highlight' && highlighterColor === cId;
                return (
                  <button
                    key={cId}
                    type="button"
                    onClick={() => {
                      setHighlighterMode(true);
                      setHighlighterTool('highlight');
                      setHighlighterColor(cId);
                    }}
                    title={c.label}
                    aria-label={`Set highlighter color to ${c.label}`}
                    className="w-7 h-7 rounded-full border-2 cursor-pointer transition-transform"
                    style={{
                      backgroundColor: c.swatch,
                      borderColor: selected ? '#241C16' : '#D4C8BA',
                      transform: selected ? 'scale(1.12)' : undefined,
                    }}
                  />
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setHighlighterMode(true);
                  setHighlighterTool((t) => (t === 'erase' ? 'highlight' : 'erase'));
                }}
                className="min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-semibold cursor-pointer border inline-flex items-center gap-1"
                style={{
                  backgroundColor: highlighterTool === 'erase' && highlighterMode ? '#DC2626' : '#FAF6EF',
                  color: highlighterTool === 'erase' && highlighterMode ? '#FFFFFF' : '#241C16',
                  borderColor: highlighterTool === 'erase' && highlighterMode ? '#DC2626' : '#DFD5C7',
                }}
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Eraser</span>
              </button>
            </div>
          </div>
        </div>

        {/* Layout Mode & Direction */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFE7DC]">
          <div>
            <div className="text-xs font-bold" style={{ color: '#241C16' }}>
              Reading Mode
            </div>
            <div className="text-[11px]" style={{ color: '#6E5F52' }}>
              Natural horizontal page turns or continuous Up &amp; Down scroll
            </div>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F3ECE1]">
            <button
              type="button"
              onClick={() => {
                cancelSlideAnimation();
                setLayoutMode('book');
              }}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                layoutMode === 'book' ? 'bg-white text-[#241C16] shadow-xs' : 'text-[#6E5F52]'
              }`}
            >
              Book Pages
            </button>
            <button
              type="button"
              onClick={() => {
                cancelSlideAnimation();
                setLayoutMode('scroll');
              }}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                layoutMode === 'scroll' ? 'bg-white text-[#241C16] shadow-xs' : 'text-[#6E5F52]'
              }`}
            >
              Up &amp; Down
            </button>
          </div>
        </div>

        {/* Book Direction */}
        {layoutMode === 'book' && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFE7DC]">
            <div>
              <div className="text-xs font-bold" style={{ color: '#241C16' }}>
                Page Direction
              </div>
              <div className="text-[11px]" style={{ color: '#6E5F52' }}>
                Standard Left → Right or Right → Left manga / RTL books
              </div>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F3ECE1]">
              <button
                type="button"
                onClick={() => {
                  cancelSlideAnimation();
                  setBookDirection('ltr');
                }}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  bookDirection === 'ltr' ? 'bg-white text-[#241C16] shadow-xs' : 'text-[#6E5F52]'
                }`}
              >
                Left → Right
              </button>
              <button
                type="button"
                onClick={() => {
                  cancelSlideAnimation();
                  setBookDirection('rtl');
                }}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  bookDirection === 'rtl' ? 'bg-white text-[#241C16] shadow-xs' : 'text-[#6E5F52]'
                }`}
              >
                Right → Left
              </button>
            </div>
          </div>
        )}

        {/* Animated Page Turn Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFE7DC]">
          <div>
            <div className="text-xs font-bold" style={{ color: '#241C16' }}>
              Animated Page Turn
            </div>
            <div className="text-[11px]" style={{ color: '#6E5F52' }}>
              Smooth physical page slide with soft paper-edge shadow on swipe &amp; Next/Prev
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPageTurnAnimated((v) => !v)}
            className="min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border"
            style={{
              backgroundColor: pageTurnAnimated ? '#8A4A2B' : '#F3ECE1',
              color: pageTurnAnimated ? '#FFFFFF' : '#241C16',
              borderColor: pageTurnAnimated ? '#8A4A2B' : '#DFD5C7',
            }}
          >
            {pageTurnAnimated ? 'On' : 'Off'}
          </button>
        </div>
      </div>

      {/* Supported Formats Directory */}
      <div
        className="rounded-2xl border p-4 sm:p-5 space-y-3"
        style={{ backgroundColor: '#FFFFFF', borderColor: '#E4DBCE' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4" style={{ color: '#8A4A2B' }} />
            <span className="text-xs font-bold" style={{ color: '#241C16' }}>
              All {UNIVERSAL_READER_FORMATS.length} Supported Book Formats
            </span>
          </div>
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
              style={{ color: '#8A7B6D' }}
            />
            <input
              type="text"
              value={formatSearch}
              onChange={(e) => setFormatSearch(e.target.value)}
              placeholder="Filter (epub, pdf, cbz…)"
              className="pl-8 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none w-48"
              style={{ borderColor: '#DFD5C7', backgroundColor: '#FAF6EF', color: '#241C16' }}
            />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {Object.entries(groupedFormats).map(([category, items]) => (
            <div
              key={category}
              className="rounded-xl p-3 border space-y-2"
              style={{ backgroundColor: '#FAF6EF', borderColor: '#EAE1D4' }}
            >
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span style={{ color: '#5A3A28' }}>{category}</span>
                <span style={{ color: '#8A7B6D' }}>{items.length}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {items.map((fmt) => (
                  <button
                    key={fmt.ext}
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    title={`${fmt.label} — Tap to open file`}
                    className="px-2 py-0.5 rounded-md bg-white hover:bg-[#8A4A2B] hover:text-white border font-mono text-[11px] transition-colors cursor-pointer"
                    style={{ borderColor: '#E2D6C5', color: '#3B2F27' }}
                  >
                    {fmt.ext}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  // Dedicated Bookmarks Directory View (from Left Menu or Normal Tab)
  const renderBookmarksPane = () => (
    <div className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-serif font-bold" style={{ color: '#241C16' }}>
            Page Bookmarks
          </h2>
          <p className="text-xs mt-0.5 tabular-nums" style={{ color: '#6E5F52' }}>
            {pageBookmarks.length} saved {pageBookmarks.length === 1 ? 'bookmark' : 'bookmarks'} ·
            tap any bookmark to jump right to that page
          </p>
        </div>

        <button
          type="button"
          onClick={() => setBookmarkRibbonHidden((v) => !v)}
          className="min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          style={{
            backgroundColor: bookmarkRibbonHidden ? '#211B16' : '#FFFFFF',
            color: bookmarkRibbonHidden ? '#FAF5EC' : '#241C16',
            borderColor: '#D8C7B1',
          }}
        >
          {bookmarkRibbonHidden ? (
            <>
              <Eye className="w-4 h-4 text-[#E6A678]" />
              <span>Show Bookmark Ribbon</span>
            </>
          ) : (
            <>
              <EyeOff className="w-4 h-4 text-[#8A4A2B]" />
              <span>Make Bookmark Invisible</span>
            </>
          )}
        </button>
      </div>

      {pageBookmarks.length > 0 ? (
        <div
          className="rounded-2xl border overflow-hidden divide-y"
          style={{ backgroundColor: '#FFFFFF', borderColor: '#E4DBCE' }}
        >
          {pageBookmarks.map((bm) => (
            <div
              key={bm.id}
              className="p-4 flex items-start justify-between gap-3 hover:bg-[#FAF6EF] transition-colors"
              style={{ borderColor: '#EFE7DC' }}
            >
              <button
                type="button"
                onClick={() =>
                  void jumpToBookmarkOrHighlight(bm.bookId, bm.chapterIndex, bm.pageIndex)
                }
                className="flex-1 min-w-0 text-left space-y-1 cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <BookmarkCheck className="w-4 h-4 shrink-0" style={{ color: '#B9382C' }} />
                  <span className="font-serif font-bold text-sm truncate" style={{ color: '#241C16' }}>
                    {bm.bookTitle}
                  </span>
                </div>
                <div className="text-xs tabular-nums" style={{ color: '#6E5F52' }}>
                  Section {bm.chapterIndex + 1} · Page {bm.pageIndex + 1} · {bm.chapterTitle}
                </div>
                {bm.snippet && (
                  <p className="text-xs font-serif italic line-clamp-2" style={{ color: '#4B3E34' }}>
                    &ldquo;{bm.snippet}&rdquo;
                  </p>
                )}
              </button>
              <button
                type="button"
                onClick={() => setPageBookmarks((prev) => prev.filter((item) => item.id !== bm.id))}
                aria-label="Delete bookmark"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#8A7B6D] hover:text-red-700 hover:bg-red-50 cursor-pointer shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div
          className="rounded-2xl border p-8 text-center space-y-2.5"
          style={{ backgroundColor: '#FFFFFF', borderColor: '#E4DBCE' }}
        >
          <Bookmark className="w-9 h-9 mx-auto" style={{ color: '#8A4A2B' }} />
          <h3 className="text-base font-serif font-bold" style={{ color: '#241C16' }}>
            No page bookmarks yet
          </h3>
          <p className="text-xs max-w-md mx-auto" style={{ color: '#6E5F52' }}>
            Open a book, tap Appearance, and tap Bookmark next to A+ to drop a translucent
            bookmark ribbon at the top of any page.
          </p>
        </div>
      )}
    </div>
  );

  // Dedicated Highlights Directory View & Highlighted Word Finder (from Left Menu or Normal Tab)
  const renderHighlightsPane = () => (
    <div className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-serif font-bold" style={{ color: '#241C16' }}>
            Highlighted Word &amp; Sentence Finder
          </h2>
          <p className="text-xs mt-0.5 tabular-nums" style={{ color: '#6E5F52' }}>
            {currentBookHighlights.length} of {bookHighlights.length}{' '}
            {bookHighlights.length === 1 ? 'highlighted passage' : 'highlighted passages'} · tap any
            highlight or hit Next → to transport straight to that exact word
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {currentBookHighlights.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const target = currentBookHighlights[0];
                if (target) {
                  void jumpToBookmarkOrHighlight(
                    target.bookId,
                    target.chapterIndex,
                    target.pageIndex,
                    target.id
                  );
                }
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer bg-blue-600 hover:bg-blue-700"
            >
              <span>Transport to Highlight #1 (Next →)</span>
            </button>
          )}
          {book && (
            <button
              type="button"
              onClick={() => {
                setActiveSection('reading');
                setHighlighterMode(true);
                setShowReaderHud(true);
                setShowSettingsSheet(true);
                setShowHighlighterSheet(true);
                setShowBookmarkSheet(false);
                setShowChapterSheet(false);
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
              style={{ backgroundColor: '#8A4A2B' }}
            >
              <Highlighter className="w-4 h-4" />
              <span>Open Highlighter in Book</span>
            </button>
          )}
        </div>
      </div>

      {bookHighlights.length > 0 && (
        <div className="relative">
          <Search
            className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2"
            style={{ color: '#8A7B6D' }}
          />
          <input
            type="text"
            value={highlightFilterQuery}
            onChange={(e) => setHighlightFilterQuery(e.target.value)}
            placeholder="Find a specific highlighted word or sentence..."
            className="w-full pl-10 pr-9 py-2.5 rounded-xl border text-xs focus:outline-none"
            style={{
              backgroundColor: '#FFFFFF',
              borderColor: '#DFD5C7',
              color: '#241C16',
            }}
          />
          {highlightFilterQuery && (
            <button
              type="button"
              onClick={() => setHighlightFilterQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8A7B6D] hover:text-[#241C16] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {currentBookHighlights.length > 0 ? (
        <div
          className="rounded-2xl border overflow-hidden divide-y"
          style={{ backgroundColor: '#FFFFFF', borderColor: '#E4DBCE' }}
        >
          {currentBookHighlights.map((hl, idx) => {
            const c = HIGHLIGHTER_COLORS[hl.color] || HIGHLIGHTER_COLORS.yellow;
            return (
              <div
                key={hl.id}
                className="p-4 flex items-start justify-between gap-3 hover:bg-[#FAF6EF] transition-colors"
                style={{ borderColor: '#EFE7DC' }}
              >
                <button
                  type="button"
                  onClick={() =>
                    void jumpToBookmarkOrHighlight(
                      hl.bookId,
                      hl.chapterIndex,
                      hl.pageIndex,
                      hl.id
                    )
                  }
                  className="flex-1 min-w-0 text-left space-y-1.5 cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-xs" style={{ color: '#6E5F52' }}>
                    <span className="px-1.5 py-0.5 rounded bg-[#F3ECE1] text-[#8A4A2B] font-bold text-[10px]">
                      #{idx + 1}
                    </span>
                    <span
                      className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: c.swatch }}
                    />
                    <span className="font-semibold text-[#241C16] truncate">{hl.bookTitle}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums shrink-0">
                      Sec {hl.chapterIndex + 1}, Pg {hl.pageIndex + 1}
                    </span>
                    <span className="ml-auto text-[11px] font-semibold text-blue-700 shrink-0">
                      Jump to Exact Word →
                    </span>
                  </div>
                  <p className="text-sm font-serif leading-relaxed" style={{ color: '#241C16' }}>
                    <mark
                      style={{
                        backgroundColor: c.bgLight,
                        color: 'inherit',
                        borderRadius: '3px',
                        padding: '1px 3px',
                      }}
                    >
                      {hl.text}
                    </mark>
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setBookHighlights((prev) => prev.filter((item) => item.id !== hl.id))
                  }
                  aria-label="Remove highlight"
                  className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#8A7B6D] hover:text-red-700 hover:bg-red-50 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <div
          className="rounded-2xl border p-8 text-center space-y-2.5"
          style={{ backgroundColor: '#FFFFFF', borderColor: '#E4DBCE' }}
        >
          <Highlighter className="w-9 h-9 mx-auto" style={{ color: '#8A4A2B' }} />
          <h3 className="text-base font-serif font-bold" style={{ color: '#241C16' }}>
            {bookHighlights.length > 0 ? 'No matching highlights found' : 'No highlights yet'}
          </h3>
          <p className="text-xs max-w-md mx-auto" style={{ color: '#6E5F52' }}>
            Open a book, tap the center to open the bottom menu, and tap Highlight to mark passages
            in Fluorescent Yellow, Glacier Blue, Mint, Rose, or Peach.
          </p>
        </div>
      )}
    </div>
  );

  // Left-Side Navigation Menu Content for Full-Screen Standalone Book App ("Folio")
  const renderStandaloneLeftMenu = (isDrawer: boolean) => {
    const navItems: {
      id: BookAppSection;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      count?: number;
      subtitle?: string;
      hidden?: boolean;
    }[] = [
      {
        id: 'reading',
        label: 'Continue Reading',
        icon: BookOpen,
        subtitle: book ? book.title : undefined,
        hidden: !book,
      },
      {
        id: 'open',
        label: 'Open Books',
        icon: Clock,
        count: openBooksCount,
      },
      {
        id: 'saved',
        label: 'Saved Books',
        icon: Bookmark,
        count: savedBooksCount,
      },
      {
        id: 'bookmarks',
        label: 'Page Bookmarks',
        icon: BookmarkCheck,
        count: pageBookmarks.length,
      },
      {
        id: 'highlights',
        label: 'Highlights',
        icon: Highlighter,
        count: bookHighlights.length,
      },
      {
        id: 'all',
        label: 'All Library Books',
        icon: Library,
        count: unifiedShelfBooks.length,
      },
      {
        id: 'settings',
        label: 'Reading Settings',
        icon: SlidersHorizontal,
      },
    ];

    return (
      <aside
        className={`flex flex-col h-full select-none ${
          isDrawer ? 'w-[285px] max-w-[84vw] shadow-2xl' : 'w-[264px] shrink-0 border-r'
        }`}
        style={{
          backgroundColor: '#211B16',
          color: '#F4EDE2',
          borderColor: '#362D25',
        }}
      >
        {/* Distinct Standalone Book App Brand Header */}
        <div
          className="px-5 py-5 flex items-center justify-between border-b"
          style={{ borderColor: '#332A23' }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: '#B5683A', color: '#FFFFFF' }}
            >
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-serif font-bold text-lg leading-tight tracking-tight text-[#FAF5EC]">
                Folio
              </div>
              <div className="text-[11px] text-[#A89A8B]">Book Reader</div>
            </div>
          </div>

          {isDrawer && (
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation menu"
              className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#B8AA9B] hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Upload / Open New Book Primary CTA inside Standalone Book App */}
        <div className="px-4 pt-4 pb-2">
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              fileInputRef.current?.click();
            }}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl font-semibold text-sm text-white flex items-center justify-center gap-2 cursor-pointer transition-colors"
            style={{ backgroundColor: '#B5683A' }}
          >
            <Upload className="w-4 h-4" />
            <span>Open New Book</span>
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
          {navItems
            .filter((item) => !item.hidden)
            .map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveSection(item.id);
                    setDrawerOpen(false);
                    setShowReaderHud(false);
                  }}
                  className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                  style={{
                    backgroundColor: isActive ? 'rgba(181, 104, 58, 0.22)' : 'transparent',
                    color: isActive ? '#FBE9D7' : '#D4C8BA',
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon
                      className="w-4 h-4 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{item.label}</div>
                      {item.subtitle && (
                        <div className="text-[11px] text-[#A89A8B] truncate">{item.subtitle}</div>
                      )}
                    </div>
                  </div>
                  {typeof item.count === 'number' && (
                    <span className="text-xs tabular-nums text-[#A89A8B] shrink-0">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}

          {/* Quick Reading Tools inside Left Menu when a book is active */}
          {book && (
            <div className="pt-3 mt-2 border-t border-[#332A23] space-y-1.5">
              <div className="px-3.5 text-[11px] font-medium text-[#A89A8B]">
                Current Page Tools
              </div>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setActiveSection('reading');
                  setShowReaderHud(true);
                  setShowSearchSheet(true);
                  setShowSettingsSheet(false);
                  setShowHighlighterSheet(false);
                  setShowBookmarkSheet(false);
                  setShowChapterSheet(false);
                }}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl flex items-center gap-3 text-left text-sm text-[#E4D9CC] hover:bg-white/10 cursor-pointer"
              >
                <Search className="w-4 h-4 shrink-0 text-[#E6A678]" />
                <span>Search Inside Book</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setActiveSection('reading');
                  setHighlighterMode(true);
                  setShowReaderHud(true);
                  setShowSettingsSheet(true);
                  setShowHighlighterSheet(true);
                  setShowBookmarkSheet(false);
                  setShowChapterSheet(false);
                  setShowSearchSheet(false);
                }}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl flex items-center gap-3 text-left text-sm text-[#E4D9CC] hover:bg-white/10 cursor-pointer"
              >
                <Highlighter className="w-4 h-4 shrink-0" style={{ color: HIGHLIGHTER_COLORS[highlighterColor].swatch }} />
                <span>Open Highlighter</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  toggleCurrentPageBookmark();
                  setDrawerOpen(false);
                }}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl flex items-center gap-3 text-left text-sm text-[#E4D9CC] hover:bg-white/10 cursor-pointer"
              >
                {isCurrentPageBookmarked ? (
                  <BookmarkCheck className="w-4 h-4 shrink-0 text-[#E06B58]" />
                ) : (
                  <Bookmark className="w-4 h-4 shrink-0 text-[#E6A678]" />
                )}
                <span>
                  {isCurrentPageBookmarked ? 'Remove Page Bookmark' : 'Bookmark This Page'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setBookmarkRibbonHidden((v) => !v)}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl flex items-center gap-3 text-left text-xs text-[#C4B7A8] hover:bg-white/10 cursor-pointer"
              >
                {bookmarkRibbonHidden ? (
                  <Eye className="w-4 h-4 shrink-0 text-[#E6A678]" />
                ) : (
                  <EyeOff className="w-4 h-4 shrink-0 text-[#A89A8B]" />
                )}
                <span>
                  {bookmarkRibbonHidden ? 'Show Bookmark Ribbon' : 'Make Bookmark Invisible'}
                </span>
              </button>
            </div>
          )}
        </nav>

        {/* Bottom Docked Exit / Audio Policy / Return to Main PDF Viewer Controls */}
        <div
          className="p-3.5 border-t space-y-2 safe-bottom"
          style={{ borderColor: '#332A23' }}
        >
          <button
            type="button"
            onClick={() => handleStopOnExitBookChange(!stopOnExitBook)}
            className="w-full min-h-[42px] px-3 py-2 rounded-xl text-[11px] font-semibold flex items-center justify-between gap-2 text-[#E4D9CC] bg-white/5 hover:bg-white/10 transition-colors cursor-pointer"
          >
            <span className="truncate">Turn Off Automatically Upon Exiting Book</span>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                stopOnExitBook ? 'bg-[#B5683A] text-white' : 'bg-emerald-600 text-white'
              }`}
            >
              {stopOnExitBook ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              setIsFullScreen(false);
            }}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 text-[#E4D9CC] hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Minimize2 className="w-4 h-4 text-[#C88659]" />
            <span>Minimize to Book Tab</span>
          </button>

          {onReturnToPdfViewer && (
            <button
              type="button"
              onClick={() => handleExitBook(true)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 bg-white/10 hover:bg-white/15 text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-[#E6A678]" />
              <span>
                {hasOpenPdfInViewer ? 'Return to PDF Viewer' : 'Return to Main PDF App'}
              </span>
            </button>
          )}
        </div>
      </aside>
    );
  };

  // Full-Screen Standalone Book Reader Mode (`fixed inset-0 z-[70]`)
  if (isFullScreen) {
    return (
      <div
        className="fixed inset-0 z-[70] flex flex-col overflow-hidden"
        style={{
          backgroundColor:
            activeSection === 'reading' && book ? activeTheme.bg : '#F6F1E9',
          color: activeSection === 'reading' && book ? activeTheme.text : '#241C16',
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          onChange={handleOpenBookFile}
          className="hidden"
        />

        {/* Standalone Reading Canvas (Edge-to-Edge Paper with Always-Reachable Exit Bar) */}
        {activeSection === 'reading' && book && activeChapter ? (
          <div className="relative flex-1 flex flex-col min-h-0 w-full">
            {/* Always-Visible Slim Top Bar so users can ALWAYS exit the book or full-screen in one tap without overlap on mobile */}
            <div
              data-reader-hud="true"
              className="shrink-0 px-2.5 sm:px-4 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 safe-top z-30"
              style={{
                backgroundColor: activeTheme.bg,
                borderColor: activeTheme.border,
                color: activeTheme.text,
              }}
            >
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleExitBook(false)}
                  className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
                  style={{
                    borderColor: activeTheme.border,
                    backgroundColor: activeTheme.isDark
                      ? 'rgba(255,255,255,0.08)'
                      : 'rgba(38, 28, 22, 0.06)',
                    color: activeTheme.text,
                  }}
                  title="Exit this book and return to the main Book screen"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                  <span>Exit Book</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  aria-label="Open Folio Menu"
                  title="Open left book menu (Open Books, Saved Books, Upload, PDF Viewer)"
                  className="min-w-[38px] min-h-[38px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
                  style={{
                    borderColor: activeTheme.border,
                    color: activeTheme.text,
                  }}
                >
                  <Menu className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">Menu</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowReaderHud((prev) => !prev);
                  setShowChapterSheet(false);
                  setShowSettingsSheet(false);
                }}
                className="min-w-0 px-2 py-1 text-center cursor-pointer hidden xl:block"
                title="Tap to show or hide reading controls"
              >
                <div className="text-xs font-serif font-semibold truncate max-w-[240px] opacity-80">
                  {book.title}
                </div>
              </button>

              <div className="flex items-center gap-1.5 flex-wrap justify-start sm:justify-end min-w-0">
                {activeChapter.content && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (bookTtsSpeaking) {
                          stopBookReadAloud();
                          return;
                        }
                        const visibleBlocks = currentChapterPages[safePageIndex]?.blocks;
                        const visibleSeed =
                          layoutMode === 'book' && visibleBlocks
                            ? visibleBlocks
                                .map((b: BookContentBlock) =>
                                  'text' in b && typeof b.text === 'string' ? b.text : ''
                                )
                                .join(' ')
                            : undefined;
                        startBookReadAloud(activeChapter.content, currentChapterIndex, visibleSeed);
                      }}
                      className="min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
                      style={{
                        borderColor: bookTtsSpeaking ? '#D97706' : activeTheme.border,
                        backgroundColor: bookTtsSpeaking ? '#B5683A' : 'transparent',
                        color: bookTtsSpeaking ? '#FFFFFF' : activeTheme.text,
                      }}
                      title={bookTtsSpeaking ? 'Stop Read Aloud' : 'Read Aloud with Follow Along'}
                    >
                      {bookTtsSpeaking ? (
                        <>
                          <Square className="w-3.5 h-3.5 fill-current shrink-0" />
                          <span>Stop</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Read Aloud</span>
                        </>
                      )}
                    </button>

                    <div
                      className="inline-flex items-center rounded-xl border px-2 py-1 gap-1 min-h-[38px] shrink-0"
                      style={{ borderColor: activeTheme.border }}
                      title="Select Text-to-Speech narration language"
                    >
                      <Globe className="w-3.5 h-3.5 text-[#8A4A2B] shrink-0" />
                      <select
                        value={effectiveTtsLangCode}
                        onChange={(e) => handleBookTtsLanguageSelect(e.target.value)}
                        aria-label="Top Bar Book TTS Language"
                        className="bg-transparent text-[11px] font-bold focus:outline-none cursor-pointer max-w-[105px]"
                        style={{ color: activeTheme.text }}
                      >
                        {effectiveSupportedLanguages.map((lang) => (
                          <option key={lang.code} value={lang.code} className="text-slate-900 bg-white">
                            {lang.flag} {lang.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div
                      className="inline-flex items-center rounded-xl border p-0.5 pl-2 gap-0.5 min-h-[38px] shrink-0"
                      style={{ borderColor: activeTheme.border }}
                      role="group"
                      aria-label="Follow Along Highlight Switch"
                      title="Follow Along Highlight: Off, Word, or Sentence (turning Off also turns off Auto-Scroll)"
                    >
                      <Highlighter className="w-3.5 h-3.5 text-amber-500 shrink-0 mr-0.5" />
                      <span className="hidden lg:inline text-[11px] font-semibold mr-1 opacity-80 whitespace-nowrap">
                        Highlight
                      </span>
                      {(['off', 'word', 'sentence'] as const).map((mode) => {
                        const active = followAlongMode === mode;
                        const label =
                          mode === 'off' ? 'Off' : mode === 'word' ? 'Word' : 'Sentence';
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() =>
                              handleBookFollowAlongChange(active && mode !== 'off' ? 'off' : mode)
                            }
                            aria-pressed={active}
                            className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                              active
                                ? mode === 'off'
                                  ? 'bg-slate-600 text-white'
                                  : 'bg-amber-400 text-slate-950'
                                : 'opacity-75 hover:opacity-100'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>

                    <div
                      className="inline-flex items-center rounded-xl border p-0.5 pl-2 gap-0.5 min-h-[38px] shrink-0"
                      style={{ borderColor: activeTheme.border }}
                      role="group"
                      aria-label="Auto Page Turn Switch"
                      title="Auto Page Turn: turn pages and advance chapters automatically as Read Aloud speaks"
                    >
                      <BookOpen
                        className={`w-3.5 h-3.5 shrink-0 mr-0.5 ${
                          autoPageTurnEnabled ? 'text-emerald-500' : 'opacity-55'
                        }`}
                      />
                      <span className="hidden lg:inline text-[11px] font-semibold mr-1 opacity-80 whitespace-nowrap">
                        Auto Page Turn
                      </span>
                      {([true, false] as const).map((val) => {
                        const active = autoPageTurnEnabled === val;
                        return (
                          <button
                            key={val ? 'pt-on' : 'pt-off'}
                            type="button"
                            onClick={() => handleBookAutoPageTurnChange(val)}
                            aria-pressed={active}
                            className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                              active
                                ? val
                                  ? 'bg-emerald-500 text-slate-950'
                                  : 'bg-slate-600 text-white'
                                : 'opacity-75 hover:opacity-100'
                            }`}
                          >
                            {val ? 'On' : 'Off'}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleStopOnExitBookChange(!stopOnExitBook)}
                      aria-pressed={stopOnExitBook}
                      className="min-h-[38px] px-2.5 py-1.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
                      style={{
                        borderColor: stopOnExitBook ? '#B5683A' : activeTheme.border,
                        backgroundColor: stopOnExitBook ? '#B5683A' : 'transparent',
                        color: stopOnExitBook ? '#FFFFFF' : activeTheme.text,
                      }}
                      title="Toggle whether Text-to-Speech turns off automatically upon exiting this book"
                    >
                      <Power className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden md:inline">
                        Turn Off Automatically Upon Exiting Book: {stopOnExitBook ? 'On' : 'Off'}
                      </span>
                      <span className="md:hidden">
                        Stop on Exit: {stopOnExitBook ? 'On' : 'Off'}
                      </span>
                    </button>

                    <div
                      className="inline-flex items-center rounded-xl border p-0.5 pl-2 gap-0.5 min-h-[38px] shrink-0"
                      style={{ borderColor: activeTheme.border }}
                      role="group"
                      aria-label="Auto-Synchronisation Scrolling Switch"
                      title="Auto-Scroll: automatically scroll down or turn pages as Read Aloud speaks"
                    >
                      <ArrowDownCircle
                        className={`w-3.5 h-3.5 shrink-0 mr-0.5 ${
                          autoScrollEnabled ? 'text-emerald-500' : 'opacity-55'
                        }`}
                      />
                      <span className="hidden lg:inline text-[11px] font-semibold mr-1 opacity-80 whitespace-nowrap">
                        Auto-Scroll
                      </span>
                      {([true, false] as const).map((val) => {
                        const active = autoScrollEnabled === val;
                        return (
                          <button
                            key={val ? 'on' : 'off'}
                            type="button"
                            onClick={() => handleBookAutoScrollChange(val)}
                            aria-pressed={active}
                            className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                              active
                                ? val
                                  ? 'bg-emerald-500 text-slate-950'
                                  : 'bg-slate-600 text-white'
                                : 'opacity-75 hover:opacity-100'
                            }`}
                          >
                            {val ? 'On' : 'Off'}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowReaderHud((prev) => !prev);
                    setShowChapterSheet(false);
                    setShowSettingsSheet(false);
                  }}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
                  style={{
                    borderColor: activeTheme.border,
                    color: activeTheme.text,
                  }}
                  title="Show or hide page scrubber, chapters, and paper settings"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Controls</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    cancelSlideAnimation();
                    setShowReaderHud(false);
                    setIsFullScreen(false);
                  }}
                  className="min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
                  style={{
                    backgroundColor: activeTheme.isDark ? '#B5683A' : '#211B16',
                    color: '#FAF5EC',
                  }}
                  title="Exit full-screen mode and return to the main app"
                >
                  <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Exit Full Screen</span>
                  <span className="sm:hidden">Minimize</span>
                </button>
              </div>
            </div>

            <div ref={stageContainerRef} className="flex-1 flex flex-col min-h-0 w-full">
              {layoutMode === 'book'
                ? renderPaginatedBookStage(true)
                : renderScrollBookStage(true)}
            </div>

            {/* Quiet auto-fading bottom prompt: "Tap the center to bring up the menu" */}
            {showCenterTapHint && !showReaderHud && (
              <div className="pointer-events-none fixed bottom-7 inset-x-4 flex justify-center z-30">
                <div className="px-4 py-2 rounded-xl bg-[#1F1915]/85 text-[#F6EFE6] text-xs font-medium shadow-lg">
                  Tap the center to bring up page &amp; font controls
                </div>
              </div>
            )}

            {/* Revealed Top Reader HUD (when user taps the center of the page or Controls) */}
            {showReaderHud && (
              <div
                data-reader-hud="true"
                className="fixed top-0 inset-x-0 z-40 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 shadow-lg safe-top"
                style={{ backgroundColor: '#211B16F5', color: '#F6EFE6' }}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    aria-label="Open Folio Menu"
                    className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center hover:bg-white/10 cursor-pointer shrink-0"
                  >
                    <Menu className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExitBook(false)}
                    title="Exit book and return to main Book screen"
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Exit Book</span>
                  </button>
                  <div className="min-w-0 hidden sm:block pl-1">
                    <div className="text-sm font-serif font-bold truncate">{book.title}</div>
                    <div className="text-[11px] text-[#B8AA9B] truncate">
                      {activeChapter.title}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const opening = !showSearchSheet;
                      setShowChapterSheet(false);
                      setShowSettingsSheet(false);
                      setShowHighlighterSheet(false);
                      setShowBookmarkSheet(false);
                      setShowSearchSheet(opening);
                    }}
                    title="Search inside this book"
                    aria-label="Search inside this book"
                    className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center cursor-pointer ${
                      showSearchSheet || inBookSearchQuery.trim()
                        ? 'bg-[#B5683A] text-white'
                        : 'hover:bg-white/10 text-[#E4D9CC]'
                    }`}
                  >
                    <Search className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={toggleCurrentPageBookmark}
                    title={
                      isCurrentPageBookmarked
                        ? 'Remove bookmark from this page'
                        : 'Bookmark this page'
                    }
                    className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center hover:bg-white/10 cursor-pointer"
                    style={{ color: isCurrentPageBookmarked ? '#E06B58' : '#E4D9CC' }}
                  >
                    {isCurrentPageBookmarked ? (
                      <BookmarkCheck className="w-5 h-5" />
                    ) : (
                      <Bookmark className="w-5 h-5" />
                    )}
                  </button>

                  {onReturnToPdfViewer && (
                    <button
                      type="button"
                      onClick={() => {
                        cancelSlideAnimation();
                        setIsFullScreen(false);
                        onReturnToPdfViewer();
                      }}
                      title="Return to PDF Viewer"
                      className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#B5683A] hover:bg-[#9E572E] text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>PDF Viewer</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      cancelSlideAnimation();
                      setShowReaderHud(false);
                      setIsFullScreen(false);
                    }}
                    title="Exit Full Screen"
                    className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Minimize2 className="w-4 h-4" />
                    <span className="hidden sm:inline">Minimize</span>
                  </button>
                </div>
              </div>
            )}

            {/* Compact Floating Highlighter Bar when Highlighter Mode is active & full HUD is hidden */}
            {highlighterMode && !showReaderHud && (
              <div
                data-reader-hud="true"
                className="fixed bottom-3 inset-x-3 z-40 flex justify-center safe-bottom"
              >
                <div
                  className="px-3 py-2 rounded-2xl shadow-2xl border flex flex-wrap items-center justify-center gap-2"
                  style={{
                    backgroundColor: '#211B16F5',
                    borderColor: '#3A3027',
                    color: '#F6EFE6',
                  }}
                >
                  {(Object.keys(HIGHLIGHTER_COLORS) as HighlighterColorId[]).map((cId) => {
                    const c = HIGHLIGHTER_COLORS[cId];
                    const selected = highlighterTool === 'highlight' && highlighterColor === cId;
                    return (
                      <button
                        key={cId}
                        type="button"
                        onClick={() => {
                          setHighlighterTool('highlight');
                          setHighlighterColor(cId);
                        }}
                        title={c.label}
                        aria-label={`Highlight in ${c.label}`}
                        className="w-7 h-7 rounded-full border-2 cursor-pointer transition-transform shrink-0"
                        style={{
                          backgroundColor: c.swatch,
                          borderColor: selected ? '#FFFFFF' : 'rgba(255,255,255,0.2)',
                          transform: selected ? 'scale(1.16)' : undefined,
                        }}
                      />
                    );
                  })}

                  <button
                    type="button"
                    onClick={() =>
                      setHighlighterTool((t) => (t === 'erase' ? 'highlight' : 'erase'))
                    }
                    title="Erase highlights by tapping them"
                    className={`min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                      highlighterTool === 'erase'
                        ? 'bg-red-500/80 text-white'
                        : 'bg-white/10 hover:bg-white/20 text-[#E4D9CC]'
                    }`}
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    <span>Erase</span>
                  </button>

                  <button
                    type="button"
                    onClick={highlightCurrentSelection}
                    className="min-h-[34px] px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
                    title="Highlight selected words"
                  >
                    Mark Selected
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setHighlighterMode(false);
                      setShowHighlighterSheet(false);
                    }}
                    className="min-h-[34px] px-3 py-1 rounded-xl bg-[#B5683A] hover:bg-[#9E572E] text-white text-xs font-semibold cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}

            {/* Revealed Bottom Reader HUD (scrubber + Next/Prev + quick display controls) */}
            {showReaderHud && (
              <div
                data-reader-hud="true"
                className="fixed bottom-0 inset-x-0 z-40 px-4 sm:px-6 py-3.5 space-y-3 shadow-2xl safe-bottom"
                style={{ backgroundColor: '#211B16F5', color: '#F6EFE6' }}
              >
                {/* Page Scrubber & Natural Turn Controls */}
                <div className="max-w-2xl mx-auto flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={bookDirection === 'rtl' ? !canGoNext : !canGoPrev}
                    onClick={() => triggerPageTurn(bookDirection === 'rtl' ? 'next' : 'prev')}
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                    aria-label="Previous Page"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>

                  <div className="flex-1 flex flex-col gap-1">
                    {layoutMode === 'book' && currentChapterPages.length > 1 ? (
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, currentChapterPages.length - 1)}
                        value={safePageIndex}
                        onChange={(e) => {
                          cancelSlideAnimation();
                          setCurrentPageIndex(Number(e.target.value));
                        }}
                        className="w-full accent-[#C87941] cursor-pointer"
                        aria-label="Page position"
                      />
                    ) : (
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, book.chapters.length - 1)}
                        value={currentChapterIndex}
                        onChange={(e) => {
                          cancelSlideAnimation();
                          setCurrentChapterIndex(Number(e.target.value));
                          setCurrentPageIndex(0);
                        }}
                        className="w-full accent-[#C87941] cursor-pointer"
                        aria-label="Section position"
                      />
                    )}
                    <div className="flex items-center justify-between text-[11px] text-[#C4B7A8] tabular-nums">
                      <span>
                        Page {safePageIndex + 1} / {Math.max(1, currentChapterPages.length)} · Sec{' '}
                        {currentChapterIndex + 1}/{book.chapters.length}
                      </span>
                      <span>{currentSnapshot?.progressPct ?? 1}%</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={bookDirection === 'rtl' ? !canGoPrev : !canGoNext}
                    onClick={() => triggerPageTurn(bookDirection === 'rtl' ? 'prev' : 'next')}
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                    aria-label="Next Page"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>

                {/* Quick Bottom Action Strip (Chapters, Appearance, Read Aloud + Paper Swatches — kept spacious & uncramped) */}
                <div className="max-w-2xl mx-auto flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
                  <div className="flex items-center gap-1.5">
                    {book.chapters.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowSettingsSheet(false);
                          setShowHighlighterSheet(false);
                          setShowBookmarkSheet(false);
                          setShowChapterSheet((v) => !v);
                        }}
                        className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                          showChapterSheet
                            ? 'bg-[#B5683A] text-white'
                            : 'bg-white/10 hover:bg-white/20'
                        }`}
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Chapters</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const opening = !showSettingsSheet;
                        setShowChapterSheet(false);
                        setShowSettingsSheet(opening);
                        if (!opening) {
                          setShowHighlighterSheet(false);
                          setShowBookmarkSheet(false);
                        }
                      }}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        showSettingsSheet || showHighlighterSheet || showBookmarkSheet
                          ? 'bg-[#B5683A] text-white'
                          : 'bg-white/10 hover:bg-white/20'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Appearance</span>
                    </button>

                    {activeChapter.content && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const visibleBlocks = currentChapterPages[safePageIndex]?.blocks;
                            const visibleSeed =
                              layoutMode === 'book' && visibleBlocks
                                ? visibleBlocks
                                    .map((b: BookContentBlock) =>
                                      'text' in b && typeof b.text === 'string' ? b.text : ''
                                    )
                                    .join(' ')
                                : undefined;
                            startBookReadAloud(activeChapter.content, currentChapterIndex, visibleSeed);
                          }}
                          className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                            bookTtsSpeaking
                              ? 'bg-[#B5683A] text-white shadow-sm'
                              : 'bg-white/10 hover:bg-white/20'
                          }`}
                          title="Read Aloud"
                        >
                          <Volume2 className={`w-3.5 h-3.5 ${bookTtsSpeaking ? 'animate-pulse' : ''}`} />
                          <span className="hidden sm:inline">
                            {bookTtsSpeaking ? 'Reading...' : 'Read Aloud'}
                          </span>
                        </button>
                        {(bookTtsSpeaking || onStopAudio) && (
                          <button
                            type="button"
                            onClick={stopBookReadAloud}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-rose-600/95 hover:bg-rose-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                            title="Stop Audio"
                          >
                            <Square className="w-3.5 h-3.5 fill-current" />
                            <span className="hidden sm:inline">Stop Audio</span>
                          </button>
                        )}
                        <div
                          className="inline-flex items-center rounded-xl bg-white/10 px-2 gap-1 min-h-[40px]"
                          title="Book Text-to-Speech Language"
                        >
                          <Globe className="w-3.5 h-3.5 text-[#E6A678] shrink-0" />
                          <select
                            value={effectiveTtsLangCode}
                            onChange={(e) => handleBookTtsLanguageSelect(e.target.value)}
                            aria-label="Full-Screen Book TTS Language"
                            className="bg-transparent text-[11px] font-semibold text-[#FAF5EC] focus:outline-none cursor-pointer max-w-[118px]"
                          >
                            {effectiveSupportedLanguages.map((lang) => (
                              <option key={lang.code} value={lang.code} className="text-slate-900 bg-white">
                                {lang.flag} {lang.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div
                          className="inline-flex items-center rounded-xl bg-white/10 p-0.5 pl-2 gap-0.5 min-h-[40px]"
                          role="group"
                          aria-label="Follow Along Highlighting"
                          title="Follow Along: highlight words or sentences while Read Aloud speaks, or set to Off"
                        >
                          <Highlighter className="w-3.5 h-3.5 text-amber-300 shrink-0 mr-0.5" />
                          <span className="hidden md:inline text-[11px] font-semibold text-[#EADFD1] mr-1 whitespace-nowrap">
                            Highlight
                          </span>
                          {(['off', 'word', 'sentence'] as const).map((mode) => {
                            const active = followAlongMode === mode;
                            const label =
                              mode === 'off' ? 'Off' : mode === 'word' ? 'Word' : 'Sentence';
                            return (
                              <button
                                key={mode}
                                type="button"
                                onClick={() =>
                                  handleBookFollowAlongChange(
                                    active && mode !== 'off' ? 'off' : mode
                                  )
                                }
                                aria-pressed={active}
                                className={`px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                                  active
                                    ? mode === 'off'
                                      ? 'bg-slate-600 text-white'
                                      : 'bg-amber-400 text-slate-950'
                                    : 'text-[#EADFD1]/80 hover:text-white hover:bg-white/10'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                        <div
                          className="inline-flex items-center rounded-xl bg-white/10 p-0.5 pl-2 gap-0.5 min-h-[40px]"
                          role="group"
                          aria-label="Auto-Synchronisation Scrolling"
                          title="Auto-Scroll: automatically scroll down or turn pages as Read Aloud speaks"
                        >
                          <ArrowDownCircle
                            className={`w-3.5 h-3.5 shrink-0 mr-0.5 ${
                              autoScrollEnabled ? 'text-emerald-400' : 'text-[#EADFD1]/60'
                            }`}
                          />
                          <span className="hidden md:inline text-[11px] font-semibold text-[#EADFD1] mr-1 whitespace-nowrap">
                            Auto-Scroll
                          </span>
                          {([true, false] as const).map((val) => {
                            const active = autoScrollEnabled === val;
                            return (
                              <button
                                key={val ? 'on' : 'off'}
                                type="button"
                                onClick={() => handleBookAutoScrollChange(val)}
                                aria-pressed={active}
                                className={`px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                                  active
                                    ? val
                                      ? 'bg-emerald-400 text-slate-950'
                                      : 'bg-slate-600 text-white'
                                    : 'text-[#EADFD1]/80 hover:text-white hover:bg-white/10'
                                }`}
                              >
                                {val ? 'On' : 'Off'}
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Quick Paper Swatches */}
                  <div className="flex items-center gap-2">
                    {(Object.keys(PAPER_THEMES) as ReaderPaperTheme[]).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setPaperTheme(k)}
                        title={PAPER_THEMES[k].label}
                        aria-label={`Switch paper color to ${PAPER_THEMES[k].label}`}
                        className="w-7 h-7 rounded-full border-2 cursor-pointer transition-transform"
                        style={{
                          backgroundColor: PAPER_THEMES[k].swatch,
                          borderColor: paperTheme === k ? '#E6A678' : 'rgba(255,255,255,0.25)',
                          transform: paperTheme === k ? 'scale(1.12)' : undefined,
                        }}
                      />
                    ))}
                  </div>
                </div>

                {/* Inline Expandable Appearance Quick Controls (with Bookmark & Highlighter tucked directly to the right of A+) */}
                {showSettingsSheet && (
                  <div className="max-w-2xl mx-auto pt-3 border-t border-white/10 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {/* Text Size + Bookmark & Highlighter directly to the right of A+ */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[#B8AA9B]">Text</span>
                        <button
                          type="button"
                          onClick={() => setFontSize((s) => Math.max(13, s - 1))}
                          className="min-w-[38px] min-h-[38px] rounded-lg bg-white/10 hover:bg-white/20 font-bold cursor-pointer"
                        >
                          A-
                        </button>
                        <span className="w-8 text-center tabular-nums">{fontSize}</span>
                        <button
                          type="button"
                          onClick={() => setFontSize((s) => Math.min(32, s + 1))}
                          className="min-w-[38px] min-h-[38px] rounded-lg bg-white/10 hover:bg-white/20 font-bold cursor-pointer"
                        >
                          A+
                        </button>

                        {/* Bookmark button directly to the right of A+ */}
                        <button
                          type="button"
                          onClick={() => {
                            setShowHighlighterSheet(false);
                            setShowBookmarkSheet((v) => !v);
                          }}
                          className={`min-h-[38px] px-2.5 py-1 rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                            showBookmarkSheet
                              ? 'bg-[#B5683A] text-white'
                              : isCurrentPageBookmarked
                              ? 'bg-[#B9382C]/40 text-[#FFD9D4] hover:bg-[#B9382C]/55'
                              : 'bg-white/10 hover:bg-white/20 text-[#F6EFE6]'
                          }`}
                          title="Bookmark this page or make bookmark ribbon invisible"
                        >
                          {isCurrentPageBookmarked ? (
                            <BookmarkCheck className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <Bookmark className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>Bookmark</span>
                        </button>

                        {/* Highlighter button directly to the right of A+ / Bookmark */}
                        <button
                          type="button"
                          onClick={() => {
                            const opening = !showHighlighterSheet;
                            setShowBookmarkSheet(false);
                            setShowHighlighterSheet(opening);
                            setHighlighterMode(opening);
                          }}
                          className={`min-h-[38px] px-2.5 py-1 rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                            showHighlighterSheet || highlighterMode
                              ? 'bg-[#B5683A] text-white'
                              : 'bg-white/10 hover:bg-white/20 text-[#F6EFE6]'
                          }`}
                          title="Highlight passages in Fluorescent Yellow, Glacier Blue, and more"
                        >
                          <Highlighter
                            className="w-3.5 h-3.5 shrink-0"
                            style={{
                              color:
                                showHighlighterSheet || highlighterMode
                                  ? '#FFFFFF'
                                  : HIGHLIGHTER_COLORS[highlighterColor].swatch,
                            }}
                          />
                          <span>Highlighter</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            cancelSlideAnimation();
                            setLayoutMode((m) => (m === 'book' ? 'scroll' : 'book'));
                          }}
                          className="min-h-[38px] px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 font-semibold cursor-pointer"
                        >
                          {layoutMode === 'book' ? 'Mode: Book' : 'Mode: Up & Down'}
                        </button>

                        {layoutMode === 'book' && (
                          <button
                            type="button"
                            onClick={() => {
                              cancelSlideAnimation();
                              setBookDirection((d) => (d === 'ltr' ? 'rtl' : 'ltr'));
                            }}
                            className="min-h-[38px] px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 font-semibold cursor-pointer"
                          >
                            {bookDirection === 'ltr' ? 'Dir: L → R' : 'Dir: R → L'}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setPageTurnAnimated((v) => !v)}
                          className="min-h-[38px] px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 font-semibold cursor-pointer"
                        >
                          Turn Anim: {pageTurnAnimated ? 'On' : 'Off'}
                        </button>

                        <button
                          type="button"
                          onClick={handleSavePlace}
                          className="min-h-[38px] px-3 py-1 rounded-lg bg-[#B5683A] hover:bg-[#9E572E] text-white font-semibold cursor-pointer"
                        >
                          Save Place
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Inline Expandable Highlighter Color & Brush Panel */}
                {showHighlighterSheet && (
                  <div className="max-w-2xl mx-auto pt-3 border-t border-white/10 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        {(Object.keys(HIGHLIGHTER_COLORS) as HighlighterColorId[]).map((cId) => {
                          const c = HIGHLIGHTER_COLORS[cId];
                          const selected =
                            highlighterTool === 'highlight' && highlighterColor === cId;
                          return (
                            <button
                              key={cId}
                              type="button"
                              onClick={() => {
                                setHighlighterMode(true);
                                setHighlighterTool('highlight');
                                setHighlighterColor(cId);
                              }}
                              className="min-h-[38px] px-2.5 py-1 rounded-xl border inline-flex items-center gap-1.5 cursor-pointer transition-all"
                              style={{
                                backgroundColor: selected
                                  ? 'rgba(255,255,255,0.16)'
                                  : 'rgba(255,255,255,0.06)',
                                borderColor: selected ? c.swatch : 'rgba(255,255,255,0.12)',
                                color: '#F6EFE6',
                              }}
                              title={c.label}
                            >
                              <span
                                className="w-4 h-4 rounded-full border border-black/20 shrink-0"
                                style={{ backgroundColor: c.swatch }}
                              />
                              <span className="font-medium">
                                {cId === 'yellow'
                                  ? 'Fluorescent Yellow'
                                  : cId === 'glacier'
                                  ? 'Glacier Blue'
                                  : c.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-[#C4B7A8]">
                        {highlighterTool === 'erase'
                          ? 'Tap any highlighted text on the page to erase it.'
                          : 'Tap any sentence on the page (or select words) to highlight.'}
                      </span>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setHighlighterMode(true);
                            setHighlighterTool((t) => (t === 'erase' ? 'highlight' : 'erase'));
                          }}
                          className={`min-h-[36px] px-2.5 py-1 rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer ${
                            highlighterTool === 'erase'
                              ? 'bg-red-500/80 text-white'
                              : 'bg-white/10 hover:bg-white/20 text-[#E4D9CC]'
                          }`}
                        >
                          <Eraser className="w-3.5 h-3.5" />
                          <span>Eraser</span>
                        </button>

                        <button
                          type="button"
                          onClick={highlightCurrentSelection}
                          className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 font-semibold cursor-pointer"
                        >
                          Highlight Selected
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setShowReaderHud(false);
                            setHighlighterMode(true);
                          }}
                          className="min-h-[36px] px-3 py-1 rounded-lg bg-[#B5683A] hover:bg-[#9E572E] text-white font-semibold cursor-pointer"
                        >
                          Start Highlighting
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Inline Expandable Bookmark Panel (Bookmark Page + Make Bookmark Invisible + Bookmarks in This Book) */}
                {showBookmarkSheet && (
                  <div className="max-w-2xl mx-auto pt-3 border-t border-white/10 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={toggleCurrentPageBookmark}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        style={{
                          backgroundColor: isCurrentPageBookmarked ? '#B9382C' : '#B5683A',
                          color: '#FFFFFF',
                        }}
                      >
                        {isCurrentPageBookmarked ? (
                          <>
                            <BookmarkCheck className="w-4 h-4" />
                            <span>Remove Bookmark on Page {safePageIndex + 1}</span>
                          </>
                        ) : (
                          <>
                            <Bookmark className="w-4 h-4" />
                            <span>Bookmark Page {safePageIndex + 1}</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setBookmarkRibbonHidden((v) => !v)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        title="Hide or show the translucent bookmark ribbon at the top of bookmarked pages"
                      >
                        {bookmarkRibbonHidden ? (
                          <>
                            <Eye className="w-4 h-4 text-[#E6A678]" />
                            <span>Show Bookmark Ribbon</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-4 h-4 text-[#E6A678]" />
                            <span>Make Bookmark Invisible</span>
                          </>
                        )}
                      </button>
                    </div>

                    {currentBookBookmarks.length > 0 ? (
                      <div className="max-h-36 overflow-y-auto space-y-1">
                        {currentBookBookmarks.map((bm) => (
                          <div
                            key={bm.id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                void jumpToBookmarkOrHighlight(
                                  bm.bookId,
                                  bm.chapterIndex,
                                  bm.pageIndex
                                )
                              }
                              className="flex-1 min-w-0 text-left cursor-pointer"
                            >
                              <div className="font-semibold text-[#F6EFE6] truncate">
                                Sec {bm.chapterIndex + 1} · Page {bm.pageIndex + 1}
                              </div>
                              <div className="text-[11px] text-[#C4B7A8] truncate">
                                {bm.snippet}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPageBookmarks((prev) => prev.filter((item) => item.id !== bm.id))
                              }
                              className="p-1.5 text-[#A89A8B] hover:text-red-300 cursor-pointer"
                              aria-label="Delete bookmark"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#B8AA9B]">
                        Bookmarks appear as a gentle see-through ribbon at the top of the page so
                        letters underneath stay readable, or tap Make Bookmark Invisible anytime.
                      </p>
                    )}
                  </div>
                )}

                {/* Inline Expandable In-Book Search Panel */}
                {showSearchSheet && (
                  <div className="max-w-2xl mx-auto pt-3 border-t border-white/10 space-y-2.5 text-xs">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-[#B8AA9B] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          autoFocus
                          value={inBookSearchQuery}
                          onChange={(e) => setInBookSearchQuery(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && inBookSearchMatches.length > 0) {
                              e.preventDefault();
                              jumpToInBookMatch(
                                e.shiftKey ? activeSearchMatchIdx - 1 : activeSearchMatchIdx + 1,
                                false
                              );
                            } else if (e.key === 'Escape') {
                              handleLockInBookSearchSpot();
                            }
                          }}
                          placeholder="Search words or phrases inside this book…"
                          className="w-full min-h-[40px] pl-9 pr-8 py-2 rounded-xl bg-white/10 border border-white/15 text-[#F6EFE6] placeholder-[#A89A8B] focus:outline-none focus:border-[#E6A678]"
                        />
                        {inBookSearchQuery && (
                          <button
                            type="button"
                            onClick={() => {
                              setInBookSearchQuery('');
                              setSearchHighlightVisible(false);
                            }}
                            aria-label="Clear in-book search"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#B8AA9B] hover:text-white cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {inBookSearchMatches.length > 0 && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => jumpToInBookMatch(activeSearchMatchIdx - 1, false)}
                            className="min-w-[34px] min-h-[38px] rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                            title="Previous match"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <span className="px-1 text-[11px] tabular-nums text-[#E4D9CC]">
                            {activeSearchMatchIdx + 1}/{inBookSearchMatches.length}
                          </span>
                          <button
                            type="button"
                            onClick={() => jumpToInBookMatch(activeSearchMatchIdx + 1, false)}
                            className="px-2.5 min-h-[38px] rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold flex items-center gap-0.5 cursor-pointer"
                            title="Next match"
                          >
                            <span>Next</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={handleLockInBookSearchSpot}
                            className="px-3 min-h-[38px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                            title="Lock in this spot and clear temporary highlight"
                          >
                            Done
                          </button>
                        </div>
                      )}
                    </div>

                    {inBookSearchQuery.trim().length >= 2 ? (
                      inBookSearchMatches.length > 0 ? (
                        <div className="max-h-44 overflow-y-auto space-y-1">
                          {inBookSearchMatches.map((hit, idx) => (
                            <button
                              key={hit.id}
                              type="button"
                              onClick={() => jumpToInBookMatch(idx, true)}
                              className={`w-full text-left px-3 py-2 rounded-lg transition-colors cursor-pointer ${
                                idx === activeSearchMatchIdx
                                  ? 'bg-[#B5683A]/35 border border-[#E6A678]/50'
                                  : 'bg-white/5 hover:bg-white/12'
                              }`}
                            >
                              <div className="font-semibold text-[#F6EFE6] flex items-center justify-between gap-2">
                                <span className="truncate">
                                  Sec {hit.chapterIndex + 1}: {hit.chapterTitle}
                                </span>
                                <span className="text-[11px] text-[#E6A678] shrink-0 tabular-nums">
                                  Page {hit.pageIndex + 1}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#C4B7A8] line-clamp-2 mt-0.5">
                                {hit.snippet}
                              </div>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-[#B8AA9B]">
                          No matches found for "{inBookSearchQuery.trim()}" in this book.
                        </p>
                      )
                    ) : (
                      <p className="text-[11px] text-[#B8AA9B]">
                        Type at least 2 characters to search across every section and page of this book.
                      </p>
                    )}
                  </div>
                )}

                {/* Inline Expandable Chapters Picker */}
                {showChapterSheet && (
                  <div className="max-w-2xl mx-auto pt-2 border-t border-white/10 max-h-48 overflow-y-auto space-y-1">
                    {book.chapters.map((ch, idx) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          cancelSlideAnimation();
                          setCurrentChapterIndex(idx);
                          setCurrentPageIndex(0);
                          setShowChapterSheet(false);
                          setShowReaderHud(false);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between cursor-pointer ${
                          idx === currentChapterIndex
                            ? 'bg-[#B5683A] text-white font-semibold'
                            : 'hover:bg-white/10 text-[#E4D9CC]'
                        }`}
                      >
                        <span className="truncate">
                          {idx + 1}. {ch.title}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          /* Full-Screen Standalone Book Library / Open Books / Saved Books / Settings Shell */
          <div className="flex-1 flex min-h-0 w-full">
            {/* Persistent Left Navigation Sidebar on Desktop */}
            <div className="hidden lg:flex">{renderStandaloneLeftMenu(false)}</div>

            {/* Right / Center Main Content Area */}
            <div className="flex-1 flex flex-col min-w-0 min-h-0">
              {/* Compact Standalone Mobile Top Bar */}
              <header
                className="h-14 px-3 sm:px-5 border-b flex items-center justify-between gap-3 shrink-0 safe-top"
                style={{ backgroundColor: '#211B16', color: '#F6EFE6', borderColor: '#362D25' }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    aria-label="Open Folio Menu"
                    className="lg:hidden min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center hover:bg-white/10 cursor-pointer"
                  >
                    <Menu className="w-5 h-5" />
                  </button>
                  <span className="font-serif font-bold text-base tracking-tight truncate">
                    Folio
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {onReturnToPdfViewer && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsFullScreen(false);
                        onReturnToPdfViewer();
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 text-[#E6A678]" />
                      <span>PDF Viewer</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsFullScreen(false)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Minimize</span>
                  </button>
                </div>
              </header>

              <div className="flex-1 overflow-y-auto">
                {isLoading && (
                  <div className="py-12 text-center text-sm font-semibold" style={{ color: '#8A4A2B' }}>
                    Opening &amp; typesetting book…
                  </div>
                )}
                {errorMsg && (
                  <div className="max-w-3xl mx-auto mt-4 px-4">
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                      {errorMsg}
                    </div>
                  </div>
                )}
                {!isLoading &&
                  (activeSection === 'settings'
                    ? renderReadingSettingsPane()
                    : activeSection === 'bookmarks'
                    ? renderBookmarksPane()
                    : activeSection === 'highlights'
                    ? renderHighlightsPane()
                    : renderCenterBookShelf(true))}
              </div>
            </div>
          </div>
        )}

        {/* Slide-Over Left Navigation Drawer (mobile + while reading in Full-Screen) */}
        {drawerOpen && (
          <div className="fixed inset-0 z-50 flex">
            <div
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 bg-black/55 backdrop-blur-[1px]"
            />
            <div className="relative z-10 h-full">{renderStandaloneLeftMenu(true)}</div>
          </div>
        )}

        {/* Full-Screen Illustration Lightbox */}
        {lightboxImage && isSafeImageSrc(lightboxImage.src) && (
          <div
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 z-[80] bg-black/90 flex flex-col items-center justify-center p-4"
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="absolute top-4 right-4 min-w-[44px] min-h-[44px] rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              title="Close full-size picture"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={lightboxImage.src}
              alt={lightboxImage.alt || 'Book Illustration'}
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-[85vh] object-contain rounded-xl shadow-2xl bg-white"
            />
            {lightboxImage.alt && (
              <p className="mt-3 text-xs text-[#E4D9CC] text-center max-w-2xl">
                {lightboxImage.alt}
              </p>
            )}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // NORMAL EMBEDDED BOOK TAB VIEW (inside LeafFuse PDF Pro)
  // =========================================================================
  return (
    <div
      className="flex flex-col h-full w-full min-h-0"
      style={{ backgroundColor: '#F6F1E9', color: '#241C16' }}
    >
      <input
        ref={fileInputRef}
        type="file"
        onChange={handleOpenBookFile}
        className="hidden"
      />

      {/* Warm Editorial Book Tab Header */}
      <div
        className="px-3 sm:px-5 py-3 border-b flex flex-wrap items-center justify-between gap-2.5"
        style={{ backgroundColor: '#FAF6EF', borderColor: '#E4DBCE' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: '#8A4A2B', color: '#FFFFFF' }}
          >
            <BookOpen className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-serif font-bold truncate" style={{ color: '#241C16' }}>
              {activeSection === 'reading' && book ? book.title : 'Folio Book Reader'}
            </h2>
            <p className="text-[11px] truncate tabular-nums" style={{ color: '#6E5F52' }}>
              {activeSection === 'reading' && book
                ? `${book.format} · Sec ${currentChapterIndex + 1}/${book.chapters.length} · Pg ${
                    safePageIndex + 1
                  }/${Math.max(1, currentChapterPages.length)}`
                : `${unifiedShelfBooks.length} library books · ${openBooksCount} open · ${savedBooksCount} saved`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeSection === 'reading' && book && (
            <button
              type="button"
              onClick={() => handleExitBook(false)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors bg-white hover:bg-[#F3ECE1]"
              style={{ borderColor: '#D8C7B1', color: '#241C16' }}
              title="Exit this book and return to your Book screen"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Exit Book</span>
            </button>
          )}

          {/* Primary CTA: Enter Standalone Full-Screen Book Reader */}
          <button
            type="button"
            onClick={() => {
              setIsFullScreen(true);
              setDrawerOpen(false);
              setShowReaderHud(false);
            }}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-xs font-semibold shadow-xs cursor-pointer transition-colors"
            style={{ backgroundColor: '#211B16' }}
            title="Maximize into the standalone full-screen Folio Book Reader app"
          >
            <Maximize2 className="w-3.5 h-3.5 text-[#E6A678]" />
            <span>Enter Full-Screen Book Tab</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-xs font-semibold shadow-xs cursor-pointer"
            style={{ backgroundColor: '#8A4A2B' }}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Book</span>
          </button>
        </div>
      </div>

      {/* Horizontal Left-to-Right Open Book Tabs Bar (#1, #2, #3... + Finger-Scrollable Number Switcher + X on each tab + Clear All Tabs) */}
      {openBooks.length > 0 && (
        <div
          className="px-3 sm:px-5 py-2 border-b flex items-center justify-between gap-2 overflow-x-auto text-xs"
          style={{ backgroundColor: '#241C16', borderColor: '#3A2E25', color: '#FAF6EF', WebkitOverflowScrolling: 'touch' }}
        >
          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5" style={{ WebkitOverflowScrolling: 'touch' }}>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#E6A678] shrink-0 mr-1">
              Open Book Tabs ({openBooks.length}):
            </span>

            {openBooks.length > 1 && (
              <div className="flex items-center gap-1 bg-[#352920] border border-[#4D3D31] rounded-lg px-1.5 py-0.5 shrink-0 mr-1">
                <button
                  type="button"
                  onClick={() => {
                    const curIdx = openBooks.findIndex((b) => b.id === activeBookId);
                    const prevIdx = curIdx > 0 ? curIdx - 1 : openBooks.length - 1;
                    const target = openBooks[prevIdx];
                    if (target) {
                      void handleOpenLibraryEntry({ id: target.id, name: target.name, size: target.size });
                    }
                  }}
                  className="px-1.5 py-0.5 rounded hover:bg-[#4D3D31] text-[#E6D8C5] hover:text-white text-xs font-bold cursor-pointer"
                  title="Previous Book Tab"
                >
                  ‹
                </button>
                {openBooks.map((item, idx) => {
                  const isCurrent = item.id === activeBookId && activeSection === 'reading';
                  return (
                    <button
                      key={`book-num-${item.id}`}
                      type="button"
                      onClick={() => {
                        if (item.id === activeBookId && book) {
                          setActiveSection('reading');
                        } else {
                          void handleOpenLibraryEntry({ id: item.id, name: item.name, size: item.size });
                        }
                      }}
                      className={`min-w-[26px] h-6 px-1.5 rounded-md text-[11px] font-extrabold transition-all cursor-pointer shrink-0 ${
                        isCurrent
                          ? 'bg-[#8A4A2B] text-white shadow-xs'
                          : 'bg-[#46372C] text-[#E6D8C5] hover:bg-[#5B483A] hover:text-white'
                      }`}
                      title={`Switch to Book Tab #${idx + 1}: ${item.title}`}
                    >
                      #{idx + 1}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    const curIdx = openBooks.findIndex((b) => b.id === activeBookId);
                    const nextIdx = curIdx >= 0 && curIdx < openBooks.length - 1 ? curIdx + 1 : 0;
                    const target = openBooks[nextIdx];
                    if (target) {
                      void handleOpenLibraryEntry({ id: target.id, name: target.name, size: target.size });
                    }
                  }}
                  className="px-1.5 py-0.5 rounded hover:bg-[#4D3D31] text-[#E6D8C5] hover:text-white text-xs font-bold cursor-pointer"
                  title="Next Book Tab"
                >
                  ›
                </button>
              </div>
            )}

            {openBooks.map((item, idx) => {
              const isActive = item.id === activeBookId && activeSection === 'reading';
              return (
                <div
                  key={item.id}
                  onClick={() => {
                    if (item.id === activeBookId && book) {
                      setActiveSection('reading');
                    } else {
                      void handleOpenLibraryEntry({ id: item.id, name: item.name, size: item.size });
                    }
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl cursor-pointer transition-all shrink-0 border ${
                    isActive
                      ? 'bg-[#8A4A2B] text-white font-bold border-[#C87D55] shadow-xs'
                      : 'bg-[#352920] text-[#E6D8C5] hover:bg-[#46372C] border-[#4D3D31]'
                  }`}
                >
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                      isActive ? 'bg-[#5E3019] text-[#FFE5D1]' : 'bg-[#241C16] text-[#C9B8A3]'
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <span className="truncate max-w-[140px]">{item.title}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeFromOpenBooks(item.id, item.title);
                    }}
                    className="p-0.5 rounded-md text-[#D8C7B1] hover:bg-red-600 hover:text-white transition-colors cursor-pointer"
                    title={`Close Book Tab #${idx + 1}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#352920] hover:bg-[#8A4A2B] text-[#E6A678] hover:text-white border border-[#4D3D31] text-xs font-bold shrink-0 cursor-pointer transition-colors"
              title="Open another book in a new tab to the right"
            >
              <Upload className="w-3 h-3" />
              <span>+ New Tab</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowCloseAllBookTabsModal(true)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-red-600/90 hover:bg-red-600 text-white text-[11px] font-bold shrink-0 cursor-pointer shadow-xs whitespace-nowrap"
            title="Close all open book tabs (keeps all books saved in your Library)"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close All Tabs</span>
          </button>
        </div>
      )}

      {/* Sub-Navigation Bar for Normal Book Tab */}
      <div
        className="px-3 sm:px-5 py-2 border-b flex flex-wrap items-center justify-between gap-2"
        style={{ backgroundColor: '#F3ECE1', borderColor: '#E4DBCE' }}
      >
        {/* Shelf & Reading Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto">
          {book && (
            <button
              type="button"
              onClick={() => setActiveSection('reading')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                activeSection === 'reading'
                  ? 'bg-[#211B16] text-white'
                  : 'text-[#5A4C3F] hover:bg-white/60'
              }`}
            >
              Reading Now
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveSection('all')}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              activeSection === 'all'
                ? 'bg-white text-[#241C16] shadow-2xs'
                : 'text-[#5A4C3F] hover:bg-white/60'
            }`}
          >
            All Books ({unifiedShelfBooks.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('open')}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              activeSection === 'open'
                ? 'bg-white text-[#241C16] shadow-2xs'
                : 'text-[#5A4C3F] hover:bg-white/60'
            }`}
          >
            Open Books ({openBooksCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('saved')}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              activeSection === 'saved'
                ? 'bg-white text-[#241C16] shadow-2xs'
                : 'text-[#5A4C3F] hover:bg-white/60'
            }`}
          >
            Saved ({savedBooksCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('bookmarks')}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              activeSection === 'bookmarks'
                ? 'bg-white text-[#241C16] shadow-2xs'
                : 'text-[#5A4C3F] hover:bg-white/60'
            }`}
          >
            Bookmarks ({pageBookmarks.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('highlights')}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              activeSection === 'highlights'
                ? 'bg-white text-[#241C16] shadow-2xs'
                : 'text-[#5A4C3F] hover:bg-white/60'
            }`}
          >
            Highlights ({bookHighlights.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('settings')}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              activeSection === 'settings'
                ? 'bg-white text-[#241C16] shadow-2xs'
                : 'text-[#5A4C3F] hover:bg-white/60'
            }`}
          >
            Settings
          </button>
        </div>

        {/* Inline Reading Controls when reading in Normal Tab */}
        {activeSection === 'reading' && book && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {book.chapters.length > 1 && (
              <select
                aria-label="Jump to section"
                value={currentChapterIndex}
                onChange={(e) => {
                  cancelSlideAnimation();
                  setCurrentChapterIndex(Number(e.target.value));
                  setCurrentPageIndex(0);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-white border text-xs font-medium max-w-[155px] cursor-pointer"
                style={{ borderColor: '#DFD5C7', color: '#241C16' }}
              >
                {book.chapters.map((ch, idx) => (
                  <option key={ch.id} value={idx}>
                    {idx + 1}. {ch.title}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => {
                cancelSlideAnimation();
                setLayoutMode((m) => (m === 'book' ? 'scroll' : 'book'));
              }}
              className="px-2.5 py-1.5 rounded-lg bg-white border font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{ borderColor: '#DFD5C7', color: '#241C16' }}
              title="Switch between Book Pages and Up & Down scrolling"
            >
              {layoutMode === 'book' ? (
                <>
                  <BookOpen className="w-3.5 h-3.5 text-[#8A4A2B]" />
                  <span>Book</span>
                </>
              ) : (
                <>
                  <ArrowUpDown className="w-3.5 h-3.5 text-[#8A4A2B]" />
                  <span>Up &amp; Down</span>
                </>
              )}
            </button>

            {layoutMode === 'book' && (
              <button
                type="button"
                onClick={() => {
                  cancelSlideAnimation();
                  setBookDirection((d) => (d === 'ltr' ? 'rtl' : 'ltr'));
                }}
                className="px-2.5 py-1.5 rounded-lg bg-white border font-semibold cursor-pointer"
                style={{ borderColor: '#DFD5C7', color: '#241C16' }}
              >
                {bookDirection === 'ltr' ? 'L → R' : 'R → L'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setPageTurnAnimated((v) => !v)}
              className="px-2.5 py-1.5 rounded-lg bg-white border font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{ borderColor: '#DFD5C7', color: pageTurnAnimated ? '#8A4A2B' : '#6E5F52' }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Turn: {pageTurnAnimated ? 'On' : 'Off'}</span>
            </button>

            <div className="flex items-center gap-1 bg-white border rounded-lg px-1.5 py-1" style={{ borderColor: '#DFD5C7' }}>
              {(Object.keys(PAPER_THEMES) as ReaderPaperTheme[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setPaperTheme(k)}
                  title={PAPER_THEMES[k].label}
                  className="w-5 h-5 rounded-full border cursor-pointer"
                  style={{
                    backgroundColor: PAPER_THEMES[k].swatch,
                    borderColor: paperTheme === k ? '#8A4A2B' : '#CFC3B3',
                    boxShadow: paperTheme === k ? '0 0 0 1.5px #8A4A2B' : undefined,
                  }}
                />
              ))}
            </div>

            <div className="flex items-center gap-1 bg-white border rounded-lg px-1.5 py-1" style={{ borderColor: '#DFD5C7' }}>
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.max(13, s - 1))}
                className="px-1 font-bold cursor-pointer"
              >
                A-
              </button>
              <span className="tabular-nums text-[11px]">{fontSize}</span>
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.min(32, s + 1))}
                className="px-1 font-bold cursor-pointer"
              >
                A+
              </button>
            </div>

            <button
              type="button"
              onClick={() => setHighlighterMode((v) => !v)}
              className="px-2.5 py-1.5 rounded-lg border font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{
                borderColor: highlighterMode ? '#8A4A2B' : '#DFD5C7',
                backgroundColor: highlighterMode ? '#211B16' : '#FFFFFF',
                color: highlighterMode ? '#FAF5EC' : '#241C16',
              }}
              title="Toggle Highlighter Mode"
            >
              <Highlighter
                className="w-3.5 h-3.5"
                style={{ color: HIGHLIGHTER_COLORS[highlighterColor].swatch }}
              />
              <span>{highlighterMode ? 'Highlighting: ON' : 'Highlight'}</span>
            </button>

            <button
              type="button"
              onClick={toggleCurrentPageBookmark}
              className="px-2.5 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{
                backgroundColor: isCurrentPageBookmarked ? '#B9382C' : '#8A4A2B',
                color: '#FFFFFF',
              }}
              title={
                isCurrentPageBookmarked ? 'Remove bookmark from this page' : 'Bookmark this page'
              }
            >
              {isCurrentPageBookmarked ? (
                <BookmarkCheck className="w-3.5 h-3.5" />
              ) : (
                <Bookmark className="w-3.5 h-3.5" />
              )}
              <span>{isCurrentPageBookmarked ? 'Bookmarked' : 'Bookmark'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSearchSheet((v) => !v)}
              className="px-2.5 py-1.5 rounded-lg border font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{
                borderColor: showSearchSheet || inBookSearchQuery.trim() ? '#8A4A2B' : '#DFD5C7',
                backgroundColor:
                  showSearchSheet || inBookSearchQuery.trim() ? '#211B16' : '#FFFFFF',
                color: showSearchSheet || inBookSearchQuery.trim() ? '#FAF5EC' : '#241C16',
              }}
              title="Search text inside this book"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search</span>
            </button>

            {activeChapter?.content && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (bookTtsSpeaking) {
                      stopBookReadAloud();
                      return;
                    }
                    const visibleBlocks = currentChapterPages[safePageIndex]?.blocks;
                    const visibleSeed =
                      layoutMode === 'book' && visibleBlocks
                        ? visibleBlocks
                            .map((b: BookContentBlock) =>
                              'text' in b && typeof b.text === 'string' ? b.text : ''
                            )
                            .join(' ')
                        : undefined;
                    startBookReadAloud(activeChapter.content, currentChapterIndex, visibleSeed);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    borderColor: bookTtsSpeaking ? '#D97706' : '#DFD5C7',
                    backgroundColor: bookTtsSpeaking ? '#8A4A2B' : '#FFFFFF',
                    color: bookTtsSpeaking ? '#FAF5EC' : '#241C16',
                  }}
                  title={bookTtsSpeaking ? 'Stop Read Aloud' : 'Read Aloud chapter'}
                >
                  {bookTtsSpeaking ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>Stop Audio</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5 text-[#8A4A2B]" />
                      <span>Read Aloud</span>
                    </>
                  )}
                </button>

                <div
                  className="inline-flex items-center rounded-lg border bg-white px-2 py-1 gap-1"
                  style={{ borderColor: '#DFD5C7' }}
                  title="Select Text-to-Speech narration language"
                >
                  <Globe className="w-3.5 h-3.5 text-[#8A4A2B] shrink-0" />
                  <select
                    value={effectiveTtsLangCode}
                    onChange={(e) => handleBookTtsLanguageSelect(e.target.value)}
                    aria-label="Book Reader TTS Language"
                    className="bg-transparent text-[11px] font-bold text-[#241C16] focus:outline-none cursor-pointer max-w-[125px]"
                  >
                    {effectiveSupportedLanguages.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.flag} {lang.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div
                  className="inline-flex items-center rounded-lg border bg-white p-0.5 gap-0.5"
                  style={{ borderColor: '#DFD5C7' }}
                  role="group"
                  aria-label="Book Reading Speed"
                >
                  {TTS_SPEED_OPTIONS.map((rate) => {
                    const active = effectiveSpeechRate === rate;
                    return (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => handleBookSpeechRateSelect(rate)}
                        className={`px-1.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                          active ? 'bg-[#8A4A2B] text-white' : 'text-[#5E5044] hover:bg-[#F3ECE1]'
                        }`}
                      >
                        {rate === 1 ? '1x' : `${rate}x`}
                      </button>
                    );
                  })}
                </div>

                <div
                  className="inline-flex items-center rounded-lg border bg-white p-0.5 pl-2 gap-0.5"
                  style={{ borderColor: '#DFD5C7' }}
                  role="group"
                  aria-label="Book Follow Along Highlight Switch"
                  title="Follow Along Highlight: Off, Word, or Sentence (turning Off also turns off Auto-Scroll)"
                >
                  <Highlighter className="w-3.5 h-3.5 text-amber-500 shrink-0 mr-0.5" />
                  <span className="text-[11px] font-semibold text-[#5E5044] mr-1">Highlight:</span>
                  {(['off', 'word', 'sentence'] as const).map((mode) => {
                    const active = followAlongMode === mode;
                    const label = mode === 'off' ? 'Off' : mode === 'word' ? 'Word' : 'Sentence';
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() =>
                          handleBookFollowAlongChange(active && mode !== 'off' ? 'off' : mode)
                        }
                        aria-pressed={active}
                        className={`px-2 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                          active
                            ? mode === 'off'
                              ? 'bg-slate-600 text-white'
                              : 'bg-amber-400 text-slate-950'
                            : 'text-[#5E5044] hover:bg-[#F3ECE1]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                <div
                  className="inline-flex items-center rounded-lg border bg-white p-0.5 pl-2 gap-0.5"
                  style={{ borderColor: '#DFD5C7' }}
                  role="group"
                  aria-label="Book Auto Page Turn Switch"
                  title="Auto Page Turn: automatically turn pages and advance chapters as Read Aloud speaks"
                >
                  <BookOpen
                    className={`w-3.5 h-3.5 shrink-0 mr-0.5 ${
                      autoPageTurnEnabled ? 'text-emerald-600' : 'text-slate-400'
                    }`}
                  />
                  <span className="text-[11px] font-semibold text-[#5E5044] mr-1">Auto Page Turn:</span>
                  {([true, false] as const).map((val) => {
                    const active = autoPageTurnEnabled === val;
                    return (
                      <button
                        key={val ? 'pt-on' : 'pt-off'}
                        type="button"
                        onClick={() => handleBookAutoPageTurnChange(val)}
                        aria-pressed={active}
                        className={`px-2 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                          active
                            ? val
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-slate-600 text-white'
                            : 'text-[#5E5044] hover:bg-[#F3ECE1]'
                        }`}
                      >
                        {val ? 'On' : 'Off'}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => handleStopOnExitBookChange(!stopOnExitBook)}
                  aria-pressed={stopOnExitBook}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap transition-colors ${
                    stopOnExitBook
                      ? 'bg-[#8A4A2B] border-[#8A4A2B] text-white'
                      : 'bg-white border-[#DFD5C7] text-[#241C16] hover:bg-[#F3ECE1]'
                  }`}
                  title="Toggle whether Text-to-Speech stops automatically when you tap Exit Book"
                >
                  <Power className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden md:inline">
                    Turn Off Automatically Upon Exiting Book: {stopOnExitBook ? 'On' : 'Off'}
                  </span>
                  <span className="md:hidden">
                    Stop on Exit: {stopOnExitBook ? 'On' : 'Off'}
                  </span>
                </button>

                <div
                  className="inline-flex items-center rounded-lg border bg-white p-0.5 pl-2 gap-0.5"
                  style={{ borderColor: '#DFD5C7' }}
                  role="group"
                  aria-label="Book Auto-Synchronisation Scrolling Switch"
                  title="Auto-Scroll: automatically scroll down or turn pages as Read Aloud speaks"
                >
                  <ArrowDownCircle
                    className={`w-3.5 h-3.5 shrink-0 mr-0.5 ${
                      autoScrollEnabled ? 'text-emerald-600' : 'text-slate-400'
                    }`}
                  />
                  <span className="text-[11px] font-semibold text-[#5E5044] mr-1">Auto-Scroll:</span>
                  {([true, false] as const).map((val) => {
                    const active = autoScrollEnabled === val;
                    return (
                      <button
                        key={val ? 'on' : 'off'}
                        type="button"
                        onClick={() => handleBookAutoScrollChange(val)}
                        aria-pressed={active}
                        className={`px-2 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                          active
                            ? val
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-slate-600 text-white'
                            : 'text-[#5E5044] hover:bg-[#F3ECE1]'
                        }`}
                      >
                        {val ? 'On' : 'Off'}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {currentBookHighlights.length > 0 && (
              <div
                className="flex items-center gap-1 px-2 py-1 rounded-lg border"
                style={{
                  borderColor: highlightFinderVisible ? '#D97706' : '#DFD5C7',
                  backgroundColor: highlightFinderVisible ? '#211B16' : '#FFFFFF',
                  color: highlightFinderVisible ? '#FAF5EC' : '#241C16',
                }}
              >
                <Highlighter className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="text-[11px] font-semibold tabular-nums">
                  {(() => {
                    const idx = currentBookHighlights.findIndex(
                      (h) => h.id === activeBookHighlightId
                    );
                    return idx >= 0
                      ? `${idx + 1}/${currentBookHighlights.length}`
                      : `${currentBookHighlights.length} HL`;
                  })()}
                </span>
                <button
                  type="button"
                  onClick={() => stepActiveBookHighlight(-1)}
                  className="px-1.5 py-0.5 rounded bg-black/10 hover:bg-black/20 text-[10px] font-bold cursor-pointer"
                  title="Previous highlighted passage"
                >
                  ←
                </button>
                <button
                  type="button"
                  onClick={() => stepActiveBookHighlight(1)}
                  className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold cursor-pointer"
                  title="Transport to next highlighted word/sentence"
                >
                  Next →
                </button>
                {highlightFinderVisible && (
                  <button
                    type="button"
                    onClick={() => {
                      setHighlightFinderVisible(false);
                      setActiveBookHighlightId(null);
                    }}
                    className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer"
                    title="Stay at this exact highlighted word"
                  >
                    Done
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Live Follow Along Reading Strip for Book Reader */}
        {activeSection === 'reading' && book && bookTtsSpeaking && bookFollowAlongState && (
          <div className="mt-2 pt-2 border-t border-[#DFD5C7] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400/25 border border-amber-500/40 text-[#5C3A16] text-[10px] font-bold uppercase tracking-wider shrink-0">
                <Highlighter className="w-3 h-3 text-amber-600" />
                {bookFollowAlongState.mode === 'word' ? 'Word Follow' : 'Sentence Follow'}
              </span>
              <div className="min-w-0 flex-1 truncate text-[#241C16]">
                {bookFollowAlongState.mode === 'word' ? (
                  <span className="inline-flex flex-wrap items-center gap-1">
                    {bookFollowAlongState.windowWords.map((item) => (
                      <span
                        key={item.index}
                        className={
                          item.isCurrentWord
                            ? 'px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-extrabold'
                            : item.isInCurrentSentence
                              ? 'text-[#241C16] font-medium'
                              : 'text-[#8C7D70]'
                        }
                      >
                        {item.word}
                      </span>
                    ))}
                  </span>
                ) : (
                  <mark className="px-2 py-0.5 rounded bg-amber-300/60 text-[#241C16] font-semibold">
                    {bookFollowAlongState.sentenceText}
                  </mark>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleBookAutoScrollChange(!autoScrollEnabled)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold cursor-pointer border ${
                  autoScrollEnabled
                    ? 'bg-emerald-500/20 border-emerald-600/40 text-emerald-900'
                    : 'bg-slate-200 border-slate-300 text-slate-700'
                }`}
              >
                Auto-Scroll: {autoScrollEnabled ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() => handleBookFollowAlongChange('off')}
                className="px-2 py-0.5 rounded-md bg-slate-700 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer"
              >
                Turn Highlight Off
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Inline In-Book Search Panel in Normal Book Tab */}
      {activeSection === 'reading' && book && showSearchSheet && (
        <div
          className="px-3 sm:px-5 py-2.5 border-b space-y-2 text-xs"
          style={{ backgroundColor: '#211B16', borderColor: '#362D25', color: '#F6EFE6' }}
        >
          <div className="max-w-3xl mx-auto flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#B8AA9B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={inBookSearchQuery}
                onChange={(e) => setInBookSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && inBookSearchMatches.length > 0) {
                    e.preventDefault();
                    jumpToInBookMatch(
                      e.shiftKey ? activeSearchMatchIdx - 1 : activeSearchMatchIdx + 1,
                      false
                    );
                  } else if (e.key === 'Escape') {
                    handleLockInBookSearchSpot();
                  }
                }}
                placeholder="Search words or phrases in this book…"
                className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-white/10 border border-white/15 text-[#F6EFE6] placeholder-[#A89A8B] focus:outline-none focus:border-[#E6A678]"
              />
              {inBookSearchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setInBookSearchQuery('');
                    setSearchHighlightVisible(false);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#B8AA9B] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {inBookSearchMatches.length > 0 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => jumpToInBookMatch(activeSearchMatchIdx - 1, false)}
                  className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                  title="Previous match"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-1.5 tabular-nums text-[#E4D9CC]">
                  {activeSearchMatchIdx + 1} / {inBookSearchMatches.length}
                </span>
                <button
                  type="button"
                  onClick={() => jumpToInBookMatch(activeSearchMatchIdx + 1, false)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold flex items-center gap-0.5 cursor-pointer"
                  title="Next match"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleLockInBookSearchSpot}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
              title="Lock in this spot and clear temporary highlight"
            >
              Done
            </button>
          </div>

          {inBookSearchQuery.trim().length >= 2 && (
            <div className="max-w-3xl mx-auto">
              {inBookSearchMatches.length > 0 ? (
                <div className="max-h-36 overflow-y-auto space-y-1">
                  {inBookSearchMatches.map((hit, idx) => (
                    <button
                      key={hit.id}
                      type="button"
                      onClick={() => jumpToInBookMatch(idx, false)}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg cursor-pointer ${
                        idx === activeSearchMatchIdx
                          ? 'bg-[#B5683A]/35 border border-[#E6A678]/50'
                          : 'bg-white/5 hover:bg-white/10'
                      }`}
                    >
                      <div className="font-semibold flex items-center justify-between gap-2">
                        <span className="truncate">
                          Sec {hit.chapterIndex + 1}: {hit.chapterTitle}
                        </span>
                        <span className="text-[11px] text-[#E6A678] shrink-0">
                          Page {hit.pageIndex + 1}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#C4B7A8] truncate">{hit.snippet}</div>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-[#B8AA9B]">
                  No matches found for "{inBookSearchQuery.trim()}" in this book.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Inline Highlighter Color Bar in Normal Book Tab when Highlighter Mode is ON */}
      {activeSection === 'reading' && book && highlighterMode && (
        <div
          className="px-3 sm:px-5 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{ backgroundColor: '#211B16', borderColor: '#362D25', color: '#F6EFE6' }}
        >
          <div className="flex items-center gap-2 flex-wrap">
            {(Object.keys(HIGHLIGHTER_COLORS) as HighlighterColorId[]).map((cId) => {
              const c = HIGHLIGHTER_COLORS[cId];
              const selected = highlighterTool === 'highlight' && highlighterColor === cId;
              return (
                <button
                  key={cId}
                  type="button"
                  onClick={() => {
                    setHighlighterTool('highlight');
                    setHighlighterColor(cId);
                  }}
                  className="px-2 py-1 rounded-lg border inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    borderColor: selected ? c.swatch : 'rgba(255,255,255,0.16)',
                    backgroundColor: selected ? 'rgba(255,255,255,0.14)' : 'transparent',
                  }}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-black/20"
                    style={{ backgroundColor: c.swatch }}
                  />
                  <span>{cId === 'yellow' ? 'Yellow' : cId === 'glacier' ? 'Glacier Blue' : c.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setHighlighterTool((t) => (t === 'erase' ? 'highlight' : 'erase'))}
              className={`px-2.5 py-1 rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer ${
                highlighterTool === 'erase' ? 'bg-red-500/80 text-white' : 'bg-white/10'
              }`}
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>Eraser</span>
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBookmarkRibbonHidden((v) => !v)}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 font-semibold cursor-pointer"
            >
              {bookmarkRibbonHidden ? 'Show Bookmark' : 'Make Bookmark Invisible'}
            </button>
            <button
              type="button"
              onClick={highlightCurrentSelection}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 font-semibold cursor-pointer"
            >
              Highlight Selected
            </button>
            <button
              type="button"
              onClick={() => setHighlighterMode(false)}
              className="px-3 py-1 rounded-lg bg-[#B5683A] text-white font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Normal Book Tab Main Area */}
      <div
        ref={stageContainerRef}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex flex-col items-center"
      >
        {isLoading && (
          <div className="my-12 text-sm font-semibold" style={{ color: '#8A4A2B' }}>
            Opening &amp; typesetting book…
          </div>
        )}

        {errorMsg && (
          <div className="my-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        {!isLoading && activeSection === 'reading' && book && activeChapter ? (
          <div className="w-full flex-1 flex flex-col items-center p-3 sm:p-5">
            {layoutMode === 'book'
              ? renderPaginatedBookStage(false)
              : renderScrollBookStage(false)}
          </div>
        ) : !isLoading && activeSection === 'settings' ? (
          renderReadingSettingsPane()
        ) : !isLoading && activeSection === 'bookmarks' ? (
          renderBookmarksPane()
        ) : !isLoading && activeSection === 'highlights' ? (
          renderHighlightsPane()
        ) : !isLoading ? (
          renderCenterBookShelf(false)
        ) : null}
      </div>

      {/* Full-Screen Illustration Lightbox */}
      {lightboxImage && isSafeImageSrc(lightboxImage.src) && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="absolute top-4 right-4 min-w-[44px] min-h-[44px] rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            title="Close full-size picture"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage.src}
            alt={lightboxImage.alt || 'Book Illustration'}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[85vh] object-contain rounded-xl shadow-2xl bg-white"
          />
          {lightboxImage.alt && (
            <p className="mt-3 text-xs text-[#E4D9CC] text-center max-w-2xl">
              {lightboxImage.alt}
            </p>
          )}
        </div>
      )}
      {/* Close All Book Tabs Confirmation Modal */}
      {showCloseAllBookTabsModal && (
        <div
          onClick={() => setShowCloseAllBookTabsModal(false)}
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-start sm:items-center justify-center p-4 pt-12 sm:pt-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">
                Are you sure you want to close all tabs?
              </h3>
              <button
                type="button"
                onClick={() => setShowCloseAllBookTabsModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Cancel closing all book tabs"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              This will close all{' '}
              <strong>
                {openBooks.length} open book tab{openBooks.length === 1 ? '' : 's'}
              </strong>
              . All of your books remain safely saved in your Library.
            </p>
            <div className="flex justify-end space-x-3">
              <button
                type="button"
                onClick={() => setShowCloseAllBookTabsModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-semibold text-slate-600 cursor-pointer"
              >
                No, Keep Open
              </button>
              <button
                type="button"
                onClick={clearAllOpenBookTabs}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold cursor-pointer shadow-sm"
              >
                Yes, Close All Tabs
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BookReaderView;
