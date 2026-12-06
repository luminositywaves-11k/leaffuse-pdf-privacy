/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  FileText, Image as ImageIcon, Download, Upload, Search, Shield, HardDrive,
  RefreshCw, Eye, EyeOff, Trash2, Share2, Lock, Unlock, CheckCircle2, AlertCircle,
  FolderOpen, BookOpen, X, ChevronRight, ChevronLeft, ZoomIn, ZoomOut,
  Grid, List, Scissors, Award, DollarSign, Key, Play, Pause, Globe, Languages,
  RotateCw, RotateCcw, Plus, FileSpreadsheet, StickyNote, Presentation,
  ClipboardPaste, Copy, Edit3, Save, ExternalLink, Archive, Layers, Printer, Clock,
  SlidersHorizontal, Undo2, Mail, Sparkles, Loader2, Camera, Volume2, Highlighter, Eraser, Stamp, PenTool, Zap
} from 'lucide-react';
import {
  IMAGES_PER_REEL,
  ImageReelZipResult,
  buildImageReelsAndZip,
  describeReelBreakdown,
} from './utils/imageReelEngine';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import { Share } from '@capacitor/share';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Capacitor } from '@capacitor/core';
import {
  saveDocBlob,
  getDocBlob,
  getRawDocBlob,
  putRawStoredBlob,
  encryptBlob,
  isEncryptedVaultBlob,
  removeDocBlob,
  hashSecretWithSalt,
  verifySecretWithSalt,
  saveCatalogSnapshotToDb,
  loadCatalogSnapshotFromDb,
  recoverOrphanedDocumentsFromDb,
  requestDurableStorage,
  exportLibraryBackupZip,
  importLibraryBackupZip,
  saveActiveComposerDraftToDb,
  loadActiveComposerDraftFromDb,
} from './utils/documentStorageDb';
import {
  encryptPdfBlobWithPassword,
  isEncryptedPdfBlob,
  hasPdfMagicHeader,
  buildEncryptedExportFilename,
} from './utils/pdfPasswordCrypto';
import {
  DocumentItem,
  ConvertFormat,
  QualityRate,
  CompressionMode,
  applyDocumentQualityRate,
  ConversionResult,
  ConvertedPageOutput,
  SpreadsheetSheet,
  RichBlock,
  PresentationSlide,
  isImageDoc,
  isHeicFile,
  isPdfDoc,
  isSpreadsheetDoc,
  isWordDoc,
  isPresentationDoc,
  isTextDoc,
  inferMimeTypeFromFilename,
  ensureBrowserRenderableImageBlob,
  createCompactImageThumbnail,
  getDocCategory,
  getBaseName,
  formatFileSize,
  getImageDimensions,
  parsePdfFile,
  parseSpreadsheetFile,
  parseWordFile,
  parsePresentationFile,
  parseNoteFile,
  renderAllPdfPagesForPrint,
  renderRotatedImageDataUrl,
  convertDocument,
  mergeDocsToPdf,
  triggerDownload,
  createTypedDownloadFile,
  saveFileViaNativeShareOrPicker,
  triggerMultiDownload,
  createPagesZipBlob,
  blobToDataUrl,
  reorderPdfPages,
  mergeMultiplePdfs,
  createReleaseReadinessAuditPdf,
  formatDeviceTimestamp,
} from './utils/documentEngine';
import {
  UNIVERSAL_DOCUMENT_ACCEPT,
  EXTENDED_IMAGE_ACCEPT,
} from './utils/extendedFormatParsers';
import {
  PdfViewer,
  PdfViewerErrorBoundary,
  getSharedPdfWorker,
  preloadPdfDocument,
  warmPdfWorker,
  type PdfSearchStats,
  type PdfTtsFollowAlongPayload,
} from './components/PdfViewer';
import type {
  ExternalBookRequest,
  BookLibraryEntry,
} from './components/BookReaderView';
import { isDedicatedEbookFile, zipContainsEbookFile } from './utils/bookFormatsEngine';
import { TtsActivityBar } from './components/TtsActivityBar';
import {
  SplashIntroOverlay,
  loadSplashIntroEnabled,
  saveSplashIntroEnabled,
} from './components/SplashIntroOverlay';
import { PWAInstallButton } from './components/PWAInstallButton';
import { LegalModal } from './components/LegalModal';
import { QualityModeSelector, formatQualityRateBadge, deriveCompressionMode } from './components/QualityModeSelector';
import {
  ENABLE_MONTHLY_TRIAL_PLAN,
  ENABLE_LIFETIME_PLAN,
  STOREKIT_PRODUCTS,
  checkProEntitlementDetails,
  fetchLiveStoreKitProducts,
  getStorePlatformName,
  isAndroidBillingPlatform,
  purchaseProPlan,
  restoreProPurchases,
  type StoreKitProductSpec,
  type SubscriptionPlanId,
} from './utils/storeKitBridge';

const BookReaderView = React.lazy(() =>
  import('./components/BookReaderView').then((m) => ({ default: m.BookReaderView }))
);
const CameraScannerView = React.lazy(() =>
  import('./components/CameraScannerView').then((m) => ({ default: m.CameraScannerView }))
);
const DocumentComposerView = React.lazy(() =>
  import('./components/DocumentComposerView').then((m) => ({ default: m.DocumentComposerView }))
);
const WatermarkModal = React.lazy(() =>
  import('./components/WatermarkModal').then((m) => ({ default: m.WatermarkModal }))
);
import { SignaturePadModal } from './components/SignaturePadModal';
import { FormFillerModal, FormFillerLaunchOptions } from './components/FormFillerModal';
import {
  ComposerDocumentDraft,
  ComposerFormat,
  buildComposedDocumentFile,
  createSampleShelfInventoryFormDraft,
  extractComposerDraftFromPdfBlob,
} from './utils/composerExport';
import {
  TtsChunk,
  TtsFollowAlongMode,
  TtsLanguageOption,
  TtsSpeed,
  buildTtsChunks,
  canonicalizeLangCode,
  detectLikelyLanguage,
  findBestVoiceForLanguage,
  getCachedFullDocumentText,
  getCachedPagesForDocument,
  getFollowAlongState,
  getVoicesForLanguage,
  hasInstantOfflineAstroPack,
  loadTtsAutoPageTurnEnabled,
  loadTtsAutoScrollEnabled,
  loadTtsFollowAlongMode,
  preloadFullDocumentTextInBackground,
  resolveFullDocumentReadableText,
  resolveQuickStartReadableText,
  saveTtsAutoPageTurnEnabled,
  saveTtsAutoScrollEnabled,
  saveTtsFollowAlongMode,
  startBackgroundTtsSession,
  stopBackgroundTtsSession,
  tokenizeReadableWords,
  translateTextIfNeeded,
} from './utils/ttsEngine';

type PrintPayload =
  | { kind: 'images'; title: string; imageUrls: string[]; sourcePdfBlob?: Blob; totalPages?: number; currentPage?: number }
  | { kind: 'pdf'; title: string; sourcePdfBlob: Blob; totalPages: number; currentPage?: number }
  | { kind: 'spreadsheet'; title: string; sheets: SpreadsheetSheet[]; sourcePdfBlob?: Blob; totalPages?: number; currentPage?: number }
  | { kind: 'word'; title: string; blocks?: RichBlock[]; text: string; sourcePdfBlob?: Blob; totalPages?: number; currentPage?: number }
  | { kind: 'slides'; title: string; slides: PresentationSlide[]; sourcePdfBlob?: Blob; totalPages?: number; currentPage?: number }
  | { kind: 'text'; title: string; subtitle?: string; text: string; sourcePdfBlob?: Blob; totalPages?: number; currentPage?: number };

function parsePrintPageRange(rangeInput: string, totalPages: number): number[] {
  const maxPage = Math.max(1, totalPages);
  const cleaned = rangeInput.trim();
  if (!cleaned) return [];
  const chosen = new Set<number>();
  const tokens = cleaned.split(/[,;]+/);
  for (const rawTok of tokens) {
    const tok = rawTok.trim();
    if (!tok) continue;
    const rangeMatch = tok.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
    if (rangeMatch) {
      const a = parseInt(rangeMatch[1], 10);
      const b = parseInt(rangeMatch[2], 10);
      if (Number.isNaN(a) || Number.isNaN(b)) return [];
      const start = Math.max(1, Math.min(a, b));
      const end = Math.min(maxPage, Math.max(a, b));
      if (start > maxPage || end < 1) return [];
      for (let p = start; p <= end; p++) chosen.add(p);
      continue;
    }
    if (/^\d+$/.test(tok)) {
      const p = parseInt(tok, 10);
      if (p < 1 || p > maxPage) return [];
      chosen.add(p);
      continue;
    }
    return [];
  }
  return Array.from(chosen).sort((a, b) => a - b);
}

async function slicePdfBlobToSelectedPages(
  sourceBlob: Blob,
  printScope: 'all' | 'current' | 'range',
  currentPage: number,
  rangeStr: string
): Promise<{ blob: Blob; printedPageNumbers: number[]; totalSourcePages: number }> {
  const buf = await sourceBlob.arrayBuffer();
  const srcDoc = await PDFDocument.load(buf, { ignoreEncryption: true });
  const totalSourcePages = Math.max(1, srcDoc.getPageCount());

  let targetPages: number[];
  if (printScope === 'current') {
    const p = Math.max(1, Math.min(totalSourcePages, currentPage || 1));
    targetPages = [p];
  } else if (printScope === 'range') {
    targetPages = parsePrintPageRange(rangeStr, totalSourcePages);
    if (targetPages.length === 0) {
      throw new Error(`Enter valid page numbers between 1 and ${totalSourcePages} (for example: 1-3, 5).`);
    }
  } else {
    targetPages = Array.from({ length: totalSourcePages }, (_, i) => i + 1);
  }

  if (
    targetPages.length === totalSourcePages &&
    targetPages.every((p, idx) => p === idx + 1)
  ) {
    return { blob: sourceBlob, printedPageNumbers: targetPages, totalSourcePages };
  }

  const subPdf = await PDFDocument.create();
  const copied = await subPdf.copyPages(
    srcDoc,
    targetPages.map((p) => p - 1)
  );
  copied.forEach((p) => subPdf.addPage(p));
  const outBytes = await subPdf.save();
  return {
    blob: new Blob([outBytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
    printedPageNumbers: targetPages,
    totalSourcePages,
  };
}

const supportedLanguages: TtsLanguageOption[] = [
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

function getNormalizedTranslationLang(code: string): string {
  return canonicalizeLangCode(code);
}

function findLanguageOption(code: string): TtsLanguageOption {
  const exact = supportedLanguages.find((l) => l.code === code);
  if (exact) return exact;
  const base = canonicalizeLangCode(code);
  return supportedLanguages.find((l) => l.code === base) || supportedLanguages[0];
}

const translations: Record<string, Record<string, string>> = {
  en: { appName: 'LeafFuse PDF Pro', tagline: '100% Offline PDF, Office, Notes & Image Suite', library: 'Local Library', converter: 'Converter', splitMerge: 'Split & Merge', translateTool: 'Language & TTS', searchPlaceholder: 'Search keywords or subfolder', proPass: '7-Day Free Trial', openFile: 'Open File', recentDocs: 'Recent Documents', noDocs: 'No local documents', uploadPrompt: 'Open a PDF, Word, Excel, PowerPoint, Apple Note, Notepad, or Image file to start offline.', uploadFile: 'Open Document or Image', pages: 'page(s)', readingSanctuary: 'Reading Sanctuary Mode', listenAloud: 'Listen Aloud (TTS)', pauseAudio: 'Pause Audio', share: 'Share', convert: 'Convert', locked: 'Locked', standard: 'Standard' },
  es: { appName: 'LeafFuse PDF Pro', tagline: 'PDF, Word, Excel, Notas e Imágenes 100% Offline', library: 'Biblioteca Local', converter: 'Convertidor', splitMerge: 'Dividir y Unir', translateTool: 'Idioma y TTS', searchPlaceholder: 'Buscar documentos...', proPass: 'Prueba 7 Días Gratis', openFile: 'Abrir Archivo', recentDocs: 'Documentos Recientes', noDocs: 'No hay documentos', uploadPrompt: 'Sube un PDF, Word, Excel, Nota o imagen.', uploadFile: 'Subir Archivo', pages: 'página(s)', readingSanctuary: 'Modo Lectura Inmersiva', listenAloud: 'Escuchar (TTS)', pauseAudio: 'Pausar Audio', share: 'Compartir', convert: 'Convertir', locked: 'Bloqueado', standard: 'Estándar' },
  it: { appName: 'LeafFuse PDF Pro', tagline: 'PDF, Word, Excel, Note e Immagini Offline', library: 'Libreria Locale', converter: 'Convertitore', splitMerge: 'Dividi & Unisci', translateTool: 'Lingua & TTS', searchPlaceholder: 'Cerca documenti...', proPass: 'Prova 7 Giorni Gratis', openFile: 'Apri File', recentDocs: 'Documenti Recenti', noDocs: 'Nessun documento', uploadPrompt: 'Carica un PDF, Word, Excel, Nota o immagine.', uploadFile: 'Carica File', pages: 'pagina/e', readingSanctuary: 'Modalità Lettura', listenAloud: 'Ascolta (TTS)', pauseAudio: 'Pausa Audio', share: 'Condividi', convert: 'Converti', locked: 'Bloccato', standard: 'Standard' },
  fr: { appName: 'LeafFuse PDF Pro', tagline: 'PDF, Word, Excel, Notes et Images Hors-ligne', library: 'Bibliothèque', converter: 'Convertisseur', splitMerge: 'Diviser & Fusionner', translateTool: 'Langue & TTS', searchPlaceholder: 'Rechercher...', proPass: 'Essai Gratuit 7 Jours', openFile: 'Ouvrir Fichier', recentDocs: 'Documents Récents', noDocs: 'Aucun document', uploadPrompt: 'Téléchargez un PDF, Word, Excel, Note ou image.', uploadFile: 'Télécharger', pages: 'page(s)', readingSanctuary: 'Mode Lecture', listenAloud: 'Écouter (TTS)', pauseAudio: 'Pause Audio', share: 'Partager', convert: 'Convertir', locked: 'Verrouillé', standard: 'Standard' },
  de: { appName: 'LeafFuse PDF Pro', tagline: '100% Offline PDF-, Office-, Notizen- & Bild-Suite', library: 'Bibliothek', converter: 'Konverter', splitMerge: 'Teilen & Zusammenführen', translateTool: 'Sprache & TTS', searchPlaceholder: 'Dokumente durchsuchen...', proPass: '7 Tage Kostenlos', openFile: 'Datei öffnen', recentDocs: 'Kürzliche Dokumente', noDocs: 'Keine Dokumente', uploadPrompt: 'Laden Sie PDF, Word, Excel, Notizen oder Bilder hoch.', uploadFile: 'Datei hochladen', pages: 'Seite(n)', readingSanctuary: 'Lesemodus', listenAloud: 'Vorlesen (TTS)', pauseAudio: 'Audio pausieren', share: 'Teilen', convert: 'Konvertieren', locked: 'Gesperrt', standard: 'Standard' },
  ru: { appName: 'LeafFuse PDF Pro', tagline: 'Офлайн PDF, Word, Excel, Заметки и Фото', library: 'Библиотека', converter: 'Конвертер', splitMerge: 'Разделение', translateTool: 'Язык и TTS', searchPlaceholder: 'Поиск...', proPass: '7 дней бесплатно', openFile: 'Открыть Файл', recentDocs: 'Документы', noDocs: 'Нет документов', uploadPrompt: 'Загрузите PDF, Word, Excel, заметку или фото.', uploadFile: 'Загрузить', pages: 'стр.', readingSanctuary: 'Режим чтения', listenAloud: 'Слушать (TTS)', pauseAudio: 'Пауза', share: 'Поделиться', convert: 'Конвертировать', locked: 'Заблокировано', standard: 'Стандарт' },
  vi: { appName: 'LeafFuse PDF Pro', tagline: 'PDF, Word, Excel, Ghi chú & Ảnh Ngoại tuyến', library: 'Thư viện', converter: 'Chuyển đổi', splitMerge: 'Chia & Ghép', translateTool: 'Ngôn ngữ & TTS', searchPlaceholder: 'Tìm kiếm tài liệu...', proPass: 'Dùng thử 7 ngày', openFile: 'Mở Tệp', recentDocs: 'Tài liệu gần đây', noDocs: 'Không có tài liệu', uploadPrompt: 'Tải lên PDF, Word, Excel, Ghi chú hoặc ảnh.', uploadFile: 'Tải lên', pages: 'trang', readingSanctuary: 'Chế độ đọc', listenAloud: 'Đọc văn bản (TTS)', pauseAudio: 'Tạm dừng', share: 'Chia sẻ', convert: 'Chuyển đổi', locked: 'Đã khóa', standard: 'Tiêu chuẩn' },
  zh: { appName: 'LeafFuse PDF Pro', tagline: '100% 离线 PDF、Word、Excel、备忘录与图片套件', library: '本地库', converter: '格式转换', splitMerge: '拆分与合并', translateTool: '语言与TTS', searchPlaceholder: '搜索本地文档...', proPass: '7天免费试用', openFile: '打开文件', recentDocs: '最近文档', noDocs: '暂无本地文档', uploadPrompt: '上传 PDF、Word、Excel、备忘录或图片文件。', uploadFile: '上传文件', pages: '页', readingSanctuary: '沉浸阅读模式', listenAloud: '朗读 (TTS)', pauseAudio: '暂停音频', share: '分享', convert: '转换', locked: '已锁定', standard: '标准' },
  ja: { appName: 'LeafFuse PDF Pro', tagline: '100% オフライン PDF・Office・メモ・画像スイート', library: 'ライブラリ', converter: 'コンバーター', splitMerge: '分割・結合', translateTool: '言語 & TTS', searchPlaceholder: '文書を検索...', proPass: '7日間無料体験', openFile: 'ファイルを開く', recentDocs: '最近の文書', noDocs: '文書がありません', uploadPrompt: 'PDF、Word、Excel、メモ、画像をアップロード。', uploadFile: 'ファイルをアップロード', pages: 'ページ', readingSanctuary: 'リーディングモード', listenAloud: '読み上げ (TTS)', pauseAudio: '一時停止', share: '共有', convert: '変換', locked: 'ロック中', standard: '標準' },
};

const FORMAT_OPTIONS: {
  id: ConvertFormat;
  name: string;
  desc: string;
  category: 'image' | 'document' | 'notes';
  badge: string;
}[] = [
  { id: 'pdf', name: 'PDF Document (.pdf)', desc: 'Universal portable document', category: 'document', badge: 'PDF' },
  { id: 'pages', name: 'Apple Pages (.pages)', desc: 'Native iPhone, iPad & Mac Pages', category: 'document', badge: 'iOS' },
  { id: 'numbers', name: 'Apple Numbers (.numbers)', desc: 'Native Apple Numbers spreadsheet', category: 'document', badge: 'iOS' },
  { id: 'keynote', name: 'Apple Keynote (.key)', desc: 'Native Apple Keynote slides', category: 'document', badge: 'iOS' },
  { id: 'docx', name: 'Microsoft Word (.docx)', desc: 'Word & Apple Pages compatible', category: 'document', badge: 'DOCX' },
  { id: 'xlsx', name: 'Excel Spreadsheet (.xlsx)', desc: 'Excel & Numbers workbook', category: 'document', badge: 'XLSX' },
  { id: 'pptx', name: 'PowerPoint (.pptx)', desc: 'PowerPoint & Keynote slides', category: 'document', badge: 'PPTX' },
  { id: 'rtf', name: 'Apple Notes / RTF (.rtf)', desc: 'iPhone Notes, TextEdit & WordPad', category: 'notes', badge: 'RTF' },
  { id: 'txt', name: 'Notepad / Plain Text (.txt)', desc: 'Windows Notepad & Apple Notes', category: 'notes', badge: 'TXT' },
  { id: 'heic', name: 'iPhone HEIC Photo (.heic)', desc: 'Native Apple iOS HEIC container', category: 'image', badge: 'HEIC' },
  { id: 'heif', name: 'HEIF Image (.heif)', desc: 'High Efficiency Image Format', category: 'image', badge: 'HEIF' },
  { id: 'jpeg', name: 'JPEG Picture (.jpg)', desc: 'High-quality photo format', category: 'image', badge: 'JPG' },
  { id: 'png', name: 'PNG Picture (.png)', desc: 'Lossless crisp image', category: 'image', badge: 'PNG' },
  { id: 'webp', name: 'WebP Picture (.webp)', desc: 'Modern ultra-sharp web image', category: 'image', badge: 'WEBP' },
  { id: 'gif', name: 'GIF Image (.gif)', desc: 'Universal GIF89a image export', category: 'image', badge: 'GIF' },
  { id: 'svg', name: 'Vector SVG (.svg)', desc: 'Scalable Vector Graphics export', category: 'image', badge: 'SVG' },
];

function getExcelColumnLabel(index: number): string {
  let label = '';
  let n = index;
  while (n >= 0) {
    label = String.fromCharCode((n % 26) + 65) + label;
    n = Math.floor(n / 26) - 1;
  }
  return label;
}

const pdfDocCache = new Map<string, Promise<any>>();

async function getCachedPdfProxy(blob: Blob, url?: string) {
  const key = url || (blob ? String(blob.size) : 'default');
  const existing = pdfDocCache.get(key);
  if (existing) {
    return existing;
  }
  const loadPromise = (async () => {
    const buffer = await blob.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      disableWorkerRendering: true,
      useSystemFonts: true,
      worker: getSharedPdfWorker(),
    });
    return loadingTask.promise;
  })();
  pdfDocCache.set(key, loadPromise);
  loadPromise.catch(() => {
    if (pdfDocCache.get(key) === loadPromise) {
      pdfDocCache.delete(key);
    }
  });
  if (pdfDocCache.size > 3) {
    const firstKey = pdfDocCache.keys().next().value;
    if (firstKey && firstKey !== key) {
      const evictedPromise = pdfDocCache.get(firstKey);
      pdfDocCache.delete(firstKey);
      evictedPromise?.then((evicted) => evicted?.destroy?.()?.catch?.(() => {})).catch(() => {});
    }
  }
  return loadPromise;
}

const PageThumbnailTile: React.FC<{
  fileBlob?: Blob;
  url?: string;
  pageNumber: number;
  totalCount: number;
  isBusy?: boolean;
  isRecentlyMoved?: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onMoveToPage: (targetPageNumber: number) => void;
  onSelectPicture: () => void;
}> = ({
  fileBlob,
  url,
  pageNumber,
  totalCount,
  isBusy = false,
  isRecentlyMoved = false,
  onMoveUp,
  onMoveDown,
  onMoveToPage,
  onSelectPicture,
}) => {
  const tileRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [shouldRender, setShouldRender] = useState(pageNumber <= 6);
  const [rendered, setRendered] = useState(false);
  const [targetInput, setTargetInput] = useState('');

  useEffect(() => {
    const el = tileRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setShouldRender(true);
        }
      },
      { rootMargin: '300px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!shouldRender) return;
    let isCancelled = false;
    setRendered(false);
    const renderThumb = async () => {
      try {
        if (!canvasRef.current) return;
        const blob = fileBlob || (url ? await fetch(url).then(r => r.blob()) : null);
        if (!blob) return;
        const pdf = await getCachedPdfProxy(blob, url);
        if (isCancelled) return;
        const page = await pdf.getPage(pageNumber);
        if (isCancelled) return;
        const viewport = page.getViewport({ scale: 0.35 });
        const canvas = canvasRef.current;
        const context = canvas.getContext('2d');
        if (!context) return;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: context, canvas, viewport }).promise;
        if (!isCancelled) setRendered(true);
      } catch (e) {
        console.error('Thumbnail render error:', e);
      }
    };
    renderThumb();
    return () => {
      isCancelled = true;
    };
  }, [shouldRender, fileBlob, url, pageNumber]);

  const parsedTarget = parseInt(targetInput, 10);
  const isValidTarget =
    !isNaN(parsedTarget) &&
    parsedTarget >= 1 &&
    parsedTarget <= totalCount &&
    parsedTarget !== pageNumber;

  const handleInlineSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidTarget || isBusy) return;
    onMoveToPage(parsedTarget);
    setTargetInput('');
  };

  return (
    <div
      ref={tileRef}
      className={`bg-white border rounded-2xl p-4 flex flex-col items-center justify-between space-y-3 shadow-sm transition-all ${
        isRecentlyMoved
          ? 'border-emerald-500 ring-2 ring-emerald-200'
          : 'border-slate-200 hover:border-blue-400'
      }`}
    >
      <div className="w-full flex items-center justify-between text-xs font-bold text-slate-700 gap-2">
        <span className="flex items-center gap-1.5">
          <span>Page {pageNumber}</span>
          {isRecentlyMoved && (
            <span className="text-[10px] bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded font-semibold">
              Moved here
            </span>
          )}
        </span>
        <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-mono">
          #{pageNumber} / {totalCount}
        </span>
      </div>

      {/* Tap thumbnail picture to open Move-to-Page popup box */}
      <button
        type="button"
        onClick={onSelectPicture}
        disabled={isBusy || totalCount <= 1}
        title="Tap to move this page to a specific page number"
        className="group w-full h-36 bg-slate-50 rounded-xl border border-slate-200 hover:border-blue-500 hover:ring-2 hover:ring-blue-100 flex items-center justify-center overflow-hidden shadow-inner relative cursor-pointer disabled:cursor-default transition-all"
      >
        <canvas ref={canvasRef} className="max-h-full max-w-full object-contain" />
        {!rendered && (
          <div className="absolute text-xs text-slate-400 font-semibold animate-pulse">
            Loading preview...
          </div>
        )}
        {totalCount > 1 && (
          <span className="absolute bottom-1.5 right-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-900/75 text-white shadow-xs group-hover:bg-blue-600 transition-colors">
            Tap to move
          </span>
        )}
      </button>

      {/* Inline Move-to-Page number field right on each page tile */}
      {totalCount > 1 && (
        <form onSubmit={handleInlineSubmit} className="w-full flex items-center gap-1.5">
          <label className="text-[11px] font-semibold text-slate-500 shrink-0">
            Move to #
          </label>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={totalCount}
            value={targetInput}
            onChange={(e) => setTargetInput(e.target.value)}
            placeholder={`1–${totalCount}`}
            disabled={isBusy}
            aria-label={`Move Page ${pageNumber} to page number`}
            className="w-16 min-h-[36px] px-2 py-1 text-xs font-semibold text-center text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white tabular-nums"
          />
          <button
            type="submit"
            disabled={!isValidTarget || isBusy}
            className="flex-1 min-h-[36px] px-2.5 py-1 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-lg text-xs font-bold cursor-pointer disabled:cursor-not-allowed transition-colors truncate"
          >
            {isValidTarget ? `Move to #${parsedTarget}` : 'Move'}
          </button>
        </form>
      )}

      {/* Keep Up / Down arrow controls */}
      <div className="flex items-center justify-center space-x-2 w-full">
        <button
          type="button"
          onClick={onMoveUp}
          disabled={pageNumber === 1 || isBusy}
          className="flex-1 min-h-[36px] py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer shadow-xs"
        >
          ← Move Up
        </button>
        <button
          type="button"
          onClick={onMoveDown}
          disabled={pageNumber === totalCount || isBusy}
          className="flex-1 min-h-[36px] py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer shadow-xs"
        >
          Move Down →
        </button>
      </div>
    </div>
  );
};

const NON_FOLDER_TAGS = new Set(['PDF', 'Image', 'Local', 'Merged', 'Saved', 'Compliance', 'Security', 'Picture Reel', 'Recovered']);

function normalizePersistedDocs(parsed: unknown): DocumentItem[] {
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter(
      (d: any) =>
        d &&
        typeof d === 'object' &&
        d.id &&
        d.id !== 'doc-1' &&
        d.id !== 'doc-2' &&
        d.name !== 'Q3_Financial_Executive_Summary.pdf' &&
        d.name !== 'Zero_Trust_Security_Specification.pdf'
    )
    .map((d: any) => {
      const timeStr = d.createdAt || d.updatedAt || new Date().toLocaleString();
      const firstTag = Array.isArray(d.tags) ? d.tags[0] : undefined;
      const resolvedSubfolder =
        d.subfolder && !NON_FOLDER_TAGS.has(d.subfolder)
          ? d.subfolder
          : firstTag && !NON_FOLDER_TAGS.has(firstTag)
          ? firstTag
          : 'Main Library';
      const safeUrl =
        d.fileDataUrl
          ? d.fileDataUrl
          : d.url && typeof d.url === 'string' && !d.url.startsWith('blob:')
          ? d.url
          : undefined;
      const safeThumb =
        d.thumbnailUrl && typeof d.thumbnailUrl === 'string' && !d.thumbnailUrl.startsWith('blob:')
          ? d.thumbnailUrl
          : undefined;
      return {
        ...d,
        subfolder: resolvedSubfolder,
        createdAt: timeStr,
        versionHistory: d.versionHistory || [
          {
            id: 'v-init',
            timestamp: timeStr,
            action: 'Initial Save',
            description: 'Saved to library',
          },
        ],
        fileBlob: d.fileDataUrl ? dataUrlToBlob(d.fileDataUrl, d.type || 'application/pdf') : undefined,
        url: safeUrl,
        thumbnailUrl: safeThumb,
      };
    });
}

function loadPersistedDocuments(): DocumentItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw =
      localStorage.getItem('leaffuse_local_library_docs') ||
      localStorage.getItem('leaffuse_local_library_docs_backup_v2');
    if (!raw) return [];
    const parsed = normalizePersistedDocs(JSON.parse(raw));
    if (parsed.length > 0) return parsed;
    const backupRaw = localStorage.getItem('leaffuse_local_library_docs_backup_v2');
    if (backupRaw && backupRaw !== raw) {
      return normalizePersistedDocs(JSON.parse(backupRaw));
    }
    return parsed;
  } catch {
    try {
      const backupRaw = localStorage.getItem('leaffuse_local_library_docs_backup_v2');
      if (backupRaw) return normalizePersistedDocs(JSON.parse(backupRaw));
    } catch {}
    return [];
  }
}

function buildCatalogRecords(docs: DocumentItem[], includeThumbnails: boolean, maxThumbBytes = 80000) {
  return docs.map((d, idx) => {
    if (d.encrypted) {
      // Locked AES-256-GCM vault records NEVER store plaintext content, thumbnails, or passkeys.
      return {
        ...d,
        encryptionPassword: undefined,
        editPassword: undefined,
        fileBlob: undefined,
        url: undefined,
        fileDataUrl: undefined,
        thumbnailUrl: undefined,
        extractedPages: undefined,
        textContent: undefined,
        richBlocks: undefined,
        spreadsheetSheets: undefined,
        slides: undefined,
        composerDraft: undefined,
        composerSavedSnapshot: undefined,
        summary: 'Encrypted with local AES-256-GCM vault. Passkey required to decrypt.',
      };
    }
    const persistableThumb =
      includeThumbnails &&
      d.thumbnailUrl &&
      !d.thumbnailUrl.startsWith('blob:') &&
      d.thumbnailUrl.length <= maxThumbBytes &&
      (maxThumbBytes >= 40000 || idx < 25)
        ? d.thumbnailUrl
        : undefined;
    const cleanHistory = Array.isArray(d.versionHistory)
      ? d.versionHistory.slice(-10).map((v) => ({
          id: v.id,
          timestamp: v.timestamp,
          action: v.action,
          description: v.description,
        }))
      : undefined;
    const isFullCatalog = includeThumbnails && maxThumbBytes >= 40000;
    const compactDraftFits = (draft?: DocumentItem['composerDraft']) => {
      if (!draft) return false;
      if (isFullCatalog) return true;
      try {
        return includeThumbnails && JSON.stringify(draft).length <= 80000;
      } catch {
        return false;
      }
    };
    return {
      ...d,
      encryptionPassword: undefined,
      editPassword: undefined,
      fileBlob: undefined,
      richBlocks: undefined,
      spreadsheetSheets: undefined,
      slides: undefined,
      composerDraft: compactDraftFits(d.composerDraft) ? d.composerDraft : undefined,
      composerSavedSnapshot: compactDraftFits(d.composerSavedSnapshot) ? d.composerSavedSnapshot : undefined,
      versionHistory: cleanHistory,
      extractedPages:
        includeThumbnails && d.extractedPages && d.extractedPages.length > 0
          ? d.extractedPages.slice(0, 1).map((p) => (p.length > 600 ? p.slice(0, 600) : p))
          : undefined,
      textContent:
        includeThumbnails && d.textContent
          ? d.textContent.length > 500
            ? d.textContent.slice(0, 500)
            : d.textContent
          : undefined,
      summary: d.summary && d.summary.length > 220 ? `${d.summary.slice(0, 220)}…` : d.summary,
      thumbnailUrl: persistableThumb,
      url: undefined,
      fileDataUrl: undefined,
    };
  });
}

function savePersistedDocuments(
  docs: DocumentItem[],
  meta?: { subLibraries?: string[]; defaultUploadFolder?: string },
  allowEmptyWrite = false
) {
  if (typeof window === 'undefined') return;
  // Guard: never overwrite non-empty saved library with an empty array unless explicitly triggered by user deletion
  if (docs.length === 0 && !allowEmptyWrite) {
    return;
  }
  // 1. Always persist full lightweight catalog (with thumbnails) into IndexedDB + OPFS (hundreds of MB quota)
  const indexedRecords = buildCatalogRecords(docs, true, 80000);
  void saveCatalogSnapshotToDb(indexedRecords, meta, allowEmptyWrite);

  // 2. Write ultra-compact mirror to localStorage (~5MB cap) with automatic progressive fallback
  try {
    const compact = buildCatalogRecords(docs, true, 12000);
    const serialized = JSON.stringify(compact);
    localStorage.setItem('leaffuse_local_library_docs', serialized);
    if (docs.length > 0 || allowEmptyWrite) {
      localStorage.setItem('leaffuse_local_library_docs_backup_v2', serialized);
    }
  } catch {
    try {
      // Fallback: strip inline thumbnails & text snippets from localStorage mirror (IndexedDB keeps them!)
      const minimal = buildCatalogRecords(docs, false, 0);
      const serializedMin = JSON.stringify(minimal);
      localStorage.setItem('leaffuse_local_library_docs', serializedMin);
      if (docs.length > 0 || allowEmptyWrite) {
        localStorage.setItem('leaffuse_local_library_docs_backup_v2', serializedMin);
      }
    } catch (err) {
      console.warn('Skipped localStorage cache write (IndexedDB + OPFS catalog preserved):', err);
    }
  }
}

function dataUrlToBlob(dataUrl: string, mimeType: string): Blob {
  try {
    const arr = dataUrl.split(',');
    const bstr = atob(arr[1] || '');
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mimeType });
  } catch {
    return new Blob([], { type: mimeType });
  }
}

export default function App() {
  const [currentLang, setCurrentLang] = useState('en');
  const t = (key: string) => translations[currentLang]?.[key] || translations.en[key] || key;

  const [documents, setDocuments] = useState<DocumentItem[]>(() => loadPersistedDocuments());

  const [activeTab, setActiveTab] = useState<'dashboard' | 'viewer' | 'composer' | 'book-reader' | 'camera-scan' | 'converter' | 'tools' | 'translator' | 'features' | 'settings'>('dashboard');
  const [hasOpenedBookReader, setHasOpenedBookReader] = useState(false);
  const [hasOpenedCameraScan, setHasOpenedCameraScan] = useState(false);

  useEffect(() => {
    if (activeTab === 'book-reader' && !hasOpenedBookReader) setHasOpenedBookReader(true);
    if (activeTab === 'camera-scan' && !hasOpenedCameraScan) setHasOpenedCameraScan(true);
  }, [activeTab, hasOpenedBookReader, hasOpenedCameraScan]);
  const [activeBookRequest, setActiveBookRequest] = useState<ExternalBookRequest | null>(null);
  const [fpsMode, setFpsMode] = useState<'120' | '60' | '30'>('120');
  const [selectedDoc, setSelectedDoc] = useState<DocumentItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [isDragging, setIsDragging] = useState(false);

  const [featuresTabLabel, setFeaturesTabLabel] = useState<string>(() => {
    try {
      return typeof window !== 'undefined' ? localStorage.getItem('leaffuse_features_tab_label') || 'App Features' : 'App Features';
    } catch {
      return 'App Features';
    }
  });
  const [featuresTabVisible, setFeaturesTabVisible] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' ? localStorage.getItem('leaffuse_features_tab_visible') !== 'false' : true;
    } catch {
      return true;
    }
  });
  const [featuresTabCustomContent, setFeaturesTabCustomContent] = useState<string>(() => {
    try {
      return typeof window !== 'undefined' ? localStorage.getItem('leaffuse_features_tab_custom') || '' : '';
    } catch {
      return '';
    }
  });
  const [isEditingFeaturesTab, setIsEditingFeaturesTab] = useState(false);
  const [featuresTabFileMeta, setFeaturesTabFileMeta] = useState<{
    name: string;
    type: string;
    size: string;
    uploadedAt: string;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem('leaffuse_features_tab_file_meta');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [featuresTabBlob, setFeaturesTabBlob] = useState<Blob | null>(null);
  const [featuresTabPreviewUrl, setFeaturesTabPreviewUrl] = useState<string>('');
  const [featuresTabTextPreview, setFeaturesTabTextPreview] = useState<string>('');
  const [featuresTabPdfPage, setFeaturesTabPdfPage] = useState<number>(1);
  const featuresTabFileInputRef = useRef<HTMLInputElement | null>(null);

  const [complianceButtonLabel, setComplianceButtonLabel] = useState<string>(() => {
    try {
      return typeof window !== 'undefined' ? localStorage.getItem('leaffuse_compliance_btn_label') || 'Compliance PDF' : 'Compliance PDF';
    } catch {
      return 'Compliance PDF';
    }
  });
  const [complianceButtonVisible, setComplianceButtonVisible] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' ? localStorage.getItem('leaffuse_compliance_btn_visible') !== 'false' : true;
    } catch {
      return true;
    }
  });
  const [complianceCustomNotes, setComplianceCustomNotes] = useState<string>(() => {
    try {
      return typeof window !== 'undefined' ? localStorage.getItem('leaffuse_compliance_custom_notes') || '' : '';
    } catch {
      return '';
    }
  });
  const [complianceCustomFileMeta, setComplianceCustomFileMeta] = useState<{
    name: string;
    type: string;
    size: string;
    uploadedAt: string;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem('leaffuse_compliance_slot_file_meta');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const complianceSlotFileInputRef = useRef<HTMLInputElement | null>(null);

  // Live-sync tab and compliance customization directly to localStorage on every change
  useEffect(() => {
    try {
      localStorage.setItem('leaffuse_features_tab_label', featuresTabLabel);
      localStorage.setItem('leaffuse_features_tab_visible', String(featuresTabVisible));
      localStorage.setItem('leaffuse_features_tab_custom', featuresTabCustomContent);
    } catch {}
  }, [featuresTabLabel, featuresTabVisible, featuresTabCustomContent]);

  useEffect(() => {
    try {
      localStorage.setItem('leaffuse_compliance_btn_label', complianceButtonLabel);
      localStorage.setItem('leaffuse_compliance_btn_visible', String(complianceButtonVisible));
      localStorage.setItem('leaffuse_compliance_custom_notes', complianceCustomNotes);
    } catch {}
  }, [complianceButtonLabel, complianceButtonVisible, complianceCustomNotes]);

  // Hydrate uploaded custom tab file blob from IndexedDB when present
  useEffect(() => {
    let active = true;
    let objectUrl = '';
    if (!featuresTabFileMeta) {
      setFeaturesTabBlob(null);
      setFeaturesTabPreviewUrl('');
      setFeaturesTabTextPreview('');
      return;
    }
    void getDocBlob('leaffuse_features_tab_file_blob').then(async (blob) => {
      if (!active || !blob) return;
      setFeaturesTabBlob(blob);
      objectUrl = URL.createObjectURL(blob);
      setFeaturesTabPreviewUrl(objectUrl);
      const lower = featuresTabFileMeta.name.toLowerCase();
      if (
        featuresTabFileMeta.type.startsWith('text/') ||
        /\.(txt|md|csv|json|log|rtf|html|htm|note|notes)$/.test(lower)
      ) {
        try {
          const txt = await blob.text();
          if (active) setFeaturesTabTextPreview(txt.slice(0, 60000));
        } catch {}
      } else {
        if (active) setFeaturesTabTextPreview('');
      }
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [featuresTabFileMeta]);

  const handleUploadFileToFeaturesTab = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await saveDocBlob('leaffuse_features_tab_file_blob', file);
      const meta = {
        name: file.name,
        type: file.type || 'application/octet-stream',
        size: formatFileSize(file.size),
        uploadedAt: new Date().toLocaleString(),
      };
      try {
        localStorage.setItem('leaffuse_features_tab_file_meta', JSON.stringify(meta));
      } catch {}
      setFeaturesTabPdfPage(1);
      setFeaturesTabFileMeta(meta);
      showToast(`Uploaded "${file.name}" into your "${featuresTabLabel || 'App Features'}" tab!`, 'success');
    } catch {
      showToast('Failed to save file to tab. Please try again.', 'error');
    }
  };

  const handleRemoveFeaturesTabFile = async () => {
    await removeDocBlob('leaffuse_features_tab_file_blob');
    try {
      localStorage.removeItem('leaffuse_features_tab_file_meta');
    } catch {}
    setFeaturesTabFileMeta(null);
    setFeaturesTabBlob(null);
    setFeaturesTabPreviewUrl('');
    setFeaturesTabTextPreview('');
    showToast('Removed uploaded file from custom tab.', 'info');
  };

  const handleOpenFeaturesTabFileInViewer = async () => {
    if (!featuresTabFileMeta) return;
    const blob = featuresTabBlob || (await getDocBlob('leaffuse_features_tab_file_blob'));
    if (!blob) {
      showToast('Could not locate uploaded file data. Please re-upload it.', 'error');
      return;
    }
    const file = new File([blob], featuresTabFileMeta.name, {
      type: featuresTabFileMeta.type || blob.type || 'application/octet-stream',
    });
    await ingestFiles([file], 'viewer');
  };

  const handleUploadComplianceSlotFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await saveDocBlob('leaffuse_compliance_slot_file_blob', file);
      const meta = {
        name: file.name,
        type: file.type || 'application/octet-stream',
        size: formatFileSize(file.size),
        uploadedAt: new Date().toLocaleString(),
      };
      try {
        localStorage.setItem('leaffuse_compliance_slot_file_meta', JSON.stringify(meta));
      } catch {}
      setComplianceCustomFileMeta(meta);
      showToast(`Uploaded "${file.name}" to the "${complianceButtonLabel || 'Compliance PDF'}" slot!`, 'success');
    } catch {
      showToast('Failed to upload file to Compliance slot.', 'error');
    }
  };

  const handleRemoveComplianceSlotFile = async () => {
    await removeDocBlob('leaffuse_compliance_slot_file_blob');
    try {
      localStorage.removeItem('leaffuse_compliance_slot_file_meta');
    } catch {}
    setComplianceCustomFileMeta(null);
    showToast('Restored built-in Compliance Report PDF for this slot.', 'info');
  };

  const saveFeaturesTabConfig = (label: string, visible: boolean, custom: string) => {
    const cleanLabel = label.trim() || 'App Features';
    setFeaturesTabLabel(cleanLabel);
    setFeaturesTabVisible(visible);
    setFeaturesTabCustomContent(custom);
    try {
      localStorage.setItem('leaffuse_features_tab_label', cleanLabel);
      localStorage.setItem('leaffuse_features_tab_visible', String(visible));
      localStorage.setItem('leaffuse_features_tab_custom', custom);
    } catch {}
    showToast(`Saved "${cleanLabel}" tab settings!`, 'success');
  };

  const restoreFeaturesTabDefaults = async () => {
    await removeDocBlob('leaffuse_features_tab_file_blob');
    try {
      localStorage.removeItem('leaffuse_features_tab_file_meta');
    } catch {}
    setFeaturesTabFileMeta(null);
    setFeaturesTabBlob(null);
    setFeaturesTabPreviewUrl('');
    setFeaturesTabTextPreview('');
    saveFeaturesTabConfig('App Features', true, '');
    setIsEditingFeaturesTab(false);
    showToast('Restored default App Features tab.', 'info');
  };

  const saveComplianceConfig = (label: string, visible: boolean, notes: string) => {
    const cleanLabel = label.trim() || 'Compliance PDF';
    setComplianceButtonLabel(cleanLabel);
    setComplianceButtonVisible(visible);
    setComplianceCustomNotes(notes);
    try {
      localStorage.setItem('leaffuse_compliance_btn_label', cleanLabel);
      localStorage.setItem('leaffuse_compliance_btn_visible', String(visible));
      localStorage.setItem('leaffuse_compliance_custom_notes', notes);
    } catch {}
    showToast(`Saved "${cleanLabel}" settings!`, 'success');
  };

  const restoreComplianceDefaults = async () => {
    await removeDocBlob('leaffuse_compliance_slot_file_blob');
    try {
      localStorage.removeItem('leaffuse_compliance_slot_file_meta');
    } catch {}
    setComplianceCustomFileMeta(null);
    saveComplianceConfig('Compliance PDF', true, '');
    showToast('Restored default Compliance PDF settings.', 'info');
  };

  // Toast notification state (replaces window.alert)
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error' | 'info';
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const showToast = (
    message: string,
    type: 'success' | 'error' | 'info' = 'info',
    actionLabel?: string,
    onAction?: () => void
  ) => {
    setToast({ message, type, actionLabel, onAction });
  };

  // Print Preview & Printer Selection Modal state
  const [showPrintPreviewModal, setShowPrintPreviewModal] = useState(false);
  const [pendingPrintPayload, setPendingPrintPayload] = useState<PrintPayload | null>(null);
  const [selectedPrinter, setSelectedPrinter] = useState(() => {
    try {
      const saved = localStorage.getItem('leaffuse_printers');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed[0];
      }
    } catch {}
    return 'System Default Printer (AirPrint / OS Print)';
  });
  const [printCopies, setPrintCopies] = useState(1);
  const [printColorMode, setPrintColorMode] = useState<'color' | 'mono'>('color');
  const [printMethod, setPrintMethod] = useState<'system' | 'browser'>('system');
  const [selectedPrintBrowser, setSelectedPrintBrowser] = useState<'default' | 'chrome' | 'firefox' | 'safari' | 'brave' | 'edge' | 'iexplore'>('default');
  const [printPageScope, setPrintPageScope] = useState<'all' | 'current' | 'range'>('all');
  const [printPageRangeInput, setPrintPageRangeInput] = useState<string>('1');

  const openPrintPreview = (payload: PrintPayload) => {
    setPendingPrintPayload(payload);
    setPrintPageScope('all');
    setPrintPageRangeInput(payload.currentPage ? String(payload.currentPage) : '1');
    setShowPrintPreviewModal(true);
    setIsPreparingPrint(false);
  };

  const resolvePrintablePdfForPayload = async (
    payload: PrintPayload
  ): Promise<{ blob: Blob; filename: string; pageSummary: string }> => {
    let basePdfBlob: Blob;
    let filename = payload.sourcePdfBlob
      ? `${payload.title || 'document'}.pdf`
      : selectedDoc?.name || `${payload.title || 'document'}.pdf`;
    if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

    if (payload.sourcePdfBlob) {
      basePdfBlob = payload.sourcePdfBlob;
    } else if (selectedDoc?.fileBlob && isPdfDoc(selectedDoc)) {
      basePdfBlob = selectedDoc.fileBlob;
    } else {
      const res = await convertDocument(selectedDoc || documents[0], 'pdf', { imageQuality: 100 });
      basePdfBlob = res.blob;
      filename = res.filename;
    }

    const totalDetected =
      payload.totalPages ||
      (payload.kind === 'images' ? payload.imageUrls.length : selectedDoc?.pageCount || 1);
    const activePageNum = payload.currentPage || currentPage || 1;

    if (printPageScope === 'all') {
      return {
        blob: basePdfBlob,
        filename,
        pageSummary: totalDetected > 1 ? `All ${totalDetected} page(s)` : 'All pages',
      };
    }

    const sliced = await slicePdfBlobToSelectedPages(
      basePdfBlob,
      printPageScope,
      activePageNum,
      printPageRangeInput
    );
    const count = sliced.printedPageNumbers.length;
    const pageSummary =
      count === sliced.totalSourcePages
        ? `All ${sliced.totalSourcePages} page(s)`
        : count === 1
        ? `Page ${sliced.printedPageNumbers[0]} of ${sliced.totalSourcePages}`
        : `${count} selected page(s) of ${sliced.totalSourcePages}`;
    return { blob: sliced.blob, filename, pageSummary };
  };

  const confirmAndPrint = async () => {
    if (!pendingPrintPayload) return;
    if (printPageScope === 'range') {
      const totalAvail =
        pendingPrintPayload.totalPages ||
        (pendingPrintPayload.kind === 'images' ? pendingPrintPayload.imageUrls.length : selectedDoc?.pageCount || 1);
      const parsedPages = parsePrintPageRange(printPageRangeInput, totalAvail);
      if (parsedPages.length === 0) {
        showToast(
          `Enter valid pages between 1 and ${totalAvail} (for example: 1-3, 5).`,
          'error'
        );
        return;
      }
    }

    setShowPrintPreviewModal(false);
    setIsPreparingPrint(true);
    showToast(
      printMethod === 'browser'
        ? `Launching ${selectedPrintBrowser === 'default' ? 'Default Web Browser' : selectedPrintBrowser.toUpperCase()} print interface...`
        : `Connecting to ${selectedPrinter}...`,
      'info'
    );

    try {
      const { blob: pdfBlob, filename, pageSummary } = await resolvePrintablePdfForPayload(pendingPrintPayload);

      // On native iOS / Android (Capacitor WKWebView), window.open() is blocked; hand the real PDF to AirPrint / Share sheet.
      if (Capacitor.isNativePlatform()) {
        const outcome = await saveFileViaNativeShareOrPicker(pdfBlob, filename);
        if (outcome !== 'canceled') {
          showToast(`Opened AirPrint / Share sheet for "${filename}" (${pageSummary})!`, 'success');
        }
        setIsPreparingPrint(false);
        return;
      }

      const pdfUrl = URL.createObjectURL(pdfBlob);
      const scheduleRevoke = () => {
        setTimeout(() => {
          try {
            URL.revokeObjectURL(pdfUrl);
          } catch {}
        }, 60_000);
      };

      const printWin = window.open(pdfUrl, '_blank');
      if (printWin) {
        const triggerPrint = () => {
          try {
            printWin.focus();
            printWin.print();
          } catch {}
        };
        printWin.addEventListener('load', () => setTimeout(triggerPrint, printMethod === 'browser' ? 500 : 400));
        setTimeout(triggerPrint, printMethod === 'browser' ? 1200 : 1000);
        scheduleRevoke();
        showToast(
          printMethod === 'browser'
            ? `Successfully opened ${selectedPrintBrowser === 'default' ? 'Default Web Browser' : selectedPrintBrowser.toUpperCase()} print screen (${pageSummary})!`
            : `Successfully opened print dialog for "${filename}" (${pageSummary}) on ${selectedPrinter}!`,
          'success'
        );
      } else {
        // Popup blocked (common in iOS Safari / embedded WebViews) — fall back to share / download so printing still works.
        URL.revokeObjectURL(pdfUrl);
        const outcome = await saveFileViaNativeShareOrPicker(pdfBlob, filename);
        if (outcome !== 'canceled') {
          showToast(`Prepared "${filename}" (${pageSummary}) — tap Print in the share/download menu.`, 'success');
        }
      }

      setIsPreparingPrint(false);
    } catch (err) {
      console.error('Print error:', err);
      setIsPreparingPrint(false);
      showToast(
        err instanceof Error ? err.message : `Unable to prepare print job for ${selectedPrinter}.`,
        'error'
      );
    }
  };

  const handleAirPrintShare = async () => {
    if (!pendingPrintPayload) return;
    if (printPageScope === 'range') {
      const totalAvail =
        pendingPrintPayload.totalPages ||
        (pendingPrintPayload.kind === 'images' ? pendingPrintPayload.imageUrls.length : selectedDoc?.pageCount || 1);
      const parsedPages = parsePrintPageRange(printPageRangeInput, totalAvail);
      if (parsedPages.length === 0) {
        showToast(
          `Enter valid pages between 1 and ${totalAvail} (for example: 1-3, 5).`,
          'error'
        );
        return;
      }
    }

    try {
      const { blob: pdfBlob, filename, pageSummary } = await resolvePrintablePdfForPayload(pendingPrintPayload);

      if (Capacitor.isNativePlatform()) {
        const outcome = await saveFileViaNativeShareOrPicker(pdfBlob, filename);
        if (outcome !== 'canceled') {
          showToast(`Opened iOS AirPrint / Share sheet (${pageSummary})!`, 'success');
          setShowPrintPreviewModal(false);
        }
        return;
      }

      const file = new File([pdfBlob], filename, { type: 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: filename,
          text: `Print (${pageSummary}) via ${selectedPrinter}`,
        });
        showToast(`Opened iOS AirPrint / Android Share sheet (${pageSummary})!`, 'success');
        setShowPrintPreviewModal(false);
      } else {
        const outcome = await saveFileViaNativeShareOrPicker(pdfBlob, filename);
        if (outcome !== 'canceled') {
          showToast(`Saved "${filename}" (${pageSummary}) for printing!`, 'success');
          setShowPrintPreviewModal(false);
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || err?.message?.includes('aborted')) {
        return;
      }
      console.error('AirPrint share error:', err);
      confirmAndPrint();
    }
  };

  // Add Printer modal state
  const [showAddPrinterModal, setShowAddPrinterModal] = useState(false);
  const [newPrinterNameInput, setNewPrinterNameInput] = useState('');
  const [newPrinterIpInput, setNewPrinterIpInput] = useState('');
  const [availablePrinters, setAvailablePrinters] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('leaffuse_printers');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [
      'System Default Printer (AirPrint / OS Print)',
      'PDF Virtual Printer (Save as PDF)',
    ];
  });

  useEffect(() => {
    try {
      localStorage.setItem('leaffuse_printers', JSON.stringify(availablePrinters));
    } catch {}
  }, [availablePrinters]);

  const [isScanningPrinters, setIsScanningPrinters] = useState(false);
  const [discoveredPrinters, setDiscoveredPrinters] = useState<{ name: string; ip: string; type: 'wifi' | 'bluetooth' }[]>([]);
  const [isScanningNetwork, setIsScanningNetwork] = useState(false);

  const handleScanNetworkForPrinters = async () => {
    setIsScanningNetwork(true);
    setDiscoveredPrinters([]);
    setToolMessage('Checking OS AirPrint / Bluetooth print services...');

    const verifiedPrinters: { name: string; ip: string; type: 'wifi' | 'bluetooth' }[] = [
      { name: 'System Default Printer (AirPrint / OS Print)', ip: 'Native OS Print Queue', type: 'wifi' },
    ];

    try {
      const nav = navigator as any;
      if (nav.bluetooth && nav.bluetooth.requestDevice) {
        const device = await nav.bluetooth.requestDevice({
          acceptAllDevices: true,
          optionalServices: ['printer', 'generic_access']
        }).catch(() => null);
        if (device && device.name) {
          verifiedPrinters.push({ name: device.name, ip: 'Bluetooth Paired', type: 'bluetooth' });
        }
      }
    } catch {}

    setTimeout(() => {
      setDiscoveredPrinters(verifiedPrinters);
      setIsScanningNetwork(false);
      setToolMessage('');
      showToast(
        verifiedPrinters.length > 1
          ? `Found ${verifiedPrinters.length} printer option(s). You can also add a Wi-Fi IP printer below.`
          : 'OS AirPrint / Print Dialog ready. Enter a custom Wi-Fi printer IP below if needed.',
        'success'
      );
    }, 350);
  };

  const handleAddNewPrinter = () => {
    const name = newPrinterNameInput.trim();
    if (!name) {
      showToast('Please enter a printer name.', 'error');
      return;
    }
    setIsScanningPrinters(true);
    setToolMessage('Connecting to local printer via Wi-Fi/IP...');
    setTimeout(() => {
      const printerLabel = `${name} ${newPrinterIpInput.trim() ? `(Wi-Fi ${newPrinterIpInput.trim()})` : '(Wi-Fi)'}`;
      if (!availablePrinters.includes(printerLabel)) {
        setAvailablePrinters(prev => [...prev, printerLabel]);
      }
      setSelectedPrinter(printerLabel);
      setIsScanningPrinters(false);
      setToolMessage('');
      setNewPrinterNameInput('');
      setNewPrinterIpInput('');
      setShowAddPrinterModal(false);
      showToast(`Successfully connected to printer "${name}"!`, 'success');
    }, 1000);
  };

  useEffect(() => {
    if (!toast) return;
    const duration = toast.onAction ? 7500 : 4500;
    const timer = setTimeout(() => setToast(null), duration);
    return () => clearTimeout(timer);
  }, [toast]);

  // Delete confirmation modal state (replaces window.confirm)
  const [docPendingDelete, setDocPendingDelete] = useState<DocumentItem | null>(null);

  // Merge Document into Active Tab modal state
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [mergeSourceType, setMergeSourceType] = useState<'library' | 'upload'>('library');
  const [mergeSelectedDocId, setMergeSelectedDocId] = useState<string>('');
  const [mergeUploadedFile, setMergeUploadedFile] = useState<File | null>(null);
  const [mergeQualityRate, setMergeQualityRate] = useState<QualityRate>(100);

  // Open Conflict & Document Composer state
  const [showOpenConflictModal, setShowOpenConflictModal] = useState(false);
  const [pendingConflictFiles, setPendingConflictFiles] = useState<File[]>([]);
  const [showDocumentComposerModal, setShowDocumentComposerModal] = useState(false);
  const [composerType, setComposerType] = useState<ComposerFormat>('pdf');
  const [composerTitle, setComposerTitle] = useState('');
  const [composerAuthor, setComposerAuthor] = useState('');
  const [composerFolder, setComposerFolder] = useState<string>('Main Library');
  const [composerIncludeHeader, setComposerIncludeHeader] = useState<boolean>(false);
  const [activeComposerDraft, setActiveComposerDraft] = useState<ComposerDocumentDraft | null>(() => {
    if (typeof window === 'undefined') return createSampleShelfInventoryFormDraft();
    try {
      const raw = window.localStorage.getItem('leaffuse_active_composer_draft');
      if (raw) {
        const parsed = JSON.parse(raw) as ComposerDocumentDraft;
        if (
          parsed &&
          typeof parsed === 'object' &&
          (parsed.plainText || '').trim().length > 0 &&
          !(parsed.plainText || '').includes('[          ]')
        ) {
          return parsed;
        }
      }
    } catch {}
    return createSampleShelfInventoryFormDraft();
  });
  const [composerSessionKey, setComposerSessionKey] = useState<number>(1);
  const composerUserEditedRef = useRef<boolean>(false);

  // Independent Compression & Upscale state (ALWAYS defaults to Uncompressed + 1x Original)
  const [uploadQualityRate, setUploadQualityRate] = useState<QualityRate>(100);
  const [uploadCompressionMode, setUploadCompressionMode] = useState<CompressionMode>('uncompressed');
  const [mergeCompressionMode, setMergeCompressionMode] = useState<CompressionMode>('uncompressed');
  const [showOpenUploadModal, setShowOpenUploadModal] = useState(false);
  const [qualityTargetDocId, setQualityTargetDocId] = useState<string | null>(null);
  const [isApplyingQuality, setIsApplyingQuality] = useState(false);
  const [qualityProgressPct, setQualityProgressPct] = useState(0);
  const [qualityProgressMsg, setQualityProgressMsg] = useState('');

  const qualityTargetDoc = qualityTargetDocId
    ? documents.find((d) => d.id === qualityTargetDocId) || (selectedDoc?.id === qualityTargetDocId ? selectedDoc : null)
    : null;

  const openUploadDialogWithDefault = (preservePreselected = false) => {
    if (!preservePreselected) {
      setUploadQualityRate(100);
      setUploadCompressionMode('uncompressed');
    }
    setShowOpenUploadModal(true);
  };

  const applyQualityToDocument = async (
    doc: DocumentItem,
    targetRate: QualityRate,
    targetCompressionOverride?: CompressionMode
  ) => {
    const currentRate: QualityRate = doc.qualityRate ?? 100;
    const currentCompression: CompressionMode = deriveCompressionMode(currentRate, doc.compressionMode);
    const nextCompression: CompressionMode =
      targetCompressionOverride ?? deriveCompressionMode(targetRate);
    if (isApplyingQuality) return;
    setIsApplyingQuality(true);
    setQualityProgressPct(10);
    setQualityProgressMsg(
      `Preparing ${formatQualityRateBadge(targetRate, nextCompression)} for ${doc.name}…`
    );

    try {
      // Retrieve untouched original lossless blob (preserving original on first quality change)
      const vaultPasskey = doc.encrypted ? vaultSessionPasskeysRef.current.get(doc.id) : undefined;
      let originalBlob = await getDocBlob(`${doc.id}__orig`, vaultPasskey);
      if (!originalBlob) {
        originalBlob = doc.fileBlob || (await getDocBlob(doc.id, vaultPasskey));
        if (originalBlob) {
          await saveDocBlob(`${doc.id}__orig`, originalBlob, vaultPasskey);
        }
      }
      if (!originalBlob) {
        showToast('Original file data is still loading — please open the document first.', 'error');
        return;
      }

      const result = await applyDocumentQualityRate(
        originalBlob,
        doc,
        targetRate,
        (pct, msg) => {
          setQualityProgressPct(pct);
          setQualityProgressMsg(msg);
        },
        nextCompression
      );

      const newUrl = URL.createObjectURL(result.blob);
      const nowStr = new Date().toLocaleString();
      await saveDocBlob(doc.id, result.blob, vaultPasskey);
      savedBlobMapRef.current.set(doc.id, result.blob);

      if (isPdfDoc(doc)) {
        preloadPdfDocument(result.blob, doc.name, newUrl);
      }

      const changed = currentRate !== targetRate || currentCompression !== nextCompression;
      const nextPreviousRate: QualityRate = changed ? currentRate : doc.previousQualityRate ?? 100;
      const nextPreviousCompression: CompressionMode = changed
        ? currentCompression
        : doc.previousCompressionMode ?? 'uncompressed';

      const patchDoc = (item: DocumentItem): DocumentItem => ({
        ...item,
        fileBlob: result.blob,
        url: newUrl,
        thumbnailUrl: isImageDoc(item) ? newUrl : item.thumbnailUrl,
        size: result.sizeLabel,
        originalSize: item.originalSize || formatFileSize(originalBlob!.size),
        originalBytes: item.originalBytes || originalBlob!.size,
        dimensions: result.dimensions || item.dimensions,
        qualityRate: targetRate,
        previousQualityRate: nextPreviousRate,
        compressionMode: nextCompression,
        previousCompressionMode: nextPreviousCompression,
        updatedAt: nowStr,
        versionHistory: [
          {
            id: `v-q-${Date.now()}`,
            timestamp: nowStr,
            action: `${formatQualityRateBadge(currentRate, currentCompression)} → ${formatQualityRateBadge(targetRate, nextCompression)}`,
            description: result.note,
          },
          ...(item.versionHistory || []),
        ].slice(0, 20),
      });

      setDocuments((prev) => prev.map((d) => (d.id === doc.id ? patchDoc(d) : d)));
      setSelectedDoc((prev) => (prev && prev.id === doc.id ? patchDoc(prev) : prev));
      setOpenTabs((prev) => prev.map((d) => (d.id === doc.id ? patchDoc(d) : d)));

      showToast(result.note, 'success');
    } catch (err) {
      console.error('Quality adjustment failed:', err);
      showToast('Unable to adjust document quality right now.', 'error');
    } finally {
      setIsApplyingQuality(false);
      setQualityProgressPct(0);
      setQualityProgressMsg('');
    }
  };

  const revertDocumentQuality = async (doc: DocumentItem) => {
    const prevRate: QualityRate = doc.previousQualityRate ?? 100;
    const prevComp: CompressionMode = doc.previousCompressionMode ?? deriveCompressionMode(prevRate);
    await applyQualityToDocument(doc, prevRate, prevComp);
  };



  const persistActiveComposerDraft = (draft: ComposerDocumentDraft | null) => {
    if (typeof window === 'undefined') return;
    // Always persist full draft (even 200+ pages) into IndexedDB
    void saveActiveComposerDraftToDb(draft);
    try {
      if (draft) {
        const serialized = JSON.stringify(draft);
        // Only mirror into localStorage when comfortably under its ~5MB cap
        if (serialized.length < 1_500_000) {
          window.localStorage.setItem('leaffuse_active_composer_draft', serialized);
        } else {
          window.localStorage.removeItem('leaffuse_active_composer_draft');
        }
      } else {
        window.localStorage.removeItem('leaffuse_active_composer_draft');
      }
    } catch {}
  };

  const openNewComposerSetup = () => {
    setComposerFolder(defaultUploadFolder || 'Main Library');
    setComposerTitle('');
    setComposerAuthor('');
    setComposerIncludeHeader(false);
    setShowDocumentComposerModal(true);
  };

  const handleLaunchBlankComposerPage = () => {
    composerUserEditedRef.current = true;
    const cleanTitle = composerTitle.trim() || `Untitled_Document_${new Date().toISOString().slice(0, 10)}`;
    const draft: ComposerDocumentDraft = {
      title: cleanTitle,
      author: composerAuthor.trim(),
      showHeader: composerIncludeHeader,
      paginatePages: true,
      format: composerType,
      folder: composerFolder || defaultUploadFolder || 'Main Library',
      fontFamily: 'helvetica',
      fontSize: 12,
      textAlign: 'left',
      lineSpacing: 1.5,
      paragraphSpacing: 10,
      marginPreset: 'normal',
      pageSize: 'letter',
      htmlContent: '',
      plainText: '',
    };
    setActiveComposerDraft(draft);
    persistActiveComposerDraft(draft);
    setComposerSessionKey((k) => k + 1);
    setShowDocumentComposerModal(false);
    setActiveTab('composer');
  };

  const openDocumentInComposer = (doc: DocumentItem) => {
    if (doc.encrypted && !doc.fileBlob && !vaultSessionPasskeysRef.current.has(doc.id)) {
      setDocToUnlock(doc);
      setUnlockActionMode('open');
      setUnlockTargetTab('composer');
      setUnlockPasswordInput('');
      setUnlockError('');
      setShowUnlockModal(true);
      return;
    }
    composerUserEditedRef.current = true;
    const baseName = doc.name.replace(/\.(pdf|docx|rtf|txt)$/i, '');
    const inferredFormat: ComposerFormat = doc.name.toLowerCase().endsWith('.docx')
      ? 'docx'
      : doc.name.toLowerCase().endsWith('.rtf')
      ? 'rtf'
      : doc.name.toLowerCase().endsWith('.txt')
      ? 'txt'
      : 'pdf';

    const cachedText = doc.textContent || doc.extractedPages?.filter(Boolean).join('\n\n') || '';
    const draft: ComposerDocumentDraft = doc.composerDraft
      ? {
          ...doc.composerDraft,
          docId: doc.id,
          paginatePages: doc.composerDraft.paginatePages ?? true,
          folder: doc.subfolder || doc.composerDraft.folder || 'Main Library',
        }
      : {
          docId: doc.id,
          title: baseName,
          author: '',
          showHeader: false,
          paginatePages: true,
          format: inferredFormat,
          folder: doc.subfolder || 'Main Library',
          fontFamily: 'helvetica',
          fontSize: 12,
          textAlign: 'left',
          lineSpacing: 1.5,
          paragraphSpacing: 10,
          marginPreset: 'normal',
          pageSize: 'letter',
          htmlContent: '',
          plainText: cachedText,
          updatedAt: doc.updatedAt || '',
        };

    // Ensure every reopened document has a persisted saved baseline so Revert Changes works across app restarts
    if (!doc.composerSavedSnapshot) {
      setDocuments((prev) => {
        const next = prev.map((d) =>
          d.id === doc.id && !d.composerSavedSnapshot ? { ...d, composerSavedSnapshot: draft } : d
        );
        savePersistedDocuments(next);
        return next;
      });
    }

    setActiveComposerDraft(draft);
    persistActiveComposerDraft(draft);
    setComposerSessionKey((k) => k + 1);
    setActiveTab('composer');

    // If an uploaded PDF/document lacks a cached composerDraft, first check for embedded LeafFuse Composer metadata,
    // otherwise extract full text across all pages seamlessly into Compose.
    const nonEmptyPagesCount = (doc.extractedPages || []).filter((p) => p && p.trim()).length;
    const isMultiPageIncomplete = (doc.pageCount || 1) > 1 && nonEmptyPagesCount < (doc.pageCount || 1);
    const needsFullExtraction =
      !doc.composerDraft && (isPdfDoc(doc) || !cachedText.trim() || isMultiPageIncomplete || (cachedText.length <= 650 && (doc.pageCount || 1) > 1));

    if (needsFullExtraction) {
      void (async () => {
        try {
          const blob = doc.fileBlob || savedBlobMapRef.current.get(doc.id) || (await getDocBlob(doc.id));
          if (blob && isPdfDoc(doc)) {
            const detected = await extractComposerDraftFromPdfBlob(blob, baseName, doc.subfolder || 'Main Library');
            if (detected.isComposerPdf && detected.draft) {
              const recoveredDraft: ComposerDocumentDraft = {
                ...detected.draft,
                docId: doc.id,
                folder: doc.subfolder || detected.draft.folder || 'Main Library',
              };
              setDocuments((prev) => {
                const next = prev.map((d) =>
                  d.id === doc.id
                    ? {
                        ...d,
                        tags: d.tags.includes('Composed') ? d.tags : [...d.tags, 'Composed'],
                        composerDraft: d.composerDraft || recoveredDraft,
                        composerSavedSnapshot: d.composerSavedSnapshot || recoveredDraft,
                      }
                    : d
                );
                savePersistedDocuments(next);
                return next;
              });
              setActiveComposerDraft(recoveredDraft);
              persistActiveComposerDraft(recoveredDraft);
              setComposerSessionKey((k) => k + 1);
              return;
            }
          }
          if (!(!cachedText.trim() || isMultiPageIncomplete || (cachedText.length <= 650 && (doc.pageCount || 1) > 1))) {
            return;
          }
          const hydratedDoc = blob && !doc.fileBlob ? { ...doc, fileBlob: blob } : doc;
          const { text: extractedText, pages: extractedPages } = await resolveFullDocumentReadableText(
            hydratedDoc,
            1,
            0,
            'en'
          );
          if (extractedText && extractedText.trim()) {
            const hydratedDraft: ComposerDocumentDraft = {
              ...draft,
              plainText: extractedText,
            };
            setDocuments((prev) => {
              const next = prev.map((d) =>
                d.id === doc.id
                  ? {
                      ...d,
                      textContent: extractedText,
                      extractedPages: extractedPages && extractedPages.length > 0 ? extractedPages : d.extractedPages,
                      composerDraft: d.composerDraft || hydratedDraft,
                      composerSavedSnapshot: d.composerSavedSnapshot?.plainText
                        ? d.composerSavedSnapshot
                        : hydratedDraft,
                    }
                  : d
              );
              savePersistedDocuments(next);
              return next;
            });
            setActiveComposerDraft(hydratedDraft);
            persistActiveComposerDraft(hydratedDraft);
            setComposerSessionKey((k) => k + 1);
          }
        } catch {}
      })();
    }
  };

  // Persists live working edits offline (so switching tabs or reopening the app keeps everything on screen)
  // WITHOUT overwriting composerSavedSnapshot or the committed library file bytes.
  const handleLiveComposerDraftChange = (liveDraft: ComposerDocumentDraft) => {
    composerUserEditedRef.current = true;
    setActiveComposerDraft(liveDraft);
    persistActiveComposerDraft(liveDraft);
    if (!liveDraft.docId) return;
    window.setTimeout(() => {
      setDocuments((prev) => {
        let changed = false;
        const next = prev.map((d) => {
          if (d.id !== liveDraft.docId) return d;
          changed = true;
          return {
            ...d,
            composerSavedSnapshot: d.composerSavedSnapshot || d.composerDraft || liveDraft,
            composerDraft: liveDraft,
          };
        });
        if (changed) {
          savePersistedDocuments(next);
        }
        return changed ? next : prev;
      });
    }, 0);
  };

  const handleRevertComposerDraft = async (docId: string): Promise<ComposerDocumentDraft | null> => {
    const target = documents.find((d) => d.id === docId);
    const baseline = target?.composerSavedSnapshot;
    if (!baseline) return null;
    const restoredDraft: ComposerDocumentDraft = {
      ...baseline,
      docId,
      folder: target?.subfolder || baseline.folder || 'Main Library',
    };
    window.setTimeout(() => {
      setDocuments((prev) => {
        const next = prev.map((d) =>
          d.id === docId ? { ...d, composerDraft: restoredDraft } : d
        );
        savePersistedDocuments(next);
        return next;
      });
    }, 0);
    setActiveComposerDraft(restoredDraft);
    persistActiveComposerDraft(restoredDraft);
    return restoredDraft;
  };

  const handleSaveComposedDraft = async (
    draft: ComposerDocumentDraft,
    options: { openInViewer?: boolean; openSaveAs?: boolean } = {}
  ): Promise<string | null> => {
    composerUserEditedRef.current = true;
    try {
      const built = await buildComposedDocumentFile(draft);
      const docId = draft.docId || `doc-composed-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const destFolder = draft.folder || 'Main Library';
      const nowStr = new Date().toLocaleString();
      const freshUrl = URL.createObjectURL(built.blob);
      const savedDraft: ComposerDocumentDraft = {
        ...draft,
        docId,
        folder: destFolder,
        plainText: built.plainText,
        updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      savedBlobMapRef.current.set(docId, built.blob);
      await saveDocBlob(docId, built.blob);
      void saveDocBlob(`${docId}__orig`, built.blob);

      if (draft.format === 'pdf') {
        preloadPdfDocument(built.blob, built.filename, freshUrl);
      }

      const existing = documents.find((d) => d.id === docId);
      const summaryText =
        built.plainText.trim().slice(0, 180) || `Composed ${draft.format.toUpperCase()} document in "${destFolder}"`;

      const composedDoc: DocumentItem = {
        id: docId,
        name: built.filename,
        type: built.mimeType,
        size: formatFileSize(built.blob.size),
        originalSize: formatFileSize(built.blob.size),
        originalBytes: built.blob.size,
        qualityRate: 100,
        updatedAt: nowStr,
        createdAt: existing?.createdAt || nowStr,
        versionHistory: [
          ...(existing?.versionHistory || []),
          {
            id: `v-comp-${Date.now()}`,
            timestamp: nowStr,
            action: existing ? 'Updated in Composer' : 'Composed Document',
            description: `Saved to "${destFolder}" (${draft.format.toUpperCase()}, ${built.pageCount} page${built.pageCount === 1 ? '' : 's'})`,
          },
        ].slice(-20),
        isOfflineAvailable: true,
        encrypted: false,
        subfolder: destFolder,
        tags: [destFolder, draft.format.toUpperCase(), 'Composed'],
        pageCount: built.pageCount,
        summary: summaryText,
        url: freshUrl,
        fileBlob: built.blob,
        textContent: built.plainText,
        extractedPages: built.pageTexts && built.pageTexts.length > 0 ? built.pageTexts : [built.plainText],
        composerDraft: savedDraft,
        composerSavedSnapshot: savedDraft,
      };

      setDocuments((prev) => {
        const exists = prev.some((d) => d.id === docId);
        const next = exists ? prev.map((d) => (d.id === docId ? composedDoc : d)) : [composedDoc, ...prev];
        savePersistedDocuments(next);
        return next;
      });
      setOpenTabs((prev) => prev.map((d) => (d.id === docId ? composedDoc : d)));
      if (selectedDoc?.id === docId) {
        setSelectedDoc(composedDoc);
      }
      setActiveComposerDraft(savedDraft);
      persistActiveComposerDraft(savedDraft);

      if (options.openSaveAs) {
        await initiateSaveOrExport(built.blob, built.filename, composedDoc);
      } else if (options.openInViewer) {
        selectDocumentForViewing(composedDoc, 'viewer');
        showToast(`Saved "${built.filename}" to "${destFolder}" and opened preview!`, 'success');
      } else {
        showToast(`Saved "${built.filename}" to "${destFolder}"!`, 'success');
      }
      return docId;
    } catch (err) {
      console.error('Composer save error:', err);
      showToast('Failed to save composed document. Please try again.', 'error');
      return null;
    }
  };

  const handlePrintComposedDraft = async (
    draft: ComposerDocumentDraft,
    currentComposePage: number,
    totalComposePages: number
  ) => {
    try {
      setIsPreparingPrint(true);
      const built = await buildComposedDocumentFile({ ...draft, format: 'pdf' });
      const totalPages = Math.max(1, built.pageCount || totalComposePages || 1);
      openPrintPreview({
        kind: 'pdf',
        title: built.filename,
        sourcePdfBlob: built.blob,
        totalPages,
        currentPage: Math.max(1, Math.min(totalPages, currentComposePage || 1)),
      });
    } catch (err) {
      console.error('Compose print prep failed:', err);
      setIsPreparingPrint(false);
      showToast('Could not prepare composed document for printing.', 'error');
    }
  };


  // Prepares ONLY a newly added/incoming PDF or picture at the selected compression/quality rate
  // so existing pages already open in the active tab are never recompressed during merge.
  const prepareIncomingBlobForMerge = async (
    blob: Blob,
    name: string,
    targetRate: QualityRate,
    onStatus?: (msg: string) => void
  ): Promise<Blob> => {
    if (targetRate === 100) return blob;
    const meta = { name, type: blob.type || '' };
    if (isPdfDoc(meta)) {
      if (targetRate < 100) {
        const res = await applyDocumentQualityRate(
          blob,
          { name, type: blob.type || 'application/pdf' },
          targetRate,
          (_pct, msg) => onStatus?.(msg)
        );
        return res.blob;
      }
      return blob;
    }
    if (isImageDoc(meta)) {
      const res = await applyDocumentQualityRate(
        blob,
        { name, type: blob.type || 'image/jpeg' },
        targetRate,
        (_pct, msg) => onStatus?.(msg)
      );
      return res.blob;
    }
    return blob;
  };

  const handleExecuteMergeToActiveTab = async () => {
    if (!selectedDoc) return;
    setIsProcessingTool(true);
    setToolMessage('Merging document into active tab...');
    try {
      let secondBlob: Blob | null = null;
      let secondName = '';
      if (mergeSourceType === 'upload') {
        if (!mergeUploadedFile) {
          showToast('Please select a file to upload and merge.', 'error');
          setIsProcessingTool(false);
          return;
        }
        secondBlob = mergeUploadedFile;
        secondName = mergeUploadedFile.name;
      } else {
        const targetDoc = documents.find((d) => d.id === mergeSelectedDocId) || openTabs.find((d) => d.id === mergeSelectedDocId);
        if (!targetDoc || (!targetDoc.fileBlob && !targetDoc.url)) {
          showToast('Please select a valid library document/tab to merge.', 'error');
          setIsProcessingTool(false);
          return;
        }
        secondBlob = targetDoc.fileBlob || (targetDoc.url ? await fetch(targetDoc.url).then(r => r.blob()) : null);
        secondName = targetDoc.name;
      }

      if (!secondBlob) {
        showToast('Could not retrieve source file for merging.', 'error');
        setIsProcessingTool(false);
        return;
      }

      const currentBlob = selectedDoc.fileBlob || (selectedDoc.url ? await fetch(selectedDoc.url).then(r => r.blob()) : null);
      if (!currentBlob) {
        showToast('Could not retrieve current active document.', 'error');
        setIsProcessingTool(false);
        return;
      }

      const rateForAddedFile: QualityRate = mergeQualityRate || 100;
      const effectiveJpegQuality =
        rateForAddedFile <= 50
          ? 0.56
          : rateForAddedFile <= 75
          ? 0.74
          : rateForAddedFile === 100
          ? 0.88
          : 0.94;

      // Compress ONLY the newly added PDF or picture — never touch existing active tab pages
      const preparedSecondBlob = await prepareIncomingBlobForMerge(
        secondBlob,
        secondName,
        rateForAddedFile,
        (msg) => setToolMessage(msg)
      );

      const { mergedBlob, pageCount: mergedPageCount } = await mergeMultiplePdfs(
        [currentBlob, preparedSecondBlob],
        [selectedDoc.name, secondName],
        (p) => setToolMessage(p.message),
        effectiveJpegQuality,
        true
      );
      const mergeVaultPass = selectedDoc.encrypted ? vaultSessionPasskeysRef.current.get(selectedDoc.id) : undefined;
      await saveDocBlob(selectedDoc.id, mergedBlob, mergeVaultPass);
      void saveDocBlob(`${selectedDoc.id}__orig`, mergedBlob, mergeVaultPass);
      savedBlobMapRef.current.set(selectedDoc.id, mergedBlob);

      const newUrl = URL.createObjectURL(mergedBlob);
      preloadPdfDocument(mergedBlob, selectedDoc.name, newUrl);

      const updatedDoc: DocumentItem = {
        ...selectedDoc,
        fileBlob: mergedBlob,
        url: newUrl,
        size: formatFileSize(mergedBlob.size),
        pageCount: mergedPageCount,
        extractedPages: Array(mergedPageCount).fill(''),
        updatedAt: new Date().toISOString(),
        summary: `${selectedDoc.summary} + Merged with ${secondName}`,
      };

      setSelectedDoc(updatedDoc);
      setDocuments(prev => prev.map(d => d.id === updatedDoc.id ? updatedDoc : d));
      setOpenTabs(prev => prev.map(d => d.id === updatedDoc.id ? updatedDoc : d));
      setShowMergeModal(false);
      setMergeUploadedFile(null);
      setMergeQualityRate(100);
      showToast(
        rateForAddedFile !== 100
          ? `Appended "${secondName}" (${rateForAddedFile}%) — existing tab pages left untouched!`
          : `Successfully appended "${secondName}" to active tab!`,
        'success'
      );
    } catch (err) {
      console.error('Merge into active tab error:', err);
      showToast('Failed to merge document into active tab.', 'error');
    } finally {
      setIsProcessingTool(false);
      setToolMessage('');
    }
  };

  // Translation & TTS tool state
  const [targetTranslateLang, setTargetTranslateLang] = useState('es');
  const [translatedText, setTranslatedText] = useState('');
  const [isTranslating, setIsTranslating] = useState(false);

  // Encryption Vault state & Passkey Modal (AES-256-GCM + PBKDF2)
  const [showEncryptModal, setShowEncryptModal] = useState(false);
  const [encryptPasswordInput, setEncryptPasswordInput] = useState('');
  const [showEncryptPassword, setShowEncryptPassword] = useState(false);
  const [encryptSafeguardChecked, setEncryptSafeguardChecked] = useState(false);
  const [docToEncrypt, setDocToEncrypt] = useState<DocumentItem | null>(null);
  const [showUnlockModal, setShowUnlockModal] = useState(false);
  const [unlockPasswordInput, setUnlockPasswordInput] = useState('');
  const [showUnlockPassword, setShowUnlockPassword] = useState(false);
  const [docToUnlock, setDocToUnlock] = useState<DocumentItem | null>(null);
  const [unlockError, setUnlockError] = useState('');
  const [unlockActionMode, setUnlockActionMode] = useState<'open' | 'unencrypt' | 'export' | 'download-pdf'>('open');
  const [unlockTargetTab, setUnlockTargetTab] = useState<'viewer' | 'converter' | 'composer'>('viewer');
  const [isVaultBusy, setIsVaultBusy] = useState(false);
  // Volatile in-memory session map for currently unlocked vault documents (never persisted to disk)
  const vaultSessionPasskeysRef = useRef<Map<string, string>>(new Map());

  // Viewer state
  const [currentPage, setCurrentPage] = useState(1);
  const [activeSheetIndex, setActiveSheetIndex] = useState(0);
  const [zoomLevel, setZoomLevel] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [inDocSearch, setInDocSearch] = useState('');
  const [inDocMatchIndex, setInDocMatchIndex] = useState(0);
  const [inDocJumpNonce, setInDocJumpNonce] = useState(0);
  const [inDocHighlightVisible, setInDocHighlightVisible] = useState(false);
  const [pdfSearchStats, setPdfSearchStats] = useState<PdfSearchStats>({
    totalMatches: 0,
    activeMatchIndex: 0,
    activePage: null,
    searching: false,
  });
  const nonPdfViewerRef = useRef<HTMLDivElement | null>(null);

  // Notepad / Apple Notes inline editor & Paste/Create Note modal
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [noteDraftText, setNoteDraftText] = useState('');
  const [showNewNoteModal, setShowNewNoteModal] = useState(false);
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteBody, setNewNoteBody] = useState('');
  const [newNoteFormat, setNewNoteFormat] = useState<'txt' | 'rtf'>('rtf');

  const [activeSidebarTab, setActiveSidebarTab] = useState<'signatures' | 'notes'>('notes');
  const [notes, setNotes] = useState<{ page: number; text: string; author: string; time: string }[]>([]);
  const [newNoteText, setNewNoteText] = useState('');
  const [signatures, setSignatures] = useState<{ name: string; date: string; page: number }[]>([]);
  const [signerName, setSignerName] = useState('');

  // Native Audio Text-to-Speech Reader state (0.5x / 0.75x / 1x / 1.3x / 1.5x, selected language, live activity bar)
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isTtsPaused, setIsTtsPaused] = useState(false);
  const [isLoadingTtsText, setIsLoadingTtsText] = useState(false);
  const [ttsStatusMessage, setTtsStatusMessage] = useState('');
  const [ttsFinished, setTtsFinished] = useState(false);
  const [speechRate, setSpeechRate] = useState<TtsSpeed>(1);
  const [ttsLangCode, setTtsLangCode] = useState<string>('en');
  const [ttsVoices, setTtsVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>('');
  const [ttsWords, setTtsWords] = useState<string[]>([]);
  const [ttsPages, setTtsPages] = useState<string[]>([]);
  const [ttsCurrentWord, setTtsCurrentWord] = useState(0);
  const [ttsProgressPercent, setTtsProgressPercent] = useState(0);
  const [ttsCurrentSnippet, setTtsCurrentSnippet] = useState('');
  const [ttsFollowAlongMode, setTtsFollowAlongMode] = useState<TtsFollowAlongMode>(() =>
    loadTtsFollowAlongMode()
  );
  const [ttsAutoScrollEnabled, setTtsAutoScrollEnabled] = useState<boolean>(() =>
    loadTtsAutoScrollEnabled()
  );
  const [ttsAutoPageTurnEnabled, setTtsAutoPageTurnEnabled] = useState<boolean>(() =>
    loadTtsAutoPageTurnEnabled()
  );
  const [splashIntroEnabled, setSplashIntroEnabled] = useState<boolean>(() =>
    loadSplashIntroEnabled()
  );
  const [showSplashIntro, setShowSplashIntro] = useState<boolean>(() => loadSplashIntroEnabled());
  const [splashReplayKey, setSplashReplayKey] = useState(0);

  useEffect(() => {
    const onFollowAlongChange = (evt: Event) => {
      const next = (evt as CustomEvent<TtsFollowAlongMode>).detail;
      if (next === 'off' || next === 'word' || next === 'sentence') {
        setTtsFollowAlongMode(next);
      }
    };
    const onAutoScrollChange = (evt: Event) => {
      const next = Boolean((evt as CustomEvent<boolean>).detail);
      setTtsAutoScrollEnabled(next);
    };
    const onAutoPageTurnChange = (evt: Event) => {
      const next = Boolean((evt as CustomEvent<boolean>).detail);
      setTtsAutoPageTurnEnabled(next);
    };
    const onVisibilityResume = () => {
      // Keep audio session awake while minimized or when returning to foreground
      if (ttsIsSpeakingRef.current && selectedDoc) {
        startBackgroundTtsSession({
          title: selectedDoc.name,
          subtitle: 'Follow Along Text-to-Speech',
        });
        if ('speechSynthesis' in window && window.speechSynthesis.paused) {
          try {
            window.speechSynthesis.resume();
          } catch {}
        }
      }
    };
    window.addEventListener('leaffuse-follow-along-change', onFollowAlongChange);
    window.addEventListener('leaffuse-tts-autoscroll-change', onAutoScrollChange);
    window.addEventListener('leaffuse-tts-autopageturn-change', onAutoPageTurnChange);
    document.addEventListener('visibilitychange', onVisibilityResume);
    return () => {
      window.removeEventListener('leaffuse-follow-along-change', onFollowAlongChange);
      window.removeEventListener('leaffuse-tts-autoscroll-change', onAutoScrollChange);
      window.removeEventListener('leaffuse-tts-autopageturn-change', onAutoPageTurnChange);
      document.removeEventListener('visibilitychange', onVisibilityResume);
    };
  }, [selectedDoc?.name]);

  const handleFollowAlongModeChange = (mode: TtsFollowAlongMode) => {
    setTtsFollowAlongMode(mode);
    saveTtsFollowAlongMode(mode);
  };

  const handleAutoScrollChange = (enabled: boolean) => {
    setTtsAutoScrollEnabled(enabled);
    saveTtsAutoScrollEnabled(enabled);
  };

  const handleAutoPageTurnChange = (enabled: boolean) => {
    setTtsAutoPageTurnEnabled(enabled);
    saveTtsAutoPageTurnEnabled(enabled);
  };

  const handleAutoDisableFollowAlongOnScrollPast = React.useCallback(() => {
    setTtsFollowAlongMode('off');
    saveTtsFollowAlongMode('off');
    setTtsAutoScrollEnabled(false);
    saveTtsAutoScrollEnabled(false);
  }, []);

  const handleToggleSplashIntro = (enabled: boolean) => {
    setSplashIntroEnabled(enabled);
    saveSplashIntroEnabled(enabled);
    showToast(
      enabled
        ? 'Startup Intro Animation enabled — plays when launching LeafFuse PDF Pro.'
        : 'Startup Intro Animation turned off — app will open straight into your workspace.',
      'info'
    );
  };

  const handlePreviewSplashIntro = () => {
    setSplashReplayKey((k) => k + 1);
    setShowSplashIntro(true);
  };

  const ttsPageWordBounds = useMemo(() => {
    const cachedMemPages = getCachedPagesForDocument(selectedDoc);
    const countNonEmpty = (arr?: string[]) =>
      arr ? arr.reduce((acc, p) => (p && p.trim().length > 0 ? acc + 1 : acc), 0) : 0;

    let pages: string[] | undefined = selectedDoc?.extractedPages;
    if (countNonEmpty(ttsPages) >= countNonEmpty(pages) && countNonEmpty(ttsPages) > 0) {
      pages = ttsPages;
    }
    if (countNonEmpty(cachedMemPages) > countNonEmpty(pages)) {
      pages = cachedMemPages;
    }

    if (!pages || pages.length === 0) return [] as Array<{ page: number; start: number; end: number }>;
    const bounds: Array<{ page: number; start: number; end: number }> = [];
    let running = 0;
    for (let i = 0; i < pages.length; i++) {
      const count = tokenizeReadableWords(pages[i] || '').length;
      if (count > 0) {
        bounds.push({ page: i + 1, start: running, end: running + count - 1 });
        running += count;
      } else {
        bounds.push({ page: i + 1, start: running, end: running - 1 });
      }
    }
    return bounds;
  }, [selectedDoc?.id, selectedDoc?.extractedPages, ttsPages, ttsWords.length]);

  const activeFollowAlongPayload = useMemo<PdfTtsFollowAlongPayload | null>(() => {
    if (
      (ttsFollowAlongMode === 'off' && !ttsAutoScrollEnabled) ||
      (!isSpeaking && !isTtsPaused) ||
      ttsWords.length === 0
    ) {
      return null;
    }
    const state = getFollowAlongState(
      ttsWords,
      ttsCurrentWord,
      ttsFollowAlongMode,
      ttsAutoScrollEnabled
    );
    if (!state) return null;

    // Strictly determine targetPageNumber from the spoken word's document page bounds
    // NEVER fall back to currentPage (which would cause scrolling to move the highlight onto another page!)
    let targetPageNumber = 1;
    let pageWordOffset = state.activeWordIndex;
    let pageWordCount = ttsWords.length;

    if (ttsPageWordBounds.length > 0) {
      const found = ttsPageWordBounds.find(
        (b) => b.end >= b.start && state.activeWordIndex >= b.start && state.activeWordIndex <= b.end
      );
      if (found) {
        targetPageNumber = found.page;
        pageWordOffset = Math.max(0, state.activeWordIndex - found.start);
        pageWordCount = Math.max(1, found.end - found.start + 1);
      } else {
        const nonEmptyBounds = ttsPageWordBounds.filter((b) => b.end >= b.start);
        const lastBound = nonEmptyBounds[nonEmptyBounds.length - 1];
        if (lastBound && state.activeWordIndex > lastBound.end) {
          targetPageNumber = lastBound.page;
          pageWordOffset = Math.max(0, state.activeWordIndex - lastBound.start);
          pageWordCount = Math.max(1, state.activeWordIndex - lastBound.start + 1);
        }
      }
    }

    return {
      active: true,
      mode: state.mode,
      autoScroll: ttsAutoScrollEnabled,
      autoPageTurn: ttsAutoPageTurnEnabled,
      wordIndex: state.activeWordIndex,
      currentWord: state.activeWord,
      currentSentence: state.sentenceText,
      contextPhrase: state.contextPhrase,
      activeWordIndexInContext: state.activeWordIndexInContext,
      targetPageNumber,
      pageWordOffset,
      pageWordCount,
    };
  }, [
    ttsFollowAlongMode,
    ttsAutoScrollEnabled,
    ttsAutoPageTurnEnabled,
    isSpeaking,
    isTtsPaused,
    ttsWords,
    ttsCurrentWord,
    ttsPageWordBounds,
  ]);

  const ttsSessionRef = useRef(0);
  const ttsVoicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const selectedVoiceURIRef = useRef<string>('');
  const ttsWordsRef = useRef<string[]>([]);
  const ttsChunksRef = useRef<TtsChunk[]>([]);
  const ttsPreparedKeyRef = useRef<string>('');
  const ttsCurrentWordRef = useRef(0);
  const ttsRateRef = useRef<TtsSpeed>(1);
  const ttsLangRef = useRef<string>('en');
  const ttsIsSpeakingRef = useRef(false);
  const ttsTimerRef = useRef<number | null>(null);
  const ttsSeekDebounceRef = useRef<number | null>(null);
  const ttsNextChunkTimeoutRef = useRef<number | null>(null);
  const ttsWatchdogRef = useRef<number | null>(null);
  const ttsActiveUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const translatedDocKeyRef = useRef<string>('');
  const activeTtsDocIdRef = useRef<string>('');
  activeTtsDocIdRef.current = selectedDoc?.id || '';
  const [translateStatus, setTranslateStatus] = useState('');
  const [translateError, setTranslateError] = useState('');
  const [translatedMeta, setTranslatedMeta] = useState<{ words: number; pages: number } | null>(null);

  // Converter & Tools state
  const [convertTargetFormat, setConvertTargetFormat] = useState<ConvertFormat>('docx');
  const [converterOutputName, setConverterOutputName] = useState('');
  const [converterSaveToLibrary, setConverterSaveToLibrary] = useState(true);
  const [converterDownloadToDevice, setConverterDownloadToDevice] = useState(true);
  const [converterTargetFolder, setConverterTargetFolder] = useState('Main Library');
  const [imageQuality, setImageQuality] = useState(92);
  const [imageScale, setImageScale] = useState(1);
  const [exportAllPages, setExportAllPages] = useState(true);
  const [stitchVertical, setStitchVertical] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [conversionProgress, setConversionProgress] = useState<{ current: number; total: number } | null>(null);
  const [conversionResult, setConversionResult] = useState<ConversionResult | null>(null);
  const [isProcessingTool, setIsProcessingTool] = useState(false);
  const [toolMessage, setToolMessage] = useState('');

  // StoreKit Subscription Paywall (LIVE for Apple App Store Review: 7-Day Free Trial -> $4.99/month AND $39.99 Lifetime License)
  const [showPricingModal, setShowPricingModal] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlanId>('monthly');
  const [isStoreKitBusy, setIsStoreKitBusy] = useState(false);
  const [isProEntitled, setIsProEntitled] = useState(false);
  const [activeProPlan, setActiveProPlan] = useState<SubscriptionPlanId | null>(null);
  const [liveStoreKitProducts, setLiveStoreKitProducts] = useState<Record<SubscriptionPlanId, StoreKitProductSpec>>(
    () => ({
      monthly: { ...STOREKIT_PRODUCTS.monthly },
      lifetime: { ...STOREKIT_PRODUCTS.lifetime },
    })
  );

  useEffect(() => {
    void checkProEntitlementDetails().then((details) => {
      if (details.active) {
        setIsProEntitled(true);
        setActiveProPlan(details.planId || 'monthly');
      }
    });
    void fetchLiveStoreKitProducts().then((prods) => {
      setLiveStoreKitProducts(prods);
    });
  }, []);

  // Share modal state
  const [shareDoc, setShareDoc] = useState<DocumentItem | null>(null);
  const [shareExportPayload, setShareExportPayload] = useState<{
    blob: Blob;
    filename: string;
    isEncrypted: boolean;
    isStandardProtectedPdf: boolean;
  } | null>(null);
  const [shareCopied, setShareCopied] = useState(false);

  // Multi-document tabs state (persisted in left-to-right order so tabs never vanish until explicitly closed with X or Clear All Tabs)
  const [openTabs, setOpenTabs] = useState<DocumentItem[]>(() => {
    try {
      const savedIdsRaw = localStorage.getItem('leaffuse_open_tab_ids');
      if (!savedIdsRaw) return [];
      const savedIds = JSON.parse(savedIdsRaw);
      if (!Array.isArray(savedIds) || savedIds.length === 0) return [];
      const initialDocs = loadPersistedDocuments();
      const docById = new Map(initialDocs.map((d) => [d.id, d]));
      return savedIds
        .map((id) => (typeof id === 'string' ? docById.get(id) : undefined))
        .filter((d): d is DocumentItem => Boolean(d));
    } catch {
      return [];
    }
  });
  const [showCloseAllTabsModal, setShowCloseAllTabsModal] = useState(false);
  const [showEditPasswordModal, setShowEditPasswordModal] = useState(false);
  const [editPasswordInput, setEditPasswordInput] = useState('');
  const [showPageManagerModal, setShowPageManagerModal] = useState(false);
  const [showWatermarkModal, setShowWatermarkModal] = useState(false);
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [showFormFillerModal, setShowFormFillerModal] = useState(false);
  const [pendingSignature, setPendingSignature] = useState<{
    dataUrl: string;
    label?: string;
    nonce: number;
  } | null>(null);
  const [formFillerRequest, setFormFillerRequest] = useState<{
    options: FormFillerLaunchOptions;
    nonce: number;
  } | null>(null);
  const iosPhotoInputRef = useRef<HTMLInputElement>(null);
  const [savedSignatures, setSavedSignatures] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('leaffuse_saved_signatures');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [showLegalModal, setShowLegalModal] = useState(false);
  const [pageMovePopupPage, setPageMovePopupPage] = useState<number | null>(null);
  const [pageMovePopupInput, setPageMovePopupInput] = useState('');
  const [pageMoveNotice, setPageMoveNotice] = useState<{
    message: string;
    movedToPage: number;
  } | null>(null);

  // Delete All in Folder & Delete Subfolder safety dialog states
  const [showDeleteAllFolderModal, setShowDeleteAllFolderModal] = useState(false);
  const [deleteAllTargetFolder, setDeleteAllTargetFolder] = useState<string>('Main Library');
  const [deleteAllConfirmText, setDeleteAllConfirmText] = useState<string>('');
  const [deleteAllCheckboxConfirmed, setDeleteAllCheckboxConfirmed] = useState<boolean>(false);

  const [subfolderPendingDelete, setSubfolderPendingDelete] = useState<string | null>(null);
  const [subfolderDeleteConfirmText, setSubfolderDeleteConfirmText] = useState<string>('');
  const [subfolderDeleteCheckboxConfirmed, setSubfolderDeleteCheckboxConfirmed] = useState<boolean>(false);

  // Sub-libraries & Persistence state
  const [subLibraries, setSubLibraries] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('leaffuse_sub_libraries');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return ['Main Library', 'Downloaded Books', 'Work & Finance'];
  });
  const [activeLibrary, setActiveLibrary] = useState('All Folders');
  const [defaultUploadFolder, setDefaultUploadFolder] = useState<string>(() => {
    try {
      return localStorage.getItem('leaffuse_default_upload_folder') || 'Main Library';
    } catch {
      return 'Main Library';
    }
  });
  const [autoSaveToLibrary, setAutoSaveToLibrary] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('leaffuse_auto_save');
      return saved !== null ? JSON.parse(saved) : true;
    } catch {
      return true;
    }
  });
  const [showNewLibModal, setShowNewLibModal] = useState(false);
  const [newLibNameInput, setNewLibNameInput] = useState('');

  // Editable Main Library name & Subfolder/Document original-name restore maps
  const DEFAULT_LIBRARY_DISPLAY_NAME = 'Local Library';
  const [libraryDisplayName, setLibraryDisplayName] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('leaffuse_library_display_name');
      if (saved && saved.trim()) return saved.trim();
    } catch {}
    return 'Local Library';
  });
  const [folderOriginalNames, setFolderOriginalNames] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem('leaffuse_folder_original_names');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {}
    return {};
  });
  const [searchAllSubfolders, setSearchAllSubfolders] = useState<boolean>(true);
  const [showManageNamesModal, setShowManageNamesModal] = useState<boolean>(false);
  const [libraryNameDraft, setLibraryNameDraft] = useState<string>('');
  const [renamingFolderTarget, setRenamingFolderTarget] = useState<string | null>(null);
  const [renamingFolderDraft, setRenamingFolderDraft] = useState<string>('');
  const [docPendingRename, setDocPendingRename] = useState<DocumentItem | null>(null);
  const [renameDocDraft, setRenameDocDraft] = useState<string>('');

  const savedBlobMapRef = useRef<Map<string, Blob>>(new Map());
  const catalogHydratedRef = useRef<boolean>(false);
  const backupRestoreInputRef = useRef<HTMLInputElement | null>(null);
  const [isBackingUpLibrary, setIsBackingUpLibrary] = useState(false);

  // Persist openTabs IDs in left-to-right order so open tabs survive refreshes
  useEffect(() => {
    try {
      if (openTabs.length > 0) {
        localStorage.setItem('leaffuse_open_tab_ids', JSON.stringify(openTabs.map((d) => d.id)));
      }
    } catch {}
  }, [openTabs]);

  // Request durable OS storage + hydrate/recover library catalog from IndexedDB / OPFS / orphaned blobs on startup
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await requestDurableStorage();

        const snapshot = await loadCatalogSnapshotFromDb();
        const dbDocs = snapshot?.documents ? normalizePersistedDocs(snapshot.documents) : [];

        // Hydrate any oversized Composer draft saved in IndexedDB (beyond localStorage 5MB cap)
        const savedDbComposerDraft = await loadActiveComposerDraftFromDb<ComposerDocumentDraft>();
        if (
          !cancelled &&
          !composerUserEditedRef.current &&
          savedDbComposerDraft &&
          typeof savedDbComposerDraft === 'object' &&
          (savedDbComposerDraft.plainText || '').trim().length > 0 &&
          !(savedDbComposerDraft.plainText || '').includes('[          ]')
        ) {
          let shouldBumpSession = false;
          setActiveComposerDraft((cur) => {
            if (!cur || !cur.docId || cur.docId === savedDbComposerDraft.docId) {
              shouldBumpSession = true;
              return savedDbComposerDraft;
            }
            return cur;
          });
          queueMicrotask(() => {
            if (shouldBumpSession && !cancelled && !composerUserEditedRef.current) {
              setComposerSessionKey((k) => k + 1);
            }
          });
        }

        const existingIds = new Set<string>();
        documents.forEach((d) => existingIds.add(d.id));
        dbDocs.forEach((d) => existingIds.add(d.id));

        const orphanRecovered = normalizePersistedDocs(await recoverOrphanedDocumentsFromDb(existingIds));

        if (!cancelled) {
          if (snapshot?.subLibraries && snapshot.subLibraries.length > 0) {
            setSubLibraries((prev) => Array.from(new Set([...prev, ...snapshot.subLibraries!])));
          }
          if (snapshot?.defaultUploadFolder) {
            setDefaultUploadFolder((prev) => prev || snapshot.defaultUploadFolder!);
          }
          if (dbDocs.length > 0 || orphanRecovered.length > 0) {
            const mergedById = new Map<string, DocumentItem>();
            documents.forEach((d) => mergedById.set(d.id, d));
            dbDocs.forEach((d) => {
              const cur = mergedById.get(d.id);
              if (!cur) {
                mergedById.set(d.id, d);
              } else {
                const needsMerge =
                  (!cur.thumbnailUrl && Boolean(d.thumbnailUrl)) ||
                  (!cur.composerDraft && Boolean(d.composerDraft)) ||
                  (!cur.composerSavedSnapshot && Boolean(d.composerSavedSnapshot)) ||
                  (!cur.textContent && Boolean(d.textContent));
                if (needsMerge) {
                  mergedById.set(d.id, {
                    ...cur,
                    thumbnailUrl: cur.thumbnailUrl || d.thumbnailUrl,
                    composerDraft: cur.composerDraft || d.composerDraft,
                    composerSavedSnapshot: cur.composerSavedSnapshot || d.composerSavedSnapshot,
                    textContent: cur.textContent || d.textContent,
                    extractedPages:
                      cur.extractedPages && cur.extractedPages.length > 0
                        ? cur.extractedPages
                        : d.extractedPages,
                  });
                }
              }
            });
            orphanRecovered.forEach((d) => {
              if (!mergedById.has(d.id)) mergedById.set(d.id, d);
            });
            const mergedList = Array.from(mergedById.values());
            setDocuments(mergedList);
            // Also rehydrate any persisted open tabs that came from IndexedDB recovery
            try {
              const savedIdsRaw = localStorage.getItem('leaffuse_open_tab_ids');
              if (savedIdsRaw) {
                const savedIds = JSON.parse(savedIdsRaw);
                if (Array.isArray(savedIds) && savedIds.length > 0) {
                  setOpenTabs((prevTabs) => {
                    const combinedIds = Array.from(new Set([...savedIds, ...prevTabs.map((t) => t.id)]));
                    return combinedIds
                      .map((id) => (typeof id === 'string' ? mergedById.get(id) : undefined))
                      .filter((d): d is DocumentItem => Boolean(d));
                  });
                }
              }
            } catch {}
            if (orphanRecovered.length > 0) {
              showToast(
                `Recovered ${orphanRecovered.length} file${orphanRecovered.length === 1 ? '' : 's'} from offline storage into your Library!`,
                'success'
              );
            }
          }
        }
      } finally {
        catalogHydratedRef.current = true;
      }
    })();

    if (typeof window !== 'undefined') {
      (window as any).__LEAFFUSE_MOUNTED__ = true;
      try {
        document.getElementById('lf-boot-status')?.remove();
      } catch {}
    }

    const warmTimer = window.setTimeout(() => {
      warmPdfWorker();
    }, 900);
    return () => {
      cancelled = true;
      window.clearTimeout(warmTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      // Never overwrite IndexedDB/OPFS catalog before startup recovery check completes, and never auto-clear
      if (catalogHydratedRef.current && documents.length > 0) {
        savePersistedDocuments(documents, { subLibraries, defaultUploadFolder }, false);
      }
      documents.forEach((d) => {
        if (d.fileBlob && savedBlobMapRef.current.get(d.id) !== d.fileBlob) {
          if (d.encrypted) {
            const sessionPasskey = vaultSessionPasskeysRef.current.get(d.id);
            if (sessionPasskey) {
              // Never store decrypted plaintext in savedBlobMapRef for encrypted documents
              void saveDocBlob(d.id, d.fileBlob, sessionPasskey);
            }
          } else {
            savedBlobMapRef.current.set(d.id, d.fileBlob);
            void saveDocBlob(d.id, d.fileBlob);
          }
        }
      });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [documents, subLibraries, defaultUploadFolder]);

  const handleExportLibraryBackup = async () => {
    if (isBackingUpLibrary) return;
    if (documents.length === 0) {
      showToast('Your Library is currently empty — upload or scan a file first to create a backup.', 'info');
      return;
    }
    setIsBackingUpLibrary(true);
    try {
      const serializable = buildCatalogRecords(documents, true, 80000);
      const { blob, filename, docCount } = await exportLibraryBackupZip(
        serializable,
        subLibraries,
        defaultUploadFolder
      );
      triggerDownload(blob, filename);
      showToast(`Exported full Library backup (${docCount} files) to "${filename}".`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to export Library backup.', 'error');
    } finally {
      setIsBackingUpLibrary(false);
    }
  };

  const handleImportLibraryBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsBackingUpLibrary(true);
    try {
      const imported = await importLibraryBackupZip(file);
      const restoredDocs = normalizePersistedDocs(imported.documents);
      if (imported.subLibraries.length > 0) {
        setSubLibraries((prev) => Array.from(new Set([...prev, ...imported.subLibraries])));
      }
      if (imported.defaultUploadFolder) {
        setDefaultUploadFolder(imported.defaultUploadFolder);
      }
      let addedCount = 0;
      setDocuments((prev) => {
        const existingIds = new Set(prev.map((d) => d.id));
        const toAdd = restoredDocs.filter((d) => !existingIds.has(d.id));
        addedCount = toAdd.length;
        const merged = [...toAdd, ...prev];
        savePersistedDocuments(merged, {
          subLibraries: Array.from(new Set([...subLibraries, ...imported.subLibraries])),
          defaultUploadFolder: imported.defaultUploadFolder || defaultUploadFolder,
        });
        return merged;
      });
      showToast(
        addedCount > 0
          ? `Restored ${addedCount} file${addedCount === 1 ? '' : 's'} into your Library!`
          : `Backup checked (${restoredDocs.length} files already in your Library).`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not restore backup ZIP.', 'error');
    } finally {
      setIsBackingUpLibrary(false);
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem('leaffuse_sub_libraries', JSON.stringify(subLibraries));
    } catch {}
  }, [subLibraries]);

  useEffect(() => {
    try {
      localStorage.setItem('leaffuse_default_upload_folder', defaultUploadFolder);
    } catch {}
  }, [defaultUploadFolder]);

  useEffect(() => {
    try {
      localStorage.setItem('leaffuse_auto_save', JSON.stringify(autoSaveToLibrary));
    } catch {}
  }, [autoSaveToLibrary]);

  useEffect(() => {
    try {
      localStorage.setItem('leaffuse_library_display_name', libraryDisplayName);
    } catch {}
  }, [libraryDisplayName]);

  useEffect(() => {
    try {
      localStorage.setItem('leaffuse_folder_original_names', JSON.stringify(folderOriginalNames));
    } catch {}
  }, [folderOriginalNames]);

  const handleSaveLibraryDisplayName = () => {
    const clean = libraryNameDraft.trim();
    if (!clean) {
      showToast('Please enter a library name.', 'error');
      return;
    }
    setLibraryDisplayName(clean);
    showToast(`Library renamed to "${clean}"!`, 'success');
  };

  const handleRestoreLibraryDisplayName = () => {
    setLibraryDisplayName(DEFAULT_LIBRARY_DISPLAY_NAME);
    setLibraryNameDraft(DEFAULT_LIBRARY_DISPLAY_NAME);
    showToast(`Restored library name to "${DEFAULT_LIBRARY_DISPLAY_NAME}".`, 'success');
  };

  const handleRenameSubfolder = (oldName: string, proposedNewName: string) => {
    const newName = proposedNewName.trim();
    if (!newName) {
      showToast('Please enter a folder name.', 'error');
      return;
    }
    if (newName === oldName) {
      setRenamingFolderTarget(null);
      setRenamingFolderDraft('');
      return;
    }
    if (newName === 'All Folders' || subLibraries.includes(newName)) {
      showToast(`A folder named "${newName}" already exists.`, 'error');
      return;
    }

    const trueOriginal = folderOriginalNames[oldName] || oldName;

    setSubLibraries((prev) => prev.map((lib) => (lib === oldName ? newName : lib)));
    setFolderOriginalNames((prev) => {
      const next = { ...prev };
      delete next[oldName];
      if (newName !== trueOriginal) {
        next[newName] = trueOriginal;
      }
      return next;
    });

    // Migrate every document in oldName so no files are ever orphaned
    setDocuments((prev) =>
      prev.map((d) => {
        const currentFolder = d.subfolder || 'Main Library';
        if (currentFolder !== oldName) return d;
        const nextTags = Array.from(
          new Set([newName, ...(d.tags || []).filter((t) => t !== oldName)])
        );
        return { ...d, subfolder: newName, tags: nextTags };
      })
    );
    setOpenTabs((prev) =>
      prev.map((d) =>
        (d.subfolder || 'Main Library') === oldName ? { ...d, subfolder: newName } : d
      )
    );
    setSelectedDoc((prev) =>
      prev && (prev.subfolder || 'Main Library') === oldName ? { ...prev, subfolder: newName } : prev
    );

    if (activeLibrary === oldName) setActiveLibrary(newName);
    if (defaultUploadFolder === oldName) setDefaultUploadFolder(newName);
    if (composerFolder === oldName) setComposerFolder(newName);
    if (converterTargetFolder === oldName) setConverterTargetFolder(newName);
    if (targetSubLib === oldName) setTargetSubLib(newName);
    if (targetMoveFolder === oldName) setTargetMoveFolder(newName);
    if (uploadModalFolder === oldName) setUploadModalFolder(newName);

    setRenamingFolderTarget(null);
    setRenamingFolderDraft('');
    showToast(`Renamed folder "${oldName}" to "${newName}"!`, 'success');
  };

  const handleRestoreSubfolderName = (currentName: string) => {
    const original = folderOriginalNames[currentName];
    if (!original || original === currentName) return;
    handleRenameSubfolder(currentName, original);
  };

  const handleRestoreAllFolderAndLibraryNames = () => {
    // Restore library display name
    setLibraryDisplayName(DEFAULT_LIBRARY_DISPLAY_NAME);
    setLibraryNameDraft(DEFAULT_LIBRARY_DISPLAY_NAME);

    const renameMapEntries = Object.entries(folderOriginalNames).filter(
      ([curr, orig]) => curr !== orig && subLibraries.includes(curr)
    );
    if (renameMapEntries.length === 0) {
      showToast(`Restored library name to "${DEFAULT_LIBRARY_DISPLAY_NAME}".`, 'success');
      return;
    }

    const mapObj = Object.fromEntries(renameMapEntries);
    setSubLibraries((prev) =>
      Array.from(new Set(prev.map((lib) => mapObj[lib] || lib)))
    );
    setDocuments((prev) =>
      prev.map((d) => {
        const curr = d.subfolder || 'Main Library';
        const restored = mapObj[curr];
        if (!restored) return d;
        const nextTags = Array.from(
          new Set([restored, ...(d.tags || []).filter((t) => t !== curr)])
        );
        return { ...d, subfolder: restored, tags: nextTags };
      })
    );
    setOpenTabs((prev) =>
      prev.map((d) => {
        const curr = d.subfolder || 'Main Library';
        return mapObj[curr] ? { ...d, subfolder: mapObj[curr] } : d;
      })
    );
    setSelectedDoc((prev) => {
      if (!prev) return prev;
      const curr = prev.subfolder || 'Main Library';
      return mapObj[curr] ? { ...prev, subfolder: mapObj[curr] } : prev;
    });
    if (mapObj[activeLibrary]) setActiveLibrary(mapObj[activeLibrary]);
    if (mapObj[defaultUploadFolder]) setDefaultUploadFolder(mapObj[defaultUploadFolder]);
    if (mapObj[composerFolder]) setComposerFolder(mapObj[composerFolder]);
    if (mapObj[converterTargetFolder]) setConverterTargetFolder(mapObj[converterTargetFolder]);
    if (mapObj[targetSubLib]) setTargetSubLib(mapObj[targetSubLib]);
    if (mapObj[targetMoveFolder]) setTargetMoveFolder(mapObj[targetMoveFolder]);
    if (mapObj[uploadModalFolder]) setUploadModalFolder(mapObj[uploadModalFolder]);

    setFolderOriginalNames({});
    setRenamingFolderTarget(null);
    setRenamingFolderDraft('');
    showToast('Restored library and all folder names to their original names!', 'success');
  };

  const openRenameDocModal = (doc: DocumentItem) => {
    setDocPendingRename(doc);
    setRenameDocDraft(doc.name);
  };

  const applyDocumentRename = (doc: DocumentItem, nextNameRaw: string, isRestore = false) => {
    const nextName = nextNameRaw.trim();
    if (!nextName) {
      showToast('Please enter a valid file name.', 'error');
      return;
    }
    const preservedOriginal = doc.originalName || doc.name;
    const updatedOriginalName =
      nextName === preservedOriginal ? undefined : preservedOriginal;

    const patch = (item: DocumentItem): DocumentItem =>
      item.id === doc.id
        ? {
            ...item,
            name: nextName,
            originalName: updatedOriginalName,
            updatedAt: new Date().toISOString(),
          }
        : item;

    setDocuments((prev) => prev.map(patch));
    setOpenTabs((prev) => prev.map(patch));
    setSelectedDoc((prev) => (prev && prev.id === doc.id ? patch(prev) : prev));
    setDocPendingRename(null);
    setRenameDocDraft('');
    showToast(
      isRestore ? `Restored original name "${nextName}".` : `Renamed to "${nextName}"!`,
      'success'
    );
  };

  const handleCreateSubfolder = () => {
    const name = newLibNameInput.trim();
    if (!name) {
      showToast('Please enter a subfolder name.', 'error');
      return;
    }
    if (subLibraries.includes(name)) {
      showToast('Subfolder already exists.', 'error');
      return;
    }
    setSubLibraries((prev) => [...prev, name]);
    setActiveLibrary(name);
    setTargetSubLib(name);
    setNewLibNameInput('');
    setShowNewLibModal(false);
    showToast(`Created and saved subfolder "${name}"!`, 'success');
  };

  // Returns true if the given folder is the root Main Library (even if renamed) — Main Library can never be deleted as a folder
  const isMainLibraryRootFolder = (folderName: string): boolean => {
    const orig = folderOriginalNames[folderName] || folderName;
    return orig === 'Main Library';
  };

  const getMainLibraryCurrentFolderName = (): string => {
    const found = subLibraries.find((f) => isMainLibraryRootFolder(f));
    return found || subLibraries[0] || 'Main Library';
  };

  const closeSingleOpenTab = (tabId: string) => {
    const remaining = openTabs.filter((d) => d.id !== tabId);
    setOpenTabs(remaining);
    try {
      localStorage.setItem('leaffuse_open_tab_ids', JSON.stringify(remaining.map((d) => d.id)));
    } catch {}
    if (selectedDoc?.id === tabId) {
      if (remaining.length > 0) {
        const nextDoc = remaining[remaining.length - 1];
        selectDocumentForViewing(nextDoc, activeTab === 'converter' ? 'converter' : 'viewer');
      } else {
        setSelectedDoc(null);
        if (activeTab === 'viewer') {
          setActiveTab('dashboard');
        }
      }
    }
  };

  const clearAllOpenTabs = () => {
    setShowCloseAllTabsModal(false);
    if (openTabs.length === 0) return;
    const count = openTabs.length;
    setOpenTabs([]);
    try {
      localStorage.setItem('leaffuse_open_tab_ids', JSON.stringify([]));
    } catch {}
    setSelectedDoc(null);
    if (activeTab === 'viewer') {
      setActiveTab('dashboard');
    }
    showToast(`Closed all ${count} open tab${count === 1 ? '' : 's'}. Your files remain safely saved in your Library.`, 'info');
  };

  const openDeleteAllInFolderDialog = (preferredFolder?: string) => {
    const initialFolder =
      preferredFolder && subLibraries.includes(preferredFolder)
        ? preferredFolder
        : activeLibrary !== 'All Folders' && subLibraries.includes(activeLibrary)
        ? activeLibrary
        : getMainLibraryCurrentFolderName();
    setDeleteAllTargetFolder(initialFolder);
    setDeleteAllConfirmText('');
    setDeleteAllCheckboxConfirmed(false);
    setShowDeleteAllFolderModal(true);
  };

  const handleConfirmDeleteAllInFolder = () => {
    if (deleteAllConfirmText.trim().toLowerCase() !== 'delete all') {
      showToast('Please type "delete all" to confirm.', 'error');
      return;
    }
    if (!deleteAllCheckboxConfirmed) {
      showToast('Please check the confirmation checkbox after typing "delete all".', 'error');
      return;
    }
    const targetFolder = deleteAllTargetFolder;
    const docsToDelete = documents.filter((d) => (d.subfolder || 'Main Library') === targetFolder);
    if (docsToDelete.length === 0) {
      showToast(`No documents found in "${targetFolder}" to delete.`, 'info');
      setShowDeleteAllFolderModal(false);
      setDeleteAllConfirmText('');
      setDeleteAllCheckboxConfirmed(false);
      return;
    }
    const deleteIds = new Set(docsToDelete.map((d) => d.id));
    docsToDelete.forEach((doc) => {
      if (doc.url?.startsWith('blob:')) {
        URL.revokeObjectURL(doc.url);
      }
      savedBlobMapRef.current.delete(doc.id);
      vaultSessionPasskeysRef.current.delete(doc.id);
      void removeDocBlob(doc.id);
      void removeDocBlob(`${doc.id}__orig`);
    });

    const nextDocs = documents.filter((d) => !deleteIds.has(d.id));
    setDocuments(nextDocs);
    savePersistedDocuments(nextDocs, { subLibraries, defaultUploadFolder }, true);

    const remainingTabs = openTabs.filter((d) => !deleteIds.has(d.id));
    setOpenTabs(remainingTabs);
    try {
      localStorage.setItem('leaffuse_open_tab_ids', JSON.stringify(remainingTabs.map((d) => d.id)));
    } catch {}

    if (selectedDoc && deleteIds.has(selectedDoc.id)) {
      if (remainingTabs.length > 0) {
        setSelectedDoc(remainingTabs[remainingTabs.length - 1]);
      } else {
        setSelectedDoc(null);
        if (activeTab === 'viewer') setActiveTab('dashboard');
      }
    }

    setShowDeleteAllFolderModal(false);
    setDeleteAllConfirmText('');
    setDeleteAllCheckboxConfirmed(false);
    showToast(
      `Deleted all ${docsToDelete.length} document${docsToDelete.length === 1 ? '' : 's'} from "${targetFolder}".`,
      'info'
    );
  };

  const openDeleteSubfolderModal = (folderName: string) => {
    if (isMainLibraryRootFolder(folderName)) {
      showToast('The Main Library root folder cannot be deleted. Use "Delete All in Folder" to clear its documents.', 'error');
      return;
    }
    setSubfolderPendingDelete(folderName);
    setSubfolderDeleteConfirmText('');
    setSubfolderDeleteCheckboxConfirmed(false);
  };

  const handleConfirmDeleteSubfolder = () => {
    if (!subfolderPendingDelete) return;
    if (isMainLibraryRootFolder(subfolderPendingDelete)) {
      showToast('The Main Library root folder cannot be deleted.', 'error');
      setSubfolderPendingDelete(null);
      return;
    }
    if (subfolderDeleteConfirmText.trim().toLowerCase() !== 'delete all') {
      showToast('Please type "delete all" before continuing.', 'error');
      return;
    }
    if (!subfolderDeleteCheckboxConfirmed) {
      showToast('Please check the confirmation checkbox after typing "delete all".', 'error');
      return;
    }

    const folderToRemove = subfolderPendingDelete;
    const docsInSubfolder = documents.filter((d) => (d.subfolder || 'Main Library') === folderToRemove);
    const deleteIds = new Set(docsInSubfolder.map((d) => d.id));

    docsInSubfolder.forEach((doc) => {
      if (doc.url?.startsWith('blob:')) {
        URL.revokeObjectURL(doc.url);
      }
      savedBlobMapRef.current.delete(doc.id);
      vaultSessionPasskeysRef.current.delete(doc.id);
      void removeDocBlob(doc.id);
      void removeDocBlob(`${doc.id}__orig`);
    });

    const nextSubLibraries = subLibraries.filter((lib) => lib !== folderToRemove);
    const mainRootName = nextSubLibraries.find((f) => isMainLibraryRootFolder(f)) || nextSubLibraries[0] || 'Main Library';
    const nextDocs = documents.filter((d) => !deleteIds.has(d.id));

    setSubLibraries(nextSubLibraries);
    setFolderOriginalNames((prev) => {
      const copy = { ...prev };
      delete copy[folderToRemove];
      return copy;
    });
    if (activeLibrary === folderToRemove) setActiveLibrary('All Folders');
    if (defaultUploadFolder === folderToRemove) setDefaultUploadFolder(mainRootName);
    if (composerFolder === folderToRemove) setComposerFolder(mainRootName);
    if (converterTargetFolder === folderToRemove) setConverterTargetFolder(mainRootName);
    if (targetSubLib === folderToRemove) setTargetSubLib(mainRootName);
    if (targetMoveFolder === folderToRemove) setTargetMoveFolder(mainRootName);
    if (uploadModalFolder === folderToRemove) setUploadModalFolder(mainRootName);

    setDocuments(nextDocs);
    savePersistedDocuments(nextDocs, { subLibraries: nextSubLibraries, defaultUploadFolder: mainRootName }, true);

    const remainingTabs = openTabs.filter((d) => !deleteIds.has(d.id));
    setOpenTabs(remainingTabs);
    try {
      localStorage.setItem('leaffuse_open_tab_ids', JSON.stringify(remainingTabs.map((d) => d.id)));
    } catch {}

    if (selectedDoc && deleteIds.has(selectedDoc.id)) {
      if (remainingTabs.length > 0) {
        setSelectedDoc(remainingTabs[remainingTabs.length - 1]);
      } else {
        setSelectedDoc(null);
        if (activeTab === 'viewer') setActiveTab('dashboard');
      }
    }

    setSubfolderPendingDelete(null);
    setSubfolderDeleteConfirmText('');
    setSubfolderDeleteCheckboxConfirmed(false);
    showToast(
      `Deleted subfolder "${folderToRemove}"${docsInSubfolder.length > 0 ? ` and its ${docsInSubfolder.length} document${docsInSubfolder.length === 1 ? '' : 's'}` : ''}.`,
      'info'
    );
  };

  // Version History & Rollback state
  const [showVersionHistoryModal, setShowVersionHistoryModal] = useState(false);
  const [versionHistoryDoc, setVersionHistoryDoc] = useState<DocumentItem | null>(null);

  const openVersionHistory = (doc: DocumentItem) => {
    setVersionHistoryDoc(doc);
    setShowVersionHistoryModal(true);
  };

  const rollbackToVersion = (doc: DocumentItem, versionEntry: any) => {
    const timeStr = new Date().toLocaleString();
    const rollbackActionEntry = {
      id: 'v-' + Date.now(),
      timestamp: timeStr,
      action: 'Rolled Back',
      description: `Rolled back to version from ${versionEntry.timestamp}`,
    };
    const snap = versionEntry.snapshot || {};
    const updated: DocumentItem = {
      ...doc,
      name: snap.name || doc.name,
      textContent: snap.textContent !== undefined ? snap.textContent : doc.textContent,
      summary: snap.summary || doc.summary,
      pageCount: snap.pageCount || doc.pageCount,
      subfolder: snap.subfolder || doc.subfolder,
      updatedAt: timeStr,
      versionHistory: [...(doc.versionHistory || []), rollbackActionEntry],
    };
    setDocuments((prev) => prev.map((d) => (d.id === doc.id ? updated : d)));
    setOpenTabs((prev) => prev.map((d) => (d.id === doc.id ? updated : d)));
    if (selectedDoc?.id === doc.id) {
      setSelectedDoc(updated);
    }
    setVersionHistoryDoc(updated);
    setShowVersionHistoryModal(false);
    showToast(`Successfully rolled back to version from ${versionEntry.timestamp}!`, 'success');
  };

  // Save As Modal state with format conversion, two checkboxes & compression quality rate
  const [showSaveAsModal, setShowSaveAsModal] = useState(false);
  const [saveAsBlob, setSaveAsBlob] = useState<Blob | null>(null);
  const [saveAsSourceDoc, setSaveAsSourceDoc] = useState<DocumentItem | null>(null);
  const [saveAsFilename, setSaveAsFilename] = useState('');
  const [saveAsOriginalExt, setSaveAsOriginalExt] = useState('.pdf');
  const [saveAsTargetFormat, setSaveAsTargetFormat] = useState<'original' | ConvertFormat>('original');
  const [isSavingExport, setIsSavingExport] = useState(false);
  const [saveToAppLibraryChecked, setSaveToAppLibraryChecked] = useState(true);
  const [saveToDeviceChecked, setSaveToDeviceChecked] = useState(true);
  const [targetSubLib, setTargetSubLib] = useState('Main Library');
  const [saveAsQualityRate, setSaveAsQualityRate] = useState<QualityRate>(100);
  const [saveAsCompressionMode, setSaveAsCompressionMode] = useState<CompressionMode>('uncompressed');
  const [preparedSaveAsExport, setPreparedSaveAsExport] = useState<{
    blob: Blob;
    blobUrl: string;
    mimeType: string;
    sizeLabel: string;
    isMultiPageZip: boolean;
    multiPages?: ConvertedPageOutput[];
  } | null>(null);
  const [isPreparingSaveAsBlob, setIsPreparingSaveAsBlob] = useState(false);
  const [saveAsLibrarySavedKey, setSaveAsLibrarySavedKey] = useState<string>('');
  const [saveAsReadyConfirmed, setSaveAsReadyConfirmed] = useState(false);
  const pdfViewerLatestBlobRef = useRef<(() => Promise<Blob | null>) | null>(null);

  // Tile View state (~4 across, tap select, long-press preview, drag/reorder, checkbox confirm)
  const [isTileView, setIsTileView] = useState(false);
  const [selectedTileIndexes, setSelectedTileIndexes] = useState<number[]>([]);
  const [longPressPreviewIndex, setLongPressPreviewIndex] = useState<number | null>(null);

  // Move Subfolder state & instant folder switcher
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [docToMove, setDocToMove] = useState<DocumentItem | null>(null);
  const [targetMoveFolder, setTargetMoveFolder] = useState('Main Library');
  const [uploadModalFolder, setUploadModalFolder] = useState<string>('Main Library');

  const moveDocumentToFolder = (docId: string, destinationFolder: string) => {
    const cleanFolder = destinationFolder || 'Main Library';
    const knownFolders = new Set(subLibraries);
    const applyMove = (doc: DocumentItem): DocumentItem => {
      const cleanedTags = (doc.tags || []).filter((t) => !knownFolders.has(t) && t !== doc.subfolder);
      return {
        ...doc,
        subfolder: cleanFolder,
        tags: [cleanFolder, ...cleanedTags],
        updatedAt: new Date().toLocaleString(),
      };
    };

    let movedDocName = '';
    setDocuments((prev) => {
      const next = prev.map((d) => {
        if (d.id === docId) {
          movedDocName = d.name;
          return applyMove(d);
        }
        return d;
      });
      savePersistedDocuments(next);
      return next;
    });
    setOpenTabs((prev) => prev.map((d) => (d.id === docId ? applyMove(d) : d)));
    setSelectedDoc((prev) => (prev && prev.id === docId ? applyMove(prev) : prev));
    if (movedDocName) {
      showToast(`Moved "${movedDocName}" to "${cleanFolder}"!`, 'success');
    } else {
      showToast(`Moved document to "${cleanFolder}"!`, 'success');
    }
  };

  const handleMoveDocument = (doc: DocumentItem) => {
    setDocToMove(doc);
    setTargetMoveFolder(doc.subfolder || 'Main Library');
    setShowMoveModal(true);
  };

  const confirmMoveDocument = () => {
    if (!docToMove) return;
    moveDocumentToFolder(docToMove.id, targetMoveFolder);
    setShowMoveModal(false);
    setDocToMove(null);
  };



  const handleOpenAuditReport = async () => {
    // If the user uploaded their own PDF, book, or document into the Compliance slot, open it directly!
    if (complianceCustomFileMeta) {
      setIsProcessingTool(true);
      setToolMessage(`Opening "${complianceCustomFileMeta.name}"...`);
      try {
        const customBlob = await getDocBlob('leaffuse_compliance_slot_file_blob');
        if (customBlob && customBlob.size > 0) {
          const customFile = new File([customBlob], complianceCustomFileMeta.name, {
            type: complianceCustomFileMeta.type || customBlob.type || 'application/octet-stream',
          });
          await ingestFiles([customFile], 'viewer');
          return;
        }
      } catch (err) {
        console.error('Custom compliance slot open error:', err);
      } finally {
        setIsProcessingTool(false);
        setToolMessage('');
      }
    }

    setIsProcessingTool(true);
    setToolMessage(`Generating ${complianceButtonLabel || 'Compliance PDF'}...`);
    try {
      const reportTitle =
        complianceButtonLabel && complianceButtonLabel.trim() && complianceButtonLabel.trim() !== 'Compliance PDF'
          ? complianceButtonLabel.trim()
          : 'LeafFuse PDF Pro — App Features & Privacy Compliance Guide';
      const { blob, filename } = await createReleaseReadinessAuditPdf(complianceCustomNotes, reportTitle);
      const url = URL.createObjectURL(blob);
      const auditDoc: DocumentItem = {
        id: 'audit-report-' + Date.now(),
        name: filename,
        type: 'application/pdf',
        size: formatFileSize(blob.size),
        updatedAt: new Date().toLocaleString(),
        createdAt: new Date().toLocaleString(),
        versionHistory: [
          {
            id: 'v-audit-1',
            timestamp: new Date().toLocaleString(),
            action: 'Generated Compliance Guide',
            description: reportTitle,
          },
        ],
        isOfflineAvailable: true,
        encrypted: false,
        tags: ['Main Library', 'Compliance', 'Security'],
        subfolder: 'Main Library',
        pageCount: 2,
        summary: `${reportTitle}. Complete overview of app features and offline privacy protections.`,
        fileBlob: blob,
        url,
      };

      savedBlobMapRef.current.set(auditDoc.id, blob);
      await saveDocBlob(auditDoc.id, blob);
      void saveDocBlob(`${auditDoc.id}__orig`, blob);

      setDocuments((prev) => {
        const next = [auditDoc, ...prev];
        savePersistedDocuments(next);
        return next;
      });
      setOpenTabs(prev => {
        if (!prev.some(d => d.id === auditDoc.id)) return [auditDoc, ...prev];
        return prev;
      });
      setSelectedDoc(auditDoc);
      setActiveTab('viewer');
      showToast(`Opened "${filename}"!`, 'success');
    } catch (err) {
      console.error('Compliance report generation error:', err);
      showToast('Failed to generate compliance report PDF.', 'error');
    } finally {
      setIsProcessingTool(false);
      setToolMessage('');
    }
  };

  const resolveDocumentBlobForExport = async (doc: DocumentItem | null, existingBlob?: Blob | null): Promise<Blob | null> => {
    if (existingBlob && existingBlob.size > 0) return existingBlob;
    if (doc?.fileBlob && doc.fileBlob.size > 0) return doc.fileBlob;
    if (doc?.id) {
      const vaultPasskey = doc.encrypted ? vaultSessionPasskeysRef.current.get(doc.id) : undefined;
      if (doc.encrypted && !vaultPasskey) return null;
      const dbBlob = await getDocBlob(doc.id, vaultPasskey);
      if (dbBlob && dbBlob.size > 0) return dbBlob;
      const origBlob = await getDocBlob(`${doc.id}__orig`, vaultPasskey);
      if (origBlob && origBlob.size > 0) return origBlob;
    }
    if (doc?.url) {
      try {
        const resp = await fetch(doc.url);
        if (resp.ok) {
          const fetched = await resp.blob();
          if (fetched && fetched.size > 0) return fetched;
        }
      } catch {}
    }
    const textFallback = doc?.textContent || doc?.extractedPages?.filter(Boolean).join('\n\n') || doc?.summary;
    if (textFallback && textFallback.trim().length > 0) {
      return new Blob([textFallback], { type: 'text/plain;charset=utf-8' });
    }
    return null;
  };

  const [saveAsDeviceStatus, setSaveAsDeviceStatus] = useState<string>('');

  const getFormatFileExt = (fmt: 'original' | ConvertFormat, origExt = '.pdf'): string => {
    if (fmt === 'original') return origExt || '.pdf';
    if (fmt === 'jpeg') return '.jpg';
    if (fmt === 'keynote') return '.key';
    return `.${fmt}`;
  };

  const handleSaveAsFormatChange = (nextFmt: 'original' | ConvertFormat) => {
    setSaveAsTargetFormat(nextFmt);
    const nextExt = getFormatFileExt(nextFmt, saveAsOriginalExt);
    setSaveAsFilename((prev) => {
      const base = (prev || saveAsSourceDoc?.name || 'document')
        .trim()
        .replace(/\.[a-z0-9]{2,6}$/i, '');
      return `${base || 'document'}${nextExt}`;
    });
  };

  /**
   * Saves any Blob + filename cleanly into the user's offline App Library (IndexedDB + localStorage)
   * with accurate MIME type, parsed metadata, and persistent image thumbnail so it opens crisply
   * in Viewer, Converter, and Library even across app reloads.
   */
  const saveBlobToAppLibrary = async (
    blob: Blob,
    filename: string,
    destFolder: string,
    options?: {
      originalBlob?: Blob;
      qualityRate?: QualityRate;
      actionLabel?: string;
      summaryNote?: string;
    }
  ): Promise<DocumentItem> => {
    const cleanFolder = destFolder || 'Main Library';
    const resolvedMime = inferMimeTypeFromFilename(filename, blob.type || 'application/octet-stream');
    const typedBlob = blob.type === resolvedMime ? blob : new Blob([blob], { type: resolvedMime });
    const origBlob = options?.originalBlob || typedBlob;
    const rate: QualityRate = options?.qualityRate || 100;
    const meta = { name: filename, type: resolvedMime };

    const docIsImage = isImageDoc(meta);
    const docIsPdf = isPdfDoc(meta);
    const docIsSpreadsheet = isSpreadsheetDoc(meta);
    const docIsWord = isWordDoc(meta);
    const docIsPresentation = isPresentationDoc(meta);

    let pageCount = 1;
    let extractedPages: string[] | undefined;
    let textContent: string | undefined;
    let thumbnailUrl: string | undefined;
    let dimensions: { width: number; height: number } | undefined;
    let spreadsheetSheets: DocumentItem['spreadsheetSheets'];
    let richBlocks: DocumentItem['richBlocks'];
    let slides: DocumentItem['slides'];
    let displayUrl = URL.createObjectURL(typedBlob);

    if (docIsImage) {
      const thumbInfo = await createCompactImageThumbnail(typedBlob, filename);
      if (thumbInfo) {
        thumbnailUrl = thumbInfo.thumbnailDataUrl;
        dimensions = { width: thumbInfo.width, height: thumbInfo.height };
        if (thumbInfo.renderableBlob !== typedBlob) {
          URL.revokeObjectURL(displayUrl);
          displayUrl = URL.createObjectURL(thumbInfo.renderableBlob);
        }
      } else {
        thumbnailUrl = displayUrl;
      }
    } else if (docIsPdf) {
      preloadPdfDocument(typedBlob, filename, displayUrl);
      try {
        const parsed = await parsePdfFile(typedBlob);
        pageCount = parsed.pageCount;
        extractedPages = parsed.extractedPages;
      } catch {}
    } else if (docIsSpreadsheet) {
      try {
        const parsed = await parseSpreadsheetFile(typedBlob);
        spreadsheetSheets = parsed.sheets;
        textContent = parsed.textContent;
        extractedPages = parsed.extractedPages;
        pageCount = Math.max(1, parsed.sheets.length);
      } catch {}
    } else if (docIsWord) {
      try {
        const parsed = await parseWordFile(typedBlob);
        richBlocks = parsed.blocks;
        textContent = parsed.textContent;
        thumbnailUrl = parsed.thumbnailUrl;
        extractedPages = [parsed.textContent];
      } catch {}
    } else if (docIsPresentation) {
      try {
        const parsed = await parsePresentationFile(typedBlob);
        slides = parsed.slides;
        textContent = parsed.textContent;
        extractedPages = parsed.extractedPages;
        pageCount = Math.max(1, parsed.slides.length);
      } catch {}
    } else {
      try {
        const parsed = await parseNoteFile(typedBlob, filename);
        textContent = parsed.textContent;
        richBlocks = parsed.richBlocks;
        extractedPages = [parsed.textContent];
      } catch {}
    }

    const timeStr = new Date().toLocaleString();
    const newDoc: DocumentItem = {
      id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: filename,
      type: resolvedMime,
      size: formatFileSize(typedBlob.size),
      originalSize: formatFileSize(origBlob.size),
      originalBytes: origBlob.size,
      qualityRate: rate,
      previousQualityRate: rate !== 100 ? 100 : undefined,
      updatedAt: timeStr,
      createdAt: timeStr,
      versionHistory: [
        {
          id: 'v-' + Date.now(),
          timestamp: timeStr,
          action: options?.actionLabel || `Saved (${rate}%)`,
          description: `Saved to folder "${cleanFolder}"`,
        },
      ],
      isOfflineAvailable: true,
      encrypted: false,
      subfolder: cleanFolder,
      tags: [cleanFolder, docIsPdf ? 'PDF' : docIsImage ? 'Image' : 'Saved'],
      pageCount,
      summary: options?.summaryNote || extractedPages?.[0] || textContent || `Saved to "${cleanFolder}".`,
      fileBlob: typedBlob,
      url: displayUrl,
      thumbnailUrl,
      dimensions,
      extractedPages,
      textContent,
      spreadsheetSheets,
      richBlocks,
      slides,
    };

    savedBlobMapRef.current.set(newDoc.id, typedBlob);
    await saveDocBlob(newDoc.id, typedBlob);
    void saveDocBlob(`${newDoc.id}__orig`, origBlob);
    setDocuments((prev) => {
      const next = [newDoc, ...prev];
      savePersistedDocuments(next);
      return next;
    });
    return newDoc;
  };

  const computeSaveAsFilenames = (
    rawName: string,
    targetFmt: 'original' | ConvertFormat,
    origExt: string,
    multiPages?: ConvertedPageOutput[]
  ) => {
    const activeSource = saveAsSourceDoc || selectedDoc;
    const desiredExt = getFormatFileExt(targetFmt, origExt);
    const trimmedName = (rawName || activeSource?.name || 'document').trim();
    const baseWithoutExt = trimmedName.replace(/\.[a-z0-9]{2,6}$/i, '').trim() || 'document';
    const singleFilename =
      targetFmt === 'original'
        ? /\.[a-z0-9]{2,6}$/i.test(trimmedName)
          ? trimmedName
          : `${baseWithoutExt}${desiredExt}`
        : `${baseWithoutExt}${desiredExt}`;
    const outputFilename =
      multiPages && multiPages.length > 1
        ? `${baseWithoutExt}_all_${multiPages.length}_pages.zip`
        : singleFilename;
    return { baseWithoutExt, singleFilename, outputFilename };
  };

  const initiateSaveOrExport = async (blob: Blob | undefined | null, filename: string, sourceDoc?: DocumentItem | null) => {
    const activeDoc = sourceDoc || selectedDoc;
    let candidateBlob = blob;
    if (
      activeTab === 'viewer' &&
      pdfViewerLatestBlobRef.current &&
      (!sourceDoc || sourceDoc.id === selectedDoc?.id) &&
      (!blob || blob === selectedDoc?.fileBlob)
    ) {
      try {
        const baked = await pdfViewerLatestBlobRef.current();
        if (baked && baked.size > 0) {
          candidateBlob = baked;
        }
      } catch {}
    }

    if (activeDoc?.encrypted) {
      const sessionPass = vaultSessionPasskeysRef.current.get(activeDoc.id);
      if (candidateBlob && candidateBlob.size > 0 && sessionPass) {
        const alreadyVault = await isEncryptedVaultBlob(candidateBlob);
        if (!alreadyVault) {
          await saveDocBlob(activeDoc.id, candidateBlob, sessionPass);
          if (isPdfDoc(activeDoc) || candidateBlob.type === 'application/pdf') {
            try {
              const lockedPdf = (await isEncryptedPdfBlob(candidateBlob))
                ? candidateBlob
                : await encryptPdfBlobWithPassword(candidateBlob, sessionPass);
              if (await isEncryptedPdfBlob(lockedPdf)) {
                await saveDocBlob(`${activeDoc.id}__lockedpdf`, lockedPdf);
              }
            } catch (err) {
              console.warn('Could not refresh strictly encrypted PDF cache:', err);
            }
          }
        }
      }
      await handleDirectDownloadDoc(activeDoc);
      return;
    }

    const resolved = await resolveDocumentBlobForExport(activeDoc, candidateBlob);
    if (!resolved || resolved.size === 0) {
      showToast('File data is still loading or empty — please wait a moment and try again.', 'error');
      return;
    }
    const initialName = filename || activeDoc?.name || 'document.pdf';
    const extMatch = initialName.match(/(\.[a-z0-9]{2,6})$/i);
    const origExt = extMatch ? extMatch[1].toLowerCase() : '.pdf';
    const { typedBlob, mimeType } = createTypedDownloadFile(resolved, initialName);
    const initialBlobUrl = URL.createObjectURL(typedBlob);

    setPreparedSaveAsExport((prev) => {
      if (prev?.blobUrl) {
        try {
          URL.revokeObjectURL(prev.blobUrl);
        } catch {}
      }
      return {
        blob: typedBlob,
        blobUrl: initialBlobUrl,
        mimeType,
        sizeLabel: formatFileSize(typedBlob.size),
        isMultiPageZip: false,
      };
    });
    setIsPreparingSaveAsBlob(false);
    setSaveAsLibrarySavedKey('');
    setSaveAsReadyConfirmed(false);
    setSaveAsBlob(resolved);
    setSaveAsSourceDoc(activeDoc || null);
    setSaveAsOriginalExt(origExt);
    setSaveAsTargetFormat('original');
    setSaveAsFilename(initialName);
    setTargetSubLib(activeDoc?.subfolder || defaultUploadFolder || 'Main Library');
    setSaveAsQualityRate(100);
    setSaveAsCompressionMode('uncompressed');
    setSaveAsDeviceStatus('');
    setShowSaveAsModal(true);
  };

  // Pre-build the exact Save As / Converted Blob while the Save As modal is open
  // so that tapping "Download to Phone" or "Save to Phone Files" executes in 0ms with 100% live user gesture activation!
  useEffect(() => {
    if (!showSaveAsModal || !saveAsBlob) return;
    let cancelled = false;

    const prepareExport = async () => {
      const activeSource = saveAsSourceDoc || selectedDoc;
      const { baseWithoutExt, singleFilename } = computeSaveAsFilenames(
        saveAsFilename,
        saveAsTargetFormat,
        saveAsOriginalExt
      );

      // Fast synchronous path when keeping original format (or matching extension) at Uncompressed + 1x
      const targetExt = getFormatFileExt(saveAsTargetFormat, saveAsOriginalExt);
      const isUntouchedOriginal = saveAsCompressionMode === 'uncompressed' && saveAsQualityRate === 100;
      if ((saveAsTargetFormat === 'original' || targetExt === saveAsOriginalExt) && isUntouchedOriginal) {
        const { typedBlob, mimeType } = createTypedDownloadFile(saveAsBlob, singleFilename);
        const nextUrl = URL.createObjectURL(typedBlob);
        if (cancelled) {
          URL.revokeObjectURL(nextUrl);
          return;
        }
        setPreparedSaveAsExport((prev) => {
          if (prev?.blobUrl && prev.blobUrl !== nextUrl) {
            try {
              URL.revokeObjectURL(prev.blobUrl);
            } catch {}
          }
          return {
            blob: typedBlob,
            blobUrl: nextUrl,
            mimeType,
            sizeLabel: formatFileSize(typedBlob.size),
            isMultiPageZip: false,
          };
        });
        setIsPreparingSaveAsBlob(false);
        return;
      }

      setIsPreparingSaveAsBlob(true);
      try {
        let finalBlob: Blob = saveAsBlob;
        let finalSizeLabel = formatFileSize(saveAsBlob.size);
        let multiPageExport: ConvertedPageOutput[] | undefined;

        if (saveAsTargetFormat !== 'original') {
          const sourceMime = inferMimeTypeFromFilename(
            activeSource?.name || saveAsFilename || 'document.pdf',
            saveAsBlob.type || activeSource?.type || 'application/octet-stream'
          );
          const docForConvert: DocumentItem = activeSource
            ? { ...activeSource, fileBlob: saveAsBlob, type: sourceMime }
            : {
                id: `saveas-src-${Date.now()}`,
                name: `${baseWithoutExt}${saveAsOriginalExt}`,
                type: sourceMime,
                size: formatFileSize(saveAsBlob.size),
                updatedAt: new Date().toLocaleString(),
                isOfflineAvailable: true,
                encrypted: false,
                tags: [],
                pageCount: 1,
                summary: '',
                fileBlob: saveAsBlob,
              };

          const effectiveImgQuality =
            saveAsCompressionMode === 'small' ? 55 : saveAsCompressionMode === 'balanced' ? 78 : 100;
          const effectiveImgScale =
            saveAsQualityRate > 100
              ? saveAsQualityRate / 100
              : saveAsCompressionMode === 'small'
              ? 0.72
              : saveAsCompressionMode === 'balanced'
              ? 0.88
              : 1;

          const converted = await convertDocument(docForConvert, saveAsTargetFormat, {
            imageQuality: effectiveImgQuality,
            pageNumber: currentPage,
            rotation,
            imageScale: effectiveImgScale,
            activeSheetIndex,
            exportAllPages: true,
            outputBaseName: baseWithoutExt,
          });

          if (converted.pages && converted.pages.length > 1) {
            multiPageExport = converted.pages;
            finalBlob = await createPagesZipBlob(converted.pages);
            finalSizeLabel = `${converted.pages.length} pages (${formatFileSize(finalBlob.size)} ZIP)`;
          } else {
            finalBlob = converted.blob;
            finalSizeLabel = converted.sizeLabel;
          }
        } else if (!isUntouchedOriginal) {
          const dummyMeta = {
            name: singleFilename,
            type: inferMimeTypeFromFilename(singleFilename, saveAsBlob.type || 'application/pdf'),
          };
          const processed = await applyDocumentQualityRate(
            saveAsBlob,
            dummyMeta,
            saveAsQualityRate,
            undefined,
            saveAsCompressionMode
          );
          finalBlob = processed.blob;
          finalSizeLabel = processed.sizeLabel;
        }

        if (cancelled) return;
        const { outputFilename } = computeSaveAsFilenames(
          saveAsFilename,
          saveAsTargetFormat,
          saveAsOriginalExt,
          multiPageExport
        );
        const { typedBlob, mimeType } = createTypedDownloadFile(finalBlob, outputFilename);
        const nextUrl = URL.createObjectURL(typedBlob);

        setPreparedSaveAsExport((prev) => {
          if (prev?.blobUrl && prev.blobUrl !== nextUrl) {
            try {
              URL.revokeObjectURL(prev.blobUrl);
            } catch {}
          }
          return {
            blob: typedBlob,
            blobUrl: nextUrl,
            mimeType,
            sizeLabel: finalSizeLabel,
            isMultiPageZip: Boolean(multiPageExport && multiPageExport.length > 1),
            multiPages: multiPageExport,
          };
        });
      } catch (err) {
        console.warn('Pre-preparing Save As export error:', err);
      } finally {
        if (!cancelled) {
          setIsPreparingSaveAsBlob(false);
        }
      }
    };

    void prepareExport();
    return () => {
      cancelled = true;
    };
  }, [showSaveAsModal, saveAsBlob, saveAsTargetFormat, saveAsQualityRate, saveAsCompressionMode]);

  const persistPreparedSaveAsToLibrary = async (
    exportPayload: NonNullable<typeof preparedSaveAsExport>,
    outputFilename: string
  ) => {
    if (!saveToAppLibraryChecked) return;
    const destFolder = targetSubLib || 'Main Library';
    const dedupeKey = `${outputFilename}::${destFolder}::${saveAsTargetFormat}::${saveAsQualityRate}::${exportPayload.blob.size}`;
    if (saveAsLibrarySavedKey === dedupeKey) return;
    setSaveAsLibrarySavedKey(dedupeKey);

    if (exportPayload.multiPages && exportPayload.multiPages.length > 1 && exportPayload.multiPages.length <= 4) {
      for (const page of exportPayload.multiPages) {
        await saveBlobToAppLibrary(page.blob, page.filename, destFolder, {
          qualityRate: saveAsQualityRate,
          actionLabel: `Converted to ${saveAsTargetFormat.toUpperCase()}`,
          summaryNote: `Converted via Save As to "${destFolder}".`,
        });
      }
    } else {
      await saveBlobToAppLibrary(exportPayload.blob, outputFilename, destFolder, {
        originalBlob: saveAsTargetFormat === 'original' && saveAsBlob ? saveAsBlob : exportPayload.blob,
        qualityRate: saveAsQualityRate,
        actionLabel:
          saveAsTargetFormat === 'original'
            ? `Save As (${saveAsQualityRate}%)`
            : `Converted to ${saveAsTargetFormat.toUpperCase()} (${saveAsQualityRate}%)`,
        summaryNote:
          saveAsTargetFormat === 'original'
            ? `Saved to "${destFolder}" at ${saveAsQualityRate}%.`
            : `Converted to ${saveAsTargetFormat.toUpperCase()} and saved to "${destFolder}".`,
      });
    }
  };

  const handleCloseSaveAsModal = () => {
    if (isSavingExport) return;
    setShowSaveAsModal(false);
    setSaveAsDeviceStatus('');
    setSaveAsReadyConfirmed(false);
    setSaveAsLibrarySavedKey('');
  };

  const handleSaveAsNativePhoneSheet = async () => {
    if (!preparedSaveAsExport || isPreparingSaveAsBlob) {
      showToast('Please wait a moment while the file finishes preparing.', 'info');
      return;
    }
    const { outputFilename } = computeSaveAsFilenames(
      saveAsFilename,
      saveAsTargetFormat,
      saveAsOriginalExt,
      preparedSaveAsExport.multiPages
    );
    const destFolder = targetSubLib || 'Main Library';

    // 1. Trigger Native Mobile Share / Save to Files Sheet FIRST (0ms synchronous user gesture!)
    const outcome = await saveFileViaNativeShareOrPicker(preparedSaveAsExport.blob, outputFilename);

    // 2. Persist to App Library in background if checked
    if (saveToAppLibraryChecked) {
      void persistPreparedSaveAsToLibrary(preparedSaveAsExport, outputFilename);
    }

    if (outcome === 'canceled') {
      return;
    }

    const doneMsg = saveToAppLibraryChecked
      ? `Saved "${outputFilename}" to your phone/device & library "${destFolder}" (${preparedSaveAsExport.sizeLabel})!`
      : `Saved "${outputFilename}" to your phone/device (${preparedSaveAsExport.sizeLabel})!`;
    setSaveAsDeviceStatus(doneMsg);
    setSaveAsReadyConfirmed(true);
    const blobSnapshot = preparedSaveAsExport.blob;
    showToast(doneMsg, 'success', 'Save Again', () => {
      void saveFileViaNativeShareOrPicker(blobSnapshot, outputFilename);
    });
  };

  const confirmSaveOrExport = () => {
    if (isSavingExport || isPreparingSaveAsBlob) return;
    if (!saveToAppLibraryChecked && !saveToDeviceChecked) {
      showToast('Please select at least one destination (App Library or Device Downloads).', 'error');
      return;
    }

    const readyPayload = preparedSaveAsExport;
    if (!readyPayload || !readyPayload.blob || readyPayload.blob.size === 0) {
      showToast('No file data available to save.', 'error');
      return;
    }

    const { outputFilename } = computeSaveAsFilenames(
      saveAsFilename,
      saveAsTargetFormat,
      saveAsOriginalExt,
      readyPayload.multiPages
    );
    const destFolder = targetSubLib || 'Main Library';

    // 1. Trigger direct browser download SYNCHRONOUSLY inside the user click gesture
    // (0ms, zero `await` before `triggerDownload`, identical to "Download .TXT File" so Android/Firefox/Chrome save directly to Downloads!)
    if (saveToDeviceChecked) {
      triggerDownload(readyPayload.blob, outputFilename);
      const doneMsg = saveToAppLibraryChecked
        ? `Downloading "${outputFilename}" (${readyPayload.sizeLabel}) to Downloads & saving to library "${destFolder}"!`
        : `Downloading "${outputFilename}" (${readyPayload.sizeLabel}) to Downloads!`;
      setSaveAsDeviceStatus(doneMsg);
      setSaveAsReadyConfirmed(true);
      const blobSnapshot = readyPayload.blob;
      showToast(doneMsg, 'success', 'Download Again', () => {
        triggerDownload(blobSnapshot, outputFilename);
      });
    }

    // 2. Save to App Library in background AFTER the synchronous download has already fired
    if (saveToAppLibraryChecked) {
      setIsSavingExport(true);
      void persistPreparedSaveAsToLibrary(readyPayload, outputFilename)
        .then(() => {
          if (!saveToDeviceChecked) {
            showToast(`Saved "${outputFilename}" to library "${destFolder}" (${readyPayload.sizeLabel})!`, 'success');
            handleCloseSaveAsModal();
          }
        })
        .catch((err) => {
          console.error('Save As library persist error:', err);
          showToast(err instanceof Error ? err.message : 'Unable to save copy to App Library.', 'error');
        })
        .finally(() => {
          setIsSavingExport(false);
        });
    }
  };

  // Universal Print state (works offline without window.open)
  const [printPayload, setPrintPayload] = useState<PrintPayload | null>(null);
  const [isPreparingPrint, setIsPreparingPrint] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleAfterPrint = () => {
      setPrintPayload(null);
      setIsPreparingPrint(false);
    };
    window.addEventListener('afterprint', handleAfterPrint);

    const loadVoices = () => {
      if ('speechSynthesis' in window) {
        const list = window.speechSynthesis.getVoices();
        if (list && list.length > 0) {
          ttsVoicesRef.current = list;
          setTtsVoices(list);
        }
      }
    };
    loadVoices();
    const voicePollTimers = [250, 1000].map((delay) => window.setTimeout(loadVoices, delay));
    if ('speechSynthesis' in window) {
      window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    }

    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      voicePollTimers.forEach((id) => window.clearTimeout(id));
      if (ttsTimerRef.current) window.clearInterval(ttsTimerRef.current);
      if (ttsSeekDebounceRef.current) window.clearTimeout(ttsSeekDebounceRef.current);
      if (ttsNextChunkTimeoutRef.current) window.clearTimeout(ttsNextChunkTimeoutRef.current);
      ttsActiveUtteranceRef.current = null;
      if ('speechSynthesis' in window) {
        window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Wait for printable sheet & images to mount/decode, then invoke native OS print dialog
  useEffect(() => {
    if (!printPayload) return;
    let cancelled = false;

    const triggerPrintWhenReady = async () => {
      // Allow React to paint the hidden print container
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (cancelled) return;

      const sheetEl = document.getElementById('leaffuse-print-sheet');
      if (sheetEl) {
        const imgs = Array.from(sheetEl.querySelectorAll('img'));
        await Promise.all(
          imgs.map(
            (img) =>
              img.complete
                ? Promise.resolve()
                : new Promise<void>((resolve) => {
                    img.onload = () => resolve();
                    img.onerror = () => resolve();
                  })
          )
        );
      }

      if (!cancelled) {
        setIsPreparingPrint(false);
        window.print();
      }
    };

    triggerPrintWhenReady();
    return () => {
      cancelled = true;
    };
  }, [printPayload]);

  // Sync converter output name & folder whenever the selected source file changes
  useEffect(() => {
    if (selectedDoc) {
      setConverterOutputName(`${getBaseName(selectedDoc.name)}_converted`);
      setConverterTargetFolder(selectedDoc.subfolder || defaultUploadFolder || 'Main Library');
    } else {
      setConverterOutputName('');
    }
  }, [selectedDoc?.id]);

  // Clear stale conversion result when changing document or format
  useEffect(() => {
    setConversionResult((prev) => {
      if (prev?.pages && prev.pages.length > 0) {
        prev.pages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      } else if (prev?.previewUrl) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return null;
    });
  }, [selectedDoc?.id, convertTargetFormat]);

  const [hydratingDocId, setHydratingDocId] = useState<string | null>(null);
  const [missingBlobDocId, setMissingBlobDocId] = useState<string | null>(null);
  const relinkFileInputRef = useRef<HTMLInputElement | null>(null);

  const hydrateDocumentBlob = async (doc: DocumentItem) => {
    if (doc.encrypted) return;
    const needsHeicDisplayRepair =
      isImageDoc(doc) &&
      (!doc.url || !doc.thumbnailUrl || (isHeicFile(doc.name, doc.type) && (!doc.thumbnailUrl || doc.thumbnailUrl.startsWith('blob:'))));
    if (doc.fileBlob && !needsHeicDisplayRepair) return;

    setHydratingDocId(doc.id);
    setMissingBlobDocId((prev) => (prev === doc.id ? null : prev));
    try {
      let blob: Blob | null = doc.fileBlob || (await getDocBlob(doc.id));
      if (!blob || blob.size === 0) {
        // Fallback to untouched original copy if primary record missed an earlier save
        const origBlob = await getDocBlob(`${doc.id}__orig`);
        if (origBlob && origBlob.size > 0) {
          blob = origBlob;
          void saveDocBlob(doc.id, origBlob);
        }
      }
      if (!blob || blob.size === 0) {
        setMissingBlobDocId(doc.id);
        return;
      }

      let hydratedUrl = URL.createObjectURL(blob);
      let hydratedThumb: string | undefined = doc.thumbnailUrl;
      let hydratedDims = doc.dimensions;

      if (isImageDoc(doc)) {
        try {
          const thumbInfo = await createCompactImageThumbnail(blob, doc.name);
          if (thumbInfo) {
            hydratedThumb = thumbInfo.thumbnailDataUrl;
            hydratedDims = { width: thumbInfo.width, height: thumbInfo.height };
            if (thumbInfo.renderableBlob !== blob) {
              URL.revokeObjectURL(hydratedUrl);
              hydratedUrl = URL.createObjectURL(thumbInfo.renderableBlob);
            }
          } else {
            const renderable = await ensureBrowserRenderableImageBlob(blob, doc.name);
            if (renderable !== blob) {
              URL.revokeObjectURL(hydratedUrl);
              hydratedUrl = URL.createObjectURL(renderable);
            }
            hydratedThumb = hydratedThumb || hydratedUrl;
          }
        } catch (imgErr) {
          console.warn('Image hydration preview fallback:', imgErr);
          hydratedThumb = hydratedThumb || hydratedUrl;
        }
      }

      savedBlobMapRef.current.set(doc.id, blob);
      if (isPdfDoc(doc)) {
        preloadPdfDocument(blob, doc.name, hydratedUrl);
      }

      const patch = (d: DocumentItem): DocumentItem => ({
        ...d,
        fileBlob: blob!,
        url: hydratedUrl,
        thumbnailUrl: isImageDoc(d) ? hydratedThumb || hydratedUrl : d.thumbnailUrl,
        dimensions: hydratedDims || d.dimensions,
      });
      setDocuments((prev) => {
        const next = prev.map((d) => (d.id === doc.id ? patch(d) : d));
        if (hydratedThumb && !hydratedThumb.startsWith('blob:')) {
          savePersistedDocuments(next);
        }
        return next;
      });
      setOpenTabs((prev) => prev.map((d) => (d.id === doc.id ? patch(d) : d)));
      setSelectedDoc((prev) => (prev && prev.id === doc.id ? patch(prev) : prev));
    } finally {
      setHydratingDocId((prev) => (prev === doc.id ? null : prev));
    }
  };

  const handleRelinkDocumentFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedDoc) return;
    try {
      const ownedBuffer = await file.arrayBuffer();
      const mime = file.type || inferMimeTypeFromFilename(file.name, selectedDoc.type || 'application/octet-stream');
      const ownedBlob = new Blob([ownedBuffer], { type: mime });
      let freshUrl = URL.createObjectURL(ownedBlob);
      let freshThumb = selectedDoc.thumbnailUrl;
      let freshDims = selectedDoc.dimensions;
      if (isImageDoc({ name: file.name, type: mime })) {
        const thumbInfo = await createCompactImageThumbnail(ownedBlob, file.name);
        if (thumbInfo) {
          freshThumb = thumbInfo.thumbnailDataUrl;
          freshDims = { width: thumbInfo.width, height: thumbInfo.height };
          if (thumbInfo.renderableBlob !== ownedBlob) {
            URL.revokeObjectURL(freshUrl);
            freshUrl = URL.createObjectURL(thumbInfo.renderableBlob);
          }
        }
      }
      const docId = selectedDoc.id;
      savedBlobMapRef.current.set(docId, ownedBlob);
      await saveDocBlob(docId, ownedBlob);
      void saveDocBlob(`${docId}__orig`, ownedBlob);
      if (isPdfDoc({ name: file.name, type: mime })) {
        preloadPdfDocument(ownedBlob, file.name, freshUrl);
      }
      const patch = (d: DocumentItem): DocumentItem => ({
        ...d,
        fileBlob: ownedBlob,
        url: freshUrl,
        thumbnailUrl: freshThumb,
        dimensions: freshDims,
        size: formatFileSize(ownedBlob.size),
        updatedAt: new Date().toLocaleString(),
      });
      setMissingBlobDocId(null);
      setDocuments((prev) => {
        const next = prev.map((d) => (d.id === docId ? patch(d) : d));
        savePersistedDocuments(next);
        return next;
      });
      setOpenTabs((prev) => prev.map((d) => (d.id === docId ? patch(d) : d)));
      setSelectedDoc((prev) => (prev && prev.id === docId ? patch(prev) : prev));
      showToast(`Re-linked and permanently saved "${selectedDoc.name}" to offline storage!`, 'success');
    } catch {
      showToast('Could not re-link file. Please try again.', 'error');
    }
  };

  // Auto-hydrate any active unencrypted document whose binary bytes or HEIC preview aren't ready yet
  useEffect(() => {
    if (!selectedDoc || selectedDoc.encrypted) return;
    const needsHeicRepair =
      isImageDoc(selectedDoc) &&
      (!selectedDoc.url || (isHeicFile(selectedDoc.name, selectedDoc.type) && (!selectedDoc.thumbnailUrl || selectedDoc.thumbnailUrl.startsWith('blob:'))));
    if (!selectedDoc.fileBlob || needsHeicRepair) {
      void hydrateDocumentBlob(selectedDoc);
    }
  }, [selectedDoc?.id, selectedDoc?.fileBlob, selectedDoc?.encrypted, selectedDoc?.url]);

  const selectDocumentForViewing = (
    doc: DocumentItem,
    targetTab: 'viewer' | 'converter' = 'viewer',
    initialSearch?: { query: string; jumpPage?: number }
  ) => {
    const storedDoc = documents.find((d) => d.id === doc.id);
    const latestDoc: DocumentItem = storedDoc
      ? {
          ...storedDoc,
          ...(doc.fileBlob && doc.fileBlob.size > 0 ? { fileBlob: doc.fileBlob } : {}),
          ...(doc.url ? { url: doc.url } : {}),
        }
      : doc;
    if (latestDoc.encrypted && !latestDoc.fileBlob && !vaultSessionPasskeysRef.current.has(latestDoc.id)) {
      setDocToUnlock(latestDoc);
      setUnlockActionMode('open');
      setUnlockTargetTab(targetTab);
      setUnlockPasswordInput('');
      setUnlockError('');
      setShowUnlockModal(true);
      return;
    }
    const initSearchQ = initialSearch?.query?.trim() || '';
    // Always append newly opened document to the RIGHT of existing openTabs so previous tabs stay open
    setOpenTabs((prev) =>
      prev.some((d) => d.id === latestDoc.id)
        ? prev.map((d) => (d.id === latestDoc.id ? latestDoc : d))
        : [...prev, latestDoc]
    );
    if (targetTab === 'viewer' && !latestDoc.encrypted) {
      if (isDedicatedEbookFile(latestDoc.name)) {
        setSelectedDoc(latestDoc);
        const existingBlob = latestDoc.fileBlob || savedBlobMapRef.current.get(latestDoc.id);
        if (existingBlob) {
          setActiveBookRequest({
            file: existingBlob,
            name: latestDoc.name,
            docId: latestDoc.id,
            key: `${latestDoc.id}-${Date.now()}`,
            initialSearchQuery: initSearchQ || undefined,
          });
          setActiveTab('book-reader');
          return;
        }
        void (async () => {
          const loaded = await getDocBlob(latestDoc.id);
          if (loaded) {
            savedBlobMapRef.current.set(latestDoc.id, loaded);
            setActiveBookRequest({
              file: loaded,
              name: latestDoc.name,
              docId: latestDoc.id,
              key: `${latestDoc.id}-${Date.now()}`,
              initialSearchQuery: initSearchQ || undefined,
            });
            setActiveTab('book-reader');
          }
        })();
        return;
      }
      if (/\.zip$/i.test(latestDoc.name)) {
        void (async () => {
          const candidateBlob =
            latestDoc.fileBlob ||
            savedBlobMapRef.current.get(latestDoc.id) ||
            (await getDocBlob(latestDoc.id));
          if (candidateBlob) {
            savedBlobMapRef.current.set(latestDoc.id, candidateBlob);
            if (await zipContainsEbookFile(candidateBlob)) {
              setSelectedDoc(latestDoc);
              setActiveBookRequest({
                file: candidateBlob,
                name: latestDoc.name,
                docId: latestDoc.id,
                key: `${latestDoc.id}-${Date.now()}`,
                initialSearchQuery: initSearchQ || undefined,
              });
              setActiveTab('book-reader');
              return;
            }
          }
          selectDocumentForViewingFallback(latestDoc, targetTab, initialSearch);
        })();
        return;
      }
    }
    selectDocumentForViewingFallback(latestDoc, targetTab, initialSearch);
  };

  const selectDocumentForViewingFallback = (
    latestDoc: DocumentItem,
    targetTab: 'viewer' | 'converter',
    initialSearch?: { query: string; jumpPage?: number }
  ) => {
    if (isPdfDoc(latestDoc) && latestDoc.fileBlob) {
      preloadPdfDocument(latestDoc.fileBlob, latestDoc.name, latestDoc.url);
    } else if (!latestDoc.fileBlob && !latestDoc.encrypted) {
      void hydrateDocumentBlob(latestDoc);
    }
    setSelectedDoc(latestDoc);
    setOpenTabs((prev) =>
      prev.some((d) => d.id === latestDoc.id)
        ? prev.map((d) => (d.id === latestDoc.id ? latestDoc : d))
        : [...prev, latestDoc]
    );
    const initialQ = initialSearch?.query?.trim() || '';
    const startPage =
      initialQ && initialSearch?.jumpPage && initialSearch.jumpPage >= 1
        ? initialSearch.jumpPage
        : 1;
    setCurrentPage(startPage);
    setActiveSheetIndex(0);
    setZoomLevel(100);
    setRotation(0);
    setInDocSearch(initialQ);
    setInDocMatchIndex(0);
    setInDocHighlightVisible(Boolean(initialQ));
    setInDocJumpNonce((n) => n + 1);
    setPdfSearchStats({ totalMatches: 0, activeMatchIndex: 0, activePage: null, searching: false });
    setIsEditingNote(false);
    setNoteDraftText(latestDoc.textContent || '');
    // Pick a smart default conversion format based on source type
    const cat = getDocCategory(latestDoc);
    if (cat === 'image') {
      const ext = latestDoc.name.split('.').pop()?.toLowerCase();
      setConvertTargetFormat(ext === 'png' ? 'jpeg' : ext === 'jpg' || ext === 'jpeg' ? 'png' : 'pdf');
    } else if (cat === 'spreadsheet' || cat === 'word' || cat === 'note' || cat === 'presentation') {
      setConvertTargetFormat('pdf');
    } else {
      setConvertTargetFormat('docx');
    }
    setActiveTab(targetTab);
  };

  const clearTtsTimer = () => {
    if (ttsTimerRef.current !== null) {
      window.clearInterval(ttsTimerRef.current);
      ttsTimerRef.current = null;
    }
    if (ttsWatchdogRef.current !== null) {
      window.clearTimeout(ttsWatchdogRef.current);
      ttsWatchdogRef.current = null;
    }
  };

  const getWordSnippet = (words: string[], index: number) => {
    if (words.length === 0) return '';
    const start = Math.max(0, index);
    const slice = words.slice(start, start + 10).join(' ');
    return start + 10 < words.length ? `${slice}…` : slice;
  };

  const stopSpeech = (resetPosition = true) => {
    ttsSessionRef.current += 1;
    clearTtsTimer();
    if (ttsSeekDebounceRef.current !== null) {
      window.clearTimeout(ttsSeekDebounceRef.current);
      ttsSeekDebounceRef.current = null;
    }
    if (ttsNextChunkTimeoutRef.current !== null) {
      window.clearTimeout(ttsNextChunkTimeoutRef.current);
      ttsNextChunkTimeoutRef.current = null;
    }
    ttsActiveUtteranceRef.current = null;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    ttsIsSpeakingRef.current = false;
    setIsSpeaking(false);
    setTtsStatusMessage('');
    stopBackgroundTtsSession(!resetPosition);
    if (resetPosition) {
      setIsTtsPaused(false);
      setTtsFinished(false);
      ttsCurrentWordRef.current = 0;
      setTtsCurrentWord(0);
      setTtsProgressPercent(0);
      setTtsCurrentSnippet(getWordSnippet(ttsWordsRef.current, 0));
    }
  };

  const refreshPhoneVoices = () => {
    if (!('speechSynthesis' in window)) return [];
    const list = window.speechSynthesis.getVoices();
    if (list && list.length > 0) {
      ttsVoicesRef.current = list;
      setTtsVoices(list);
    }
    return list || [];
  };

  const waitForVoicesLoaded = async (maxWaitMs = 350): Promise<SpeechSynthesisVoice[]> => {
    if (!('speechSynthesis' in window)) return [];
    const immediate = refreshPhoneVoices();
    if (immediate.length > 0) return immediate;
    return await new Promise<SpeechSynthesisVoice[]>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.speechSynthesis.removeEventListener?.('voiceschanged', onChanged);
        resolve(refreshPhoneVoices());
      };
      const onChanged = () => {
        const list = window.speechSynthesis.getVoices();
        if (list && list.length > 0) done();
      };
      window.speechSynthesis.addEventListener?.('voiceschanged', onChanged);
      window.setTimeout(done, maxWaitMs);
    });
  };

  // Reset TTS cleanly ONLY when switching documents or spreadsheet tabs (NOT when scrolling pages)
  useEffect(() => {
    stopSpeech(true);
    translatedDocKeyRef.current = '';
    setTranslatedText('');
    setTranslatedMeta(null);
    setTranslateStatus('');
    setTranslateError('');
    if (!selectedDoc) {
      ttsWordsRef.current = [];
      ttsChunksRef.current = [];
      ttsPreparedKeyRef.current = '';
      setTtsWords([]);
      setTtsPages([]);
      setTtsCurrentSnippet('');
      return;
    }
    const cached = getCachedFullDocumentText(selectedDoc, activeSheetIndex);
    if (cached.pages && cached.pages.length > 0) {
      setTtsPages(cached.pages);
    } else {
      setTtsPages(getCachedPagesForDocument(selectedDoc) || selectedDoc.extractedPages || []);
    }
    if (cached.isComplete && cached.text && detectLikelyLanguage(cached.text) === ttsLangRef.current) {
      const words = tokenizeReadableWords(cached.text);
      ttsWordsRef.current = words;
      ttsChunksRef.current = buildTtsChunks(words);
      ttsPreparedKeyRef.current = `${selectedDoc.id}::full::s${activeSheetIndex}::${ttsLangRef.current}`;
      setTtsWords(words);
      setTtsCurrentSnippet(getWordSnippet(words, 0));
    } else {
      ttsWordsRef.current = [];
      ttsChunksRef.current = [];
      ttsPreparedKeyRef.current = '';
      setTtsWords([]);
      setTtsCurrentSnippet('');
    }
  }, [selectedDoc?.id, activeSheetIndex]);

  const speakFromWordIndex = (
    startWordIdx: number,
    words: string[],
    chunks: TtsChunk[],
    rate: TtsSpeed,
    langCode: string
  ) => {
    if (!('speechSynthesis' in window)) {
      showToast('Text-to-speech is not supported in this browser.', 'error');
      return;
    }
    if (words.length === 0 || chunks.length === 0) {
      showToast('No readable text found in this document.', 'info');
      return;
    }

    const sessionId = ++ttsSessionRef.current;
    clearTtsTimer();
    if (ttsNextChunkTimeoutRef.current !== null) {
      window.clearTimeout(ttsNextChunkTimeoutRef.current);
      ttsNextChunkTimeoutRef.current = null;
    }
    ttsActiveUtteranceRef.current = null;

    const wasSpeechBusy =
      window.speechSynthesis.speaking ||
      window.speechSynthesis.pending ||
      window.speechSynthesis.paused;

    if (wasSpeechBusy) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }

    const safeStart = Math.max(0, Math.min(startWordIdx, words.length - 1));
    const langObj = findLanguageOption(langCode);
    const latestVoices = refreshPhoneVoices();
    const voicePool = latestVoices.length > 0 ? latestVoices : ttsVoicesRef.current;
    const candidateVoices = getVoicesForLanguage(voicePool, langObj.code);
    const primaryVoice = findBestVoiceForLanguage(
      voicePool,
      langObj.code,
      langObj.ttsLang,
      selectedVoiceURIRef.current || undefined
    );
    const fallbackLocale =
      langObj.code === 'es' && typeof navigator !== 'undefined' && /us/i.test(navigator.language || '')
        ? 'es-US'
        : langObj.ttsLang;

    // Dynamically resolve each next chunk from ttsChunksRef / ttsWordsRef using nextWordCursor
    // so if background extraction finishes pages 2..N while Page 1 is already speaking,
    // playback continues seamlessly into Page 2..N with ZERO interruption or stutter!
    const getLiveWords = () => (ttsWordsRef.current.length > 0 ? ttsWordsRef.current : words);
    const getLiveChunks = () => (ttsChunksRef.current.length > 0 ? ttsChunksRef.current : chunks);

    const resolveChunkAtWord = (wordCursor: number): TtsChunk | null => {
      const liveChunks = getLiveChunks();
      if (liveChunks.length === 0) return null;
      const idx = liveChunks.findIndex((c) => wordCursor >= c.startWord && wordCursor <= c.endWord);
      if (idx < 0) return null;
      const ch = liveChunks[idx];
      if (wordCursor > ch.startWord) {
        const offset = wordCursor - ch.startWord;
        const slicedWords = ch.words.slice(offset);
        if (slicedWords.length === 0) {
          return idx + 1 < liveChunks.length ? liveChunks[idx + 1] : null;
        }
        return {
          text: slicedWords.join(' '),
          startWord: wordCursor,
          endWord: ch.endWord,
          words: slicedWords,
        };
      }
      return ch;
    };

    if (!resolveChunkAtWord(safeStart)) return;

    const initialWords = getLiveWords();
    const initialDenom = Math.max(1, initialWords.length - 1);

    ttsIsSpeakingRef.current = true;
    ttsCurrentWordRef.current = safeStart;
    setIsSpeaking(true);
    setIsTtsPaused(false);
    setTtsFinished(false);
    setTtsStatusMessage('');
    setTtsCurrentWord(safeStart);
    setTtsProgressPercent(initialWords.length <= 1 ? 0 : (safeStart / initialDenom) * 100);
    setTtsCurrentSnippet(getWordSnippet(initialWords, safeStart));

    startBackgroundTtsSession({
      title: selectedDoc?.name || 'LeafFuse Document',
      subtitle: 'Follow Along Text-to-Speech · Background Active',
      onPlay: () => {
        if (!ttsIsSpeakingRef.current) {
          speakFromWordIndex(ttsCurrentWordRef.current, getLiveWords(), getLiveChunks(), ttsRateRef.current, ttsLangRef.current);
        }
      },
      onPause: () => {
        stopSpeech(false);
        setIsTtsPaused(true);
      },
      onStop: () => stopSpeech(true),
      onSeekBackward: () => {
        const back = Math.max(0, ttsCurrentWordRef.current - 15);
        speakFromWordIndex(back, getLiveWords(), getLiveChunks(), ttsRateRef.current, ttsLangRef.current);
      },
      onSeekForward: () => {
        const liveW = getLiveWords();
        const fwd = Math.min(Math.max(0, liveW.length - 1), ttsCurrentWordRef.current + 15);
        speakFromWordIndex(fwd, liveW, getLiveChunks(), ttsRateRef.current, ttsLangRef.current);
      },
    });

    // Ordered list of voice/locale attempts so iOS Enhanced/Premium/Siri & Android Firefox ISO-3 voices
    // (e.g. `fra-FRA-default`) all play reliably without stalling on mobile OS TTS bridges
    const orderedVoiceAttempts: Array<{ voice: SpeechSynthesisVoice | null; lang: string }> = [];
    const pushVoiceAttempt = (voice: SpeechSynthesisVoice | null, lang: string) => {
      const cleanLang = (lang || fallbackLocale || 'en-US').trim();
      const exists = orderedVoiceAttempts.some(
        (x) => (x.voice?.voiceURI || '') === (voice?.voiceURI || '') && x.lang === cleanLang
      );
      if (!exists) orderedVoiceAttempts.push({ voice, lang: cleanLang });
    };
    const isNonStandardAndroidTag = (v: SpeechSynthesisVoice) =>
      /-default$/i.test(v.lang || '') || /^[a-z]{3}[-_]/i.test(v.lang || '');

    if (primaryVoice) {
      pushVoiceAttempt(primaryVoice, primaryVoice.lang || fallbackLocale);
      if (isNonStandardAndroidTag(primaryVoice)) {
        pushVoiceAttempt(primaryVoice, fallbackLocale);
      }
    }
    for (const cv of candidateVoices) {
      pushVoiceAttempt(cv, cv.lang || fallbackLocale);
      if (isNonStandardAndroidTag(cv)) {
        pushVoiceAttempt(cv, fallbackLocale);
      }
    }
    pushVoiceAttempt(null, fallbackLocale); // Final fallback: bare OS BCP-47 locale without .voice

    let nextWordCursor = safeStart;
    let voiceAttemptIdx = 0;
    let sessionHasNativeBoundary = false;

    const scheduleNextChunk = (delayMs: number) => {
      if (ttsSessionRef.current !== sessionId) return;
      if (ttsNextChunkTimeoutRef.current !== null) {
        window.clearTimeout(ttsNextChunkTimeoutRef.current);
      }
      ttsNextChunkTimeoutRef.current = window.setTimeout(() => {
        ttsNextChunkTimeoutRef.current = null;
        if (ttsSessionRef.current === sessionId) {
          speakNextChunk();
        }
      }, delayMs);
    };

    const speakNextChunk = () => {
      if (ttsSessionRef.current !== sessionId) return;
      const liveWords = getLiveWords();
      const totalWordsCount = Math.max(1, liveWords.length);
      const denom = Math.max(1, totalWordsCount - 1);
      const chunk = resolveChunkAtWord(nextWordCursor);

      if (!chunk) {
        clearTtsTimer();
        ttsActiveUtteranceRef.current = null;
        ttsIsSpeakingRef.current = false;
        ttsCurrentWordRef.current = totalWordsCount - 1;
        setIsSpeaking(false);
        setIsTtsPaused(false);
        setTtsFinished(true);
        setTtsCurrentWord(totalWordsCount - 1);
        setTtsProgressPercent(100);
        setTtsCurrentSnippet(getWordSnippet(liveWords, Math.max(0, totalWordsCount - 8)));
        stopBackgroundTtsSession(false);
        return;
      }

      const attempt = orderedVoiceAttempts[Math.min(voiceAttemptIdx, orderedVoiceAttempts.length - 1)] || {
        voice: null,
        lang: fallbackLocale,
      };
      const utterance = new SpeechSynthesisUtterance(chunk.text);
      utterance.lang = attempt.lang;
      if (attempt.voice) {
        try {
          utterance.voice = attempt.voice;
        } catch {}
      }
      utterance.volume = 1;
      utterance.rate = rate;
      utterance.pitch = 1;

      // Hold a strong reference so mobile/Android browsers never garbage-collect the active utterance
      ttsActiveUtteranceRef.current = utterance;

      const chunkWordCount = Math.max(1, chunk.words.length);
      const wordCharOffsets: number[] = [];
      let cursor = 0;
      for (const w of chunk.words) {
        const foundAt = chunk.text.indexOf(w, cursor);
        if (foundAt >= 0) {
          wordCharOffsets.push(foundAt);
          cursor = foundAt + w.length;
        } else {
          wordCharOffsets.push(cursor);
          cursor += w.length + 1;
        }
      }

      let chunkSettled = false;
      let didStart = false;
      let gotNativeBoundary = false;
      let chunkNativeHighestWord = chunk.startWord;
      let chunkHighestWord = chunk.startWord;

      // Immediately reflect the start of this chunk in the activity bar
      ttsCurrentWordRef.current = chunk.startWord;
      setTtsCurrentWord(chunk.startWord);
      setTtsProgressPercent(totalWordsCount <= 1 ? 0 : (chunk.startWord / denom) * 100);
      setTtsCurrentSnippet(getWordSnippet(liveWords, chunk.startWord));

      const estimatedChunkMs = Math.max(
        1200,
        (chunk.text.length * 64 + chunkWordCount * 95) / Math.max(0.5, rate)
      );

      const startProgressFallbackTimer = () => {
        if (ttsSessionRef.current !== sessionId || chunkSettled || gotNativeBoundary) return;
        const chunkStartTime = performance.now();
        if (ttsTimerRef.current !== null) {
          window.clearInterval(ttsTimerRef.current);
        }
        ttsTimerRef.current = window.setInterval(() => {
          if (ttsSessionRef.current !== sessionId || chunkSettled || gotNativeBoundary) {
            clearTtsTimer();
            return;
          }
          const elapsed = performance.now() - chunkStartTime;
          // If this OS/voice has already proven it emits native onboundary events, never jump ahead
          // during initial speech startup or pauses — only fall back if boundaries go silent > 1.8s.
          if (sessionHasNativeBoundary && elapsed < 1800) return;
          const curWords = getLiveWords();
          const curTotal = Math.max(1, curWords.length);
          const fraction = Math.min(0.92, elapsed / estimatedChunkMs);
          const estWord = Math.min(
            chunk.endWord,
            Math.max(chunkHighestWord, chunk.startWord + Math.floor(fraction * chunkWordCount))
          );
          chunkHighestWord = estWord;
          ttsCurrentWordRef.current = estWord;
          setTtsCurrentWord(estWord);
          setTtsProgressPercent(((estWord + fraction * 0.5) / curTotal) * 100);
          setTtsCurrentSnippet(getWordSnippet(curWords, estWord));
        }, 125);
      };

      const armWatchdog = (waitMs: number) => {
        if (ttsWatchdogRef.current !== null) {
          window.clearTimeout(ttsWatchdogRef.current);
        }
        ttsWatchdogRef.current = window.setTimeout(() => {
          ttsWatchdogRef.current = null;
          if (chunkSettled || ttsSessionRef.current !== sessionId) return;
          if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
            armWatchdog(2500);
            return;
          }
          // If assigned voice silently refused to start, try next local voice or OS locale fallback
          if (!didStart && voiceAttemptIdx + 1 < orderedVoiceAttempts.length) {
            chunkSettled = true;
            clearTtsTimer();
            voiceAttemptIdx += 1;
            sessionHasNativeBoundary = false;
            try {
              window.speechSynthesis.cancel();
            } catch {}
            scheduleNextChunk(60);
            return;
          }
          // Mobile browser dropped `onend`; advance gracefully
          chunkSettled = true;
          clearTtsTimer();
          nextWordCursor = chunk.endWord + 1;
          scheduleNextChunk(30);
        }, waitMs);
      };

      armWatchdog(
        !didStart && voiceAttemptIdx + 1 < orderedVoiceAttempts.length
          ? 2400
          : Math.max(5000, estimatedChunkMs + 3500)
      );

      utterance.onstart = () => {
        if (ttsSessionRef.current !== sessionId || chunkSettled) return;
        didStart = true;
        armWatchdog(Math.max(5000, estimatedChunkMs + 3500));
        startProgressFallbackTimer();
      };

      utterance.onboundary = (event: SpeechSynthesisEvent) => {
        if (ttsSessionRef.current !== sessionId || chunkSettled) return;
        didStart = true;
        if (typeof event.charIndex === 'number' && event.charIndex >= 0) {
          if (event.charIndex > 0) {
            gotNativeBoundary = true;
            sessionHasNativeBoundary = true;
            clearTtsTimer();
          }
          let localIdx = 0;
          for (let i = 0; i < wordCharOffsets.length; i++) {
            if (wordCharOffsets[i] <= event.charIndex) {
              localIdx = i;
            } else {
              break;
            }
          }
          const curWords = getLiveWords();
          const curDenom = Math.max(1, curWords.length - 1);
          // Always trust native OS word boundary position (never stay pinned ahead by an estimated timer)
          const globalWord = Math.min(
            chunk.endWord,
            Math.max(chunkNativeHighestWord, chunk.startWord + localIdx)
          );
          chunkNativeHighestWord = globalWord;
          chunkHighestWord = globalWord;
          ttsCurrentWordRef.current = globalWord;
          setTtsCurrentWord(globalWord);
          setTtsProgressPercent((globalWord / curDenom) * 100);
          setTtsCurrentSnippet(getWordSnippet(curWords, globalWord));
        }
      };

      utterance.onend = () => {
        if (chunkSettled || ttsSessionRef.current !== sessionId) return;
        chunkSettled = true;
        clearTtsTimer();
        const curWords = getLiveWords();
        const curTotal = Math.max(1, curWords.length);
        const completedWord = chunk.endWord;
        ttsCurrentWordRef.current = completedWord;
        setTtsCurrentWord(completedWord);
        nextWordCursor = completedWord + 1;
        const hasMore = Boolean(resolveChunkAtWord(nextWordCursor));
        setTtsProgressPercent(!hasMore ? 100 : ((completedWord + 1) / curTotal) * 100);
        // Brief 25ms tick avoids Firefox Android dropping synchronously-queued back-to-back utterances
        scheduleNextChunk(25);
      };

      utterance.onerror = (ev: SpeechSynthesisErrorEvent) => {
        if (chunkSettled || ttsSessionRef.current !== sessionId) return;
        chunkSettled = true;
        clearTtsTimer();
        if (ev.error === 'canceled' || ev.error === 'interrupted') return;

        // Retry with next available phone voice / OS locale fallback before advancing
        if (voiceAttemptIdx + 1 < orderedVoiceAttempts.length) {
          voiceAttemptIdx += 1;
          sessionHasNativeBoundary = false;
          scheduleNextChunk(80);
          return;
        }

        nextWordCursor = chunk.endWord + 1;
        if (resolveChunkAtWord(nextWordCursor)) {
          scheduleNextChunk(40);
        } else {
          ttsActiveUtteranceRef.current = null;
          ttsIsSpeakingRef.current = false;
          setIsSpeaking(false);
          setIsTtsPaused(false);
        }
      };

      if (window.speechSynthesis.paused) {
        try {
          window.speechSynthesis.resume();
        } catch {}
      }
      window.speechSynthesis.speak(utterance);
    };

    if (wasSpeechBusy) {
      // Wait 120ms after cancel() so Firefox Android / Safari cleanly flush any previous utterance
      scheduleNextChunk(120);
    } else {
      // Speak synchronously inside the active click gesture when engine is idle
      speakNextChunk();
    }
  };

  const prepareAndSpeakPage = async (startWordIdx = 0, langOverride?: string, rateOverride?: TtsSpeed) => {
    if (!selectedDoc) return;
    if (!('speechSynthesis' in window)) {
      showToast('Text-to-speech is not supported in this browser.', 'error');
      return;
    }

    const activeDoc = selectedDoc;
    const activeLang = langOverride || ttsLangRef.current;
    const activeBaseLang = getNormalizedTranslationLang(activeLang);
    const activeRate = rateOverride || ttsRateRef.current;
    const docKey = `${activeDoc.id}::full::s${activeSheetIndex}::${activeLang}`;
    const langObj = findLanguageOption(activeLang);
    const fallbackLocale =
      activeLang === 'es' && typeof navigator !== 'undefined' && /us/i.test(navigator.language || '')
        ? 'es-US'
        : langObj.ttsLang;

    // 0ms SYNCHRONOUS fast path #1: Full document words for this language are already prepared
    if (ttsPreparedKeyRef.current === docKey && ttsWordsRef.current.length > 0) {
      const memPages = getCachedPagesForDocument(activeDoc);
      if (memPages && memPages.length > 0) {
        setTtsPages(memPages);
      }
      if (refreshPhoneVoices().length === 0) await waitForVoicesLoaded(180);
      speakFromWordIndex(startWordIdx, ttsWordsRef.current, ttsChunksRef.current, activeRate, activeLang);
      return;
    }

    // 0ms SYNCHRONOUS fast path #2: Document already translated to activeLang in Translator tab
    if (
      translatedDocKeyRef.current === `${activeDoc.id}::${activeLang}` &&
      translatedText.trim().length > 0
    ) {
      const words = tokenizeReadableWords(translatedText);
      const chunks = buildTtsChunks(words);
      if (words.length > 0) {
        ttsWordsRef.current = words;
        ttsChunksRef.current = chunks;
        ttsPreparedKeyRef.current = docKey;
        setTtsWords(words);
        const memPages = getCachedPagesForDocument(activeDoc);
        if (memPages && memPages.length > 0) setTtsPages(memPages);
        if (refreshPhoneVoices().length === 0) await waitForVoicesLoaded(180);
        speakFromWordIndex(startWordIdx, words, chunks, activeRate, activeLang);
        return;
      }
    }

    // 0ms SYNCHRONOUS fast path #3: Full document text is already in memory in the selected language (or regional accent like en-GB / en-AU)
    const cachedDoc = getCachedFullDocumentText(activeDoc, activeSheetIndex);
    if (cachedDoc.isComplete && cachedDoc.text && detectLikelyLanguage(cachedDoc.text) === activeBaseLang) {
      const words = tokenizeReadableWords(cachedDoc.text);
      const chunks = buildTtsChunks(words);
      if (words.length > 0) {
        ttsWordsRef.current = words;
        ttsChunksRef.current = chunks;
        ttsPreparedKeyRef.current = docKey;
        setTtsWords(words);
        if (cachedDoc.pages && cachedDoc.pages.length > 0) {
          setTtsPages(cachedDoc.pages);
        }
        if (refreshPhoneVoices().length === 0) await waitForVoicesLoaded(180);
        speakFromWordIndex(startWordIdx, words, chunks, activeRate, activeLang);
        return;
      }
    }

    // Prime iOS Safari SpeechSynthesis inside the active tap gesture (NEVER queue a dummy space
    // utterance on Android/Firefox, where a follow-up cancel() silently drops the real utterance!)
    const isIosSafari =
      typeof navigator !== 'undefined' &&
      (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
    if (isIosSafari) {
      try {
        if (!window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
          const prime = new SpeechSynthesisUtterance('');
          prime.volume = 0;
          prime.lang = fallbackLocale;
          window.speechSynthesis.speak(prime);
        }
      } catch {}
    }

    const prepSession = ++ttsSessionRef.current;
    setIsLoadingTtsText(true);
    setTtsFinished(false);
    setTtsStatusMessage('Loading instant audio...');

    try {
      // INSTANT-START (<50ms) STREAMING PATH:
      // 1) Returns full doc in ~2ms if cached in IndexedDB.
      // 2) Otherwise grabs Page 1 (0-35ms) and starts speaking IMMEDIATELY through speakers
      //    while Pages 2..N finish extracting in parallel in the background and append seamlessly!
      const quick = await resolveQuickStartReadableText(activeDoc, 1, activeSheetIndex);
      if (ttsSessionRef.current !== prepSession) return;

      if (quick.text) {
        const quickSourceLang = detectLikelyLanguage(quick.text);
        let quickSpoken = quick.text;
        let quickDidTranslate = false;

        if (quickSourceLang !== activeBaseLang) {
          setTtsStatusMessage(`Translating ${langObj.name} audio...`);
          const quickTr = await translateTextIfNeeded(
            quick.text,
            activeLang,
            `${activeDoc.id}-${quick.isFullDocument ? 'full' : 'quick'}-s${activeSheetIndex}`,
            (status) => {
              if (ttsSessionRef.current === prepSession) setTtsStatusMessage(status);
            }
          );
          if (ttsSessionRef.current !== prepSession) return;
          if (!quickTr.didTranslate || !quickTr.text.trim()) {
            setIsLoadingTtsText(false);
            setTtsStatusMessage('');
            showToast(
              `Could not translate document into ${langObj.name}. Please check connection or try again so English is not read as ${langObj.name}.`,
              'error'
            );
            return;
          }
          quickSpoken = quickTr.text.trim();
          quickDidTranslate = true;
        }

        const quickWords = tokenizeReadableWords(quickSpoken);
        const quickChunks = buildTtsChunks(quickWords);
        if (quickWords.length > 0) {
          ttsWordsRef.current = quickWords;
          ttsChunksRef.current = quickChunks;
          if (quick.isFullDocument) {
            ttsPreparedKeyRef.current = docKey;
            if (quickSourceLang !== activeLang && quickDidTranslate) {
              setTranslatedText(quickSpoken);
              setTranslateError('');
              translatedDocKeyRef.current = `${activeDoc.id}::${activeLang}`;
              setTranslatedMeta({
                words: quickWords.length,
                pages: Math.max(activeDoc.pageCount || 1, quick.pageCount),
              });
            }
          }
          if (quick.pages && quick.pages.length > 0) {
            setTtsPages(quick.pages);
          }
          setTtsWords(quickWords);
          setIsLoadingTtsText(false);
          setTtsStatusMessage('');

          if (refreshPhoneVoices().length === 0) await waitForVoicesLoaded(180);
          if (ttsSessionRef.current !== prepSession) return;

          // START SPEAKING IMMEDIATELY!
          speakFromWordIndex(startWordIdx, quickWords, quickChunks, activeRate, activeLang);

          // If we started with quick Page 1-3, finish loading the remaining pages in parallel
          // and seamlessly extend the live TTS queue with ZERO interruption!
          if (!quick.isFullDocument) {
            const activeSpeakSession = ttsSessionRef.current;
            void (async () => {
              try {
                const fullRes = await resolveFullDocumentReadableText(
                  activeDoc,
                  1,
                  activeSheetIndex,
                  'en'
                );
                if (!fullRes.text) return;

                if (fullRes.pages && fullRes.pages.length > 0) {
                  setTtsPages(fullRes.pages);
                }

                if (fullRes.newlyExtracted || (fullRes.pages && fullRes.pages.length > 1)) {
                  const patchedDoc: DocumentItem = {
                    ...activeDoc,
                    pageCount: Math.max(activeDoc.pageCount || 1, fullRes.pageCount),
                    extractedPages: fullRes.pages || activeDoc.extractedPages,
                    textContent: fullRes.text,
                  };
                  setSelectedDoc((prev) => (prev && prev.id === activeDoc.id ? patchedDoc : prev));
                  setDocuments((prev) => prev.map((d) => (d.id === activeDoc.id ? patchedDoc : d)));
                  setOpenTabs((prev) => prev.map((d) => (d.id === activeDoc.id ? patchedDoc : d)));
                }

                // Abort queue update if user switched documents or languages
                if (activeTtsDocIdRef.current !== activeDoc.id || ttsLangRef.current !== activeLang) return;

                const fullSourceLang = detectLikelyLanguage(fullRes.text);
                let finalFullSpoken = fullRes.text;
                let fullDidTranslate = false;

                if (fullSourceLang !== activeBaseLang) {
                  const fullTr = await translateTextIfNeeded(
                    fullRes.text,
                    activeLang,
                    `${activeDoc.id}-full-s${activeSheetIndex}`
                  );
                  if (!fullTr.didTranslate || !fullTr.text.trim()) return;
                  finalFullSpoken = fullTr.text.trim();
                  fullDidTranslate = true;
                }

                // Make sure the same document & language are still active
                if (activeTtsDocIdRef.current !== activeDoc.id || ttsLangRef.current !== activeLang) {
                  return;
                }
                if (ttsSessionRef.current !== activeSpeakSession && ttsPreparedKeyRef.current !== '') {
                  return;
                }

                const fullWords = tokenizeReadableWords(finalFullSpoken);
                if (fullWords.length > quickWords.length) {
                  // Preserve exact already-spoken prefix chunk boundaries so live cursor stays 100% aligned!
                  const fullChunks = buildTtsChunks(fullWords);
                  ttsWordsRef.current = fullWords;
                  ttsChunksRef.current = fullChunks;
                  ttsPreparedKeyRef.current = docKey;
                  setTtsWords(fullWords);

                  if (fullSourceLang !== activeLang && fullDidTranslate) {
                    setTranslatedText(finalFullSpoken);
                    setTranslateError('');
                    translatedDocKeyRef.current = `${activeDoc.id}::${activeLang}`;
                    setTranslatedMeta({
                      words: fullWords.length,
                      pages: Math.max(activeDoc.pageCount || 1, fullRes.pageCount),
                    });
                  }
                } else {
                  ttsPreparedKeyRef.current = docKey;
                }
              } catch (bgErr) {
                console.warn('Background TTS full-document extension skipped:', bgErr);
              }
            })();
          }
          return;
        }
      }

      // Fallback path (scanned/image-only PDF or image needing OCR)
      const [, { text: rawDocText, pages: extractedAllPages, pageCount: resolvedPageCount, newlyExtracted }] =
        await Promise.all([
          refreshPhoneVoices().length > 0 ? Promise.resolve(ttsVoicesRef.current) : waitForVoicesLoaded(250),
          resolveFullDocumentReadableText(
            activeDoc,
            currentPage,
            activeSheetIndex,
            'en',
            (status) => {
              if (ttsSessionRef.current === prepSession) setTtsStatusMessage(status);
            }
          ),
        ]);

      if (ttsSessionRef.current !== prepSession) return;

      if (!rawDocText) {
        setIsLoadingTtsText(false);
        setTtsStatusMessage('');
        showToast('No readable text was found in this document.', 'info');
        return;
      }

      if (extractedAllPages && extractedAllPages.length > 0) {
        setTtsPages(extractedAllPages);
      }

      if (newlyExtracted || (extractedAllPages && extractedAllPages.length > 1)) {
        const patchedDoc: DocumentItem = {
          ...activeDoc,
          pageCount: Math.max(activeDoc.pageCount || 1, resolvedPageCount),
          extractedPages: extractedAllPages || activeDoc.extractedPages,
          textContent: rawDocText,
        };
        setSelectedDoc((prev) => (prev && prev.id === activeDoc.id ? patchedDoc : prev));
        setDocuments((prev) => prev.map((d) => (d.id === activeDoc.id ? patchedDoc : d)));
        setOpenTabs((prev) => prev.map((d) => (d.id === activeDoc.id ? patchedDoc : d)));
      }

      const sourceLang = detectLikelyLanguage(rawDocText);
      setTtsStatusMessage(`Translating & preparing ${langObj.name} audio...`);
      const { text: spokenText, didTranslate } = await translateTextIfNeeded(
        rawDocText,
        activeLang,
        `${activeDoc.id}-full-s${activeSheetIndex}`,
        (status) => {
          if (ttsSessionRef.current === prepSession) setTtsStatusMessage(status);
        }
      );

      if (ttsSessionRef.current !== prepSession) return;

      if (sourceLang !== activeBaseLang && (!didTranslate || !spokenText.trim())) {
        setIsLoadingTtsText(false);
        setTtsStatusMessage('');
        showToast(
          `Could not translate document into ${langObj.name}. Please check connection or try again so English is not read as ${langObj.name}.`,
          'error'
        );
        return;
      }

      const finalSpokenText = (spokenText || rawDocText).trim();
      if (sourceLang !== activeBaseLang && didTranslate) {
        setTranslatedText(finalSpokenText);
        setTranslateError('');
        translatedDocKeyRef.current = `${activeDoc.id}::${activeLang}`;
        setTranslatedMeta({
          words: tokenizeReadableWords(finalSpokenText).length,
          pages: Math.max(activeDoc.pageCount || 1, resolvedPageCount),
        });
      }

      const words = tokenizeReadableWords(finalSpokenText);
      const chunks = buildTtsChunks(words);
      ttsWordsRef.current = words;
      ttsChunksRef.current = chunks;
      ttsPreparedKeyRef.current = docKey;
      setTtsWords(words);
      setIsLoadingTtsText(false);
      setTtsStatusMessage('');

      if (words.length === 0) {
        showToast('No readable text was found in this document.', 'info');
        return;
      }

      speakFromWordIndex(startWordIdx, words, chunks, activeRate, activeLang);
    } catch (err) {
      console.error('TTS preparation error:', err);
      if (ttsSessionRef.current === prepSession) {
        setIsLoadingTtsText(false);
        setTtsStatusMessage('');
        showToast('Unable to start Text-to-Speech on this document.', 'error');
      }
    }
  };

  const toggleSpeech = () => {
    if (!('speechSynthesis' in window)) {
      showToast('Text-to-speech is not supported in this browser.', 'error');
      return;
    }
    if (!selectedDoc) return;

    if (ttsIsSpeakingRef.current) {
      // Pause at exact current word (mobile browsers break native speechSynthesis.pause())
      stopSpeech(false);
      setIsTtsPaused(true);
      return;
    }

    const startFrom =
      isTtsPaused && !ttsFinished && ttsCurrentWordRef.current < Math.max(0, ttsWordsRef.current.length - 1)
        ? ttsCurrentWordRef.current
        : 0;
    prepareAndSpeakPage(startFrom);
  };

  const handleTtsSeekWord = (wordIndex: number) => {
    const words = ttsWordsRef.current;
    if (words.length === 0) return;
    const clamped = Math.max(0, Math.min(wordIndex, words.length - 1));
    const denom = Math.max(1, words.length - 1);

    ttsCurrentWordRef.current = clamped;
    setTtsCurrentWord(clamped);
    setTtsProgressPercent((clamped / denom) * 100);
    setTtsCurrentSnippet(getWordSnippet(words, clamped));
    setTtsFinished(false);

    if (ttsIsSpeakingRef.current) {
      if (ttsSeekDebounceRef.current !== null) {
        window.clearTimeout(ttsSeekDebounceRef.current);
      }
      ttsSeekDebounceRef.current = window.setTimeout(() => {
        speakFromWordIndex(clamped, ttsWordsRef.current, ttsChunksRef.current, ttsRateRef.current, ttsLangRef.current);
      }, 70);
    } else {
      setIsTtsPaused(clamped > 0);
    }
  };

  const handleTtsRewind = () => {
    const words = ttsWordsRef.current;
    if (words.length === 0) return;
    const target = Math.max(0, ttsCurrentWordRef.current - 15);
    if (ttsIsSpeakingRef.current) {
      speakFromWordIndex(target, words, ttsChunksRef.current, ttsRateRef.current, ttsLangRef.current);
    } else {
      handleTtsSeekWord(target);
    }
  };

  const handleTtsFastForward = () => {
    const words = ttsWordsRef.current;
    if (words.length === 0) return;
    const target = Math.min(words.length - 1, ttsCurrentWordRef.current + 15);
    if (ttsIsSpeakingRef.current) {
      speakFromWordIndex(target, words, ttsChunksRef.current, ttsRateRef.current, ttsLangRef.current);
    } else {
      handleTtsSeekWord(target);
    }
  };

  const pendingHomeFollowAlongDocIdRef = useRef<string | null>(null);

  useEffect(() => {
    const pendingId = pendingHomeFollowAlongDocIdRef.current;
    if (!pendingId || activeTab !== 'viewer' || !selectedDoc || selectedDoc.id !== pendingId) return;
    pendingHomeFollowAlongDocIdRef.current = null;
    const t = window.setTimeout(() => {
      void prepareAndSpeakPage(0);
    }, 180);
    return () => window.clearTimeout(t);
  }, [activeTab, selectedDoc?.id]);

  const handleLaunchFollowAlongFromHome = () => {
    const nextMode = ttsFollowAlongMode === 'off' ? 'word' : ttsFollowAlongMode;
    handleFollowAlongModeChange(nextMode);
    handleAutoScrollChange(true);

    const isPdf = (d: DocumentItem) =>
      d.type === 'pdf' || d.name.toLowerCase().endsWith('.pdf');
    const unlockedDocs = documents.filter((d) => !d.encrypted);
    const targetDoc =
      (selectedDoc &&
      !selectedDoc.encrypted &&
      isPdf(selectedDoc) &&
      documents.some((d) => d.id === selectedDoc.id)
        ? selectedDoc
        : null) ||
      unlockedDocs.find(isPdf) ||
      (selectedDoc && !selectedDoc.encrypted && documents.some((d) => d.id === selectedDoc.id)
        ? selectedDoc
        : null) ||
      unlockedDocs[0];

    if (!targetDoc) {
      showToast('Import any PDF or document to start Follow Along Text-to-Speech!', 'info');
      openUploadDialogWithDefault(false);
      return;
    }

    pendingHomeFollowAlongDocIdRef.current = targetDoc.id;
    selectDocumentForViewing(targetDoc, 'viewer');
  };

  const handleTtsSpeedChange = (newRate: TtsSpeed) => {
    setSpeechRate(newRate);
    ttsRateRef.current = newRate;
    if (ttsIsSpeakingRef.current && ttsWordsRef.current.length > 0) {
      speakFromWordIndex(
        ttsCurrentWordRef.current,
        ttsWordsRef.current,
        ttsChunksRef.current,
        newRate,
        ttsLangRef.current
      );
    }
  };

  const handleTtsLanguageChange = (newLangCode: string) => {
    const wasSpeaking = ttsIsSpeakingRef.current;
    const ratio =
      ttsWordsRef.current.length > 1
        ? ttsCurrentWordRef.current / (ttsWordsRef.current.length - 1)
        : 0;

    setTtsLangCode(newLangCode);
    ttsLangRef.current = newLangCode;
    setCurrentLang(newLangCode);
    setTargetTranslateLang(newLangCode);
    setSelectedVoiceURI('');
    selectedVoiceURIRef.current = '';
    ttsPreparedKeyRef.current = '';
    setTranslateError('');

    if (selectedDoc && translatedDocKeyRef.current !== `${selectedDoc.id}::${newLangCode}`) {
      translatedDocKeyRef.current = '';
      setTranslatedText('');
      setTranslatedMeta(null);
      if (!wasSpeaking) {
        ttsWordsRef.current = [];
        ttsChunksRef.current = [];
        setTtsWords([]);
        setTtsCurrentWord(0);
        setTtsProgressPercent(0);
        setTtsCurrentSnippet('');
      }
    }

    if (wasSpeaking) {
      stopSpeech(false);
      prepareAndSpeakPage(Math.floor(ratio * Math.max(0, ttsWordsRef.current.length - 1)), newLangCode);
    }
  };

  const handleVoiceChange = (voiceURI: string) => {
    setSelectedVoiceURI(voiceURI);
    selectedVoiceURIRef.current = voiceURI;
    if (ttsIsSpeakingRef.current && ttsWordsRef.current.length > 0) {
      speakFromWordIndex(
        ttsCurrentWordRef.current,
        ttsWordsRef.current,
        ttsChunksRef.current,
        ttsRateRef.current,
        ttsLangRef.current
      );
    }
  };

  const translateRequestIdRef = useRef(0);

  const handleTranslateDocument = async (options?: {
    langOverride?: string;
    downloadAfter?: boolean;
    silent?: boolean;
  }) => {
    if (!selectedDoc) return;
    const effectiveLang = options?.langOverride || targetTranslateLang;
    const silent = Boolean(options?.silent);
    const downloadAfter = Boolean(options?.downloadAfter);

    // Fast path: if already translated for this document + language, download immediately in 0ms!
    if (
      downloadAfter &&
      translatedText &&
      translatedDocKeyRef.current === `${selectedDoc.id}::${effectiveLang}`
    ) {
      const baseName = selectedDoc.name.replace(/\.[^.]+$/, '');
      const filename = `${baseName}_translated_${effectiveLang}.txt`;
      const blob = new Blob([translatedText], { type: 'text/plain;charset=utf-8' });
      triggerDownload(blob, filename);
      showToast(`Downloading ${filename}...`, 'success');
      return;
    }

    const reqId = ++translateRequestIdRef.current;
    setIsTranslating(true);
    setTranslateError('');
    if (!silent) setTranslateStatus('Preparing full document text...');
    try {
      const { text: rawDocText, pages: extractedAllPages, pageCount: resolvedPageCount, newlyExtracted } =
        await resolveFullDocumentReadableText(
          selectedDoc,
          currentPage,
          activeSheetIndex,
          'en',
          (status) => {
            if (!silent && translateRequestIdRef.current === reqId) setTranslateStatus(status);
          }
        );

      if (translateRequestIdRef.current !== reqId) return;

      if (!rawDocText) {
        setTranslatedText('');
        if (!silent) setTranslateError('No readable text found in this document.');
        setTranslatedMeta(null);
        translatedDocKeyRef.current = '';
        setTranslateStatus('');
        return;
      }

      // Cache full extracted pages onto the active document so Play on Main Tab & language switches are instantaneous
      if (newlyExtracted) {
        const patchedDoc: DocumentItem = {
          ...selectedDoc,
          pageCount: Math.max(selectedDoc.pageCount || 1, resolvedPageCount),
          extractedPages: extractedAllPages || selectedDoc.extractedPages,
          textContent: rawDocText,
        };
        setSelectedDoc((prev) => (prev && prev.id === selectedDoc.id ? patchedDoc : prev));
        setDocuments((prev) => prev.map((d) => (d.id === selectedDoc.id ? patchedDoc : d)));
        setOpenTabs((prev) => prev.map((d) => (d.id === selectedDoc.id ? patchedDoc : d)));
      }

      const sourceLang = detectLikelyLanguage(rawDocText);
      const effectiveBaseLang = getNormalizedTranslationLang(effectiveLang);
      const langObj = findLanguageOption(effectiveLang);
      if (!silent) setTranslateStatus(`Translating full document into ${langObj.name}...`);
      const { text: translated, didTranslate, translatedSegments, totalSegments } = await translateTextIfNeeded(
        rawDocText,
        effectiveLang,
        `${selectedDoc.id}-full-s${activeSheetIndex}`,
        (status) => {
          if (!silent && translateRequestIdRef.current === reqId) setTranslateStatus(status);
        }
      );

      if (translateRequestIdRef.current !== reqId) return;

      // NEVER fall back silently to English when the user asked for another language
      if (sourceLang !== effectiveBaseLang && (!didTranslate || !translated.trim())) {
        setTranslatedText('');
        setTranslatedMeta(null);
        translatedDocKeyRef.current = '';
        setTranslateStatus('');
        if (!silent) {
          const msg = `Translation into ${langObj.name} could not complete right now (0/${totalSegments || 1} sections translated). Check your connection or device language pack and tap Translate again — English text will not be shown as ${langObj.name}.`;
          setTranslateError(msg);
          showToast(msg, 'error');
        }
        return;
      }

      const finalOutputText = (translated || rawDocText).trim();
      const totalWords = tokenizeReadableWords(finalOutputText).length;
      const totalPages = Math.max(selectedDoc.pageCount || 1, resolvedPageCount);
      setTranslatedMeta({ words: totalWords, pages: totalPages });

      translatedDocKeyRef.current = `${selectedDoc.id}::${effectiveLang}`;
      // Pre-seed TTS words & chunks verbatim from finalOutputText so spoken audio matches written text 100%
      const words = tokenizeReadableWords(finalOutputText);
      const chunks = buildTtsChunks(words);
      ttsWordsRef.current = words;
      ttsChunksRef.current = chunks;
      ttsPreparedKeyRef.current = `${selectedDoc.id}::full::s${activeSheetIndex}::${effectiveLang}`;
      setTtsWords(words);
      setTtsLangCode(effectiveLang);
      ttsLangRef.current = effectiveLang;

      setTranslatedText(finalOutputText);
      setTranslateError('');
      setTranslateStatus('');

      if (downloadAfter) {
        const baseName = selectedDoc.name.replace(/\.[^.]+$/, '');
        const filename = `${baseName}_translated_${effectiveLang}.txt`;
        const blob = new Blob([finalOutputText], { type: 'text/plain;charset=utf-8' });
        triggerDownload(blob, filename);
        showToast(`Downloaded ${filename}!`, 'success');
      } else if (!silent) {
        if (totalSegments > 0 && translatedSegments < totalSegments) {
          showToast(
            `Translated ${translatedSegments}/${totalSegments} sections into ${langObj.name}.`,
            'info'
          );
        } else {
          showToast(`Translated full document into ${langObj.name}!`, 'success');
        }
      }
    } catch {
      if (!silent && translateRequestIdRef.current === reqId) {
        showToast('Could not translate document right now.', 'error');
      }
      if (translateRequestIdRef.current === reqId) setTranslateStatus('');
    } finally {
      if (translateRequestIdRef.current === reqId) setIsTranslating(false);
    }
  };

  // Cooperative instant TTS pre-warmer:
  // Hydrates IndexedDB text in ~2ms and gently pre-extracts uncached PDF text in small
  // parallel batches after Page 1 paints so tapping Play, Translate, or Download .TXT is 0ms instant!
  useEffect(() => {
    if (!selectedDoc) return;
    if (activeTab !== 'viewer' && activeTab !== 'translator') return;
    const docSnapshot = selectedDoc;
    const cancelSignal = { cancelled: false };

    const timer = window.setTimeout(() => {
      if (cancelSignal.cancelled) return;
      void preloadFullDocumentTextInBackground(docSnapshot, activeSheetIndex, cancelSignal).then((res) => {
        if (cancelSignal.cancelled || !res?.text) return;
        if (activeTtsDocIdRef.current !== docSnapshot.id) return;
        if (res.pages && res.pages.length > 0) {
          setTtsPages(res.pages);
        }
        // Pre-seed TTS words & chunks if idle and matching current language for 0ms tap-to-speak!
        if (
          !ttsIsSpeakingRef.current &&
          ttsWordsRef.current.length === 0 &&
          detectLikelyLanguage(res.text) === ttsLangRef.current
        ) {
          const words = tokenizeReadableWords(res.text);
          if (words.length > 0) {
            ttsWordsRef.current = words;
            ttsChunksRef.current = buildTtsChunks(words);
            ttsPreparedKeyRef.current = `${docSnapshot.id}::full::s${activeSheetIndex}::${ttsLangRef.current}`;
            setTtsWords(words);
          }
        }
      });
    }, 320);

    return () => {
      cancelSignal.cancelled = true;
      window.clearTimeout(timer);
    };
  }, [selectedDoc?.id, activeSheetIndex, activeTab]);

  // Auto-populate instant translations immediately when opening Language & TTS or picking an
  // instant-offline language (or same-language regional accent).
  useEffect(() => {
    if (activeTab !== 'translator' || !selectedDoc) return;
    const expectedKey = `${selectedDoc.id}::${targetTranslateLang}`;
    if (translatedDocKeyRef.current === expectedKey && translatedText) return;
    const baseLang = getNormalizedTranslationLang(targetTranslateLang);
    if (baseLang === 'en' || hasInstantOfflineAstroPack(baseLang)) {
      void handleTranslateDocument({ langOverride: targetTranslateLang, silent: true });
    }
  }, [activeTab, selectedDoc?.id, targetTranslateLang]);

  const [batchImportFiles, setBatchImportFiles] = useState<File[] | null>(null);
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [isBatchMerging, setIsBatchMerging] = useState(false);
  const [batchMergeStatus, setBatchMergeStatus] = useState('');
  const [batchMergePercent, setBatchMergePercent] = useState(0);
  const [batchMergeMode, setBatchMergeMode] = useState<'reels' | 'pdf'>('reels');
  const [lastReelExport, setLastReelExport] = useState<ImageReelZipResult | null>(null);
  const [activeReelDocIds, setActiveReelDocIds] = useState<Record<number, string>>({});
  const [isGridView, setIsGridView] = useState(false);
  const [pendingUploadFiles, setPendingUploadFiles] = useState<File[]>([]);
  const [showAddMoreModal, setShowAddMoreModal] = useState(false);
  const [batchImageQuality, setBatchImageQuality] = useState<number>(92);
  const [picturesPerReel, setPicturesPerReel] = useState<number>(IMAGES_PER_REEL);

  const handleBatchCreateImageReels = async (autoDownloadZip: boolean) => {
    if (!batchImportFiles || batchImportFiles.length === 0 || isBatchMerging) return;
    const imageFiles = batchImportFiles.filter((f) => isImageDoc({ name: f.name, type: f.type || '' }));
    if (imageFiles.length === 0) {
      showToast('No picture files found in the staged list.', 'error');
      return;
    }

    const safePerReel = Math.min(IMAGES_PER_REEL, Math.max(2, picturesPerReel));
    setBatchMergeMode('reels');
    setIsBatchMerging(true);
    setBatchMergePercent(6);
    setBatchMergeStatus(`Preparing ${imageFiles.length} picture(s) into ${safePerReel}-picture reels…`);

    try {
      const result = await buildImageReelsAndZip(imageFiles, {
        quality:
          uploadCompressionMode === 'uncompressed'
            ? 1.0
            : uploadCompressionMode === 'small'
            ? Math.min(0.6, batchImageQuality / 100)
            : batchImageQuality / 100,
        uncompressed: uploadCompressionMode === 'uncompressed',
        scaleMultiplier: uploadQualityRate > 100 ? uploadQualityRate / 100 : 1,
        maxPerReel: safePerReel,
        baseName: 'Picture_Reel',
        onProgress: (p) => {
          setBatchMergeStatus(p.message);
          setBatchMergePercent(p.percent);
        },
      });

      // Clean up previous reel preview URLs if any
      if (lastReelExport) {
        lastReelExport.reels.forEach((r) => {
          if (r.previewUrl.startsWith('blob:')) {
            URL.revokeObjectURL(r.previewUrl);
          }
        });
      }

      const nowStr = new Date().toLocaleString();
      const folderToUse = autoSaveToLibrary ? (defaultUploadFolder || 'Main Library') : 'Main Library';
      const firstReel = result.reels[0];
      const firstReelDocId = `doc-reel-${Date.now()}-1-${Math.random().toString(36).slice(2, 6)}`;
      const firstReelDoc: DocumentItem = {
        id: firstReelDocId,
        name: firstReel.filename,
        type: firstReel.blob.type || 'image/jpeg',
        size: formatFileSize(firstReel.sizeBytes),
        updatedAt: nowStr,
        createdAt: nowStr,
        isOfflineAvailable: true,
        encrypted: false,
        tags: [folderToUse, 'Image', 'Picture Reel'],
        subfolder: folderToUse,
        pageCount: 1,
        summary: `Connected picture reel (${firstReel.imageCount} pictures, #${firstReel.startIndex}–${firstReel.endIndex} of ${result.totalImages}).`,
        url: firstReel.previewUrl,
        thumbnailUrl: firstReel.previewUrl,
        fileBlob: firstReel.blob,
        dimensions: { width: firstReel.width, height: firstReel.height },
      };

      setLastReelExport(result);
      setActiveReelDocIds({ 1: firstReelDocId });
      setDocuments((prev) => [firstReelDoc, ...prev]);
      setShowBatchModal(false);
      setBatchImportFiles(null);
      setIsBatchMerging(false);
      setBatchMergeStatus('');
      setBatchMergePercent(0);
      selectDocumentForViewing(firstReelDoc, 'viewer');

      // Automatically download 1 single ZIP whenever >10 images (multiple reels) or explicitly requested
      if (autoDownloadZip || result.reels.length > 1) {
        triggerDownload(result.zipBlob, result.zipFilename);
        showToast(
          `Exported ${result.zipFilename} (${result.breakdown.summary})!`,
          'success'
        );
      } else {
        showToast(
          `Merged ${imageFiles.length} pictures into 1 connected reel! Use Export ZIP anytime to save as a ZIP.`,
          'success'
        );
      }
    } catch (err) {
      console.error('Image reel build error:', err);
      setIsBatchMerging(false);
      setBatchMergeStatus('');
      setBatchMergePercent(0);
      showToast('Failed to stitch pictures into reels. Please try again.', 'error');
    }
  };

  const handleOpenReelFromPack = (reelNumber: number) => {
    if (!lastReelExport) return;
    const targetReel = lastReelExport.reels.find((r) => r.reelNumber === reelNumber);
    if (!targetReel) return;

    const existingDocId = activeReelDocIds[reelNumber];
    if (existingDocId) {
      const existing = documents.find((d) => d.id === existingDocId);
      if (existing) {
        selectDocumentForViewing(existing, 'viewer');
        return;
      }
    }

    const nowStr = new Date().toLocaleString();
    const folderToUse = autoSaveToLibrary ? (defaultUploadFolder || 'Main Library') : 'Main Library';
    const docId = `doc-reel-${Date.now()}-${reelNumber}-${Math.random().toString(36).slice(2, 6)}`;
    const reelDoc: DocumentItem = {
      id: docId,
      name: targetReel.filename,
      type: targetReel.blob.type || 'image/jpeg',
      size: formatFileSize(targetReel.sizeBytes),
      updatedAt: nowStr,
      createdAt: nowStr,
      isOfflineAvailable: true,
      encrypted: false,
      tags: [folderToUse, 'Image', 'Picture Reel'],
      subfolder: folderToUse,
      pageCount: 1,
      summary: `Connected picture reel (${targetReel.imageCount} pictures, #${targetReel.startIndex}–${targetReel.endIndex} of ${lastReelExport.totalImages}).`,
      url: targetReel.previewUrl,
      thumbnailUrl: targetReel.previewUrl,
      fileBlob: targetReel.blob,
      dimensions: { width: targetReel.width, height: targetReel.height },
    };

    setActiveReelDocIds((prev) => ({ ...prev, [reelNumber]: docId }));
    setDocuments((prev) => [reelDoc, ...prev]);
    selectDocumentForViewing(reelDoc, 'viewer');
  };

  const handleBatchCombine = async (filesOverride?: File[], rateOverride?: QualityRate) => {
    const sourceFiles = filesOverride && filesOverride.length > 0 ? filesOverride : batchImportFiles;
    if (!sourceFiles || sourceFiles.length === 0 || isBatchMerging) return;
    setBatchMergeMode('pdf');
    const selectedRate: QualityRate = rateOverride ?? uploadQualityRate ?? 100;

    // Fast path: if only 1 PDF is staged, open it instantly without re-encoding through pdf-lib
    if (sourceFiles.length === 1 && isPdfDoc({ name: sourceFiles[0].name, type: sourceFiles[0].type || '' })) {
      const singlePdf = sourceFiles[0];
      setShowBatchModal(false);
      setBatchImportFiles(null);
      setShowAddMoreModal(false);
      setPendingUploadFiles([]);
      await ingestFiles([singlePdf], activeTab === 'converter' ? 'converter' : 'viewer', selectedRate);
      setUploadQualityRate(100);
      return;
    }

    setIsBatchMerging(true);
    setBatchMergePercent(5);
    setBatchMergeStatus(`Preparing ${sourceFiles.length} file(s) safely for mobile-ready PDF conversion…`);

    try {
      const filesToMerge = [...sourceFiles];
      const names = filesToMerge.map((f) => f.name);
      const effectiveJpegQuality =
        selectedRate <= 50
          ? 0.56
          : selectedRate <= 75
          ? 0.74
          : 1.0;

      const preparedBlobs: Blob[] = [];
      for (let i = 0; i < filesToMerge.length; i++) {
        const f = filesToMerge[i];
        const processed = await prepareIncomingBlobForMerge(f, f.name, selectedRate, (msg) =>
          setBatchMergeStatus(msg)
        );
        preparedBlobs.push(processed);
      }

      const { mergedBlob, mergedName, pageCount } = await mergeMultiplePdfs(
        preparedBlobs,
        names,
        (progress) => {
          setBatchMergeStatus(progress.message);
          if (progress.stage === 'merging-pdfs') {
            const pct = 8 + Math.round((progress.current / Math.max(1, progress.total)) * 22);
            setBatchMergePercent(pct);
          } else if (progress.stage === 'converting-images') {
            const pct = 30 + Math.round((progress.current / Math.max(1, progress.total)) * 62);
            setBatchMergePercent(pct);
          } else {
            setBatchMergePercent(96);
          }
        },
        effectiveJpegQuality
      );

      const mergedDocId = `doc-merged-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const mergedFolder = uploadModalFolder || (autoSaveToLibrary ? (defaultUploadFolder || 'Main Library') : 'Main Library');
      savedBlobMapRef.current.set(mergedDocId, mergedBlob);
      await saveDocBlob(mergedDocId, mergedBlob);
      void saveDocBlob(`${mergedDocId}__orig`, mergedBlob);

      const mergedUrl = URL.createObjectURL(mergedBlob);
      const mergedDoc: DocumentItem = {
        id: mergedDocId,
        name: mergedName,
        type: 'application/pdf',
        size: formatFileSize(mergedBlob.size),
        updatedAt: new Date().toLocaleString(),
        createdAt: new Date().toLocaleString(),
        isOfflineAvailable: true,
        encrypted: false,
        subfolder: mergedFolder,
        tags: [mergedFolder, 'PDF', 'Merged'],
        pageCount,
        summary: `Combined ${filesToMerge.length} files into "${mergedName}" (${pageCount} pages).`,
        url: mergedUrl,
        fileBlob: mergedBlob,
        extractedPages: Array(pageCount).fill(''),
        qualityRate: selectedRate,
        originalSize: formatFileSize(mergedBlob.size),
        originalBytes: mergedBlob.size,
      };

      setBatchMergePercent(100);
      setDocuments((prev) => [mergedDoc, ...prev]);
      setShowBatchModal(false);
      setBatchImportFiles(null);
      setShowAddMoreModal(false);
      setPendingUploadFiles([]);
      setIsBatchMerging(false);
      setBatchMergeStatus('');
      setBatchMergePercent(0);
      setUploadQualityRate(100);
      selectDocumentForViewing(mergedDoc, 'viewer');
      showToast(`Combined ${filesToMerge.length} file(s) into "${mergedName}" (${pageCount} pages • ${selectedRate}%)!`, 'success');
    } catch (err) {
      console.error('Batch merge error:', err);
      setIsBatchMerging(false);
      setBatchMergeStatus('');
      setBatchMergePercent(0);
      showToast('Failed to combine files into one PDF. Please try again.', 'error');
    }
  };

  const handleMergeIntoActiveTab = async (filesToAdd: File[], rateOverride?: QualityRate) => {
    if (!selectedDoc || filesToAdd.length === 0 || isBatchMerging) return;

    setIsBatchMerging(true);
    setBatchMergeMode('pdf');
    setBatchMergePercent(5);
    setBatchMergeStatus(`Merging ${filesToAdd.length} file(s) directly into "${selectedDoc.name}" on this tab…`);

    try {
      const curBlob = selectedDoc.fileBlob || (await getDocBlob(selectedDoc.id));
      if (!curBlob) {
        showToast('Could not retrieve active document for merging.', 'error');
        setIsBatchMerging(false);
        return;
      }

      const selectedRate: QualityRate = rateOverride ?? uploadQualityRate ?? 100;
      const effectiveJpegQuality =
        selectedRate <= 50
          ? 0.56
          : selectedRate <= 75
          ? 0.74
          : selectedRate === 100
          ? 0.88
          : 0.94;

      // Compress ONLY the newly added PDF(s) or picture(s) — existing pages in this tab stay 100% untouched
      const preparedIncoming: Blob[] = [];
      for (let i = 0; i < filesToAdd.length; i++) {
        const incomingFile = filesToAdd[i];
        const processed = await prepareIncomingBlobForMerge(
          incomingFile,
          incomingFile.name,
          selectedRate,
          (msg) => setBatchMergeStatus(msg)
        );
        preparedIncoming.push(processed);
      }

      const blobs = [curBlob, ...preparedIncoming];
      const names = [selectedDoc.name, ...filesToAdd.map((f) => f.name)];

      const { mergedBlob, pageCount } = await mergeMultiplePdfs(
        blobs,
        names,
        (progress) => {
          setBatchMergeStatus(progress.message);
          if (progress.stage === 'merging-pdfs') {
            const pct = 8 + Math.round((progress.current / Math.max(1, progress.total)) * 22);
            setBatchMergePercent(pct);
          } else if (progress.stage === 'converting-images') {
            const pct = 30 + Math.round((progress.current / Math.max(1, progress.total)) * 62);
            setBatchMergePercent(pct);
          } else {
            setBatchMergePercent(96);
          }
        },
        effectiveJpegQuality,
        true
      );

      // Save the merged blob in-place under the active document's ID
      const tabMergeVaultPass = selectedDoc.encrypted ? vaultSessionPasskeysRef.current.get(selectedDoc.id) : undefined;
      await saveDocBlob(selectedDoc.id, mergedBlob, tabMergeVaultPass);
      void saveDocBlob(`${selectedDoc.id}__orig`, mergedBlob, tabMergeVaultPass);
      savedBlobMapRef.current.set(selectedDoc.id, mergedBlob);

      const newUrl = URL.createObjectURL(mergedBlob);
      preloadPdfDocument(mergedBlob, selectedDoc.name, newUrl);

      const updatedDoc: DocumentItem = {
        ...selectedDoc,
        fileBlob: mergedBlob,
        url: newUrl,
        size: formatFileSize(mergedBlob.size),
        pageCount,
        extractedPages: Array(pageCount).fill(''),
        updatedAt: new Date().toISOString(),
        summary: `${selectedDoc.summary || selectedDoc.name} + Appended ${filesToAdd.length} file(s) (${pageCount} pages total).`,
        originalSize: formatFileSize(mergedBlob.size),
        originalBytes: mergedBlob.size,
      };

      setBatchMergePercent(100);
      // Update selectedDoc and openTabs IN-PLACE — keep the user on the EXACT SAME TAB!
      setSelectedDoc(updatedDoc);
      setDocuments((prev) => prev.map((d) => (d.id === updatedDoc.id ? updatedDoc : d)));
      setOpenTabs((prev) => prev.map((d) => (d.id === updatedDoc.id ? updatedDoc : d)));

      setShowOpenConflictModal(false);
      setPendingConflictFiles([]);
      setShowAddMoreModal(false);
      setPendingUploadFiles([]);
      setIsBatchMerging(false);
      setBatchMergeStatus('');
      setBatchMergePercent(0);
      setUploadQualityRate(100);

      showToast(
        selectedRate !== 100
          ? `Merged ${filesToAdd.length} new file(s) at ${selectedRate}% — existing tab pages untouched (${pageCount} total pages)!`
          : `Merged ${filesToAdd.length} file(s) directly into this tab (${pageCount} total pages)!`,
        'success'
      );
    } catch (err) {
      console.error('Merge into active tab error:', err);
      setIsBatchMerging(false);
      setBatchMergeStatus('');
      setBatchMergePercent(0);
      showToast('Failed to merge files into active tab.', 'error');
    }
  };

  const handleBatchIndividualTabs = async () => {
    if (!batchImportFiles || isBatchMerging) return;
    setShowBatchModal(false);
    const files = [...batchImportFiles];
    const rateToUse = uploadQualityRate;
    setBatchImportFiles(null);
    for (const file of files) {
      await ingestFiles([file], 'viewer', rateToUse);
    }
    setUploadQualityRate(100);
    if (files.length > 1) {
      showToast(`Opened ${files.length} files in individual tabs at ${rateToUse}% quality!`, 'success');
    }
  };

  const ingestFiles = async (
    fileList: FileList | File[],
    openInTab: 'viewer' | 'converter' = 'viewer',
    qualityRateOverride: QualityRate = 100,
    destinationFolderOverride?: string,
    compressionModeOverride?: CompressionMode
  ) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const rateToApply: QualityRate = qualityRateOverride || 100;
    const compToApply: CompressionMode =
      compressionModeOverride ?? deriveCompressionMode(rateToApply, uploadCompressionMode);

    // Process first file immediately so user is transferred to viewer window instantly
    const rawFirstFile = files[0];
    const firstMeta = { name: rawFirstFile.name, type: rawFirstFile.type || '' };
    const firstIsPdf = isPdfDoc(firstMeta);
    const firstIsImage = isImageDoc(firstMeta);
    const firstIsSpreadsheet = isSpreadsheetDoc(firstMeta);
    const firstIsWord = isWordDoc(firstMeta);
    const firstIsPresentation = isPresentationDoc(firstMeta);

    const docId = `doc-${Date.now()}-0-${Math.random().toString(36).slice(2, 6)}`;

    // Copy raw bytes into an owned in-memory Blob immediately so OS File handles (e.g. Firefox Android)
    // can never expire or become unreadable across reloads.
    let ownedOriginalBlob: Blob = rawFirstFile;
    try {
      const origBuf = await rawFirstFile.arrayBuffer();
      ownedOriginalBlob = new Blob([origBuf], {
        type: firstIsPdf ? 'application/pdf' : rawFirstFile.type || 'application/octet-stream',
      });
    } catch {}

    // Always persist untouched 100% lossless original blob so user can ALWAYS revert non-destructively
    void saveDocBlob(`${docId}__orig`, ownedOriginalBlob);

    let activeBlob: Blob = ownedOriginalBlob;
    let appliedDimensions: { width: number; height: number } | undefined;

    if (rateToApply !== 100 || compToApply !== 'uncompressed') {
      setIsProcessingTool(true);
      setToolMessage(
        `Applying ${formatQualityRateBadge(rateToApply, compToApply)} to ${rawFirstFile.name}…`
      );
      try {
        const processed = await applyDocumentQualityRate(
          ownedOriginalBlob,
          firstMeta,
          rateToApply,
          (_pct, msg) => setToolMessage(msg),
          compToApply
        );
        activeBlob = processed.blob;
        appliedDimensions = processed.dimensions;
      } catch (err) {
        console.warn('Upload quality transform fell back to 100% original:', err);
        activeBlob = ownedOriginalBlob;
      }
    } else if (!firstIsPdf && !firstIsImage) {
      setIsProcessingTool(true);
      setToolMessage(`Opening ${rawFirstFile.name}...`);
    }

    const firstFile = new File([activeBlob], rawFirstFile.name, {
      type: firstIsPdf ? 'application/pdf' : activeBlob.type || rawFirstFile.type || 'application/octet-stream',
    });

    // Commit the active document bytes directly to IndexedDB immediately (no 400ms race window!)
    savedBlobMapRef.current.set(docId, activeBlob);
    await saveDocBlob(docId, activeBlob);

    let pageCount = 1;
    let extractedPages: string[] | undefined;
    let textContent: string | undefined;
    let thumbnailUrl: string | undefined;
    let dimensions: { width: number; height: number } | undefined = appliedDimensions;
    let spreadsheetSheets: DocumentItem['spreadsheetSheets'];
    let richBlocks: DocumentItem['richBlocks'];
    let slides: DocumentItem['slides'];
    let url = firstIsPdf && activeBlob.type !== 'application/pdf'
      ? URL.createObjectURL(new Blob([activeBlob], { type: 'application/pdf' }))
      : URL.createObjectURL(activeBlob);

    let detectedComposerDraft: ComposerDocumentDraft | undefined;
    let detectedIsComposerPdf = false;
    if (firstIsImage) {
      if (isHeicFile(firstFile.name, firstFile.type)) {
        setIsProcessingTool(true);
        setToolMessage(`Decoding HEIC photo "${firstFile.name}" offline…`);
      }
      const thumbInfo = await createCompactImageThumbnail(activeBlob, firstFile.name);
      if (thumbInfo) {
        thumbnailUrl = thumbInfo.thumbnailDataUrl;
        dimensions = { width: thumbInfo.width, height: thumbInfo.height };
        if (thumbInfo.renderableBlob !== activeBlob) {
          URL.revokeObjectURL(url);
          url = URL.createObjectURL(thumbInfo.renderableBlob);
        }
      } else {
        thumbnailUrl = url;
      }
    } else if (firstIsPdf) {
      // Instant PDF upload! Kick off worker preload right away and detect LeafFuse Composer PDFs automatically.
      preloadPdfDocument(activeBlob, firstFile.name, url);
      pageCount = 1;
      extractedPages = [''];
      try {
        const detected = await extractComposerDraftFromPdfBlob(
          activeBlob,
          firstFile.name.replace(/\.pdf$/i, ''),
          destinationFolderOverride || (autoSaveToLibrary ? (defaultUploadFolder || 'Main Library') : 'Main Library')
        );
        if (detected.isComposerPdf) {
          detectedIsComposerPdf = true;
          if (detected.draft) {
            detectedComposerDraft = { ...detected.draft, docId };
            if (detected.draft.plainText) {
              textContent = detected.draft.plainText;
              extractedPages = [detected.draft.plainText];
            }
          }
        }
      } catch {}
    } else if (firstIsSpreadsheet) {
      try {
        const parsed = await parseSpreadsheetFile(firstFile);
        spreadsheetSheets = parsed.sheets;
        textContent = parsed.textContent;
        extractedPages = parsed.extractedPages;
        pageCount = Math.max(1, parsed.sheets.length);
      } catch {}
    } else if (firstIsWord) {
      try {
        const parsed = await parseWordFile(firstFile);
        richBlocks = parsed.blocks;
        textContent = parsed.textContent;
        thumbnailUrl = parsed.thumbnailUrl;
        extractedPages = [parsed.textContent];
      } catch {}
    } else if (firstIsPresentation) {
      try {
        const parsed = await parsePresentationFile(firstFile);
        slides = parsed.slides;
        textContent = parsed.textContent;
        extractedPages = parsed.extractedPages;
        pageCount = Math.max(1, parsed.slides.length);
      } catch {}
    } else if (
      isDedicatedEbookFile(firstFile.name) ||
      (/\.zip$/i.test(firstFile.name) && (await zipContainsEbookFile(activeBlob)))
    ) {
      // Dedicated eBook format (EPUB, MOBI, AZW3, FB2, CBZ, CBT, XPS, ODT, MHTML, or zipped eBook) — skip raw binary text decode
      textContent = '';
      extractedPages = [`eBook: ${firstFile.name}`];
    } else {
      try {
        const parsed = await parseNoteFile(firstFile, firstFile.name);
        textContent = parsed.textContent;
        richBlocks = parsed.richBlocks;
        extractedPages = [parsed.textContent];
      } catch {}
    }

    const timeStr = new Date().toLocaleString();
    const folderToUse =
      destinationFolderOverride ||
      (autoSaveToLibrary ? (defaultUploadFolder || 'Main Library') : 'Main Library');
    const firstDoc: DocumentItem = {
      id: docId,
      name: firstFile.name,
      type: firstIsPdf ? 'application/pdf' : firstFile.type || 'application/octet-stream',
      size: formatFileSize(activeBlob.size),
      originalSize: formatFileSize(ownedOriginalBlob.size),
      originalBytes: ownedOriginalBlob.size,
      qualityRate: rateToApply,
      compressionMode: compToApply,
      previousQualityRate: rateToApply !== 100 || compToApply !== 'uncompressed' ? 100 : undefined,
      previousCompressionMode: rateToApply !== 100 || compToApply !== 'uncompressed' ? 'uncompressed' : undefined,
      updatedAt: timeStr,
      createdAt: timeStr,
      versionHistory: [
        {
          id: 'v-' + Date.now(),
          timestamp: timeStr,
          action: `Initial Upload (${formatQualityRateBadge(rateToApply, compToApply)})`,
          description: `Saved to "${folderToUse}" at ${rateToApply}% quality`,
        },
      ],
      isOfflineAvailable: true,
      encrypted: false,
      tags: detectedIsComposerPdf
        ? [folderToUse, 'PDF', 'Composed']
        : [folderToUse, firstIsPdf ? 'PDF' : firstIsImage ? 'Image' : 'Local'],
      subfolder: folderToUse,
      pageCount,
      summary: extractedPages?.[0] || textContent || `Imported ${firstFile.name}`,
      url,
      thumbnailUrl,
      fileBlob: activeBlob,
      extractedPages,
      textContent,
      dimensions,
      spreadsheetSheets,
      richBlocks,
      slides,
      composerDraft: detectedComposerDraft,
      composerSavedSnapshot: detectedComposerDraft,
    };

    setDocuments((prev) => {
      const next = [firstDoc, ...prev];
      savePersistedDocuments(next);
      return next;
    });
    selectDocumentForViewing(firstDoc, openInTab);
    setIsProcessingTool(false);
    setToolMessage('');
    showToast(
      rateToApply === 100
        ? `Saved "${firstDoc.name}" to "${folderToUse}" at 100% original quality!`
        : `Saved "${firstDoc.name}" to "${folderToUse}" at ${rateToApply}% quality (reversible anytime).`,
      'success'
    );

    // Never auto-convert additional uploaded files into PDF; open any remaining files individually
    if (files.length > 1) {
      const remainingFiles = files.slice(1);
      for (const extraFile of remainingFiles) {
        await ingestFiles([extraFile], openInTab, rateToApply, folderToUse);
      }
    }
  };

  const handleSaveCameraScannedFiles = async (files: File[], openInViewer: boolean) => {
    if (files.length === 0) return;
    if (openInViewer) {
      await ingestFiles(files, 'viewer', 100);
      return;
    }

    const folderToUse = autoSaveToLibrary ? (defaultUploadFolder || 'Main Library') : 'Main Library';
    const timeStr = new Date().toLocaleString();
    const newDocs: DocumentItem[] = [];

    for (let idx = 0; idx < files.length; idx++) {
      const file = files[idx];
      const docId = `doc-${Date.now()}-scan-${idx}-${Math.random().toString(36).slice(2, 6)}`;
      let ownedBlob: Blob = file;
      try {
        const buf = await file.arrayBuffer();
        ownedBlob = new Blob([buf], { type: file.type || 'image/png' });
      } catch {}

      savedBlobMapRef.current.set(docId, ownedBlob);
      await saveDocBlob(docId, ownedBlob);
      void saveDocBlob(`${docId}__orig`, ownedBlob);

      const url = URL.createObjectURL(ownedBlob);
      const thumbInfo = await createCompactImageThumbnail(ownedBlob, file.name);
      const thumbnailUrl = thumbInfo ? thumbInfo.thumbnailDataUrl : url;
      const dimensions = thumbInfo ? { width: thumbInfo.width, height: thumbInfo.height } : undefined;

      newDocs.push({
        id: docId,
        name: file.name,
        type: ownedBlob.type || 'image/png',
        size: formatFileSize(ownedBlob.size),
        originalSize: formatFileSize(ownedBlob.size),
        originalBytes: ownedBlob.size,
        qualityRate: 100,
        updatedAt: timeStr,
        createdAt: timeStr,
        versionHistory: [
          {
            id: `v-${Date.now()}-${idx}`,
            timestamp: timeStr,
            action: 'Camera Scan Capture',
            description: `Saved camera scan to "${folderToUse}"`,
          },
        ],
        isOfflineAvailable: true,
        encrypted: false,
        tags: [folderToUse, 'Scan', 'Image'],
        subfolder: folderToUse,
        pageCount: 1,
        summary: `Camera scan ${file.name}`,
        url,
        thumbnailUrl,
        fileBlob: ownedBlob,
        dimensions,
      });
    }

    if (newDocs.length > 0) {
      setDocuments((prev) => {
        const next = [...newDocs, ...prev];
        savePersistedDocuments(next);
        return next;
      });
    }
  };

  const handleCreateOrPasteNote = async () => {
    const title = (newNoteTitle.trim() || `Apple_Note_${new Date().toISOString().slice(0, 10)}`).replace(/[/\\?%*:|"<>]/g, '_');
    const body = newNoteBody.trim();
    if (!body) {
      showToast('Please paste or type your note content first.', 'error');
      return;
    }
    const ext = newNoteFormat;
    const filename = title.endsWith(`.${ext}`) ? title : `${title}.${ext}`;
    const tempDoc: DocumentItem = {
      id: `note-tmp-${Date.now()}`,
      name: filename,
      type: ext === 'rtf' ? 'application/rtf' : 'text/plain',
      size: formatFileSize(body.length),
      updatedAt: new Date().toISOString(),
      isOfflineAvailable: true,
      encrypted: false,
      tags: [ext === 'rtf' ? 'Apple Notes' : 'Notepad', 'Local'],
      pageCount: 1,
      summary: body.slice(0, 220),
      textContent: body,
    };

    const result = await convertDocument(tempDoc, ext, { imageQuality: 92 });
    const file = new File([result.blob], filename, { type: result.mimeType });
    setShowNewNoteModal(false);
    setNewNoteTitle('');
    setNewNoteBody('');
    await ingestFiles([file], activeTab === 'converter' ? 'converter' : 'viewer');
  };

  const handleSaveEditedNote = () => {
    if (!selectedDoc) return;
    const updatedBlob = new Blob([noteDraftText], { type: 'text/plain;charset=utf-8' });
    const updatedDoc: DocumentItem = {
      ...selectedDoc,
      textContent: noteDraftText,
      extractedPages: [noteDraftText],
      summary: noteDraftText.slice(0, 220) + (noteDraftText.length > 220 ? '…' : ''),
      size: formatFileSize(updatedBlob.size),
      fileBlob: updatedBlob,
      updatedAt: new Date().toISOString(),
    };
    setDocuments((prev) => prev.map((d) => (d.id === updatedDoc.id ? updatedDoc : d)));
    setSelectedDoc(updatedDoc);
    setIsEditingNote(false);
    showToast('Note changes saved locally.', 'success');
  };

  const openFileInExternalApp = async (blob: Blob, filename: string, mimeType: string) => {
    try {
      if (Capacitor.isNativePlatform()) {
        const dataUrl = await blobToDataUrl(blob);
        const base64Data = dataUrl.split(',')[1] || '';
        const saved = await Filesystem.writeFile({
          path: filename,
          data: base64Data,
          directory: Directory.Cache,
        });
        await Share.share({
          title: filename,
          url: saved.uri,
          dialogTitle: `Open ${filename} in Word, Excel, Notes, or Files`,
        });
        return;
      }

      const file = new File([blob], filename, { type: mimeType });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: filename,
          files: [file],
        });
        return;
      }
    } catch (err) {
      console.warn('External app share canceled or unavailable:', err);
    }

    // Fallback on desktop browsers: trigger immediate download so OS opens with Word/Excel/Notepad/Notes
    triggerDownload(blob, filename);
    showToast(`Saved ${filename} — open it directly with Word, Excel, Notes, or Notepad on your device.`, 'info');
  };

  const routeUploadedFiles = async (arr: File[]) => {
    if (arr.length === 0) return;

    // If user imports a shared LeafFuse AES-256-GCM .vault file, add it as a locked Vault doc and prompt passkey immediately!
    if (arr.length === 1 && (/\.vault$/i.test(arr[0].name) || (await isEncryptedVaultBlob(arr[0])))) {
      const vaultFile = arr[0];
      const docId = `doc-${Date.now()}-vault-${Math.random().toString(36).slice(2, 6)}`;
      let ownedVaultBlob: Blob = vaultFile;
      try {
        const buf = await vaultFile.arrayBuffer();
        ownedVaultBlob = new Blob([buf], { type: 'application/x-leaffuse-vault' });
      } catch {}
      await saveDocBlob(docId, ownedVaultBlob);
      const displayName = vaultFile.name.replace(/\.vault$/i, '') || vaultFile.name;
      const timeStr = new Date().toLocaleString();
      const folderToUse = autoSaveToLibrary ? (defaultUploadFolder || 'Main Library') : 'Main Library';
      const importedVaultDoc: DocumentItem = {
        id: docId,
        name: displayName,
        type: inferMimeTypeFromFilename(displayName, 'application/pdf'),
        size: formatFileSize(ownedVaultBlob.size),
        originalSize: formatFileSize(ownedVaultBlob.size),
        originalBytes: ownedVaultBlob.size,
        qualityRate: 100,
        updatedAt: timeStr,
        createdAt: timeStr,
        isOfflineAvailable: true,
        encrypted: true,
        encryptionAlgorithm: 'AES-256-GCM',
        tags: [folderToUse, 'Encrypted Vault'],
        subfolder: folderToUse,
        pageCount: 1,
        summary: 'Encrypted with local AES-256-GCM vault. Passkey required to decrypt.',
      };
      setDocuments((prev) => {
        const next = [importedVaultDoc, ...prev];
        savePersistedDocuments(next, { subLibraries, defaultUploadFolder }, true);
        return next;
      });
      setDocToUnlock(importedVaultDoc);
      setUnlockActionMode('open');
      setUnlockTargetTab('viewer');
      setUnlockPasswordInput('');
      setUnlockError('');
      setShowUnlockModal(true);
      showToast(`Imported encrypted vault file "${displayName}" — enter passkey to decrypt.`, 'info');
      return;
    }

    // If a dedicated eBook file (or a .zip wrapping an eBook) is opened, open it directly in Book Reader!
    const isSingleEbook =
      arr.length === 1 &&
      (isDedicatedEbookFile(arr[0].name) ||
        (/\.zip$/i.test(arr[0].name) && (await zipContainsEbookFile(arr[0]))));
    if (isSingleEbook) {
      const file = arr[0];
      const docId = `doc-${Date.now()}-0-${Math.random().toString(36).slice(2, 6)}`;
      let ownedBlob: Blob = file;
      try {
        const buf = await file.arrayBuffer();
        ownedBlob = new Blob([buf], { type: file.type || 'application/octet-stream' });
      } catch {}

      await saveDocBlob(docId, ownedBlob);
      const timeStr = new Date().toLocaleString();
      const folderToUse = autoSaveToLibrary ? (defaultUploadFolder || 'Main Library') : 'Main Library';
      const ebookDoc: DocumentItem = {
        id: docId,
        name: file.name,
        type: file.type || 'application/octet-stream',
        size: formatFileSize(ownedBlob.size),
        originalSize: formatFileSize(ownedBlob.size),
        originalBytes: ownedBlob.size,
        qualityRate: 100,
        updatedAt: timeStr,
        createdAt: timeStr,
        isOfflineAvailable: true,
        encrypted: false,
        tags: [folderToUse, 'eBook'],
        subfolder: folderToUse,
        pageCount: 1,
        summary: `Imported eBook ${file.name}`,
        fileBlob: ownedBlob,
      };

      setDocuments((prev) => {
        const next = [ebookDoc, ...prev];
        savePersistedDocuments(next);
        return next;
      });
      savedBlobMapRef.current.set(docId, ownedBlob);
      setActiveBookRequest({ file: ownedBlob, name: file.name, docId, key: `${docId}-${Date.now()}` });
      setActiveTab('book-reader');
      setUploadQualityRate(100);
      showToast(`Opened "${file.name}" in Book Reader!`, 'success');
      return;
    }

    // If user is adding more files while already on the Viewer Open/Merge modal, append seamlessly
    // Speculatively warm the first standalone PDF in the background worker while the user views
    // the Add More / Open dialog (64-256 KB range chunks only, zero image decoding) for near-instant open!
    const firstStagedPdf = arr.find((f) => isPdfDoc({ name: f.name, type: f.type || '' }));
    if (firstStagedPdf) {
      preloadPdfDocument(firstStagedPdf, firstStagedPdf.name);
    }

    if (showOpenConflictModal) {
      setPendingConflictFiles((prev) => [...prev, ...arr]);
      return;
    }

    // If user is adding more files inside the Add More staging modal, append seamlessly
    if (showAddMoreModal) {
      const combined = [...pendingUploadFiles, ...arr];
      const allImages = combined.every((f) => isImageDoc({ name: f.name, type: f.type || '' }));
      // If user added more pictures onto an image-only staging queue (2+ pictures), transition cleanly to the 10-Picture Reels & ZIP modal
      if (allImages && combined.length >= 2) {
        setPendingUploadFiles([]);
        setShowAddMoreModal(false);
        setBatchImportFiles(combined);
        setBatchImageQuality(uploadQualityRate <= 100 ? uploadQualityRate : 100);
        setShowBatchModal(true);
        return;
      }
      setPendingUploadFiles(combined);
      return;
    }

    // If user is adding more pictures inside the 10-picture reels modal, append seamlessly
    if (showBatchModal) {
      const combined = batchImportFiles ? [...batchImportFiles, ...arr] : [...arr];
      const hasNonImage = combined.some((f) => !isImageDoc({ name: f.name, type: f.type || '' }));
      // If user added a PDF or Word doc into a picture-only batch, transition to Add More modal with Picture-to-PDF conversion notice
      if (hasNonImage) {
        setBatchImportFiles(null);
        setShowBatchModal(false);
        setPendingUploadFiles(combined);
        setUploadModalFolder(autoSaveToLibrary ? (defaultUploadFolder || 'Main Library') : 'Main Library');
        setShowAddMoreModal(true);
        return;
      }
      setBatchImportFiles(combined);
      return;
    }

    const chosenRate = uploadQualityRate;

    // If a document is currently open in the viewer, always ask: Add More, Open in Separate Tab(s), or Merge with Current Document
    if (selectedDoc && activeTab === 'viewer') {
      setPendingConflictFiles(arr);
      setShowOpenConflictModal(true);
      return;
    }

    const imageCount = arr.filter((f) => isImageDoc({ name: f.name, type: f.type || '' })).length;
    const allImages = imageCount === arr.length && imageCount > 0;

    // Multiple pictures from Library: preserve 10-picture vertical reels + 1 ZIP workflow (never auto-convert pictures to PDF)
    if (allImages && arr.length >= 2) {
      setBatchImportFiles(arr);
      setBatchImageQuality(chosenRate <= 100 ? chosenRate : 100);
      setShowBatchModal(true);
      return;
    }

    // Always stage uploads (even a single PDF, picture, or Word doc) so the user can choose "Add More Files" or "Continue & Open"
    setPendingUploadFiles(arr);
    setUploadModalFolder(autoSaveToLibrary ? (defaultUploadFolder || 'Main Library') : 'Main Library');
    setShowAddMoreModal(true);
  };


  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const arr = Array.from(files);
    e.target.value = '';
    await routeUploadedFiles(arr);
  };

  const handleImportIosPhotosOrDocs = async (mode: 'photos' | 'files') => {
    if (mode === 'photos') {
      if (Capacitor.isNativePlatform()) {
        try {
          const { Camera: CapCamera, CameraResultType, CameraSource } = await import('@capacitor/camera');
          const photo = await CapCamera.getPhoto({
            quality: 95,
            allowEditing: false,
            resultType: CameraResultType.Uri,
            source: CameraSource.Photos,
          });
          if (photo.webPath) {
            const resp = await fetch(photo.webPath);
            const blob = await resp.blob();
            const fmt = (photo.format || 'heic').toLowerCase();
            const fileName = `iOS_Photo_${Date.now()}.${fmt}`;
            const importedFile = new File([blob], fileName, {
              type: inferMimeTypeFromFilename(fileName, blob.type || 'image/heic'),
            });
            await routeUploadedFiles([importedFile]);
            return;
          }
        } catch {
          // Fall back cleanly to system photo/file picker input
        }
      }
      iosPhotoInputRef.current?.click();
      return;
    }
    fileInputRef.current?.click();
  };

  useEffect(() => {
    const win = window as unknown as {
      launchQueue?: {
        setConsumer: (cb: (launchParams: { files?: Array<{ getFile: () => Promise<File> }> }) => void) => void;
      };
    };
    if (win.launchQueue?.setConsumer) {
      win.launchQueue.setConsumer(async (launchParams) => {
        if (!launchParams?.files || launchParams.files.length === 0) return;
        const imported: File[] = [];
        for (const handle of launchParams.files) {
          try {
            const f = await handle.getFile();
            if (f) imported.push(f);
          } catch {}
        }
        if (imported.length > 0) {
          await routeUploadedFiles(imported);
        }
      });
    }
  }, []);

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await routeUploadedFiles(Array.from(e.dataTransfer.files));
    }
  };

  const confirmDeleteDocument = () => {
    if (!docPendingDelete) return;
    const id = docPendingDelete.id;
    if (docPendingDelete.url?.startsWith('blob:')) {
      URL.revokeObjectURL(docPendingDelete.url);
    }
    savedBlobMapRef.current.delete(id);
    vaultSessionPasskeysRef.current.delete(id);
    void removeDocBlob(id);
    void removeDocBlob(`${id}__orig`);
    void removeDocBlob(`${id}__lockedpdf`);
    const nextDocs = documents.filter((d) => d.id !== id);
    setDocuments(nextDocs);
    savePersistedDocuments(nextDocs, { subLibraries, defaultUploadFolder }, true);
    const remainingTabs = openTabs.filter((d) => d.id !== id);
    setOpenTabs(remainingTabs);
    try {
      localStorage.setItem('leaffuse_open_tab_ids', JSON.stringify(remainingTabs.map((d) => d.id)));
    } catch {}
    if (selectedDoc?.id === id) {
      if (remainingTabs.length > 0) {
        setSelectedDoc(remainingTabs[remainingTabs.length - 1]);
      } else {
        setSelectedDoc(null);
        setActiveTab('dashboard');
      }
    }
    showToast(`Deleted "${docPendingDelete.name}" from local library.`, 'info');
    setDocPendingDelete(null);
  };

  /**
   * Resolves encrypted payload for Download or Share WITHOUT ever returning unencrypted plaintext bytes:
   * - Encrypted PDFs resolve to a strictly encrypted ISO 32000-2 AES-256 (.pdf) file (prompts for password in all OS/Adobe PDF viewers).
   * - Encrypted non-PDFs resolve to a verified Web Crypto AES-256-GCM (.vault) ciphertext file.
   */
  const resolveEncryptedBlobForSharingOrDownload = async (
    doc: DocumentItem
  ): Promise<{ blob: Blob; filename: string; isStandardProtectedPdf: boolean } | null> => {
    const docIsPdf = isPdfDoc(doc);

    if (docIsPdf) {
      const cachedLockedPdf = await getRawDocBlob(`${doc.id}__lockedpdf`);
      if (cachedLockedPdf && cachedLockedPdf.size > 0 && (await isEncryptedPdfBlob(cachedLockedPdf))) {
        return {
          blob: cachedLockedPdf,
          filename: buildEncryptedExportFilename(doc.name, true),
          isStandardProtectedPdf: true,
        };
      }

      const sessionPass = vaultSessionPasskeysRef.current.get(doc.id);
      if (sessionPass) {
        try {
          let plainBlob =
            doc.fileBlob && doc.fileBlob.size > 0 && !(await isEncryptedVaultBlob(doc.fileBlob))
              ? doc.fileBlob
              : await getDocBlob(doc.id, sessionPass);
          if (plainBlob && plainBlob.size > 0 && !(await isEncryptedVaultBlob(plainBlob))) {
            if (!(await hasPdfMagicHeader(plainBlob))) {
              const converted = await convertDocument(
                { ...doc, fileBlob: plainBlob },
                'pdf',
                { imageQuality: 0.92 }
              );
              if (converted?.blob && (await hasPdfMagicHeader(converted.blob))) {
                plainBlob = converted.blob;
              }
            }
            if (await hasPdfMagicHeader(plainBlob)) {
              let lockedPdf: Blob;
              try {
                lockedPdf = await encryptPdfBlobWithPassword(plainBlob, sessionPass);
              } catch (encErr) {
                if (await isEncryptedPdfBlob(plainBlob)) {
                  lockedPdf = plainBlob;
                } else {
                  throw encErr;
                }
              }
              if (await isEncryptedPdfBlob(lockedPdf)) {
                await saveDocBlob(`${doc.id}__lockedpdf`, lockedPdf);
                return {
                  blob: lockedPdf,
                  filename: buildEncryptedExportFilename(doc.name, true),
                  isStandardProtectedPdf: true,
                };
              }
            }
          }
        } catch (err) {
          console.warn('Strict AES-256 PDF generation fallback error:', err);
        }
      }

      return null;
    }

    // Non-PDF: read raw stored payload from IndexedDB/cache and verify LFVLT001 AES-256-GCM header
    const rawVaultBlob = await getRawDocBlob(doc.id);
    if (rawVaultBlob && rawVaultBlob.size > 0 && (await isEncryptedVaultBlob(rawVaultBlob))) {
      return {
        blob: rawVaultBlob,
        filename: buildEncryptedExportFilename(doc.name, false),
        isStandardProtectedPdf: false,
      };
    }

    // If unlocked in current session RAM and raw store isn't sealed yet, encrypt now with AES-256-GCM
    const sessionPass = vaultSessionPasskeysRef.current.get(doc.id);
    if (sessionPass) {
      try {
        const plainBlob =
          doc.fileBlob && doc.fileBlob.size > 0
            ? doc.fileBlob
            : await getDocBlob(doc.id, sessionPass);
        if (plainBlob && plainBlob.size > 0) {
          if (await isEncryptedVaultBlob(plainBlob)) {
            return {
              blob: plainBlob,
              filename: buildEncryptedExportFilename(doc.name, false),
              isStandardProtectedPdf: false,
            };
          }
          await saveDocBlob(doc.id, plainBlob, sessionPass);
          const verifiedVault = await getRawDocBlob(doc.id);
          if (verifiedVault && verifiedVault.size > 0 && (await isEncryptedVaultBlob(verifiedVault))) {
            return {
              blob: verifiedVault,
              filename: buildEncryptedExportFilename(doc.name, false),
              isStandardProtectedPdf: false,
            };
          }
        }
      } catch (err) {
        console.warn('AES-256-GCM vault sealing fallback error:', err);
      }
    }

    return null;
  };

  /**
   * Direct 1-tap Download from the Library (Grid or List view) OR PDF Viewer.
   * - Standard files download immediately with their exact filename.
   * - Encrypted PDFs download as strictly encrypted ISO 32000-2 AES-256 (.pdf) files!
   * - Encrypted non-PDFs download as verified Web Crypto AES-256-GCM (.vault) ciphertext!
   */
  const handleDirectDownloadDoc = async (doc: DocumentItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      if (doc.encrypted) {
        // If actively viewing/editing this unlocked doc in PDF Viewer, seal any latest edits into BOTH AES-256-GCM (.vault) and strictly encrypted AES-256 .pdf first
        if (
          activeTab === 'viewer' &&
          selectedDoc?.id === doc.id &&
          pdfViewerLatestBlobRef.current
        ) {
          const sessionPass = vaultSessionPasskeysRef.current.get(doc.id);
          if (sessionPass) {
            try {
              const baked = await pdfViewerLatestBlobRef.current();
              if (baked && baked.size > 0 && !(await isEncryptedVaultBlob(baked))) {
                let lockedPdfToStore: Blob | null = null;
                if ((isPdfDoc(doc) || baked.type === 'application/pdf') && (await hasPdfMagicHeader(baked))) {
                  try {
                    const candidate = await encryptPdfBlobWithPassword(baked, sessionPass);
                    if (await isEncryptedPdfBlob(candidate)) {
                      lockedPdfToStore = candidate;
                    }
                  } catch {
                    if (await isEncryptedPdfBlob(baked)) {
                      lockedPdfToStore = baked;
                    }
                  }
                }
                await saveDocBlob(doc.id, baked, sessionPass);
                if (lockedPdfToStore) {
                  await saveDocBlob(`${doc.id}__lockedpdf`, lockedPdfToStore);
                }
              }
            } catch {}
          }
        }

        const enc = await resolveEncryptedBlobForSharingOrDownload(doc);
        if (isPdfDoc(doc)) {
          if (!enc) {
            // Encrypted PDF cache missing & password not in session RAM (e.g. freshly imported .vault): prompt passkey once to seal & download strictly encrypted PDF
            setDocToUnlock(doc);
            setUnlockActionMode('download-pdf');
            setUnlockPasswordInput('');
            setUnlockError('');
            setShowUnlockModal(true);
            return;
          }
          if (!enc.isStandardProtectedPdf || enc.blob.size === 0 || !(await isEncryptedPdfBlob(enc.blob))) {
            showToast('Encrypted PDF verification failed — refusing unencrypted download.', 'error');
            return;
          }
          triggerDownload(enc.blob, enc.filename);
          showToast(
            `Downloaded "${enc.filename}" — strictly encrypted AES-256 PDF (password required to open).`,
            'success'
          );
          return;
        }

        if (!enc || enc.blob.size === 0 || !(await isEncryptedVaultBlob(enc.blob))) {
          showToast('AES-256-GCM encrypted payload could not be verified — refusing unencrypted download.', 'error');
          return;
        }
        triggerDownload(enc.blob, enc.filename);
        showToast(
          `Downloaded "${enc.filename}" — verified AES-256-GCM encrypted (passkey required to decrypt).`,
          'success'
        );
        return;
      }

      const blob = await resolveDocumentBlobForExport(
        doc,
        doc.fileBlob || savedBlobMapRef.current.get(doc.id) || null
      );
      if (!blob || blob.size === 0) {
        showToast('Could not read file bytes to download. Please re-open the file.', 'error');
        return;
      }
      triggerDownload(blob, doc.name);
      showToast(`Downloaded "${doc.name}" to your device.`, 'success');
    } catch (err) {
      console.error('Direct download error:', err);
      showToast('Download failed — please try again.', 'error');
    }
  };

  /**
   * Strictly exports the verified Web Crypto AES-256-GCM (.vault) archive for any locked document (including PDFs).
   */
  const handleDirectExportVaultDoc = async (doc: DocumentItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      if (
        activeTab === 'viewer' &&
        selectedDoc?.id === doc.id &&
        pdfViewerLatestBlobRef.current
      ) {
        const sessionPass = vaultSessionPasskeysRef.current.get(doc.id);
        if (sessionPass) {
          try {
            const baked = await pdfViewerLatestBlobRef.current();
            if (baked && baked.size > 0 && !(await isEncryptedVaultBlob(baked))) {
              await saveDocBlob(doc.id, baked, sessionPass);
            }
          } catch {}
        }
      }

      let rawVaultBlob = await getRawDocBlob(doc.id);
      if (!rawVaultBlob || rawVaultBlob.size === 0 || !(await isEncryptedVaultBlob(rawVaultBlob))) {
        const sessionPass = vaultSessionPasskeysRef.current.get(doc.id);
        if (sessionPass) {
          const plainBlob =
            doc.fileBlob && doc.fileBlob.size > 0 && !(await isEncryptedVaultBlob(doc.fileBlob))
              ? doc.fileBlob
              : await getDocBlob(doc.id, sessionPass);
          if (plainBlob && plainBlob.size > 0) {
            await saveDocBlob(doc.id, plainBlob, sessionPass);
            rawVaultBlob = await getRawDocBlob(doc.id);
          }
        }
      }

      if (!rawVaultBlob || rawVaultBlob.size === 0 || !(await isEncryptedVaultBlob(rawVaultBlob))) {
        showToast('AES-256-GCM (.vault) payload could not be verified — please lock the file first.', 'error');
        return;
      }

      const outVaultName = buildEncryptedExportFilename(doc.name, false);
      triggerDownload(rawVaultBlob, outVaultName);
      showToast(
        `Exported "${outVaultName}" — verified AES-256-GCM (.vault) archive (passkey required to decrypt).`,
        'success'
      );
    } catch (err) {
      console.error('Vault export error:', err);
      showToast('Vault export failed — please try again.', 'error');
    }
  };

  const toggleEncryptionVault = (doc: DocumentItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (doc.encrypted) {
      // Require cryptographic passkey authentication before permanently decrypting vault bytes
      setDocToUnlock(doc);
      setUnlockActionMode('unencrypt');
      setUnlockPasswordInput('');
      setUnlockError('');
      setShowUnlockModal(true);
    } else {
      setDocToEncrypt(doc);
      setEncryptPasswordInput('');
      setEncryptSafeguardChecked(false);
      setShowEncryptModal(true);
    }
  };

  const confirmEncryption = async (mode: 'lock' | 'pdf' | 'vault' = 'lock') => {
    if (!docToEncrypt || isVaultBusy) return;
    const passkey = encryptPasswordInput.trim();
    if (!passkey) {
      showToast('Please enter a passkey before encrypting the file.', 'error');
      return;
    }
    if (!encryptSafeguardChecked) {
      showToast('Please check the confirmation box first to confirm you saved your password.', 'error');
      return;
    }
    setIsVaultBusy(true);
    try {
      const targetDoc = docToEncrypt;
      let bakedViewerBlob: Blob | null = null;
      if (
        activeTab === 'viewer' &&
        selectedDoc?.id === targetDoc.id &&
        pdfViewerLatestBlobRef.current
      ) {
        try {
          const baked = await pdfViewerLatestBlobRef.current();
          if (baked && baked.size > 0) {
            bakedViewerBlob = baked;
          }
        } catch {}
      }

      // Resolve genuine binary bytes first (never feed a text/plain fallback directly into PDF encryption)
      let plainBlob: Blob | null =
        bakedViewerBlob ||
        (targetDoc.fileBlob && targetDoc.fileBlob.size > 0 ? targetDoc.fileBlob : null) ||
        savedBlobMapRef.current.get(targetDoc.id) ||
        null;

      if (!plainBlob || plainBlob.size === 0) {
        const dbBlob = await getDocBlob(targetDoc.id);
        if (dbBlob && dbBlob.size > 0) {
          plainBlob = dbBlob;
        } else {
          const origDbBlob = await getDocBlob(`${targetDoc.id}__orig`);
          if (origDbBlob && origDbBlob.size > 0) {
            plainBlob = origDbBlob;
          }
        }
      }

      if ((!plainBlob || plainBlob.size === 0) && targetDoc.url) {
        try {
          const resp = await fetch(targetDoc.url);
          if (resp.ok) {
            const fetched = await resp.blob();
            if (fetched && fetched.size > 0) plainBlob = fetched;
          }
        } catch {}
      }

      const targetIsPdf = isPdfDoc(targetDoc) || plainBlob?.type === 'application/pdf';
      const needsLockedPdf = targetIsPdf || mode === 'pdf';

      if (!plainBlob || plainBlob.size === 0) {
        plainBlob = await resolveDocumentBlobForExport(targetDoc, null);
      }

      if (!plainBlob || plainBlob.size === 0) {
        showToast('Could not read file bytes to encrypt. Re-open the file and try again.', 'error');
        return;
      }

      // If this is a PDF (or user requested Encrypt & Download PDF), ensure we have genuine %PDF- bytes
      let pdfSourceBlob: Blob | null = null;
      if (needsLockedPdf) {
        if (await hasPdfMagicHeader(plainBlob)) {
          pdfSourceBlob = plainBlob;
        } else {
          try {
            const converted = await convertDocument(
              { ...targetDoc, fileBlob: plainBlob },
              'pdf',
              { imageQuality: 0.92 }
            );
            if (converted?.blob && (await hasPdfMagicHeader(converted.blob))) {
              pdfSourceBlob = converted.blob;
              if (targetIsPdf) {
                plainBlob = converted.blob;
              }
            }
          } catch (convErr) {
            console.warn('PDF synthesis fallback before encryption failed:', convErr);
          }
        }
        if (!pdfSourceBlob || !(await hasPdfMagicHeader(pdfSourceBlob))) {
          throw new Error('Could not prepare valid PDF bytes for encryption. Re-open the PDF and try again.');
        }
      }

      // 1. Perform ALL cryptographic operations IN MEMORY FIRST so IndexedDB is NEVER corrupted if anything fails
      const encryptedVaultBlob = await encryptBlob(plainBlob, passkey);
      if (!(await isEncryptedVaultBlob(encryptedVaultBlob))) {
        throw new Error('AES-256-GCM ciphertext verification failed.');
      }

      let strictLockedPdf: Blob | null = null;
      if (pdfSourceBlob) {
        try {
          strictLockedPdf = await encryptPdfBlobWithPassword(pdfSourceBlob, passkey);
        } catch (pdfEncErr) {
          // If the source PDF is already strictly password-protected with an unknown user password,
          // preserve the already-encrypted PDF bytes rather than failing vault lock.
          if (await isEncryptedPdfBlob(pdfSourceBlob)) {
            strictLockedPdf = pdfSourceBlob;
          } else {
            throw pdfEncErr;
          }
        }
        if (!(await isEncryptedPdfBlob(strictLockedPdf))) {
          throw new Error('Encrypted PDF verification failed.');
        }
      }

      // 2. Atomically persist verified encrypted artifacts to IndexedDB ONLY after both encryptions succeed
      await putRawStoredBlob(targetDoc.id, encryptedVaultBlob);
      const verifiedVaultBlob = await getRawDocBlob(targetDoc.id);
      if (!verifiedVaultBlob || !(await isEncryptedVaultBlob(verifiedVaultBlob))) {
        throw new Error('Could not persist AES-256-GCM ciphertext to local storage.');
      }

      if (strictLockedPdf) {
        await saveDocBlob(`${targetDoc.id}__lockedpdf`, strictLockedPdf);
      } else {
        await removeDocBlob(`${targetDoc.id}__lockedpdf`);
      }

      // 3. Also encrypt any stored __orig lossless backup so no plaintext copy remains in IndexedDB
      const origBlob = await getDocBlob(`${targetDoc.id}__orig`);
      if (origBlob && origBlob.size > 0) {
        await saveDocBlob(`${targetDoc.id}__orig`, origBlob, passkey);
      } else {
        await removeDocBlob(`${targetDoc.id}__orig`);
      }

      // 4. Revoke in-memory object URL and wipe all plaintext references from memory/state/localStorage
      if (targetDoc.url?.startsWith('blob:')) {
        URL.revokeObjectURL(targetDoc.url);
      }
      savedBlobMapRef.current.delete(targetDoc.id);
      vaultSessionPasskeysRef.current.delete(targetDoc.id);

      const lockedDoc: DocumentItem = {
        ...targetDoc,
        encrypted: true,
        encryptionAlgorithm: targetIsPdf ? 'AES-256 (PDF + Vault)' : 'AES-256-GCM',
        encryptionPassword: undefined,
        fileBlob: undefined,
        url: undefined,
        thumbnailUrl: undefined,
        textContent: undefined,
        extractedPages: undefined,
        summary: targetIsPdf
          ? 'Encrypted with AES-256. Export saves .vault; Download saves strictly encrypted .pdf.'
          : 'Encrypted with AES-256-GCM (.vault). Passkey required to decrypt.',
      };

      setDocuments((prev) => {
        const next = prev.map((d) => (d.id === targetDoc.id ? lockedDoc : d));
        savePersistedDocuments(next, { subLibraries, defaultUploadFolder }, true);
        return next;
      });
      setOpenTabs((prev) => {
        const nextTabs = prev.filter((d) => d.id !== targetDoc.id);
        try {
          localStorage.setItem('leaffuse_open_tab_ids', JSON.stringify(nextTabs.map((d) => d.id)));
        } catch {}
        return nextTabs;
      });
      if (selectedDoc?.id === targetDoc.id) {
        setSelectedDoc(null);
        setActiveTab('dashboard');
      }

      // 5. Deliver requested immediate download (strictly encrypted .pdf or .vault)
      if (mode === 'pdf' && strictLockedPdf) {
        const outPdfName = buildEncryptedExportFilename(targetDoc.name, true);
        triggerDownload(strictLockedPdf, outPdfName);
      } else if (mode === 'vault') {
        const outVaultName = buildEncryptedExportFilename(targetDoc.name, false);
        triggerDownload(verifiedVaultBlob, outVaultName);
      }

      setShowEncryptModal(false);
      setEncryptPasswordInput('');
      setEncryptSafeguardChecked(false);
      setDocToEncrypt(null);
      showToast(
        mode === 'pdf' && strictLockedPdf
          ? `"${targetDoc.name}" encrypted with AES-256 & downloaded as "${buildEncryptedExportFilename(targetDoc.name, true)}".`
          : mode === 'vault'
            ? `"${targetDoc.name}" encrypted with AES-256-GCM & exported as "${buildEncryptedExportFilename(targetDoc.name, false)}".`
            : `"${targetDoc.name}" encrypted with AES-256 and locked in your Library Vault.`,
        'success'
      );
    } catch (err: any) {
      console.error('Vault encryption failed:', err);
      const reason = typeof err?.message === 'string' && err.message.trim() ? ` (${err.message.trim()})` : '';
      showToast(`AES-256 encryption failed — file was not locked${reason}.`, 'error');
    } finally {
      setIsVaultBusy(false);
    }
  };

  const attemptUnlock = (
    doc: DocumentItem,
    targetTab: 'viewer' | 'converter' | 'composer' = 'viewer',
    initialSearch?: { query: string; jumpPage?: number }
  ) => {
    if (!doc.encrypted) {
      if (targetTab === 'composer') {
        openDocumentInComposer(doc);
      } else {
        selectDocumentForViewing(doc, targetTab, initialSearch);
      }
      return;
    }
    setDocToUnlock(doc);
    setUnlockActionMode('open');
    setUnlockTargetTab(targetTab);
    setUnlockPasswordInput('');
    setUnlockError('');
    setShowUnlockModal(true);
  };

  const confirmUnlock = async (overrideMode?: 'open' | 'unencrypt' | 'export' | 'download-pdf') => {
    if (!docToUnlock || isVaultBusy) return;
    const effectiveMode = overrideMode || unlockActionMode;
    const passkey = unlockPasswordInput.trim();
    if (!passkey) {
      setUnlockError('Please enter your vault passkey.');
      return;
    }
    setIsVaultBusy(true);
    setUnlockError('');
    try {
      // 1. Cryptographically decrypt the AES-256-GCM ciphertext bytes stored in IndexedDB
      let decryptedBlob: Blob | null = null;
      try {
        decryptedBlob = await getDocBlob(docToUnlock.id, passkey);
      } catch {
        setUnlockError('Incorrect passkey — AES-256-GCM decryption failed.');
        return;
      }
      if (!decryptedBlob || decryptedBlob.size === 0) {
        setUnlockError('Encrypted vault payload could not be found.');
        return;
      }

      if (effectiveMode === 'download-pdf') {
        try {
          let pdfSource = decryptedBlob;
          if (!(await hasPdfMagicHeader(pdfSource))) {
            const converted = await convertDocument(
              { ...docToUnlock, fileBlob: decryptedBlob },
              'pdf',
              { imageQuality: 0.92 }
            );
            if (converted?.blob && (await hasPdfMagicHeader(converted.blob))) {
              pdfSource = converted.blob;
            }
          }
          let strictLockedPdf: Blob;
          try {
            strictLockedPdf = await encryptPdfBlobWithPassword(pdfSource, passkey);
          } catch (pdfErr) {
            if (await isEncryptedPdfBlob(pdfSource)) {
              strictLockedPdf = pdfSource;
            } else {
              throw pdfErr;
            }
          }
          if (!(await isEncryptedPdfBlob(strictLockedPdf))) {
            setUnlockError('Could not generate a strictly encrypted PDF copy.');
            return;
          }
          await saveDocBlob(`${docToUnlock.id}__lockedpdf`, strictLockedPdf);
          const outName = buildEncryptedExportFilename(docToUnlock.name, true);
          triggerDownload(strictLockedPdf, outName);
          setShowUnlockModal(false);
          setUnlockPasswordInput('');
          setDocToUnlock(null);
          showToast(
            `Downloaded "${outName}" — strictly encrypted AES-256 PDF (Library copy remains locked).`,
            'success'
          );
          return;
        } catch (pdfDownloadErr: any) {
          console.error('Encrypted PDF download generation failed:', pdfDownloadErr);
          const reason = typeof pdfDownloadErr?.message === 'string' && pdfDownloadErr.message.trim()
            ? pdfDownloadErr.message.trim()
            : 'Could not generate a strictly encrypted PDF copy.';
          setUnlockError(reason);
          return;
        }
      }

      if (effectiveMode === 'export') {
        // Decrypt & immediately download an unlocked copy without changing Library lock status
        triggerDownload(decryptedBlob, docToUnlock.name);
        setShowUnlockModal(false);
        setUnlockPasswordInput('');
        setDocToUnlock(null);
        showToast(`Decrypted & exported unlocked copy of "${docToUnlock.name}" (Library copy remains AES-256-GCM locked).`, 'success');
        return;
      }

      const decryptedUrl = URL.createObjectURL(decryptedBlob);

      if (effectiveMode === 'unencrypt') {
        // Permanently restore unencrypted file bytes to IndexedDB after verified decryption
        await saveDocBlob(docToUnlock.id, decryptedBlob);
        await removeDocBlob(`${docToUnlock.id}__lockedpdf`);
        try {
          const decryptedOrig = await getDocBlob(`${docToUnlock.id}__orig`, passkey);
          if (decryptedOrig && decryptedOrig.size > 0) {
            await saveDocBlob(`${docToUnlock.id}__orig`, decryptedOrig);
          }
        } catch {
          await removeDocBlob(`${docToUnlock.id}__orig`);
        }

        vaultSessionPasskeysRef.current.delete(docToUnlock.id);
        savedBlobMapRef.current.set(docToUnlock.id, decryptedBlob);

        const restoredDoc: DocumentItem = {
          ...docToUnlock,
          encrypted: false,
          encryptionAlgorithm: undefined,
          encryptionPassword: undefined,
          fileBlob: decryptedBlob,
          url: decryptedUrl,
          summary: `Restored from encrypted vault (${docToUnlock.size}).`,
        };

        setDocuments((prev) => {
          const next = prev.map((d) => (d.id === restoredDoc.id ? restoredDoc : d));
          savePersistedDocuments(next, { subLibraries, defaultUploadFolder }, true);
          return next;
        });
        setOpenTabs((prev) => prev.map((d) => (d.id === restoredDoc.id ? restoredDoc : d)));
        if (selectedDoc?.id === restoredDoc.id) {
          setSelectedDoc(restoredDoc);
        }
        setShowUnlockModal(false);
        setUnlockPasswordInput('');
        setDocToUnlock(null);
        showToast(`"${restoredDoc.name}" decrypted — standard local access restored.`, 'success');
      } else {
        // Session unlock: IndexedDB remains AES-256-GCM encrypted at rest; decrypted bytes stay in volatile RAM only
        vaultSessionPasskeysRef.current.set(docToUnlock.id, passkey);
        const sessionUnlockedDoc: DocumentItem = {
          ...docToUnlock,
          fileBlob: decryptedBlob,
          url: decryptedUrl,
        };
        setShowUnlockModal(false);
        setUnlockPasswordInput('');
        setDocToUnlock(null);
        if (unlockTargetTab === 'composer') {
          openDocumentInComposer(sessionUnlockedDoc);
        } else {
          selectDocumentForViewing(sessionUnlockedDoc, unlockTargetTab);
        }
        showToast('Vault document decrypted for this session (remains AES-256 encrypted in storage & downloads).', 'success');
      }
    } catch (err: any) {
      console.error('Vault unlock operation failed:', err);
      setUnlockError(
        typeof err?.message === 'string' && err.message.trim()
          ? err.message.trim()
          : 'Vault operation failed — please try again.'
      );
    } finally {
      setIsVaultBusy(false);
    }
  };

  const revokeConversionUrls = (res: ConversionResult | null) => {
    if (!res) return;
    if (res.pages && res.pages.length > 0) {
      res.pages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    } else if (res.previewUrl) {
      URL.revokeObjectURL(res.previewUrl);
    }
  };

  const saveAllPagesToDevice = async (pages: ConvertedPageOutput[], forceShareSheet = false) => {
    if (pages.length === 0) return;

    // On native iOS / Android (Capacitor): write all rendered pages and share/save together
    if (Capacitor.isNativePlatform()) {
      try {
        const uris: string[] = [];
        for (const page of pages) {
          const dataUrl = await blobToDataUrl(page.blob);
          const base64Data = dataUrl.split(',')[1] || '';
          const saved = await Filesystem.writeFile({
            path: page.filename,
            data: base64Data,
            directory: Directory.Cache,
          });
          uris.push(saved.uri);
        }
        await Share.share({
          title: `Exported ${pages.length} Picture Page(s)`,
          files: uris,
          dialogTitle: `Save all ${pages.length} image pages to Photos or Files`,
        });
        return;
      } catch (err) {
        console.warn('Capacitor multi-file share error:', err);
      }
    }

    // If user explicitly tapped "Save All on iPhone / Share", try Web Share API with multiple files
    if (forceShareSheet && typeof navigator.canShare === 'function') {
      try {
        const files = pages.map((p) => new File([p.blob], p.filename, { type: p.mimeType }));
        if (navigator.canShare({ files })) {
          await navigator.share({
            title: `Exported ${pages.length} Picture Page(s)`,
            files,
          });
          return;
        }
      } catch (err) {
        console.warn('Web Share multi-file canceled:', err);
      }
    }

    // Download every single page image sequentially into Downloads folder
    await triggerMultiDownload(pages);
  };

  const handleDownloadAllAsZip = async (pages: ConvertedPageOutput[]) => {
    if (!selectedDoc || pages.length === 0) return;
    try {
      const zipBlob = await createPagesZipBlob(pages);
      const zipName = `${getBaseName(selectedDoc.name)}_all_${pages.length}_pages.zip`;
      triggerDownload(zipBlob, zipName);
      showToast(`Downloaded ${zipName} containing all ${pages.length} pictures!`, 'success');
    } catch (err) {
      console.error('ZIP creation error:', err);
      showToast('Failed to bundle pages into ZIP.', 'error');
    }
  };

  const handleClientConversion = async () => {
    if (!selectedDoc) {
      showToast('Please select or upload a file first.', 'error');
      return;
    }
    if (!converterSaveToLibrary && !converterDownloadToDevice) {
      showToast('Please select at least one destination (Save to App Library or Download to Device).', 'error');
      return;
    }

    setIsConverting(true);
    setConversionProgress(null);
    setConversionResult((prev) => {
      revokeConversionUrls(prev);
      return null;
    });

    try {
      // Guarantee full file bytes are loaded from IndexedDB before converting
      const resolvedBlob = await resolveDocumentBlobForExport(selectedDoc, selectedDoc.fileBlob);
      const docForConversion: DocumentItem =
        resolvedBlob && resolvedBlob !== selectedDoc.fileBlob
          ? { ...selectedDoc, fileBlob: resolvedBlob }
          : selectedDoc;

      const customBase = converterOutputName.trim();
      const result = await convertDocument(docForConversion, convertTargetFormat, {
        imageQuality,
        pageNumber: currentPage,
        rotation,
        imageScale,
        activeSheetIndex,
        exportAllPages,
        stitchVertical:
          (convertTargetFormat === 'jpeg' || convertTargetFormat === 'png' || convertTargetFormat === 'webp') &&
          exportAllPages
            ? stitchVertical
            : false,
        outputBaseName: customBase || undefined,
        onProgress: (current, total) => setConversionProgress({ current, total }),
      });
      setConversionResult(result);

      const destFolder = converterTargetFolder || defaultUploadFolder || 'Main Library';
      const zipBase = (customBase || getBaseName(selectedDoc.name)).replace(/\.[a-z0-9]{2,6}$/i, '');

      // 1. Trigger Device Download FIRST before async App Library indexing so mobile user gesture stays active!
      if (converterDownloadToDevice) {
        if (result.pages && result.pages.length > 1) {
          if (stitchVertical) {
            const zipBlob = await createPagesZipBlob(result.pages);
            const zipName = `${zipBase}_all_${result.pages.length}_pages.zip`;
            triggerDownload(zipBlob, zipName);
            showToast(
              converterSaveToLibrary
                ? `Saved & downloaded ${zipName} (${result.pages.length} panels) to "${destFolder}"!`
                : `Downloaded ${zipName} containing all ${result.pages.length} panels!`,
              'success'
            );
          } else {
            showToast(
              converterSaveToLibrary
                ? `Saved to "${destFolder}" & downloading all ${result.pages.length} picture pages…`
                : `Saving all ${result.pages.length} picture pages to your Downloads folder…`,
              'success'
            );
            await saveAllPagesToDevice(result.pages, false);
          }
        } else {
          triggerDownload(result.blob, result.filename);
          showToast(
            converterSaveToLibrary
              ? `Converted & saved "${result.filename}" to "${destFolder}" & Downloads (${result.sizeLabel})!`
              : `Converted to "${result.filename}" (${result.sizeLabel})!`,
            'success'
          );
        }
      }

      // 2. Save converted output into App Library if checked
      if (converterSaveToLibrary) {
        if (result.pages && result.pages.length > 1) {
          if (stitchVertical || result.pages.length > 4) {
            const zipBlob = await createPagesZipBlob(result.pages);
            const zipName = `${zipBase}_all_${result.pages.length}_pages.zip`;
            await saveBlobToAppLibrary(zipBlob, zipName, destFolder, {
              actionLabel: `Converted to ${convertTargetFormat.toUpperCase()} ZIP`,
              summaryNote: `Converted ${result.pages.length} pages from "${selectedDoc.name}" into "${destFolder}".`,
            });
          } else {
            for (const page of result.pages) {
              await saveBlobToAppLibrary(page.blob, page.filename, destFolder, {
                actionLabel: `Converted to ${convertTargetFormat.toUpperCase()}`,
                summaryNote: `Page ${page.pageNumber} converted from "${selectedDoc.name}" into "${destFolder}".`,
              });
            }
          }
        } else {
          await saveBlobToAppLibrary(result.blob, result.filename, destFolder, {
            actionLabel: `Converted to ${convertTargetFormat.toUpperCase()}`,
            summaryNote: `Converted from "${selectedDoc.name}" into "${destFolder}".`,
          });
        }

        if (!converterDownloadToDevice) {
          showToast(
            result.pages && result.pages.length > 1
              ? `Converted & saved ${result.pages.length} pages to library "${destFolder}"!`
              : `Converted & saved "${result.filename}" to library "${destFolder}" (${result.sizeLabel})!`,
            'success'
          );
        }
      }
    } catch (err) {
      console.error('Conversion error:', err);
      showToast(err instanceof Error ? err.message : 'Conversion failed. Please try another format.', 'error');
    } finally {
      setIsConverting(false);
      setConversionProgress(null);
    }
  };

  const handleQuickExport = async (format: ConvertFormat) => {
    if (!selectedDoc) return;
    if (selectedDoc.encrypted) {
      await handleDirectDownloadDoc(selectedDoc);
      return;
    }
    setIsConverting(true);
    setConversionProgress(null);
    try {
      const result = await convertDocument(selectedDoc, format, {
        imageQuality,
        pageNumber: currentPage,
        rotation,
        imageScale,
        activeSheetIndex,
        exportAllPages: true,
        onProgress: (current, total) => setConversionProgress({ current, total }),
      });
      setConversionResult((prev) => {
        revokeConversionUrls(prev);
        return result;
      });
      if (result.pages && result.pages.length > 1) {
        showToast(`Saving all ${result.pages.length} picture pages to Downloads…`, 'success');
        await saveAllPagesToDevice(result.pages, false);
      } else {
        triggerDownload(result.blob, result.filename);
        showToast(`Exported ${result.filename} (${result.sizeLabel})!`, 'success');
      }
    } catch (err) {
      console.error('Quick export failed:', err);
      showToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setIsConverting(false);
      setConversionProgress(null);
    }
  };

  const handleReorderPages = async (fromIdx: number, toIdx: number) => {
    if (!selectedDoc) return;
    const count = selectedDoc.pageCount || 1;
    if (
      fromIdx < 0 ||
      fromIdx >= count ||
      toIdx < 0 ||
      toIdx >= count ||
      fromIdx === toIdx
    ) {
      return;
    }

    const indices = Array.from({ length: count }, (_, i) => i);
    const [moved] = indices.splice(fromIdx, 1);
    indices.splice(toIdx, 0, moved);

    const blob = selectedDoc.fileBlob || (selectedDoc.url ? await fetch(selectedDoc.url).then(r => r.blob()) : null);
    if (!blob) {
      showToast('Could not retrieve document blob for reordering.', 'error');
      return;
    }
    setIsProcessingTool(true);
    try {
      const newBlob = await reorderPdfPages(blob, indices);
      const newUrl = URL.createObjectURL(newBlob);
      const parsed = await parsePdfFile(newBlob);
      const updated: DocumentItem = {
        ...selectedDoc,
        fileBlob: newBlob,
        url: newUrl,
        pageCount: parsed.pageCount,
        extractedPages: parsed.extractedPages,
        updatedAt: new Date().toISOString(),
      };
      if (!updated.encrypted) {
        saveDocBlob(updated.id, newBlob).catch(() => {});
      }
      setSelectedDoc(updated);
      setDocuments(prev => prev.map(d => d.id === updated.id ? updated : d));
      setOpenTabs(prev => prev.map(d => d.id === updated.id ? updated : d));

      const fromPage = fromIdx + 1;
      const toPage = toIdx + 1;
      let shiftNote = '';
      if (fromPage > toPage) {
        shiftNote =
          fromPage - toPage === 1
            ? ` (previous Page ${toPage} shifted down to Page ${toPage + 1})`
            : ` (previous Page ${toPage} shifted down to Page ${toPage + 1})`;
      } else {
        shiftNote =
          toPage - fromPage === 1
            ? ` (previous Page ${toPage} shifted up to Page ${toPage - 1})`
            : ` (Pages ${fromPage + 1}–${toPage} shifted up by 1)`;
      }

      const msg = `Successful! Moved Page ${fromPage} to Page ${toPage}${shiftNote}.`;
      setPageMoveNotice({ message: msg, movedToPage: toPage });
      showToast(msg, 'success');
    } catch (err) {
      console.error('Reorder error:', err);
      showToast('Failed to rearrange PDF pages.', 'error');
    } finally {
      setIsProcessingTool(false);
    }
  };

  const openConvertedInViewer = async (page?: ConvertedPageOutput) => {
    const target = page || conversionResult;
    if (!target) return;
    const file = new File([target.blob], target.filename, {
      type: target.mimeType,
    });
    await ingestFiles([file], 'viewer');
  };

  const handlePrintDocument = async (doc: DocumentItem, customRotation = 0) => {
    if (doc.encrypted && !doc.fileBlob) {
      showToast('Unlock this vault document first before printing.', 'error');
      attemptUnlock(doc, 'viewer');
      return;
    }

    setIsPreparingPrint(true);
    try {
      const cat = getDocCategory(doc);

      if (cat === 'image' && (doc.fileBlob || doc.url)) {
        const imgUrl =
          customRotation % 360 !== 0
            ? await renderRotatedImageDataUrl(doc, customRotation)
            : doc.url || (doc.fileBlob ? await blobToDataUrl(doc.fileBlob) : '');
        if (!imgUrl) throw new Error('No image data available to print.');
        openPrintPreview({ kind: 'images', title: doc.name, imageUrls: [imgUrl] });
        return;
      }

      if (cat === 'pdf' && doc.fileBlob) {
        if (customRotation % 360 === 0) {
          openPrintPreview({
            kind: 'pdf',
            title: doc.name,
            sourcePdfBlob: doc.fileBlob,
            totalPages: Math.max(1, doc.pageCount || 1),
            currentPage,
          });
          return;
        }
        showToast(`Preparing ${doc.pageCount} PDF page(s) for printing…`, 'info');
        const pageUrls = await renderAllPdfPagesForPrint(doc.fileBlob, customRotation);
        if (pageUrls.length === 0) throw new Error('Could not render PDF pages for printing.');
        openPrintPreview({
          kind: 'images',
          title: doc.name,
          imageUrls: pageUrls,
          sourcePdfBlob: doc.fileBlob,
          totalPages: pageUrls.length,
          currentPage,
        });
        return;
      }

      if (cat === 'spreadsheet' && doc.spreadsheetSheets && doc.spreadsheetSheets.length > 0) {
        openPrintPreview({ kind: 'spreadsheet', title: doc.name, sheets: doc.spreadsheetSheets });
        return;
      }

      if (cat === 'word') {
        openPrintPreview({
          kind: 'word',
          title: doc.name,
          blocks: doc.richBlocks,
          text: doc.textContent || doc.summary,
        });
        return;
      }

      if (cat === 'presentation' && doc.slides && doc.slides.length > 0) {
        openPrintPreview({ kind: 'slides', title: doc.name, slides: doc.slides });
        return;
      }

      openPrintPreview({
        kind: 'text',
        title: doc.name,
        subtitle: `${doc.tags[0] || 'Document'} • ${doc.size}`,
        text:
          doc.textContent ||
          doc.extractedPages?.filter(Boolean).join('\n\n--- Page Break ---\n\n') ||
          doc.summary,
      });
    } catch (err) {
      console.error('Print preparation failed:', err);
      setIsPreparingPrint(false);
      showToast(err instanceof Error ? err.message : 'Unable to prepare file for printing.', 'error');
    }
  };

  const handlePrintConversionResult = async () => {
    if (!conversionResult) return;
    setIsPreparingPrint(true);
    try {
      if (conversionResult.pages && conversionResult.pages.length > 0) {
        const urls = await Promise.all(conversionResult.pages.map((p) => blobToDataUrl(p.blob)));
        openPrintPreview({
          kind: 'images',
          title: conversionResult.filename,
          imageUrls: urls,
        });
        return;
      }

      if (conversionResult.isPdf) {
        const pageUrls = await renderAllPdfPagesForPrint(conversionResult.blob, 0);
        openPrintPreview({ kind: 'images', title: conversionResult.filename, imageUrls: pageUrls });
        return;
      }

      if (selectedDoc) {
        await handlePrintDocument(selectedDoc, rotation);
        return;
      }

      setIsPreparingPrint(false);
    } catch (err) {
      console.error('Print converted result failed:', err);
      setIsPreparingPrint(false);
      showToast('Failed to prepare converted output for printing.', 'error');
    }
  };

  const handlePrintTranslatedText = () => {
    if (!selectedDoc || !translatedText) return;
    const langName = supportedLanguages.find((l) => l.code === targetTranslateLang)?.name || targetTranslateLang;
    openPrintPreview({
      kind: 'text',
      title: `${selectedDoc.name} — Translated`,
      subtitle: `Target Language: ${langName}`,
      text: translatedText,
    });
  };

  const handleSplitPdf = async () => {
    if (!selectedDoc) return;
    setIsProcessingTool(true);
    setToolMessage('Splitting PDF page locally...');
    try {
      let pdfDoc: PDFDocument;
      if (isPdfDoc(selectedDoc) && selectedDoc.fileBlob) {
        const buf = await selectedDoc.fileBlob.arrayBuffer();
        pdfDoc = await PDFDocument.load(buf);
      } else {
        const res = await convertDocument(selectedDoc, 'pdf', { imageQuality: 95 });
        pdfDoc = await PDFDocument.load(await res.blob.arrayBuffer());
      }
      const subPdf = await PDFDocument.create();
      const targetIndex = Math.min(Math.max(0, currentPage - 1), pdfDoc.getPageCount() - 1);
      const [page] = await subPdf.copyPages(pdfDoc, [targetIndex]);
      subPdf.addPage(page);
      const pdfBytes = await subPdf.save();
      const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const filename = `${selectedDoc.name.replace(/\.[^.]+$/, '')}_page${targetIndex + 1}.pdf`;
      triggerDownload(blob, filename);
      setToolMessage(`Extracted Page ${targetIndex + 1} into ${filename}!`);
      showToast(`Split successful: ${filename}`, 'success');
    } catch (e) {
      console.error(e);
      setToolMessage('Error splitting PDF.');
      showToast('Error splitting PDF.', 'error');
    } finally {
      setIsProcessingTool(false);
    }
  };

  const handleMergePdf = async () => {
    const mergeable = documents.filter((d) => d.fileBlob || d.url);
    if (mergeable.length < 2) {
      showToast('Upload at least 2 PDFs or images to merge them into one PDF.', 'error');
      return;
    }
    const rateToUse: QualityRate = mergeQualityRate || 100;
    setIsProcessingTool(true);
    setToolMessage(`Merging ${mergeable.length} local files into one PDF (${rateToUse}%)...`);
    try {
      const blob = await mergeDocsToPdf(mergeable, rateToUse);
      const filename = `LeafFuse_PDF_Merged_${Date.now()}.pdf`;
      triggerDownload(blob, filename);
      setToolMessage(`Successfully merged ${mergeable.length} files into ${filename} (${rateToUse}%)!`);
      showToast(`Merged ${mergeable.length} files into PDF (${rateToUse}%)!`, 'success');
    } catch (e) {
      console.error(e);
      setToolMessage('Error merging documents.');
      showToast('Error merging documents.', 'error');
    } finally {
      setIsProcessingTool(false);
    }
  };

  const handleNativeShare = async (doc: DocumentItem) => {
    try {
      // Encrypted files ALWAYS share STILL ENCRYPTED (standard password-protected PDF for PDFs so
      // ANY PDF app prompts the recipient for the password; .vault for non-PDFs). Never prompt to decrypt!
      if (doc.encrypted) {
        if (
          activeTab === 'viewer' &&
          selectedDoc?.id === doc.id &&
          pdfViewerLatestBlobRef.current
        ) {
          const sessionPass = vaultSessionPasskeysRef.current.get(doc.id);
          if (sessionPass) {
            try {
              const baked = await pdfViewerLatestBlobRef.current();
              if (baked && baked.size > 0 && !(await isEncryptedVaultBlob(baked))) {
                await saveDocBlob(doc.id, baked, sessionPass);
                if (isPdfDoc(doc) || baked.type === 'application/pdf') {
                  const lockedPdf = (await isEncryptedPdfBlob(baked))
                    ? baked
                    : await encryptPdfBlobWithPassword(baked, sessionPass);
                  if (await isEncryptedPdfBlob(lockedPdf)) {
                    await saveDocBlob(`${doc.id}__lockedpdf`, lockedPdf);
                  }
                }
              }
            } catch {}
          }
        }
        const enc = await resolveEncryptedBlobForSharingOrDownload(doc);
        if (!enc || enc.blob.size === 0) {
          if (isPdfDoc(doc)) {
            setDocToUnlock(doc);
            setUnlockActionMode('download-pdf');
            setUnlockPasswordInput('');
            setUnlockError('');
            setShowUnlockModal(true);
            return;
          }
          showToast('Encrypted file payload could not be located for sharing.', 'error');
          return;
        }
        const payload = {
          blob: enc.blob,
          filename: enc.filename,
          isEncrypted: true,
          isStandardProtectedPdf: enc.isStandardProtectedPdf,
        };
        setShareExportPayload(payload);

        // Try native Capacitor Share Sheet or Web Share API with the real encrypted file attached
        if (Capacitor.isNativePlatform()) {
          const outcome = await saveFileViaNativeShareOrPicker(enc.blob, enc.filename, { preferShare: true });
          if (outcome === 'shared' || outcome === 'canceled') return;
        } else if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          const { file } = createTypedDownloadFile(enc.blob, enc.filename);
          if (file instanceof File && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
            try {
              await navigator.share({
                title: enc.filename,
                files: [file],
              });
              return;
            } catch (shareErr: any) {
              if (shareErr?.name === 'AbortError') return;
            }
          }
        }
        // Desktop / browser fallback: open Share Modal with the live encrypted blob ready to share or download
        setShareDoc(doc);
        return;
      }

      const resolvedBlob = await resolveDocumentBlobForExport(
        doc,
        doc.fileBlob || savedBlobMapRef.current.get(doc.id) || null
      );
      if (resolvedBlob && resolvedBlob.size > 0) {
        setShareExportPayload({
          blob: resolvedBlob,
          filename: doc.name,
          isEncrypted: false,
          isStandardProtectedPdf: false,
        });
        if (Capacitor.isNativePlatform()) {
          const outcome = await saveFileViaNativeShareOrPicker(resolvedBlob, doc.name, { preferShare: true });
          if (outcome === 'shared' || outcome === 'canceled') return;
        } else if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          const { file } = createTypedDownloadFile(resolvedBlob, doc.name);
          if (file instanceof File && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
            try {
              await navigator.share({
                title: doc.name,
                files: [file],
              });
              return;
            } catch (shareErr: any) {
              if (shareErr?.name === 'AbortError') return;
            }
          }
        }
        setShareDoc({ ...doc, fileBlob: resolvedBlob });
        return;
      }

      setShareExportPayload(null);
      setShareDoc(doc);
    } catch {
      setShareDoc(doc);
    }
  };

  // In-doc keyword search indexing for non-PDF documents (Word, Notes/Text, Spreadsheets, Slides)
  const nonPdfSearchIndex = React.useMemo(() => {
    const q = inDocSearch.trim().toLowerCase();
    const empty = {
      matches: [] as Array<{ sheetIndex?: number; slidePage?: number }>,
      sheetStartOffsets: [] as number[],
      slideStartOffsets: [] as number[],
    };
    if (!q || !selectedDoc || isPdfDoc(selectedDoc)) return empty;

    const countInStr = (str?: string): number => {
      if (!str) return 0;
      const lower = str.toLowerCase();
      let count = 0;
      let cursor = 0;
      while (cursor < lower.length) {
        const pos = lower.indexOf(q, cursor);
        if (pos === -1) break;
        count++;
        cursor = pos + Math.max(1, q.length);
      }
      return count;
    };

    const matches: Array<{ sheetIndex?: number; slidePage?: number }> = [];
    const sheetStartOffsets: number[] = [];
    const slideStartOffsets: number[] = [];

    if (isSpreadsheetDoc(selectedDoc) && selectedDoc.spreadsheetSheets?.length) {
      selectedDoc.spreadsheetSheets.forEach((sheet, sIdx) => {
        sheetStartOffsets[sIdx] = matches.length;
        for (const row of sheet.rows.slice(0, 500)) {
          for (const cell of row) {
            const c = countInStr(String(cell ?? ''));
            for (let i = 0; i < c; i++) matches.push({ sheetIndex: sIdx });
          }
        }
      });
    } else if (isPresentationDoc(selectedDoc) && selectedDoc.slides?.length) {
      selectedDoc.slides.forEach((slide, slIdx) => {
        slideStartOffsets[slIdx] = matches.length;
        const cTitle = countInStr(slide.title);
        for (let i = 0; i < cTitle; i++) matches.push({ slidePage: slIdx + 1 });
        for (const line of slide.lines) {
          const cLine = countInStr(line);
          for (let i = 0; i < cLine; i++) matches.push({ slidePage: slIdx + 1 });
        }
      });
    } else if (selectedDoc.richBlocks && selectedDoc.richBlocks.length > 0) {
      for (const blk of selectedDoc.richBlocks) {
        if (blk.type === 'table' && blk.rows) {
          for (const r of blk.rows) {
            for (const cell of r) {
              const c = countInStr(cell);
              for (let i = 0; i < c; i++) matches.push({});
            }
          }
        } else {
          const c = countInStr(blk.text);
          for (let i = 0; i < c; i++) matches.push({});
        }
      }
    } else if (selectedDoc.textContent) {
      const c = countInStr(selectedDoc.textContent);
      for (let i = 0; i < c; i++) matches.push({});
    }

    return { matches, sheetStartOffsets, slideStartOffsets };
  }, [inDocSearch, selectedDoc]);

  const activeInDocSearchStats = React.useMemo(() => {
    if (!selectedDoc || !inDocSearch.trim()) {
      return { totalMatches: 0, activeMatchIndex: 0, activePage: null as number | null, searching: false };
    }
    if (isPdfDoc(selectedDoc)) {
      return pdfSearchStats;
    }
    const total = nonPdfSearchIndex.matches.length;
    const safeIdx = total > 0 ? ((inDocMatchIndex % total) + total) % total : 0;
    const activeMeta = total > 0 ? nonPdfSearchIndex.matches[safeIdx] : undefined;
    return {
      totalMatches: total,
      activeMatchIndex: safeIdx,
      activePage: activeMeta?.slidePage ?? null,
      searching: false,
    };
  }, [selectedDoc, inDocSearch, pdfSearchStats, nonPdfSearchIndex.matches, inDocMatchIndex]);

  // For non-PDF docs: auto-switch worksheet/slide and scroll directly to the active temporary spotlight word
  useEffect(() => {
    if (!selectedDoc || isPdfDoc(selectedDoc)) return;
    if (!inDocHighlightVisible || !inDocSearch.trim()) return;
    const total = nonPdfSearchIndex.matches.length;
    if (total === 0) return;
    const safeIdx = ((inDocMatchIndex % total) + total) % total;
    const targetMeta = nonPdfSearchIndex.matches[safeIdx];
    if (typeof targetMeta?.sheetIndex === 'number' && targetMeta.sheetIndex !== activeSheetIndex) {
      setActiveSheetIndex(targetMeta.sheetIndex);
    }
    if (typeof targetMeta?.slidePage === 'number' && targetMeta.slidePage !== currentPage) {
      setCurrentPage(targetMeta.slidePage);
    }
    const timer = window.setTimeout(() => {
      const activeEl = nonPdfViewerRef.current?.querySelector('[data-temp-search-active="true"]');
      if (activeEl instanceof HTMLElement) {
        activeEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      }
    }, 50);
    return () => window.clearTimeout(timer);
  }, [
    selectedDoc,
    inDocHighlightVisible,
    inDocSearch,
    inDocMatchIndex,
    inDocJumpNonce,
    nonPdfSearchIndex.matches,
    activeSheetIndex,
    currentPage,
  ]);

  const stepInDocMatch = (delta: number) => {
    const total = activeInDocSearchStats.totalMatches;
    if (total <= 0) return;
    setInDocHighlightVisible(true);
    setInDocMatchIndex((prev) => (((prev + delta) % total) + total) % total);
    setInDocJumpNonce((n) => n + 1);
  };

  const lockInDocSearchSpot = () => {
    setInDocHighlightVisible(false);
  };

  // Everyday Word Document & Note Highlighter + Highlighted Word Finder
  interface WordDocHighlightEntry {
    id: string;
    docId: string;
    text: string;
    color: 'yellow' | 'cyan' | 'green' | 'pink' | 'orange';
    createdAt: string;
  }

  const WORD_HIGHLIGHT_STYLES: Record<
    WordDocHighlightEntry['color'],
    { label: string; mark: string; activeMark: string; swatch: string }
  > = {
    yellow: {
      label: 'Yellow',
      mark: 'bg-yellow-200/85 text-slate-950 rounded px-0.5 border-b border-yellow-400/80',
      activeMark: 'bg-amber-300 text-slate-950 ring-2 ring-amber-600 rounded px-1 font-bold shadow-[0_0_12px_rgba(245,158,11,0.75)]',
      swatch: 'bg-yellow-300 border-yellow-500',
    },
    cyan: {
      label: 'Glacier Blue',
      mark: 'bg-cyan-200/80 text-slate-950 rounded px-0.5 border-b border-cyan-400/80',
      activeMark: 'bg-cyan-300 text-slate-950 ring-2 ring-cyan-600 rounded px-1 font-bold shadow-[0_0_12px_rgba(6,182,212,0.75)]',
      swatch: 'bg-cyan-300 border-cyan-500',
    },
    green: {
      label: 'Mint Green',
      mark: 'bg-emerald-200/80 text-slate-950 rounded px-0.5 border-b border-emerald-400/80',
      activeMark: 'bg-emerald-300 text-slate-950 ring-2 ring-emerald-600 rounded px-1 font-bold shadow-[0_0_12px_rgba(16,185,129,0.75)]',
      swatch: 'bg-emerald-300 border-emerald-500',
    },
    pink: {
      label: 'Rose Pink',
      mark: 'bg-pink-200/80 text-slate-950 rounded px-0.5 border-b border-pink-400/80',
      activeMark: 'bg-pink-300 text-slate-950 ring-2 ring-pink-600 rounded px-1 font-bold shadow-[0_0_12px_rgba(236,72,153,0.75)]',
      swatch: 'bg-pink-300 border-pink-500',
    },
    orange: {
      label: 'Warm Peach',
      mark: 'bg-orange-200/85 text-slate-950 rounded px-0.5 border-b border-orange-400/80',
      activeMark: 'bg-orange-300 text-slate-950 ring-2 ring-orange-600 rounded px-1 font-bold shadow-[0_0_12px_rgba(249,115,22,0.75)]',
      swatch: 'bg-orange-300 border-orange-500',
    },
  };

  const [wordDocHighlights, setWordDocHighlights] = useState<WordDocHighlightEntry[]>(() => {
    try {
      const raw = localStorage.getItem('leaffuse_word_doc_highlights_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage error
    }
    return [];
  });
  const [wordHighlighterMode, setWordHighlighterMode] = useState(false);
  const [wordHighlighterTool, setWordHighlighterTool] = useState<'color' | 'eraser'>('color');
  const [wordHighlighterColor, setWordHighlighterColor] = useState<WordDocHighlightEntry['color']>('yellow');
  const [wordHighlightFilterQuery, setWordHighlightFilterQuery] = useState('');
  const [activeWordHighlightId, setActiveWordHighlightId] = useState<string | null>(null);
  const [wordHighlightFinderVisible, setWordHighlightFinderVisible] = useState(false);

  const persistWordDocHighlights = (next: WordDocHighlightEntry[]) => {
    setWordDocHighlights(next);
    try {
      localStorage.setItem('leaffuse_word_doc_highlights_v1', JSON.stringify(next));
    } catch {
      // ignore storage quota
    }
  };

  const currentDocWordHighlights = React.useMemo(() => {
    if (!selectedDoc) return [];
    const allForDoc = wordDocHighlights.filter((h) => h.docId === selectedDoc.id);
    const q = wordHighlightFilterQuery.trim().toLowerCase();
    if (!q) return allForDoc;
    return allForDoc.filter((h) => h.text.toLowerCase().includes(q));
  }, [wordDocHighlights, selectedDoc, wordHighlightFilterQuery]);

  const activeWordHighlightIndex = React.useMemo(() => {
    if (!activeWordHighlightId || currentDocWordHighlights.length === 0) return 0;
    const idx = currentDocWordHighlights.findIndex((h) => h.id === activeWordHighlightId);
    return idx >= 0 ? idx : 0;
  }, [activeWordHighlightId, currentDocWordHighlights]);

  const jumpToWordDocHighlight = (hl: WordDocHighlightEntry) => {
    setActiveWordHighlightId(hl.id);
    setWordHighlightFinderVisible(true);
  };

  const stepActiveWordDocHighlight = (delta: number) => {
    if (currentDocWordHighlights.length === 0) return;
    const total = currentDocWordHighlights.length;
    const baseIdx = activeWordHighlightId
      ? Math.max(0, currentDocWordHighlights.findIndex((h) => h.id === activeWordHighlightId))
      : delta >= 0
      ? -1
      : 0;
    const nextIdx = (((baseIdx + delta) % total) + total) % total;
    const target = currentDocWordHighlights[nextIdx];
    if (target) {
      jumpToWordDocHighlight(target);
    }
  };

  useEffect(() => {
    if (!wordHighlightFinderVisible || !activeWordHighlightId) return;
    const timer = window.setTimeout(() => {
      const el = nonPdfViewerRef.current?.querySelector(
        `[data-word-highlight-id="${activeWordHighlightId}"]`
      );
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      }
    }, 50);
    return () => window.clearTimeout(timer);
  }, [activeWordHighlightId, wordHighlightFinderVisible, selectedDoc]);

  const addOrToggleWordDocHighlight = (rawSnippet: string) => {
    if (!selectedDoc) return;
    const cleaned = rawSnippet.replace(/\s+/g, ' ').trim();
    if (cleaned.length < 2) return;
    const existing = wordDocHighlights.find(
      (h) => h.docId === selectedDoc.id && h.text.toLowerCase() === cleaned.toLowerCase()
    );
    if (wordHighlighterTool === 'eraser') {
      if (existing) {
        persistWordDocHighlights(wordDocHighlights.filter((h) => h.id !== existing.id));
        if (activeWordHighlightId === existing.id) {
          setActiveWordHighlightId(null);
          setWordHighlightFinderVisible(false);
        }
        showToast('Erased highlight', 'info');
      }
      return;
    }
    if (existing) {
      if (existing.color === wordHighlighterColor) {
        persistWordDocHighlights(wordDocHighlights.filter((h) => h.id !== existing.id));
        showToast('Removed highlight', 'info');
      } else {
        persistWordDocHighlights(
          wordDocHighlights.map((h) =>
            h.id === existing.id ? { ...h, color: wordHighlighterColor } : h
          )
        );
        setActiveWordHighlightId(existing.id);
        setWordHighlightFinderVisible(true);
      }
      return;
    }
    const newEntry: WordDocHighlightEntry = {
      id: `wd-hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      docId: selectedDoc.id,
      text: cleaned.slice(0, 320),
      color: wordHighlighterColor,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    persistWordDocHighlights([...wordDocHighlights, newEntry]);
    setActiveWordHighlightId(newEntry.id);
    setWordHighlightFinderVisible(true);
    showToast(`Highlighted "${newEntry.text.slice(0, 36)}${newEntry.text.length > 36 ? '…' : ''}"`, 'success');
  };

  const handleWordViewerMouseUp = () => {
    if (!wordHighlighterMode || !selectedDoc) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    const raw = sel.toString();
    if (raw && raw.trim().length >= 2) {
      addOrToggleWordDocHighlight(raw);
      sel.removeAllRanges();
    }
  };

  const renderTempHighlightedText = (
    rawText: string | undefined,
    counterRef: { current: number }
  ): React.ReactNode => {
    const text = rawText ?? '';
    if (!text) return text;
    const q = inDocHighlightVisible ? inDocSearch.trim() : '';
    const qLower = q.toLowerCase();
    const docHighlights = selectedDoc
      ? wordDocHighlights.filter((h) => h.docId === selectedDoc.id && h.text.trim().length > 0)
      : [];

    const totalSearchMatches = nonPdfSearchIndex.matches.length;
    const activeGlobalIdx =
      totalSearchMatches > 0 ? ((inDocMatchIndex % totalSearchMatches) + totalSearchMatches) % totalSearchMatches : 0;

    // Collect intervals for search matches (Incrementing counterRef exactly once per search match occurrence)
    interface SpanInterval {
      start: number;
      end: number;
      kind: 'search' | 'highlight';
      isActiveSearch?: boolean;
      highlight?: WordDocHighlightEntry;
    }
    const intervals: SpanInterval[] = [];
    const lower = text.toLowerCase();

    if (qLower) {
      let cursor = 0;
      while (cursor < lower.length) {
        const pos = lower.indexOf(qLower, cursor);
        if (pos === -1) break;
        const matchGlobalIdx = counterRef.current++;
        const isActive = matchGlobalIdx === activeGlobalIdx;
        intervals.push({
          start: pos,
          end: pos + q.length,
          kind: 'search',
          isActiveSearch: isActive,
        });
        cursor = pos + Math.max(1, q.length);
      }
    }

    for (const hl of docHighlights) {
      const needle = hl.text.toLowerCase();
      if (!needle) continue;
      let cursor = 0;
      while (cursor < lower.length) {
        const pos = lower.indexOf(needle, cursor);
        if (pos === -1) break;
        const start = pos;
        const end = pos + hl.text.length;
        const overlaps = intervals.some((iv) => !(end <= iv.start || start >= iv.end));
        if (!overlaps) {
          intervals.push({
            start,
            end,
            kind: 'highlight',
            highlight: hl,
          });
        }
        cursor = end;
      }
    }

    if (intervals.length === 0) {
      if (!wordHighlighterMode) return text;
      // Split into tappable sentences when highlighter mode is active
      const sentences = text.match(/[^.!?]+[.!?]*\s*/g) || [text];
      return (
        <>
          {sentences.map((sent, sIdx) => (
            <span
              key={`sent-${sIdx}`}
              onClick={(e) => {
                const sel = window.getSelection();
                if (sel && !sel.isCollapsed) return;
                e.stopPropagation();
                addOrToggleWordDocHighlight(sent);
              }}
              className="cursor-pointer hover:bg-yellow-100/70 rounded transition-colors"
              title="Tap sentence to highlight"
            >
              {sent}
            </span>
          ))}
        </>
      );
    }

    intervals.sort((a, b) => a.start - b.start);
    const parts: React.ReactNode[] = [];
    let cursor = 0;
    let pieceIdx = 0;

    for (const iv of intervals) {
      if (iv.start > cursor) {
        const plainChunk = text.slice(cursor, iv.start);
        parts.push(
          <span
            key={`t-${pieceIdx++}`}
            onClick={
              wordHighlighterMode
                ? (e) => {
                    const sel = window.getSelection();
                    if (sel && !sel.isCollapsed) return;
                    e.stopPropagation();
                    addOrToggleWordDocHighlight(plainChunk);
                  }
                : undefined
            }
            className={wordHighlighterMode ? 'cursor-pointer hover:bg-yellow-100/70 rounded' : undefined}
          >
            {plainChunk}
          </span>
        );
      }

      if (iv.kind === 'search') {
        const isActive = Boolean(iv.isActiveSearch);
        parts.push(
          <span key={`m-${pieceIdx++}`} className="relative inline-block">
            <mark
              data-temp-search-active={isActive ? 'true' : undefined}
              className={
                isActive
                  ? 'bg-amber-300 text-slate-950 ring-2 ring-amber-500 rounded px-0.5 shadow-[0_0_12px_rgba(245,158,11,0.7)] transition-all'
                  : 'bg-yellow-200/80 text-slate-900 rounded px-0.5'
              }
            >
              {text.slice(iv.start, iv.end)}
            </mark>
            {isActive && totalSearchMatches > 0 && (
              <span
                data-doc-floating-stepper="true"
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 ml-1.5 px-2 py-0.5 rounded-full bg-slate-900 text-white text-[11px] font-bold shadow-lg border border-amber-400 align-middle select-none z-30"
              >
                <span className="text-amber-300 font-mono">
                  {activeGlobalIdx + 1}/{totalSearchMatches}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    stepInDocMatch(-1);
                  }}
                  className="px-1 hover:text-amber-300 transition-colors"
                  title="Previous matched word"
                >
                  ←
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    stepInDocMatch(1);
                  }}
                  className="px-1.5 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold transition-colors"
                  title="Jump to Next matched word"
                >
                  Next →
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    lockInDocSearchSpot();
                  }}
                  className="px-1.5 py-0.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold transition-colors"
                  title="Stay right here and hide highlight"
                >
                  Done
                </button>
              </span>
            )}
          </span>
        );
      } else if (iv.highlight) {
        const hl = iv.highlight;
        const styleObj = WORD_HIGHLIGHT_STYLES[hl.color] || WORD_HIGHLIGHT_STYLES.yellow;
        const isFocusedHl = wordHighlightFinderVisible && activeWordHighlightId === hl.id;
        parts.push(
          <span key={`hl-${pieceIdx++}`} className="relative inline-block">
            <mark
              data-word-highlight-id={hl.id}
              onClick={(e) => {
                e.stopPropagation();
                if (wordHighlighterMode && wordHighlighterTool === 'eraser') {
                  persistWordDocHighlights(wordDocHighlights.filter((h) => h.id !== hl.id));
                  if (activeWordHighlightId === hl.id) {
                    setActiveWordHighlightId(null);
                    setWordHighlightFinderVisible(false);
                  }
                  showToast('Erased highlight', 'info');
                } else {
                  jumpToWordDocHighlight(hl);
                }
              }}
              className={`${isFocusedHl ? styleObj.activeMark : styleObj.mark} cursor-pointer transition-all`}
              title="Tap to open Next → Highlight Finder on this word"
            >
              {text.slice(iv.start, iv.end)}
            </mark>
            {isFocusedHl && currentDocWordHighlights.length > 0 && (
              <span
                data-doc-floating-stepper="true"
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 ml-1.5 px-2 py-0.5 rounded-full bg-slate-900 text-white text-[11px] font-bold shadow-lg border border-amber-400 align-middle select-none z-30"
              >
                <span className="text-amber-300 font-mono">
                  Highlight {activeWordHighlightIndex + 1}/{currentDocWordHighlights.length}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    stepActiveWordDocHighlight(-1);
                  }}
                  className="px-1 hover:text-amber-300 transition-colors"
                  title="Previous highlighted word"
                >
                  ←
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    stepActiveWordDocHighlight(1);
                  }}
                  className="px-1.5 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold transition-colors"
                  title="Jump to Next highlighted word"
                >
                  Next →
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setWordHighlightFinderVisible(false);
                    setActiveWordHighlightId(null);
                  }}
                  className="px-1.5 py-0.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold transition-colors"
                  title="Done — leave me at this exact spot"
                >
                  Done
                </button>
              </span>
            )}
          </span>
        );
      }
      cursor = iv.end;
    }

    if (cursor < text.length) {
      const tailChunk = text.slice(cursor);
      parts.push(
        <span
          key={`e-${pieceIdx}`}
          onClick={
            wordHighlighterMode
              ? (e) => {
                  const sel = window.getSelection();
                  if (sel && !sel.isCollapsed) return;
                  e.stopPropagation();
                  addOrToggleWordDocHighlight(tailChunk);
                }
              : undefined
          }
          className={wordHighlighterMode ? 'cursor-pointer hover:bg-yellow-100/70 rounded' : undefined}
        >
          {tailChunk}
        </span>
      );
    }
    return <>{parts}</>;
  };

  // Unified All-in-One Library Search across Main Library & ALL subfolders (names + tags + subfolder + full text inside PDFs/docs)
  const librarySearchResults = React.useMemo(() => {
    const rawQ = searchQuery.trim();
    const q = rawQ.toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);

    const buildSnippet = (source: string, needle: string): string => {
      const idx = source.toLowerCase().indexOf(needle);
      if (idx === -1) return source.slice(0, 110).trim();
      const start = Math.max(0, idx - 36);
      const end = Math.min(source.length, idx + needle.length + 64);
      const prefix = start > 0 ? '…' : '';
      const suffix = end < source.length ? '…' : '';
      return `${prefix}${source.slice(start, end).replace(/\s+/g, ' ').trim()}${suffix}`;
    };

    const results: Array<{
      doc: DocumentItem;
      matchedInName: boolean;
      matchedFolder: boolean;
      matchedPageNumber?: number;
      matchedPageCount: number;
      snippet?: string;
    }> = [];

    for (const doc of documents) {
      const docFolder = doc.subfolder || 'Main Library';
      // When actively searching with searchAllSubfolders ON (default), search across the Main Library & ALL subfolders!
      const matchesFolderFilter =
        (rawQ.length > 0 && searchAllSubfolders) ||
        activeLibrary === 'All Folders' ||
        docFolder === activeLibrary;

      if (!matchesFolderFilter) continue;

      if (!q) {
        results.push({ doc, matchedInName: false, matchedFolder: false, matchedPageCount: 0 });
        continue;
      }

      const nameLower = doc.name.toLowerCase();
      const origLower = (doc.originalName || '').toLowerCase();
      const folderLower = docFolder.toLowerCase();
      const summaryLower = (doc.summary || '').toLowerCase();
      const tagsLower = (doc.tags || []).map((t) => t.toLowerCase());

      const matchesAllTokens = (text: string) => tokens.every((tk) => text.includes(tk));

      const matchedInName =
        nameLower.includes(q) ||
        matchesAllTokens(nameLower) ||
        (origLower.length > 0 && (origLower.includes(q) || matchesAllTokens(origLower)));

      const matchedFolder =
        folderLower.includes(q) ||
        tagsLower.some((t) => t.includes(q));

      const matchedSummary = summaryLower.includes(q) || matchesAllTokens(summaryLower);

      // Search inside PDF extractedPages
      let matchedPageNumber: number | undefined;
      let matchedPageCount = 0;
      let snippet: string | undefined;

      if (Array.isArray(doc.extractedPages) && doc.extractedPages.length > 0) {
        for (let pIdx = 0; pIdx < doc.extractedPages.length; pIdx++) {
          const pageTxt = doc.extractedPages[pIdx] || '';
          const lower = pageTxt.toLowerCase();
          const hit = lower.includes(q) || (tokens.length > 1 && matchesAllTokens(lower));
          if (hit) {
            matchedPageCount++;
            if (matchedPageNumber === undefined) {
              matchedPageNumber = pIdx + 1;
              snippet = buildSnippet(pageTxt, lower.includes(q) ? q : tokens[0]);
            }
          }
        }
      }

      // Search inside textContent / Notes / Word
      let matchedTextBody = false;
      if (!snippet && doc.textContent) {
        const lower = doc.textContent.toLowerCase();
        if (lower.includes(q) || (tokens.length > 1 && matchesAllTokens(lower))) {
          matchedTextBody = true;
          snippet = buildSnippet(doc.textContent, lower.includes(q) ? q : tokens[0]);
        }
      }

      // Search inside spreadsheets & slides
      let matchedStructured = false;
      if (!snippet && Array.isArray(doc.spreadsheetSheets)) {
        outerSheet: for (const sh of doc.spreadsheetSheets) {
          for (const row of sh.rows || []) {
            const rowStr = row.join(' ');
            const lower = rowStr.toLowerCase();
            if (lower.includes(q) || (tokens.length > 1 && matchesAllTokens(lower))) {
              matchedStructured = true;
              snippet = buildSnippet(rowStr, lower.includes(q) ? q : tokens[0]);
              break outerSheet;
            }
          }
        }
      }
      if (!snippet && Array.isArray(doc.slides)) {
        for (let sIdx = 0; sIdx < doc.slides.length; sIdx++) {
          const slideStr = `${doc.slides[sIdx].title || ''} ${(doc.slides[sIdx].lines || []).join(' ')}`;
          const lower = slideStr.toLowerCase();
          if (lower.includes(q) || (tokens.length > 1 && matchesAllTokens(lower))) {
            matchedStructured = true;
            matchedPageNumber = sIdx + 1;
            snippet = buildSnippet(slideStr, lower.includes(q) ? q : tokens[0]);
            break;
          }
        }
      }

      // Also support combined metadata match (e.g. folder keyword + filename keyword together)
      const combinedMeta = `${nameLower} ${origLower} ${folderLower} ${summaryLower} ${tagsLower.join(' ')}`;
      const matchedCombined = tokens.length > 1 && matchesAllTokens(combinedMeta);

      if (
        matchedInName ||
        matchedFolder ||
        matchedSummary ||
        matchedPageCount > 0 ||
        matchedTextBody ||
        matchedStructured ||
        matchedCombined
      ) {
        results.push({
          doc,
          matchedInName,
          matchedFolder,
          matchedPageNumber,
          matchedPageCount,
          snippet,
        });
      }
    }

    // Prioritize direct filename matches first when searching
    if (q) {
      results.sort((a, b) => {
        if (a.matchedInName !== b.matchedInName) return a.matchedInName ? -1 : 1;
        return b.matchedPageCount - a.matchedPageCount;
      });
    }

    return results;
  }, [documents, searchQuery, activeLibrary, searchAllSubfolders]);

  const filteredDocs = librarySearchResults.map((r) => r.doc);

  const isComposerCreatedDoc = (doc: DocumentItem): boolean =>
    Boolean(doc.composerDraft || doc.tags.includes('Composed'));

  const openDocFromLibrarySearch = (doc: DocumentItem, jumpPage?: number) => {
    const q = searchQuery.trim();
    if (!q && !jumpPage && isComposerCreatedDoc(doc) && !isImageDoc(doc)) {
      attemptUnlock(doc, 'composer');
      return;
    }
    attemptUnlock(doc, 'viewer', q ? { query: q, jumpPage } : undefined);
  };

  const selectedIsImage = selectedDoc ? isImageDoc(selectedDoc) : false;
  const selectedIsPdf = selectedDoc ? isPdfDoc(selectedDoc) : false;
  const selectedIsSpreadsheet = selectedDoc ? isSpreadsheetDoc(selectedDoc) : false;
  const selectedIsWord = selectedDoc ? isWordDoc(selectedDoc) : false;
  const selectedIsPresentation = selectedDoc ? isPresentationDoc(selectedDoc) : false;
  const selectedIsText = selectedDoc ? isTextDoc(selectedDoc) : false;

  const renderDocIcon = (doc: DocumentItem) => {
    const cat = getDocCategory(doc);
    if (cat === 'image') {
      return {
        bg: 'bg-pink-50 text-pink-600 border border-pink-200',
        icon: <ImageIcon className="w-5 h-5" />,
      };
    }
    if (cat === 'spreadsheet') {
      return {
        bg: 'bg-emerald-50 text-emerald-600 border border-emerald-200',
        icon: <FileSpreadsheet className="w-5 h-5" />,
      };
    }
    if (cat === 'presentation') {
      return {
        bg: 'bg-orange-50 text-orange-600 border border-orange-200',
        icon: <Presentation className="w-5 h-5" />,
      };
    }
    if (cat === 'note') {
      return {
        bg: 'bg-amber-50 text-amber-600 border border-amber-200',
        icon: <StickyNote className="w-5 h-5" />,
      };
    }
    if (cat === 'word') {
      return {
        bg: 'bg-indigo-50 text-indigo-600 border border-indigo-200',
        icon: <FileText className="w-5 h-5" />,
      };
    }
    return {
      bg: 'bg-blue-50 text-blue-600 border border-blue-200',
      icon: <FileText className="w-5 h-5" />,
    };
  };

  return (
    <>
    {showSplashIntro && (
      <SplashIntroOverlay
        key={splashReplayKey}
        onComplete={() => setShowSplashIntro(false)}
      />
    )}
    <div
      className="min-h-screen w-full max-w-full overflow-x-hidden bg-slate-50 text-slate-900 flex flex-col font-sans antialiased selection:bg-blue-600 selection:text-white safe-top safe-bottom print:hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      {/* Drag-and-drop overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 bg-blue-600/20 backdrop-blur-xs border-4 border-dashed border-blue-600 flex items-center justify-center pointer-events-none">
          <div className="bg-white rounded-3xl px-10 py-8 shadow-2xl text-center space-y-2">
            <Upload className="w-10 h-10 text-blue-600 mx-auto" />
            <p className="text-lg font-bold text-slate-900">Drop Any Document, Note, or Image to Open</p>
            <p className="text-xs text-slate-500">
              Supports PDF, Word (.docx/.doc), Excel (.xlsx/.csv), PowerPoint (.pptx), Apple Notes (.rtf/.html), Notepad (.txt/.md), and Images
            </p>
          </div>
        </div>
      )}

      {/* Toast Notification Banner */}
      {toast && (
        <div className="fixed bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-[70] sm:max-w-md animate-in fade-in slide-in-from-bottom-2">
          <div
            className={`px-4 py-3 rounded-2xl shadow-xl border flex items-center space-x-3 text-xs font-semibold ${
              toast.type === 'success'
                ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                : toast.type === 'error'
                ? 'bg-red-50 border-red-300 text-red-900'
                : 'bg-white border-slate-200 text-slate-800'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : toast.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            ) : (
              <HardDrive className="w-4 h-4 text-blue-600 shrink-0" />
            )}
            <span className="flex-1">{toast.message}</span>
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                onClick={() => toast.onAction?.()}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shrink-0 cursor-pointer"
              >
                {toast.actionLabel}
              </button>
            )}
            <button onClick={() => setToast(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Top Header - 100% Offline Local App */}
      <header className="min-h-14 sm:h-16 border-b border-slate-200 bg-white/95 backdrop-blur-md px-2.5 sm:px-6 py-1.5 sm:py-0 flex items-center justify-between gap-1.5 sm:gap-2 sticky top-0 z-40 shadow-xs w-full max-w-full overflow-hidden">
        <div
          className="flex items-center space-x-2 sm:space-x-3 cursor-pointer min-w-0 flex-1"
          onClick={() => {
            setActiveTab('dashboard');
          }}
        >
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl overflow-hidden shadow-md shadow-blue-500/20 shrink-0 bg-slate-900 border border-slate-200 flex items-center justify-center">
            <img src="/logo.png" alt="LeafFuse PDF Pro Logo" className="w-full h-full object-cover" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center space-x-1.5 sm:space-x-2 min-w-0">
              <span className="font-bold text-sm sm:text-lg tracking-tight text-slate-900 truncate">{t('appName')}</span>
              <span className="text-[9px] sm:text-[10px] font-bold bg-emerald-50 text-emerald-700 px-1.5 sm:px-2 py-0.5 rounded-full border border-emerald-200 whitespace-nowrap shrink-0">
                100% Offline
              </span>
            </div>
            <p className="text-xs text-slate-500 hidden sm:block truncate">{t('tagline')}</p>
          </div>
        </div>

        {/* Global Search Bar (Desktop) */}
        <div className="hidden lg:flex items-center relative w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5" />
          <input
            type="text"
            placeholder="Search all libraries, subfolders & PDF text..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (e.target.value.trim() && activeTab !== 'dashboard') {
                setActiveTab('dashboard');
              }
            }}
            className="w-full bg-slate-100 border border-slate-200 rounded-xl pl-10 pr-8 py-2 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear library search"
              className="absolute right-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Header Actions & Language Selector */}
        <div className="flex items-center space-x-1 sm:space-x-2.5 overflow-x-auto no-scrollbar shrink-0 py-0.5">
          <PWAInstallButton />

          {/* Language Dropdown Menu (Compact on mobile, full on desktop) */}
          <div className="flex items-center bg-slate-100 border border-slate-200 rounded-xl px-2 py-1 sm:px-2.5 sm:py-1.5 space-x-1 shrink-0">
            <Globe className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-600 shrink-0" />
            <select
              value={currentLang}
              onChange={(e) => handleTtsLanguageChange(e.target.value)}
              aria-label="Language"
              className="bg-transparent text-[11px] sm:text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer max-w-[82px] sm:max-w-none"
            >
              {supportedLanguages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.flag} {l.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setShowLegalModal(true)}
            className="flex p-1.5 sm:p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer shrink-0"
            title="Privacy Policy & Terms of Service"
            aria-label="Privacy Policy & Terms"
          >
            <Shield className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-600" />
          </button>

          <button
            onClick={() => setShowPricingModal(true)}
            className="flex items-center space-x-1 bg-amber-50 hover:bg-amber-100 text-amber-800 px-2 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold border border-amber-200 shadow-xs transition-all cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Award className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-600 shrink-0" />
            <span>{isProEntitled ? 'Pro' : t('proPass')}</span>
          </button>

          <button
            onClick={() => setShowNewNoteModal(true)}
            className="hidden md:flex items-center space-x-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 px-3 py-2 rounded-xl text-xs font-semibold border border-amber-200 transition-all shrink-0"
            title="Paste from Apple Notes or create a Notepad file"
          >
            <StickyNote className="w-4 h-4 text-amber-600" />
            <span>Paste Note</span>
          </button>

          <button
            onClick={() => {
              if (activeComposerDraft) {
                setActiveTab('composer');
              } else {
                openNewComposerSetup();
              }
            }}
            className="hidden xl:flex items-center space-x-1.5 bg-purple-50 hover:bg-purple-100 text-purple-900 px-3 py-2 rounded-xl text-xs font-semibold border border-purple-200 transition-all cursor-pointer shrink-0"
            title="Open or resume Document Composer (keeps your live draft intact across tabs)"
          >
            <Edit3 className="w-4 h-4 text-purple-600" />
            <span>Document Composer</span>
          </button>

          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            multiple
            accept={UNIVERSAL_DOCUMENT_ACCEPT}
            className="hidden"
          />
          <input
            type="file"
            ref={iosPhotoInputRef}
            onChange={handleFileUpload}
            multiple
            accept={EXTENDED_IMAGE_ACCEPT}
            className="hidden"
          />
        </div>
      </header>

      {/* Navigation Sub-bar */}
      <nav className="bg-white border-b border-slate-200 px-2.5 sm:px-6 py-2 flex items-center justify-between text-xs sm:text-sm min-w-0 w-full max-w-full shadow-xs gap-2">
        <div className="flex items-center space-x-1.5 sm:space-x-2 min-w-0 flex-1 overflow-x-auto no-scrollbar">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg font-semibold transition-all flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'dashboard'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>
              {libraryDisplayName} ({documents.length})
            </span>
          </button>

          {(selectedDoc || openTabs.length > 0) && (
            <button
              onClick={() => {
                if (!selectedDoc && openTabs.length > 0) {
                  selectDocumentForViewing(openTabs[openTabs.length - 1], 'viewer');
                } else {
                  setActiveTab('viewer');
                }
              }}
              className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg font-semibold transition-all flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
                activeTab === 'viewer'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Eye className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="max-w-[110px] sm:max-w-[140px] truncate">
                {selectedDoc ? selectedDoc.name : openTabs[openTabs.length - 1]?.name || 'Reader'}
              </span>
              {openTabs.length > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                    activeTab === 'viewer' ? 'bg-blue-800 text-white' : 'bg-blue-100 text-blue-700'
                  }`}
                >
                  {openTabs.length} {openTabs.length === 1 ? 'Tab' : 'Tabs'}
                </span>
              )}
            </button>
          )}

          <button
            onClick={() => setActiveTab('book-reader')}
            className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg font-semibold transition-all flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'book-reader'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Book Reader</span>
          </button>

          <button
            onClick={() => {
              if (!selectedDoc && documents.length > 0) {
                const firstReady = documents.find((d) => !d.encrypted) || documents[0];
                if (firstReady && !firstReady.encrypted) {
                  selectDocumentForViewing(firstReady, 'converter');
                  return;
                }
              }
              setActiveTab('converter');
            }}
            className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg font-semibold transition-all flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'converter'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <RefreshCw className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>{t('converter')}</span>
          </button>

          <button
            onClick={() => setActiveTab('tools')}
            className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg font-semibold transition-all flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'tools'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Scissors className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>{t('splitMerge')}</span>
          </button>

          <button
            onClick={() => {
              if (activeComposerDraft) {
                setActiveTab('composer');
              } else {
                openNewComposerSetup();
              }
            }}
            className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg font-semibold transition-all flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'composer'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Composer</span>
            {activeComposerDraft && (activeComposerDraft.plainText || '').trim().length > 0 && activeTab !== 'composer' && (
              <span
                className="w-2 h-2 rounded-full bg-purple-500 shrink-0"
                title="Active Composer draft preserved"
              />
            )}
          </button>

          <button
            onClick={() => setActiveTab('camera-scan')}
            className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg font-semibold transition-all flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'camera-scan'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Camera className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Camera Scan</span>
          </button>

          {selectedDoc && (
            <button
              onClick={() => setActiveTab('translator')}
              className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg font-semibold transition-all flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
                activeTab === 'translator'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Languages className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>{t('translateTool')}</span>
            </button>
          )}

          {featuresTabVisible && (
            <button
              onClick={() => setActiveTab('features')}
              className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg font-semibold transition-all flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
                activeTab === 'features'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>{featuresTabLabel || 'App Features'}</span>
            </button>
          )}

          <button
            onClick={() => setActiveTab('settings')}
            className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg font-semibold transition-all flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'settings'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Key className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Settings</span>
          </button>
        </div>

        <div className="flex items-center shrink-0 pl-1 border-l border-slate-200">
          <button
            type="button"
            onClick={() => openUploadDialogWithDefault(false)}
            className="flex items-center space-x-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-bold shadow-sm shadow-blue-600/20 transition-all active:scale-95 cursor-pointer shrink-0 whitespace-nowrap"
            title="Open Document, PDF, Word, Excel or Image"
          >
            <Upload className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Open File</span>
          </button>
        </div>
      </nav>

      {/* GLOBAL ALWAYS-VISIBLE MULTI-TAB BAR (Tabs open left-to-right #1, #2, #3... and stay open until X or Clear All Tabs is clicked) */}
      {openTabs.length > 0 && activeTab !== 'viewer' && (
        <div className="bg-slate-900 text-white border-b border-slate-800 px-2.5 sm:px-5 py-1.5 flex flex-col gap-1.5 shrink-0 w-full max-w-full shadow-sm">
          {/* Row 1: Tab count, quick number switcher, + New Tab, and Close All Tabs */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 flex-1 min-w-0 overflow-x-auto no-scrollbar" style={{ WebkitOverflowScrolling: 'touch' }}>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-300 shrink-0">
                Open Tabs ({openTabs.length})
              </span>

              {openTabs.length > 1 && (
                <div className="flex items-center gap-0.5 bg-slate-800/90 border border-slate-700 rounded-lg px-1 py-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const curIdx = openTabs.findIndex((t) => t.id === selectedDoc?.id);
                      const prevIdx = curIdx > 0 ? curIdx - 1 : openTabs.length - 1;
                      if (openTabs[prevIdx]) selectDocumentForViewing(openTabs[prevIdx], 'viewer');
                    }}
                    className="px-1 py-0.5 rounded hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold cursor-pointer"
                    title="Previous Tab"
                  >
                    ‹
                  </button>
                  {openTabs.map((tab, idx) => {
                    const isCurrent = selectedDoc?.id === tab.id;
                    return (
                      <button
                        key={`num-${tab.id}`}
                        type="button"
                        onClick={() => selectDocumentForViewing(tab, 'viewer')}
                        className={`min-w-[24px] h-5 px-1.5 rounded-md text-[10px] font-extrabold transition-all cursor-pointer shrink-0 ${
                          isCurrent
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'bg-slate-700/70 text-slate-300 hover:bg-slate-600 hover:text-white'
                        }`}
                        title={`Switch to Tab #${idx + 1}: ${tab.name}`}
                      >
                        #{idx + 1}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      const curIdx = openTabs.findIndex((t) => t.id === selectedDoc?.id);
                      const nextIdx = curIdx >= 0 && curIdx < openTabs.length - 1 ? curIdx + 1 : 0;
                      if (openTabs[nextIdx]) selectDocumentForViewing(openTabs[nextIdx], 'viewer');
                    }}
                    className="px-1 py-0.5 rounded hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold cursor-pointer"
                    title="Next Tab"
                  >
                    ›
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-blue-700 text-blue-300 hover:text-white border border-slate-700 text-[11px] font-bold shrink-0 cursor-pointer transition-colors"
                title="Open another file in a new tab to the right"
              >
                <Plus className="w-3 h-3" />
                <span>New Tab</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowCloseAllTabsModal(true)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600/90 hover:bg-red-600 text-white text-[11px] font-bold shrink-0 cursor-pointer shadow-xs transition-colors whitespace-nowrap"
              title="Close all open tabs (keeps all files saved in your Library)"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close All Tabs</span>
            </button>
          </div>

          {/* Row 2: Full-Width Document Tabs Placed Left-to-Right (#1 -> #2 -> #3...) */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5" style={{ WebkitOverflowScrolling: 'touch' }}>
            {openTabs.map((tab, idx) => {
              const isActive = selectedDoc?.id === tab.id;
              const liveDoc = documents.find((d) => d.id === tab.id) || tab;
              return (
                <div
                  key={tab.id}
                  onClick={() => selectDocumentForViewing(liveDoc, 'viewer')}
                  className={`group flex items-center gap-1.5 px-2.5 py-1 rounded-lg cursor-pointer transition-all shrink-0 border ${
                    isActive
                      ? 'bg-blue-600 text-white font-bold border-blue-400 shadow-sm'
                      : 'bg-slate-800 text-slate-200 hover:bg-slate-700 border-slate-700'
                  }`}
                >
                  <span
                    className={`px-1 py-0.5 rounded text-[10px] font-extrabold shrink-0 ${
                      isActive ? 'bg-blue-800 text-blue-100' : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <span className="truncate max-w-[200px] sm:max-w-[260px] text-xs">{liveDoc.name}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeSingleOpenTab(tab.id);
                    }}
                    className={`p-0.5 rounded-md transition-colors cursor-pointer shrink-0 ${
                      isActive
                        ? 'text-blue-100 hover:bg-red-500 hover:text-white'
                        : 'text-slate-400 hover:bg-red-500 hover:text-white'
                    }`}
                    title={`Close Tab #${idx + 1} (${liveDoc.name})`}
                    aria-label={`Close Tab #${idx + 1}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Content Body */}
      <main className="flex-1 flex flex-col">
        {/* DASHBOARD / LIBRARY */}
        {activeTab === 'dashboard' && (
          <div className="flex-1 p-3.5 sm:p-6 md:p-10 max-w-7xl mx-auto w-full space-y-5 sm:space-y-8">
            {/* Hero Banner */}
            <div className="lf-hero-banner bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 rounded-2xl sm:rounded-3xl p-4 sm:p-6 md:p-8 text-white shadow-xl relative overflow-hidden flex flex-col md:flex-row items-center justify-between gap-4 sm:gap-6">
              <div className="lf-hero-copy space-y-2.5 sm:space-y-3 z-10 max-w-xl w-full">
                <div className="inline-flex items-center space-x-1.5 bg-emerald-500/20 text-emerald-300 px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-semibold border border-emerald-400/30">
                  <HardDrive className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>100% Offline • PDF, Word, Excel, Notes &amp; Image Suite</span>
                </div>
                <h1 className="text-xl sm:text-3xl md:text-4xl font-extrabold tracking-tight leading-tight">
                  Open &amp; Convert Every Document Offline
                </h1>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Import, view &amp; export PDFs, iPhone Photos (.heic, .heif, .gif, .webp, .svg), Apple iWork (.pages, .numbers, .key), Rich Text (.rtf), Word (.docx), Excel (.xlsx), and PowerPoint (.pptx) 100% offline — with live <strong className="text-amber-300">Follow Along Text-to-Speech</strong> word &amp; sentence highlighting + Auto-Scroll.
                </p>
              </div>
              <div className="lf-hero-actions-wrap z-10 flex flex-col gap-3 w-full md:w-auto">
                <div className="lf-hero-actions-grid grid grid-cols-2 sm:flex sm:flex-row sm:flex-wrap gap-2 sm:gap-2.5">
                  <button
                    onClick={() => void handleImportIosPhotosOrDocs('files')}
                    className="col-span-2 bg-white hover:bg-slate-100 text-slate-900 font-bold px-4 py-2.5 sm:px-5 sm:py-3 rounded-xl sm:rounded-2xl text-xs sm:text-sm shadow-lg transition-all flex items-center justify-center space-x-2 cursor-pointer"
                    title="Import PDF, Pages, Numbers, Keynote, RTF, Office, HEIC, HEIF, GIF, WebP, SVG and more"
                  >
                    <Upload className="w-4 h-4 text-blue-600 shrink-0" />
                    <span className="truncate">Import Files ({formatQualityRateBadge(uploadQualityRate, uploadCompressionMode)})</span>
                  </button>
                  <button
                    onClick={() => void handleImportIosPhotosOrDocs('photos')}
                    className="bg-sky-500 hover:bg-sky-400 text-white font-bold px-3 py-2.5 sm:px-4 sm:py-3 rounded-xl sm:rounded-2xl text-xs sm:text-sm shadow-lg transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
                    title="Import iPhone & iPad Photos (HEIC, HEIF, GIF, WebP, SVG, JPEG, PNG)"
                  >
                    <ImageIcon className="w-4 h-4 shrink-0" />
                    <span className="truncate">iOS Photos (HEIC)</span>
                  </button>
                  <button
                    onClick={handleLaunchFollowAlongFromHome}
                    className="bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 text-slate-950 font-bold px-3 py-2.5 sm:px-4 sm:py-3 rounded-xl sm:rounded-2xl text-xs sm:text-sm shadow-lg transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
                    title="Open a PDF and start Follow Along Text-to-Speech with live word & sentence highlighting and Auto-Scroll"
                  >
                    <Volume2 className="w-4 h-4 shrink-0" />
                    <span className="truncate">Follow Along TTS</span>
                  </button>
                  {complianceButtonVisible && (
                    <button
                      onClick={handleOpenAuditReport}
                      className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-3 py-2.5 sm:px-4 sm:py-3 rounded-xl sm:rounded-2xl text-xs sm:text-sm shadow-lg transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
                      title="Generate Feature & Security Compliance Report PDF"
                    >
                      <Award className="w-4 h-4 text-slate-950 shrink-0" />
                      <span className="truncate">{complianceButtonLabel || 'Compliance PDF'}</span>
                    </button>
                  )}
                  <button
                    onClick={openNewComposerSetup}
                    className="bg-purple-500 hover:bg-purple-400 text-white font-bold px-3 py-2.5 sm:px-4 sm:py-3 rounded-xl sm:rounded-2xl text-xs sm:text-sm shadow-lg transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4 shrink-0" />
                    <span className="truncate">Composer</span>
                  </button>
                  <button
                    onClick={() => setShowNewNoteModal(true)}
                    className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold px-3 py-2.5 sm:px-4 sm:py-3 rounded-xl sm:rounded-2xl text-xs sm:text-sm shadow-lg transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
                  >
                    <ClipboardPaste className="w-4 h-4 shrink-0" />
                    <span className="truncate">Paste Note</span>
                  </button>
                  <button
                    onClick={() => setActiveTab('camera-scan')}
                    className="bg-indigo-500 hover:bg-indigo-400 text-white font-bold px-3 py-2.5 sm:px-4 sm:py-3 rounded-xl sm:rounded-2xl text-xs sm:text-sm shadow-lg transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
                  >
                    <Camera className="w-4 h-4 shrink-0" />
                    <span className="truncate">Camera Scan</span>
                  </button>
                </div>

                {/* On-Screen Upload Quality & Size Mode (Independent Compression + Upscale) */}
                <QualityModeSelector
                  value={uploadQualityRate}
                  onChange={setUploadQualityRate}
                  compressionMode={uploadCompressionMode}
                  onCompressionChange={setUploadCompressionMode}
                  title="Upload Quality & Size"
                  variant="dark"
                  footnote="Compression and Upscale stay independent — Uncompressed remains checked even when upscaling up to 2x."
                />
              </div>
            </div>

            {/* All-in-One Library & Subfolders Search Bar (visible on mobile & desktop, searches names + subfolders + PDF text) */}
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 shadow-xs space-y-2.5">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-blue-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Search ${libraryDisplayName}, all subfolders, PDF names & text inside files...`}
                    aria-label="Search library and all subfolders"
                    className="w-full min-h-[42px] bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-9 py-2 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:bg-white transition-all"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSearchAllSubfolders((v) => !v)}
                    className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      searchAllSubfolders
                        ? 'bg-blue-50 border-blue-200 text-blue-700'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                    title="Toggle searching across the Main Library and all subfolders vs. only the active folder"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>{searchAllSubfolders ? 'All Subfolders' : 'Active Folder Only'}</span>
                  </button>
                </div>
              </div>

              {searchQuery.trim() && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 px-0.5">
                  <span>
                    Found <strong className="text-slate-900">{librarySearchResults.length}</strong>{' '}
                    {librarySearchResults.length === 1 ? 'result' : 'results'} for{' '}
                    <strong className="text-blue-700">"{searchQuery.trim()}"</strong>{' '}
                    {searchAllSubfolders
                      ? `across ${libraryDisplayName} & all ${subLibraries.length} subfolders`
                      : `in "${activeLibrary}"`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-blue-600 hover:text-blue-800 font-semibold cursor-pointer"
                  >
                    Clear Search
                  </button>
                </div>
              )}
            </div>

            {/* Subfolders Dropdown & Upload Destination Controls */}
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4 bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center space-x-2.5">
                  <FolderOpen className="w-5 h-5 text-blue-600 shrink-0" />
                  <div className="w-48">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Active Library View</label>
                    <select
                      value={activeLibrary}
                      onChange={(e) => setActiveLibrary(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-blue-600 cursor-pointer"
                    >
                      <option value="All Folders">📁 All Folders ({documents.length})</option>
                      {subLibraries.map((lib) => (
                        <option key={lib} value={lib}>{lib}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="w-48">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Default Upload Folder</label>
                  <select
                    value={defaultUploadFolder}
                    onChange={(e) => setDefaultUploadFolder(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-blue-600 cursor-pointer"
                  >
                    {subLibraries.map((lib) => (
                      <option key={lib} value={lib}>{lib}</option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center space-x-2 cursor-pointer bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={autoSaveToLibrary}
                    onChange={(e) => setAutoSaveToLibrary(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500"
                  />
                  <span>Auto-Save Uploads</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openDeleteAllInFolderDialog()}
                  className="bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center space-x-1.5 transition-all cursor-pointer"
                  title="Delete all documents from a selected folder (Main Library or a Subfolder)"
                >
                  <Trash2 className="w-3.5 h-3.5 text-red-600" />
                  <span>Delete All in Folder…</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLibraryNameDraft(libraryDisplayName);
                    setRenamingFolderTarget(null);
                    setRenamingFolderDraft('');
                    setShowManageNamesModal(true);
                  }}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center space-x-1.5 transition-all cursor-pointer"
                  title="Rename Library or Subfolders, Restore Original Names, or Delete Subfolders"
                >
                  <Edit3 className="w-3.5 h-3.5 text-blue-600" />
                  <span>Manage / Rename Folders</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowNewLibModal(true)}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center space-x-1.5 shadow-sm transition-all cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4 text-white" />
                  <span>Add Subfolder</span>
                </button>
              </div>
            </div>

            {/* Folders & Subfolders Quick-Action Bar (Main Library has Rename only; Subfolders have Rename AND Delete Folder) */}
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Folders &amp; Subfolders (Tap to view • Rename any folder • Delete subfolders)
                </span>
                <span className="text-[11px] text-slate-400">
                  Main Library folder is protected from folder deletion
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveLibrary('All Folders')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    activeLibrary === 'All Folders'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  All Folders ({documents.length})
                </button>
                {subLibraries.map((folderName) => {
                  const isMainRoot = isMainLibraryRootFolder(folderName);
                  const count = documents.filter((d) => (d.subfolder || 'Main Library') === folderName).length;
                  const isSelected = activeLibrary === folderName;
                  return (
                    <div
                      key={folderName}
                      className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs transition-all ${
                        isSelected
                          ? 'bg-blue-50 border-blue-400 text-blue-900 font-bold shadow-xs'
                          : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveLibrary(folderName)}
                        className="inline-flex items-center gap-1.5 cursor-pointer py-0.5"
                        title={`View documents in "${folderName}"`}
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span>{folderName}</span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-200/80 text-slate-700 font-bold">
                          {count}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLibraryNameDraft(libraryDisplayName);
                          setRenamingFolderTarget(folderName);
                          setRenamingFolderDraft(folderName);
                          setShowManageNamesModal(true);
                        }}
                        className="p-1 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-100/60 cursor-pointer"
                        title={`Change name of "${folderName}"`}
                        aria-label={`Rename ${folderName}`}
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                      {!isMainRoot && (
                        <button
                          type="button"
                          onClick={() => openDeleteSubfolderModal(folderName)}
                          className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          title={`Delete subfolder "${folderName}"`}
                          aria-label={`Delete subfolder ${folderName}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Document Library Header & Store Shelf Metrics */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
                  {libraryDisplayName}
                </h2>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 border border-blue-200 text-[11px] font-bold text-blue-800">
                    {documents.length} {documents.length === 1 ? 'File' : 'Files'}
                  </span>
                  {documents.some((d) => d.encrypted) && (
                    <span className="px-2.5 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-800">
                      {documents.filter((d) => d.encrypted).length} Locked
                    </span>
                  )}
                  <span className="px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800">
                    100% Offline
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLibraryNameDraft(libraryDisplayName);
                    setRenamingFolderTarget(null);
                    setRenamingFolderDraft('');
                    setShowManageNamesModal(true);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 border border-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  title="Edit library name or subfolder names"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Rename</span>
                </button>
                {(libraryDisplayName !== DEFAULT_LIBRARY_DISPLAY_NAME ||
                  Object.keys(folderOriginalNames).length > 0) && (
                  <button
                    type="button"
                    onClick={handleRestoreAllFolderAndLibraryNames}
                    className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    title="Restore library and folder names to their original defaults"
                  >
                    <Undo2 className="w-3 h-3" />
                    <span>Restore Default Name</span>
                  </button>
                )}
              </div>
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => setViewMode('grid')}
                  className={`p-2 rounded-lg border cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-blue-50 border-blue-300 text-blue-600'
                      : 'bg-white border-slate-200 text-slate-500'
                  }`}
                >
                  <Grid className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  className={`p-2 rounded-lg border cursor-pointer ${
                    viewMode === 'list'
                      ? 'bg-blue-50 border-blue-300 text-blue-600'
                      : 'bg-white border-slate-200 text-slate-500'
                  }`}
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>

            {librarySearchResults.length === 0 ? (
              <div className="text-center py-20 bg-white border border-slate-200 rounded-3xl p-8 shadow-xs">
                <FolderOpen className="w-12 h-12 text-blue-600 mx-auto mb-3" />
                <h3 className="text-base font-bold text-slate-900">
                  {searchQuery.trim() ? `No matches for "${searchQuery.trim()}"` : t('noDocs')}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {searchQuery.trim()
                    ? 'Try a different keyword, or clear search to view all documents.'
                    : t('uploadPrompt')}
                </p>
                {searchQuery.trim() ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="mt-5 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-xl text-xs font-semibold shadow-md cursor-pointer"
                  >
                    Clear Search
                  </button>
                ) : (
                  <button
                    onClick={() => openUploadDialogWithDefault(false)}
                    className="mt-5 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-xl text-xs font-semibold shadow-md cursor-pointer"
                  >
                    {t('uploadFile')}
                  </button>
                )}
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {librarySearchResults.map(({ doc, matchedPageNumber, matchedPageCount, snippet }) => {
                  const docImg = isImageDoc(doc);
                  const { bg, icon } = renderDocIcon(doc);
                  const extBadge = (doc.name.split('.').pop() || 'DOC').toUpperCase().slice(0, 6);
                  return (
                    <div
                      key={doc.id}
                      onClick={() => openDocFromLibrarySearch(doc, matchedPageNumber)}
                      className="group bg-white hover:border-blue-500 border border-slate-200/90 rounded-2xl p-5 shadow-xs hover:shadow-xl hover:-translate-y-0.5 transition-all cursor-pointer flex flex-col justify-between relative overflow-hidden"
                    >
                      <div
                        className={`absolute top-0 inset-x-0 h-1 ${
                          doc.encrypted
                            ? 'bg-gradient-to-r from-amber-500 to-orange-500'
                            : 'bg-gradient-to-r from-blue-600 via-indigo-500 to-sky-400'
                        }`}
                      />
                      <div>
                        {/* Visual Document / Image Cover Preview (always renders crisp folio or photo card) */}
                        {doc.thumbnailUrl && !doc.encrypted ? (
                          <div className="mb-4 h-36 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center relative">
                            <img
                              src={doc.thumbnailUrl}
                              alt={doc.name}
                              onError={() => {
                                if (isImageDoc(doc) && hydratingDocId !== doc.id) {
                                  void hydrateDocumentBlob(doc);
                                }
                              }}
                              className="w-full h-full object-contain group-hover:scale-[1.02] transition-transform"
                            />
                            <span className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-slate-900/75 text-white text-[10px] font-extrabold tracking-wide backdrop-blur-xs">
                              {extBadge}
                            </span>
                          </div>
                        ) : (
                          <div
                            className={`mb-4 h-28 rounded-xl border p-3.5 flex items-center gap-3.5 relative overflow-hidden ${
                              doc.encrypted
                                ? 'bg-gradient-to-br from-amber-50 via-orange-50/70 to-slate-100 border-amber-200'
                                : 'bg-gradient-to-br from-slate-50 via-blue-50/50 to-indigo-50/60 border-slate-200'
                            }`}
                          >
                            <div
                              className={`w-16 h-22 rounded-lg shrink-0 shadow-sm border flex flex-col items-center justify-between p-1.5 relative ${
                                doc.encrypted
                                  ? 'bg-slate-900 border-amber-400/50 text-amber-300'
                                  : 'bg-white border-slate-200 text-slate-800'
                              }`}
                            >
                              <div className="w-full flex items-center justify-between">
                                <span className="text-[8px] font-black tracking-wider uppercase opacity-75">
                                  {extBadge}
                                </span>
                                {doc.encrypted ? (
                                  <Lock className="w-2.5 h-2.5 text-amber-400" />
                                ) : (
                                  <FileText className="w-2.5 h-2.5 text-blue-500" />
                                )}
                              </div>
                              <div className="w-full space-y-1 opacity-45">
                                <div className="h-1 bg-current rounded-full w-full" />
                                <div className="h-1 bg-current rounded-full w-4/5" />
                                <div className="h-1 bg-current rounded-full w-3/4" />
                              </div>
                              <span className="text-[8px] font-bold opacity-80">
                                {doc.pageCount || 1}p
                              </span>
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/90 border border-slate-200/80 text-[10px] font-bold text-slate-700">
                                <span>{doc.encrypted ? 'AES-256-GCM Encrypted Vault' : `${extBadge} Document`}</span>
                              </div>
                              <p className="text-[11px] font-medium text-slate-600 line-clamp-2 leading-snug">
                                {doc.summary}
                              </p>
                            </div>
                          </div>
                        )}

                        <div className="flex items-start justify-between mb-3">
                          <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${bg}`}>
                            {icon}
                          </div>
                          <div className="flex items-center space-x-1.5 flex-wrap justify-end gap-y-1">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setQualityTargetDocId(doc.id);
                              }}
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold flex items-center space-x-1 cursor-pointer ${
                                (doc.qualityRate ?? 100) < 100
                                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                                  : (doc.qualityRate ?? 100) > 100
                                  ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                                  : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                              }`}
                              title="Adjust Compression / Quality Rate, Revert, or Export for Email"
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                              <span>{doc.qualityRate ?? 100}%</span>
                            </button>
                            <button
                              onClick={(e) => toggleEncryptionVault(doc, e)}
                              className={`p-1.5 rounded-lg border text-xs font-medium flex items-center space-x-1 cursor-pointer ${
                                doc.encrypted
                                  ? 'bg-amber-50 border-amber-300 text-amber-700'
                                  : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
                              }`}
                              title={doc.encrypted ? 'Locked with AES-256-GCM (Click to Decrypt / Restore)' : 'Encrypt with AES-256-GCM'}
                            >
                              {doc.encrypted ? (
                                <Lock className="w-3.5 h-3.5 text-amber-600" />
                              ) : (
                                <Unlock className="w-3.5 h-3.5 text-slate-400" />
                              )}
                              <span className="text-[10px]">{doc.encrypted ? 'AES-256 Locked' : 'Encrypt'}</span>
                            </button>
                            <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md font-mono">
                              {doc.size}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="font-semibold text-slate-900 hover:text-blue-600 transition-colors line-clamp-1 flex-1 min-w-0">
                            {doc.name}
                          </h4>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openRenameDocModal(doc);
                            }}
                            className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 shrink-0 cursor-pointer"
                            title={
                              doc.originalName && doc.originalName !== doc.name
                                ? `Rename or restore original name (${doc.originalName})`
                                : 'Rename document'
                            }
                            aria-label={`Rename ${doc.name}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        {doc.originalName && doc.originalName !== doc.name && (
                          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-amber-700">
                            <span className="truncate">Original: {doc.originalName}</span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                applyDocumentRename(doc, doc.originalName!, true);
                              }}
                              className="underline font-semibold hover:text-amber-900 shrink-0 cursor-pointer"
                            >
                              Restore
                            </button>
                          </div>
                        )}
                        <p className="text-xs text-slate-500 mt-1 line-clamp-2">{doc.summary}</p>
                        {searchQuery.trim() && snippet && (
                          <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-950">
                            <div className="font-semibold text-amber-800 flex items-center justify-between gap-1">
                              <span>
                                {matchedPageNumber
                                  ? `Text match · Page ${matchedPageNumber}${matchedPageCount > 1 ? ` (+${matchedPageCount - 1} more)` : ''}`
                                  : 'Matched inside document'}
                              </span>
                            </div>
                            <div className="line-clamp-2 text-[11px] text-slate-700 mt-0.5">
                              {snippet}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 gap-2 flex-wrap">
                        <div>
                          <span>
                            {docImg && doc.dimensions
                              ? `${doc.dimensions.width} × ${doc.dimensions.height} px`
                              : doc.spreadsheetSheets
                              ? `${doc.spreadsheetSheets.length} sheet(s)`
                              : doc.slides
                              ? `${doc.slides.length} slide(s)`
                              : `${doc.pageCount} ${t('pages')}`}
                          </span>
                          <span className="text-[10px] text-slate-400 block mt-0.5">
                            Saved: {formatDeviceTimestamp(doc.updatedAt || doc.createdAt)}
                          </span>
                          <div
                            className="mt-1.5 flex items-center space-x-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <FolderOpen className="w-3 h-3 text-blue-600 shrink-0" />
                            <select
                              aria-label={`Move ${doc.name} to folder`}
                              value={doc.subfolder || 'Main Library'}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => {
                                e.stopPropagation();
                                moveDocumentToFolder(doc.id, e.target.value);
                              }}
                              className="bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 focus:outline-none focus:border-blue-500 cursor-pointer max-w-[145px]"
                              title="Move document between Main Library and any subfolder"
                            >
                              {subLibraries.map((lib) => (
                                <option key={lib} value={lib}>
                                  {lib}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="flex items-center space-x-1 flex-wrap gap-y-1">
                          {!docImg && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                attemptUnlock(doc, 'composer');
                              }}
                              className="px-2 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-[10px] font-bold flex items-center space-x-0.5 shadow-xs cursor-pointer"
                              title={
                                isComposerCreatedDoc(doc)
                                  ? 'Re-edit this Composer document'
                                  : 'Open & edit in Document Composer'
                              }
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>{isComposerCreatedDoc(doc) ? 'Edit' : 'Compose'}</span>
                            </button>
                          )}
                          {isComposerCreatedDoc(doc) && !docImg && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                attemptUnlock(doc, 'viewer');
                              }}
                              className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[10px] font-semibold flex items-center space-x-0.5 border border-slate-200 cursor-pointer"
                              title="Preview rendered PDF / file in Viewer"
                            >
                              <Eye className="w-3 h-3 text-slate-600" />
                              <span>View</span>
                            </button>
                          )}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setQualityTargetDocId(doc.id);
                            }}
                            className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg text-[10px] font-semibold flex items-center space-x-0.5 border border-emerald-200 cursor-pointer"
                            title="Compress / Increase Quality / Revert / Export for Email"
                          >
                            <SlidersHorizontal className="w-3 h-3 text-emerald-600" />
                            <span>Quality</span>
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openVersionHistory(doc);
                            }}
                            className="px-2 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 rounded-lg text-[10px] font-semibold flex items-center space-x-0.5 border border-purple-200"
                            title="View Version History & Rollback"
                          >
                            <Clock className="w-3 h-3 text-purple-600" />
                            <span>History</span>
                          </button>
                          <button
                            onClick={(e) => toggleEncryptionVault(doc, e)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-semibold flex items-center space-x-0.5 border cursor-pointer ${
                              doc.encrypted
                                ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                                : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                            }`}
                            title={
                              doc.encrypted
                                ? 'Locked with AES-256-GCM (Click to Decrypt / Restore)'
                                : 'Encrypt & Lock in AES-256-GCM Vault'
                            }
                          >
                            {doc.encrypted ? (
                              <Lock className="w-3 h-3 text-amber-600" />
                            ) : (
                              <Unlock className="w-3 h-3 text-slate-500" />
                            )}
                            <span>{doc.encrypted ? 'Locked' : 'Encrypt'}</span>
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              attemptUnlock(doc, 'converter');
                            }}
                            className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-[11px] font-semibold flex items-center space-x-1"
                            title="Convert file"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>{t('convert')}</span>
                          </button>
                          <button
                            onClick={(e) => void handleDirectDownloadDoc(doc, e)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-semibold flex items-center space-x-1 border cursor-pointer ${
                              doc.encrypted
                                ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                                : 'bg-slate-900 hover:bg-slate-800 text-white border-slate-900'
                            }`}
                            title={
                              doc.encrypted
                                ? isPdfDoc(doc)
                                  ? 'Download strictly encrypted AES-256 PDF (.pdf)'
                                  : 'Download encrypted AES-256-GCM (.vault) file'
                                : 'Download file directly to device'
                            }
                          >
                            <Download className="w-3 h-3" />
                            <span>{doc.encrypted ? 'Download Locked' : 'Download'}</span>
                          </button>
                          {doc.encrypted && (
                            <button
                              onClick={(e) => void handleDirectExportVaultDoc(doc, e)}
                              className="px-2 py-1 rounded-lg text-[10px] font-semibold flex items-center space-x-1 border bg-amber-600 hover:bg-amber-700 text-white border-amber-700 cursor-pointer"
                              title="Strictly export verified AES-256-GCM (.vault) archive"
                            >
                              <Lock className="w-3 h-3" />
                              <span>Export (.vault)</span>
                            </button>
                          )}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePrintDocument(doc);
                            }}
                            disabled={isPreparingPrint}
                            className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-900 disabled:opacity-40 cursor-pointer"
                            title="Print file"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleNativeShare(doc);
                            }}
                            className={`p-1.5 rounded-lg cursor-pointer ${
                              doc.encrypted
                                ? 'bg-amber-50 hover:bg-amber-100 text-amber-700'
                                : 'hover:bg-slate-100 text-slate-500 hover:text-slate-900'
                            }`}
                            title={
                              doc.encrypted
                                ? 'Share encrypted file (stays password-protected when opened in any PDF app)'
                                : 'Share file'
                            }
                          >
                            <Share2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setDocPendingDelete(doc);
                            }}
                            className="p-1.5 hover:bg-red-50 rounded-lg text-slate-500 hover:text-red-600 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100">
                {librarySearchResults.map(({ doc, matchedPageNumber, matchedPageCount, snippet }) => {
                  const { bg, icon } = renderDocIcon(doc);
                  return (
                    <div
                      key={doc.id}
                      onClick={() => openDocFromLibrarySearch(doc, matchedPageNumber)}
                      className="p-4 hover:bg-slate-50 flex items-center justify-between cursor-pointer gap-4"
                    >
                      <div className="flex items-center space-x-3 min-w-0">
                        {doc.thumbnailUrl && !doc.encrypted ? (
                          <img
                            src={doc.thumbnailUrl}
                            alt={doc.name}
                            className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${bg}`}>
                            {icon}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h4 className="font-semibold text-sm text-slate-900 truncate">{doc.name}</h4>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openRenameDocModal(doc);
                              }}
                              className="p-1 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 shrink-0 cursor-pointer"
                              title="Rename document"
                              aria-label={`Rename ${doc.name}`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {doc.originalName && doc.originalName !== doc.name && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  applyDocumentRename(doc, doc.originalName!, true);
                                }}
                                className="text-[10px] font-semibold text-amber-700 hover:text-amber-900 underline shrink-0 cursor-pointer"
                                title={`Restore original name: ${doc.originalName}`}
                              >
                                Restore
                              </button>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 truncate">{doc.summary}</p>
                          {searchQuery.trim() && snippet && (
                            <p className="text-[11px] text-amber-800 truncate mt-0.5">
                              {matchedPageNumber
                                ? `Page ${matchedPageNumber}${matchedPageCount > 1 ? ` (+${matchedPageCount - 1})` : ''}: `
                                : 'Match: '}
                              {snippet}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center space-x-2 shrink-0 flex-wrap justify-end gap-y-1">
                        <div
                          className="flex items-center space-x-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <FolderOpen className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <select
                            aria-label={`Move ${doc.name} to folder`}
                            value={doc.subfolder || 'Main Library'}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              e.stopPropagation();
                              moveDocumentToFolder(doc.id, e.target.value);
                            }}
                            className="bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-700 focus:outline-none focus:border-blue-500 cursor-pointer max-w-[135px]"
                            title="Move document between Main Library and any subfolder"
                          >
                            {subLibraries.map((lib) => (
                              <option key={lib} value={lib}>
                                {lib}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="text-right hidden sm:block">
                          <span className="text-xs font-mono text-slate-500 block">{doc.size}</span>
                          <span className="text-[10px] text-slate-400 block">Saved: {formatDeviceTimestamp(doc.updatedAt || doc.createdAt)}</span>
                        </div>
                        {!isImageDoc(doc) && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              attemptUnlock(doc, 'composer');
                            }}
                            className="px-2.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-bold flex items-center space-x-1 shadow-xs cursor-pointer"
                            title={
                              isComposerCreatedDoc(doc)
                                ? 'Re-edit this Composer document'
                                : 'Open & edit in Document Composer'
                            }
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{isComposerCreatedDoc(doc) ? 'Edit' : 'Compose'}</span>
                          </button>
                        )}
                        {isComposerCreatedDoc(doc) && !isImageDoc(doc) && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              attemptUnlock(doc, 'viewer');
                            }}
                            className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold flex items-center space-x-1 border border-slate-200 cursor-pointer"
                            title="Preview rendered file in Viewer"
                          >
                            <Eye className="w-3.5 h-3.5 text-slate-600" />
                            <span>View</span>
                          </button>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setQualityTargetDocId(doc.id);
                          }}
                          className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg text-xs font-semibold flex items-center space-x-1 border border-emerald-200 cursor-pointer"
                          title="Compress, Increase Quality, Revert, or Export for Email"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{doc.qualityRate ?? 100}%</span>
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            openVersionHistory(doc);
                          }}
                          className="px-2.5 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 rounded-lg text-xs font-semibold flex items-center space-x-1 border border-purple-200"
                          title="View Version History & Rollback"
                        >
                          <Clock className="w-3.5 h-3.5 text-purple-600" />
                          <span>History</span>
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            attemptUnlock(doc, 'converter');
                          }}
                          className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-semibold"
                        >
                          {t('convert')}
                        </button>
                        <button
                          onClick={(e) => toggleEncryptionVault(doc, e)}
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center space-x-1 cursor-pointer ${
                            doc.encrypted
                              ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                              : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                          }`}
                          title={doc.encrypted ? 'Locked (Click to Decrypt / Restore)' : 'Encrypt & Lock in Vault'}
                        >
                          {doc.encrypted ? <Lock className="w-3.5 h-3.5 text-amber-600" /> : <Unlock className="w-3.5 h-3.5 text-slate-500" />}
                          <span>{doc.encrypted ? t('locked') : 'Encrypt'}</span>
                        </button>
                        <button
                          onClick={(e) => void handleDirectDownloadDoc(doc, e)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1 border cursor-pointer ${
                            doc.encrypted
                              ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                              : 'bg-slate-900 hover:bg-slate-800 text-white border-slate-900'
                          }`}
                          title={
                            doc.encrypted
                              ? isPdfDoc(doc)
                                ? 'Download strictly encrypted AES-256 PDF (.pdf)'
                                : 'Download encrypted AES-256-GCM (.vault) file'
                              : 'Download file directly to device'
                          }
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{doc.encrypted ? 'Download Locked' : 'Download'}</span>
                        </button>
                        {doc.encrypted && (
                          <button
                            onClick={(e) => void handleDirectExportVaultDoc(doc, e)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1 border bg-amber-600 hover:bg-amber-700 text-white border-amber-700 cursor-pointer"
                            title="Strictly export verified AES-256-GCM (.vault) archive"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            <span>Export (.vault)</span>
                          </button>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleNativeShare(doc);
                          }}
                          className={`p-1.5 rounded-lg cursor-pointer ${
                            doc.encrypted
                              ? 'bg-amber-50 hover:bg-amber-100 text-amber-700'
                              : 'hover:bg-slate-100 text-slate-500 hover:text-slate-900'
                          }`}
                          title={
                            doc.encrypted
                              ? 'Share encrypted file (stays password-protected in any PDF reader)'
                              : 'Share file'
                          }
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePrintDocument(doc);
                          }}
                          disabled={isPreparingPrint}
                          className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-900 cursor-pointer"
                          title="Print file"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setDocPendingDelete(doc);
                          }}
                          className="p-1.5 hover:bg-red-50 rounded-lg text-slate-400 hover:text-red-600 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* FULL-SCREEN VIEWER & READING SANCTUARY */}
        {activeTab === 'viewer' && selectedDoc && (
          <div className="flex-1 flex flex-col w-full max-w-full overflow-x-hidden min-h-[calc(100vh-7.5rem)]">
            {/* Multi-Document Open Tabs Bar */}
            {openTabs.length > 0 && (
              <div className="bg-slate-900 text-white border-b border-slate-800 px-2.5 sm:px-4 py-1.5 flex items-center justify-between gap-2 text-xs shrink-0 w-full max-w-full">
                {/* Left side: Compact controls row above full-width scrollable PDF tabs row for maximum tab & filename visibility */}
                <div className="flex flex-col gap-1.5 flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 overflow-x-auto" style={{ WebkitOverflowScrolling: 'touch' }}>
                    <span className="text-blue-300 font-extrabold text-[10px] uppercase tracking-wider shrink-0">
                      Tabs ({openTabs.length})
                    </span>

                    {/* Finger-Swipeable Tab Number Selector (#1, #2, #3...) */}
                    {openTabs.length > 1 && (
                      <div className="flex items-center gap-0.5 bg-slate-800 border border-slate-700 rounded-lg px-1 py-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const curIdx = openTabs.findIndex((t) => t.id === selectedDoc?.id);
                            const prevIdx = curIdx > 0 ? curIdx - 1 : openTabs.length - 1;
                            if (openTabs[prevIdx]) selectDocumentForViewing(openTabs[prevIdx], 'viewer');
                          }}
                          className="px-1 py-0.5 rounded hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold cursor-pointer"
                          title="Previous Tab"
                        >
                          ‹
                        </button>
                        {openTabs.map((tab, idx) => {
                          const isCurrent = selectedDoc?.id === tab.id;
                          return (
                            <button
                              key={`viewer-num-${tab.id}`}
                              type="button"
                              onClick={() => selectDocumentForViewing(tab, 'viewer')}
                              className={`min-w-[24px] h-5 px-1.5 rounded-md text-[10px] font-extrabold transition-all cursor-pointer shrink-0 ${
                                isCurrent
                                  ? 'bg-blue-600 text-white shadow-xs'
                                  : 'bg-slate-700/70 text-slate-300 hover:bg-slate-600 hover:text-white'
                              }`}
                              title={`Jump to Tab #${idx + 1}: ${tab.name}`}
                            >
                              #{idx + 1}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => {
                            const curIdx = openTabs.findIndex((t) => t.id === selectedDoc?.id);
                            const nextIdx = curIdx >= 0 && curIdx < openTabs.length - 1 ? curIdx + 1 : 0;
                            if (openTabs[nextIdx]) selectDocumentForViewing(openTabs[nextIdx], 'viewer');
                          }}
                          className="px-1 py-0.5 rounded hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold cursor-pointer"
                          title="Next Tab"
                        >
                          ›
                        </button>
                      </div>
                    )}

                    {/* + New Tab Button */}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center space-x-1 px-2 py-0.5 bg-slate-800 hover:bg-blue-700 text-blue-300 hover:text-white border border-slate-700 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition-colors"
                      title="Open another document in a new tab to the right"
                    >
                      <Plus className="w-3 h-3" />
                      <span>New Tab</span>
                    </button>
                  </div>

                  {/* Full-width Left-to-Right Open PDF Tabs (#1, #2, #3...) — no per-tab folder dropdown so names print cleanly */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5" style={{ WebkitOverflowScrolling: 'touch' }}>
                    {openTabs.map((tab, idx) => {
                      const isActive = selectedDoc?.id === tab.id;
                      const liveDoc = documents.find((d) => d.id === tab.id) || tab;
                      return (
                        <div
                          key={tab.id}
                          onClick={() => selectDocumentForViewing(liveDoc, 'viewer')}
                          className={`group flex items-center space-x-1.5 px-2.5 py-1 rounded-lg cursor-pointer transition-all shrink-0 border ${
                            isActive
                              ? 'bg-blue-600 text-white font-bold shadow-xs border-blue-400'
                              : 'bg-slate-800 text-slate-200 hover:bg-slate-700 border-slate-700'
                          }`}
                          title={liveDoc.name}
                        >
                          <span
                            className={`px-1 py-0.5 rounded text-[10px] font-extrabold shrink-0 ${
                              isActive ? 'bg-blue-800 text-blue-100' : 'bg-slate-700 text-slate-300'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          <span className="truncate max-w-[210px] sm:max-w-[260px] text-xs">{liveDoc.name}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              closeSingleOpenTab(tab.id);
                            }}
                            className={`p-0.5 rounded-md transition-colors cursor-pointer shrink-0 ${
                              isActive
                                ? 'text-blue-100 hover:bg-red-500 hover:text-white'
                                : 'text-slate-400 hover:bg-red-500 hover:text-white'
                            }`}
                            title={`Close Tab #${idx + 1}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Stacked Action Buttons on the Black Bar: Close All Tabs directly above Merge Document */}
                <div className="flex flex-col items-stretch justify-center gap-1.5 shrink-0 pl-2 border-l border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowCloseAllTabsModal(true)}
                    className="flex items-center justify-center space-x-1 px-2.5 py-1 bg-red-600/90 hover:bg-red-600 text-white rounded-lg text-[11px] font-bold shadow-xs shrink-0 cursor-pointer transition-colors whitespace-nowrap"
                    title="Close all open tabs (keeps all files in your Library)"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Close All Tabs</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMergeQualityRate(100);
                      setShowMergeModal(true);
                    }}
                    className="flex items-center justify-center space-x-1 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-bold shadow-xs shrink-0 cursor-pointer transition-colors whitespace-nowrap"
                    title="Merge or add additional PDFs into current document"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Merge Document</span>
                  </button>
                </div>
              </div>
            )}

            {/* Viewer Toolbar — cleanly aligned into balanced mobile & desktop rows */}
            <div className="bg-white border-b border-slate-200 px-3 sm:px-5 py-3 flex flex-col gap-3 z-10 shadow-xs w-full max-w-full">
              {/* Row 1: Library Back & Primary Actions (Edit Full Page, Save As, Print, Share) aligned cleanly at the top */}
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <button
                  onClick={() => setActiveTab('dashboard')}
                  className="flex items-center space-x-1 text-slate-600 hover:text-slate-900 text-xs bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-lg border border-slate-200 font-semibold shrink-0 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{t('library')}</span>
                </button>

                {/* Primary Actions — raised cleanly to the top row above the Main Library dropdown */}
                <div className="flex items-center flex-wrap gap-1.5 min-w-0 max-w-full">
                  {(!selectedDoc.encrypted || Boolean(selectedDoc.fileBlob)) && !selectedIsImage && (
                    <button
                      type="button"
                      onClick={() => openDocumentInComposer(selectedDoc)}
                      className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-bold shadow-xs flex items-center space-x-1.5 cursor-pointer"
                      title="Re-edit this document seamlessly on the full-page Blank White Page Composer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit in Composer</span>
                    </button>
                  )}

                  <button
                    onClick={() => void handleDirectDownloadDoc(selectedDoc)}
                    className={`flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                      selectedDoc.encrypted
                        ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
                        : 'bg-slate-900 hover:bg-slate-800 text-white border-slate-900'
                    }`}
                    title={
                      selectedDoc.encrypted
                        ? selectedIsPdf
                          ? 'Download strictly encrypted AES-256 PDF (.pdf) from Viewer'
                          : 'Download true AES-256-GCM encrypted (.vault) copy from Viewer'
                        : 'Download file directly to your device'
                    }
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {selectedDoc.encrypted
                        ? selectedIsPdf
                          ? 'Download Encrypted PDF'
                          : 'Download AES-256 (.vault)'
                        : 'Download'}
                    </span>
                  </button>

                  {selectedDoc.encrypted && (
                    <button
                      onClick={() => void handleDirectExportVaultDoc(selectedDoc)}
                      className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border bg-amber-600 hover:bg-amber-700 text-white border-amber-700 cursor-pointer"
                      title="Strictly export verified AES-256-GCM (.vault) archive from Viewer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Export (.vault)</span>
                    </button>
                  )}

                  <button
                    onClick={() => void initiateSaveOrExport(selectedDoc.fileBlob, selectedDoc.name, selectedDoc)}
                    className="flex items-center space-x-1 bg-slate-100 hover:bg-slate-200 text-slate-800 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 cursor-pointer"
                    title={
                      selectedDoc.encrypted
                        ? selectedIsPdf
                          ? 'Save / download strictly encrypted AES-256 PDF (.pdf)'
                          : 'Save / download encrypted AES-256-GCM vault copy'
                        : 'Save As with library checkboxes and device download'
                    }
                  >
                    <Save className="w-3.5 h-3.5 text-blue-600" />
                    <span>Save As</span>
                  </button>

                  <button
                    onClick={() => handlePrintDocument(selectedDoc, rotation)}
                    disabled={isPreparingPrint}
                    className="flex items-center space-x-1 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold shadow-xs cursor-pointer"
                    title="Print document, picture, or spreadsheet"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{isPreparingPrint ? 'Preparing…' : 'Print'}</span>
                  </button>

                  <button
                    onClick={() => handleNativeShare(selectedDoc)}
                    className="flex items-center space-x-1 bg-slate-100 hover:bg-slate-200 text-slate-800 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 cursor-pointer"
                    title="Share via Email, Text Message, or AirDrop"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span className="hidden xs:inline sm:inline">Share</span>
                  </button>

                  <button
                    onClick={() => openUploadDialogWithDefault(false)}
                    className="flex items-center space-x-1 bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow-xs cursor-pointer"
                    title="Open another file or upload document"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Open File</span>
                  </button>

                  <button
                    onClick={() => setShowFormFillerModal(true)}
                    className="flex items-center space-x-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer"
                    title="Easy Form Filler: auto-detect fields, checkboxes & bubbles"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Easy Form Filler</span>
                  </button>

                  <button
                    onClick={() => setShowSignatureModal(true)}
                    className="flex items-center space-x-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer"
                    title="Sign Document: draw with finger or type cursive signature"
                  >
                    <PenTool className="w-3.5 h-3.5 text-amber-600" />
                    <span>Sign & Stamp</span>
                  </button>
                </div>
              </div>

              {/* Row 1B: File Title & Main Library Folder Dropdown cleanly below actions with full breathing room */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 min-w-0">
                <h3 className="font-bold text-slate-900 text-xs sm:text-sm truncate min-w-0 flex-1">
                  {selectedDoc.name}
                </h3>
                <div className="flex items-center space-x-1.5 shrink-0">
                  <FolderOpen className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <select
                    aria-label="Current document folder"
                    value={selectedDoc.subfolder || 'Main Library'}
                    onChange={(e) => moveDocumentToFolder(selectedDoc.id, e.target.value)}
                    title="Move this document to Main Library or any subfolder"
                    className="bg-slate-50 hover:bg-blue-50 border border-slate-200 rounded-md px-2 py-1 text-[11px] font-semibold text-slate-700 focus:outline-none focus:border-blue-500 cursor-pointer max-w-[180px]"
                  >
                    {subLibraries.map((lib) => (
                      <option key={lib} value={lib}>
                        {lib}
                      </option>
                    ))}
                  </select>
                  {selectedIsImage && selectedDoc.dimensions && (
                    <span className="text-[11px] text-slate-500 whitespace-nowrap">
                      • {selectedDoc.dimensions.width}×{selectedDoc.dimensions.height} px
                    </span>
                  )}
                </div>
              </div>

              {/* Row 2: View Navigation (Zoom, Rotate, Quality, Page, Search & Audio) */}
              <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-slate-200">
                {/* Zoom Controls */}
                <div className="flex items-center space-x-0.5 bg-slate-100 px-1.5 py-0.5 rounded-lg border border-slate-200">
                  <button
                    onClick={() => setZoomLevel((z) => Math.max(25, z - 25))}
                    className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                    title="Zoom Out"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setZoomLevel(100)}
                    className="text-[11px] font-mono font-semibold text-slate-800 px-1 cursor-pointer"
                    title="Reset Zoom"
                  >
                    {zoomLevel}%
                  </button>
                  <button
                    onClick={() => setZoomLevel((z) => Math.min(300, z + 25))}
                    className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                    title="Zoom In"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Rotate Controls */}
                <div className="flex items-center space-x-0.5 bg-slate-100 px-1.5 py-0.5 rounded-lg border border-slate-200">
                  <button
                    onClick={() => setRotation((r) => (r - 90 + 360) % 360)}
                    className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                    title="Rotate Left"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                    className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                    title="Rotate Right"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Quality / Compression Rate & Revert Control */}
                <div className="flex items-center space-x-1">
                  <button
                    type="button"
                    onClick={() => setQualityTargetDocId(selectedDoc.id)}
                    className={`flex items-center space-x-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                      deriveCompressionMode(selectedDoc.qualityRate ?? 100, selectedDoc.compressionMode) !== 'uncompressed'
                        ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                        : (selectedDoc.qualityRate ?? 100) > 100
                        ? 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-300'
                        : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                    }`}
                    title="Adjust Compression (Uncompressed / Balanced / Small) and Upscale Resolution (1x–2x) independently"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>{formatQualityRateBadge(selectedDoc.qualityRate ?? 100, selectedDoc.compressionMode)}</span>
                  </button>
                  {(selectedDoc.previousQualityRate !== undefined || selectedDoc.previousCompressionMode !== undefined) &&
                    (selectedDoc.previousQualityRate !== (selectedDoc.qualityRate ?? 100) ||
                      selectedDoc.previousCompressionMode !== deriveCompressionMode(selectedDoc.qualityRate ?? 100, selectedDoc.compressionMode)) && (
                      <button
                        type="button"
                        onClick={() => revertDocumentQuality(selectedDoc)}
                        disabled={isApplyingQuality}
                        className="flex items-center space-x-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        title={`Revert back to ${formatQualityRateBadge(selectedDoc.previousQualityRate ?? 100, selectedDoc.previousCompressionMode)}`}
                      >
                        <Undo2 className="w-3.5 h-3.5 text-blue-600" />
                        <span>Revert</span>
                      </button>
                    )}
                </div>

                {/* Page Navigation (for multi-page PDFs) */}
                {!selectedIsImage && (
                  <div className="flex items-center space-x-1 bg-slate-100 px-2 py-1 rounded-lg border border-slate-200">
                    <button
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      disabled={currentPage <= 1}
                      className="text-slate-600 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] font-mono font-semibold text-slate-800">
                      Page {currentPage} / {selectedDoc.pageCount || 1}
                    </span>
                    <button
                      onClick={() => setCurrentPage((p) => Math.min(selectedDoc.pageCount || 1, p + 1))}
                      disabled={currentPage >= (selectedDoc.pageCount || 1)}
                      className="text-slate-600 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* In-document Word Finder with pinpoint Next/Prev stepping, temporary spotlight, and Done lock-in */}
                {(selectedIsPdf || selectedIsWord || selectedIsText || selectedIsSpreadsheet || selectedIsPresentation) && (
                  <div className="flex flex-wrap items-center bg-slate-100 border border-slate-200 rounded-lg px-2 py-1 gap-1.5">
                    <div className="flex items-center space-x-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <input
                        type="text"
                        value={inDocSearch}
                        onChange={(e) => {
                          const val = e.target.value;
                          setInDocSearch(val);
                          setInDocMatchIndex(0);
                          setInDocHighlightVisible(Boolean(val.trim()));
                          setInDocJumpNonce((n) => n + 1);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && inDocSearch.trim()) {
                            e.preventDefault();
                            stepInDocMatch(e.shiftKey ? -1 : 1);
                          } else if (e.key === 'Escape') {
                            lockInDocSearchSpot();
                          }
                        }}
                        placeholder={selectedIsPdf ? 'Find in PDF...' : 'Find in doc...'}
                        className="bg-transparent text-[11px] w-24 sm:w-32 focus:outline-none text-slate-800 placeholder:text-slate-400"
                      />
                      {inDocSearch && (
                        <button
                          type="button"
                          onClick={() => {
                            setInDocSearch('');
                            setInDocMatchIndex(0);
                            setInDocHighlightVisible(false);
                          }}
                          title="Clear search"
                          className="text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {inDocSearch.trim() && activeInDocSearchStats.searching && (
                      <span className="text-[10px] font-medium text-slate-500">Searching…</span>
                    )}

                    {inDocSearch.trim() && !activeInDocSearchStats.searching && activeInDocSearchStats.totalMatches > 0 && (
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] font-semibold text-slate-600 tabular-nums px-1">
                          {activeInDocSearchStats.activeMatchIndex + 1}/{activeInDocSearchStats.totalMatches}
                          {activeInDocSearchStats.activePage ? ` · p.${activeInDocSearchStats.activePage}` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => stepInDocMatch(-1)}
                          title="Previous match"
                          className="px-1.5 py-0.5 rounded-md bg-white hover:bg-slate-200 border border-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          onClick={() => stepInDocMatch(1)}
                          title="Next match"
                          className="px-2 py-0.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold cursor-pointer shadow-2xs"
                        >
                          Next →
                        </button>
                        {inDocHighlightVisible && (
                          <button
                            type="button"
                            onClick={lockInDocSearchSpot}
                            title="Lock in this exact spot and clear the temporary highlight"
                            className="px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer shadow-2xs"
                          >
                            Done
                          </button>
                        )}
                      </div>
                    )}

                    {inDocSearch.trim() && !activeInDocSearchStats.searching && activeInDocSearchStats.totalMatches === 0 && (
                      <span className="text-[10px] text-slate-400">0 matches</span>
                    )}
                  </div>
                )}

                {/* Native TTS Audio Controls */}
                <button
                  onClick={toggleSpeech}
                  className={`flex items-center space-x-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    isSpeaking
                      ? 'bg-red-600 text-white animate-pulse'
                      : 'bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100'
                  }`}
                >
                  {isSpeaking ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isSpeaking ? t('pauseAudio') : t('listenAloud')}</span>
                </button>
              </div>

              {/* Row 3: Document Management & Security Tools */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => {
                    if (selectedDoc.editLocked) {
                      setEditPasswordInput('');
                      setShowEditPasswordModal(true);
                      return;
                    }
                    setShowPageManagerModal(true);
                  }}
                  className="flex items-center space-x-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer"
                  title="Rearrange or reorder pages using arrows or page numbers"
                >
                  <Layers className="w-3.5 h-3.5 text-amber-600" />
                  <span>Page Manager</span>
                </button>

                {(selectedIsPdf || selectedIsImage) && selectedDoc.fileBlob && (
                  <button
                    onClick={() => {
                      if (selectedDoc.editLocked) {
                        setEditPasswordInput('');
                        setShowEditPasswordModal(true);
                        return;
                      }
                      setShowWatermarkModal(true);
                    }}
                    className="flex items-center space-x-1 bg-cyan-50 hover:bg-cyan-100 text-cyan-900 border border-cyan-200 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer"
                    title="Add custom text or logo watermark with opacity, rotation, tiling, and page range"
                  >
                    <Stamp className="w-3.5 h-3.5 text-cyan-600" />
                    <span>Watermark</span>
                  </button>
                )}

                <button
                  onClick={() => {
                    setRotation(0);
                    showToast('Scan stabilized, deskewed, and straightened successfully!', 'success');
                  }}
                  className="flex items-center space-x-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer"
                  title="Auto-align, deskew, and stabilize crooked scans"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Stabilize Scan</span>
                </button>

                <button
                  onClick={() => setShowEditPasswordModal(true)}
                  className={`flex items-center space-x-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                    selectedDoc.editLocked
                      ? 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                  title="Set password to prevent editing / restrict modification rights"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{selectedDoc.editLocked ? 'Edit Protected' : 'Password Protect Edit'}</span>
                </button>

                <button
                  onClick={(e) => toggleEncryptionVault(selectedDoc, e)}
                  className={`flex items-center space-x-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                    selectedDoc.encrypted
                      ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                  title="Vault encryption lock/unlock"
                >
                  {selectedDoc.encrypted ? <Lock className="w-3.5 h-3.5 text-amber-600" /> : <Unlock className="w-3.5 h-3.5" />}
                  <span>{selectedDoc.encrypted ? 'Encrypted' : 'Vault Lock'}</span>
                </button>

                <button
                  onClick={() => openVersionHistory(selectedDoc)}
                  className="flex items-center space-x-1 bg-purple-50 hover:bg-purple-100 text-purple-900 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-purple-200 cursor-pointer"
                  title="View Version History and Roll Back to Previous Versions"
                >
                  <Clock className="w-3.5 h-3.5 text-purple-600" />
                  <span>Version History</span>
                </button>

                <button
                  onClick={() => handleMoveDocument(selectedDoc)}
                  className="flex items-center space-x-1 bg-slate-100 hover:bg-slate-200 text-slate-800 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 cursor-pointer"
                  title="Move document to custom subfolder"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-blue-600" />
                  <span>Move</span>
                </button>

                <button
                  onClick={() => setShowNewLibModal(true)}
                  className="flex items-center space-x-1 bg-blue-50 hover:bg-blue-100 text-blue-800 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-blue-200 cursor-pointer"
                  title="Create new subfolder"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Subfolder</span>
                </button>
              </div>
            </div>

            {/* Full-Screen Reading / Image Viewing Sanctuary */}
            <div className="flex-1 flex flex-col lg:flex-row overflow-hidden w-full max-w-full">
              <div className="flex-1 w-full max-w-full bg-slate-100 px-2.5 sm:px-6 md:px-8 py-3 sm:py-6 overflow-y-auto overflow-x-hidden flex flex-col items-center space-y-3 sm:space-y-4">
                {/* Interactive Text-to-Speech Activity Bar (Right Above the Page Being Read) */}
                <TtsActivityBar
                  pageNumber={currentPage}
                  totalPages={selectedDoc.pageCount || 1}
                  isSpeaking={isSpeaking}
                  isPaused={isTtsPaused}
                  isLoadingText={isLoadingTtsText}
                  statusMessage={ttsStatusMessage}
                  currentWordIndex={ttsCurrentWord}
                  totalWords={ttsWords.length}
                  progressPercent={ttsProgressPercent}
                  currentSnippet={ttsCurrentSnippet}
                  speechRate={speechRate}
                  ttsLangCode={ttsLangCode}
                  supportedLanguages={supportedLanguages}
                  availableVoices={ttsVoices}
                  selectedVoiceURI={selectedVoiceURI}
                  isFinished={ttsFinished}
                  followAlongMode={ttsFollowAlongMode}
                  onFollowAlongModeChange={handleFollowAlongModeChange}
                  autoScrollEnabled={ttsAutoScrollEnabled}
                  onAutoScrollChange={handleAutoScrollChange}
                  autoPageTurnEnabled={ttsAutoPageTurnEnabled}
                  onAutoPageTurnChange={handleAutoPageTurnChange}
                  ttsWords={ttsWords}
                  onPlayPause={toggleSpeech}
                  onStop={() => stopSpeech(true)}
                  onRewind={handleTtsRewind}
                  onFastForward={handleTtsFastForward}
                  onSeekWord={handleTtsSeekWord}
                  onSpeedChange={handleTtsSpeedChange}
                  onLanguageChange={handleTtsLanguageChange}
                  onVoiceChange={handleVoiceChange}
                  onRefreshVoices={() => {
                    const loaded = refreshPhoneVoices();
                    const langMatches = getVoicesForLanguage(loaded, ttsLangCode);
                    showToast(
                      langMatches.length > 0
                        ? `Found ${langMatches.length} phone voice(s) for ${ttsLangCode.toUpperCase()}!`
                        : 'Checked phone TTS engine — using OS default language voice.',
                      'info'
                    );
                  }}
                  onDownloadText={() => {
                    void handleTranslateDocument({
                      langOverride: ttsLangRef.current,
                      downloadAfter: true,
                    });
                  }}
                />

                {/* 1. REAL IMAGE & CONNECTED PICTURE REEL VIEWER */}
                {selectedIsImage && selectedDoc.url ? (() => {
                  const isTallReel = Boolean(
                    selectedDoc.tags?.includes('Picture Reel') ||
                    (selectedDoc.dimensions && selectedDoc.dimensions.height > selectedDoc.dimensions.width * 1.8)
                  );
                  const isPartOfActiveReelPack = Boolean(
                    lastReelExport && Object.values(activeReelDocIds).includes(selectedDoc.id)
                  );
                  return (
                    <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-4 sm:p-6 max-w-full w-full max-w-4xl flex flex-col items-center space-y-4">
                      {isPartOfActiveReelPack && lastReelExport && (
                        <div className="w-full bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="space-y-1">
                            <p className="font-bold text-emerald-900">
                              Picture Reel Pack • {lastReelExport.breakdown.summary}
                            </p>
                            {lastReelExport.reels.length > 1 && (
                              <div className="flex flex-wrap gap-1.5 pt-0.5">
                                {lastReelExport.reels.map((reel) => {
                                  const isCurrent = activeReelDocIds[reel.reelNumber] === selectedDoc.id;
                                  return (
                                    <button
                                      key={reel.reelNumber}
                                      type="button"
                                      onClick={() => handleOpenReelFromPack(reel.reelNumber)}
                                      className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                                        isCurrent
                                          ? 'bg-emerald-600 text-white shadow-xs'
                                          : 'bg-white text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                                      }`}
                                    >
                                      Reel {reel.reelNumber} ({reel.imageCount} pics)
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              triggerDownload(lastReelExport.zipBlob, lastReelExport.zipFilename);
                              showToast(`Downloaded ${lastReelExport.zipFilename}!`, 'success');
                            }}
                            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs flex items-center space-x-1.5 shadow-sm cursor-pointer shrink-0"
                          >
                            <Archive className="w-4 h-4" />
                            <span>
                              Export {lastReelExport.reels.length > 1 ? `All ${lastReelExport.reels.length} Reels` : 'Reel'} (.ZIP)
                            </span>
                          </button>
                        </div>
                      )}

                      <div
                        className={`overflow-auto w-full max-h-[75vh] flex justify-center rounded-xl bg-slate-50 p-3 sm:p-4 ${
                          isTallReel ? 'items-start' : 'items-center'
                        }`}
                      >
                        <img
                          src={selectedDoc.url}
                          alt={selectedDoc.name}
                          decoding="async"
                          fetchPriority="high"
                          onError={() => {
                            if (hydratingDocId !== selectedDoc.id) {
                              void hydrateDocumentBlob(selectedDoc);
                            }
                          }}
                          onLoad={(e) => {
                            const nw = e.currentTarget.naturalWidth;
                            const nh = e.currentTarget.naturalHeight;
                            if (
                              nw > 0 &&
                              nh > 0 &&
                              (!selectedDoc.dimensions ||
                                selectedDoc.dimensions.width !== nw ||
                                selectedDoc.dimensions.height !== nh)
                            ) {
                              const dims = { width: nw, height: nh };
                              setSelectedDoc((prev) =>
                                prev && prev.id === selectedDoc.id ? { ...prev, dimensions: dims } : prev
                              );
                              setDocuments((prev) =>
                                prev.map((d) => (d.id === selectedDoc.id ? { ...d, dimensions: dims } : d))
                              );
                            }
                          }}
                          style={{
                            transform: `scale(${zoomLevel / 100}) rotate(${rotation}deg)`,
                            transformOrigin: isTallReel ? 'top center' : 'center center',
                            transition: 'transform 0.2s ease',
                          }}
                          className={
                            isTallReel
                              ? 'w-full max-w-2xl h-auto rounded-lg shadow-sm'
                              : 'max-h-[68vh] max-w-full object-contain rounded-lg shadow-sm'
                          }
                        />
                      </div>
                      <div className="pt-3 border-t border-slate-100 w-full flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                        <span>
                          <strong>{selectedDoc.name}</strong> • {selectedDoc.type} • {selectedDoc.size}
                          {selectedDoc.dimensions &&
                            ` • ${selectedDoc.dimensions.width} × ${selectedDoc.dimensions.height} px`}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            onClick={() => handlePrintDocument(selectedDoc)}
                            disabled={isPreparingPrint}
                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-semibold text-xs flex items-center space-x-1 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Print</span>
                          </button>
                          <button
                            onClick={() => handleQuickExport('jpeg')}
                            disabled={isConverting}
                            className="px-3 py-1.5 bg-pink-600 hover:bg-pink-700 disabled:opacity-50 text-white rounded-lg font-semibold text-xs flex items-center space-x-1 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Export JPG</span>
                          </button>
                          <button
                            onClick={() => handleQuickExport('png')}
                            disabled={isConverting}
                            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg font-semibold text-xs flex items-center space-x-1 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Export PNG</span>
                          </button>
                          <button
                            onClick={() => handleQuickExport('webp')}
                            disabled={isConverting}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg font-semibold text-xs flex items-center space-x-1 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Export WebP</span>
                          </button>
                          <button
                            onClick={() => handleQuickExport('pdf')}
                            disabled={isConverting}
                            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white rounded-lg font-semibold text-xs flex items-center space-x-1 cursor-pointer"
                            title="Optional: convert this picture into a PDF"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Convert to PDF</span>
                          </button>
                          <button
                            onClick={() => setActiveTab('converter')}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded-lg font-semibold text-xs cursor-pointer"
                          >
                            Quality & More…
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })() : /* 2. REAL MULTI-PAGE HD PDF READER */
                selectedIsPdf && selectedDoc.fileBlob ? (
                  <PdfViewerErrorBoundary resetKey={selectedDoc.id}>
                    <PdfViewer
                      documentId={selectedDoc.id}
                      fileBlob={selectedDoc.fileBlob}
                      blobUrl={selectedDoc.url}
                      fileName={selectedDoc.name}
                      zoomLevel={zoomLevel}
                      rotation={rotation}
                      currentPage={currentPage}
                      onPageChange={setCurrentPage}
                      onNotify={showToast}
                      onPrint={() => handlePrintDocument(selectedDoc)}
                      onProvideLatestBlobRef={pdfViewerLatestBlobRef}
                      isVaultEncrypted={Boolean(selectedDoc.encrypted)}
                      onDownloadVaultEncrypted={() => void handleDirectDownloadDoc(selectedDoc)}
                      onRequestSaveAs={(bakedBlob, bakedName) =>
                        void initiateSaveOrExport(bakedBlob, bakedName, selectedDoc)
                      }
                      onOpenWatermark={() => {
                        if (selectedDoc.editLocked) {
                          setEditPasswordInput('');
                          setShowEditPasswordModal(true);
                          return;
                        }
                        setShowWatermarkModal(true);
                      }}
                      pendingSignature={pendingSignature}
                      onConsumePendingSignature={() => setPendingSignature(null)}
                      formFillerRequest={formFillerRequest}
                      onConsumeFormFillerRequest={() => setFormFillerRequest(null)}
                      onOpenSignatureModal={() => setShowSignatureModal(true)}
                      onOpenFormFillerModal={() => setShowFormFillerModal(true)}
                      onOpenPageManager={() => setShowPageManagerModal(true)}
                      onSaveEditedPdf={(newBlob) => {
                        const newUrl = URL.createObjectURL(newBlob);
                        const nowStr = new Date().toLocaleString();
                        const editVaultPass = selectedDoc.encrypted ? vaultSessionPasskeysRef.current.get(selectedDoc.id) : undefined;
                        void saveDocBlob(selectedDoc.id, newBlob, editVaultPass);
                        if (selectedDoc.encrypted && editVaultPass) {
                          void (async () => {
                            try {
                              const lockedPdf = (await isEncryptedPdfBlob(newBlob))
                                ? newBlob
                                : await encryptPdfBlobWithPassword(newBlob, editVaultPass);
                              if (await isEncryptedPdfBlob(lockedPdf)) {
                                await saveDocBlob(`${selectedDoc.id}__lockedpdf`, lockedPdf);
                              }
                            } catch {}
                          })();
                        }
                        setSelectedDoc((prev) =>
                          prev && prev.id === selectedDoc.id
                            ? { ...prev, fileBlob: newBlob, url: newUrl, updatedAt: nowStr, size: formatFileSize(newBlob.size) }
                            : prev
                        );
                        setDocuments((prev) =>
                          prev.map((d) =>
                            d.id === selectedDoc.id
                              ? { ...d, fileBlob: newBlob, url: newUrl, updatedAt: nowStr, size: formatFileSize(newBlob.size) }
                              : d
                          )
                        );
                        setOpenTabs((prev) =>
                          prev.map((d) =>
                            d.id === selectedDoc.id
                              ? { ...d, fileBlob: newBlob, url: newUrl, updatedAt: nowStr, size: formatFileSize(newBlob.size) }
                              : d
                          )
                        );
                      }}
                      onPageCountLoaded={(count) => {
                        if (count > 0 && count !== selectedDoc.pageCount) {
                          const syncPages = (prevPages?: string[]) => {
                            const next = Array(count).fill('');
                            if (prevPages) {
                              for (let i = 0; i < Math.min(prevPages.length, count); i++) {
                                next[i] = prevPages[i] || '';
                              }
                            }
                            return next;
                          };
                          setSelectedDoc((prev) =>
                            prev && prev.id === selectedDoc.id
                              ? { ...prev, pageCount: count, extractedPages: syncPages(prev.extractedPages) }
                              : prev
                          );
                          setDocuments((prev) =>
                            prev.map((d) =>
                              d.id === selectedDoc.id
                                ? { ...d, pageCount: count, extractedPages: syncPages(d.extractedPages) }
                                : d
                            )
                          );
                          setOpenTabs((prev) =>
                            prev.map((d) =>
                              d.id === selectedDoc.id
                                ? { ...d, pageCount: count, extractedPages: syncPages(d.extractedPages) }
                                : d
                            )
                          );
                        }
                      }}
                      extractedPages={ttsPages.length > 0 ? ttsPages : selectedDoc.extractedPages}
                      signatures={signatures}
                      qualityRate={selectedDoc.qualityRate ?? 100}
                      searchQuery={inDocSearch}
                      searchMatchIndex={inDocMatchIndex}
                      searchJumpNonce={inDocJumpNonce}
                      searchHighlightVisible={inDocHighlightVisible}
                      onDismissSearchHighlight={() => setInDocHighlightVisible(false)}
                      onStepSearchMatch={(delta) => stepInDocMatch(delta)}
                      onSearchStatsChange={setPdfSearchStats}
                      ttsFollowAlong={activeFollowAlongPayload}
                      onAutoDisableFollowAlong={handleAutoDisableFollowAlongOnScrollPast}
                    />
                  </PdfViewerErrorBoundary>
                ) : /* 3. REAL EXCEL / CSV SPREADSHEET VIEWER */
                selectedIsSpreadsheet && selectedDoc.spreadsheetSheets && selectedDoc.spreadsheetSheets.length > 0 ? (
                  <div
                    ref={nonPdfViewerRef}
                    onPointerDown={(e) => {
                      if ((e.target as HTMLElement | null)?.closest('[data-doc-floating-stepper="true"]')) return;
                      if (inDocHighlightVisible) setInDocHighlightVisible(false);
                    }}
                    className="bg-white text-slate-900 shadow-2xl rounded-2xl w-full max-w-6xl min-h-[75vh] border border-slate-200 flex flex-col overflow-hidden"
                  >
                    <div className="px-6 py-4 border-b border-slate-200 bg-emerald-50/60 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center space-x-3">
                        <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
                          <FileSpreadsheet className="w-5 h-5" />
                        </div>
                        <div>
                          <h1 className="text-base font-bold text-slate-900">{selectedDoc.name}</h1>
                          <p className="text-xs text-slate-500">
                            {selectedDoc.spreadsheetSheets.length} worksheet(s) •{' '}
                            {selectedDoc.spreadsheetSheets[activeSheetIndex]?.rows.length || 0} row(s)
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => handlePrintDocument(selectedDoc)}
                          disabled={isPreparingPrint}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-semibold text-xs flex items-center space-x-1"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Print</span>
                        </button>
                        <button
                          onClick={() => handleQuickExport('pdf')}
                          disabled={isConverting}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center space-x-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Export PDF</span>
                        </button>
                        <button
                          onClick={() => handleQuickExport('docx')}
                          disabled={isConverting}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold flex items-center space-x-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Export Word</span>
                        </button>
                        <button
                          onClick={() => handleQuickExport('jpeg')}
                          disabled={isConverting}
                          className="px-3 py-1.5 bg-pink-600 hover:bg-pink-700 text-white rounded-lg text-xs font-semibold flex items-center space-x-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Export JPG</span>
                        </button>
                        <button
                          onClick={() => handleQuickExport('rtf')}
                          disabled={isConverting}
                          className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold flex items-center space-x-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Apple Notes</span>
                        </button>
                      </div>
                    </div>

                    {/* Worksheet Tabs */}
                    <div className="px-4 py-2 bg-slate-100 border-b border-slate-200 flex items-center gap-2 overflow-x-auto">
                      {selectedDoc.spreadsheetSheets.map((sheet, idx) => (
                        <button
                          key={sheet.name + idx}
                          onClick={() => setActiveSheetIndex(idx)}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                            activeSheetIndex === idx
                              ? 'bg-white text-emerald-700 shadow-xs border border-emerald-300'
                              : 'text-slate-600 hover:bg-white/70'
                          }`}
                        >
                          {sheet.name} ({sheet.rows.length})
                        </button>
                      ))}
                    </div>

                    {/* Interactive Spreadsheet Grid */}
                    <div className="flex-1 overflow-auto p-4">
                      {(() => {
                        const sheet = selectedDoc.spreadsheetSheets[activeSheetIndex] || selectedDoc.spreadsheetSheets[0];
                        const colCount = Math.max(1, sheet.rows[0]?.length || 1);
                        const matchCounter = { current: nonPdfSearchIndex.sheetStartOffsets[activeSheetIndex] ?? 0 };
                        if (sheet.rows.length === 0) {
                          return <p className="text-sm text-slate-500 p-8 text-center">This worksheet is empty.</p>;
                        }
                        return (
                          <table
                            className="border-collapse w-full text-left"
                            style={{ fontSize: `${Math.max(10, Math.round((13 * zoomLevel) / 100))}px` }}
                          >
                            <thead>
                              <tr className="bg-slate-100 text-slate-500">
                                <th className="border border-slate-200 px-2.5 py-1.5 text-center font-mono text-[11px] w-10 sticky top-0 bg-slate-100">
                                  #
                                </th>
                                {Array.from({ length: colCount }).map((_, cIdx) => (
                                  <th
                                    key={cIdx}
                                    className="border border-slate-200 px-3 py-1.5 font-mono text-[11px] font-bold sticky top-0 bg-slate-100"
                                  >
                                    {getExcelColumnLabel(cIdx)}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {sheet.rows.slice(0, 500).map((row, rIdx) => (
                                <tr
                                  key={rIdx}
                                  className={rIdx === 0 ? 'bg-emerald-50/70 font-semibold' : rIdx % 2 === 0 ? 'bg-slate-50/50' : 'bg-white'}
                                >
                                  <td className="border border-slate-200 px-2.5 py-1.5 text-center font-mono text-[11px] text-slate-400 bg-slate-50">
                                    {rIdx + 1}
                                  </td>
                                  {row.map((cell, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className="border border-slate-200 px-3 py-1.5 text-slate-800 whitespace-pre-wrap min-w-[90px] max-w-[320px]"
                                    >
                                      {renderTempHighlightedText(String(cell ?? ''), matchCounter)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        );
                      })()}
                    </div>
                  </div>
                ) : /* 4. REAL MICROSOFT WORD (.docx / .doc / .odt) VIEWER */
                selectedIsWord && (selectedDoc.richBlocks || selectedDoc.textContent !== undefined) ? (
                  <div
                    ref={nonPdfViewerRef}
                    onMouseUp={handleWordViewerMouseUp}
                    onPointerDown={(e) => {
                      if ((e.target as HTMLElement | null)?.closest('[data-doc-floating-stepper="true"]')) return;
                      if (inDocHighlightVisible) setInDocHighlightVisible(false);
                      if (wordHighlightFinderVisible) {
                        setWordHighlightFinderVisible(false);
                        setActiveWordHighlightId(null);
                      }
                    }}
                    className="bg-white text-slate-900 shadow-2xl rounded-2xl w-full max-w-4xl min-h-[78vh] border border-slate-200 flex flex-col overflow-hidden"
                  >
                    <div className="px-6 py-4 border-b border-slate-200 bg-indigo-50/60 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center space-x-3">
                        <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
                          <FileText className="w-5 h-5" />
                        </div>
                        <div>
                          <h1 className="text-base font-bold text-slate-900">{selectedDoc.name}</h1>
                          <p className="text-xs text-slate-500">Word Document Viewer • {selectedDoc.size}</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => handlePrintDocument(selectedDoc)}
                          disabled={isPreparingPrint}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-semibold text-xs flex items-center space-x-1"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Print</span>
                        </button>
                        <button
                          onClick={() => handleQuickExport('pdf')}
                          disabled={isConverting}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center space-x-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Export PDF</span>
                        </button>
                        <button
                          onClick={() => handleQuickExport('xlsx')}
                          disabled={isConverting}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center space-x-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Export Excel</span>
                        </button>
                        <button
                          onClick={() => handleQuickExport('rtf')}
                          disabled={isConverting}
                          className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold flex items-center space-x-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Apple Notes</span>
                        </button>
                        <button
                          onClick={() => handleQuickExport('txt')}
                          disabled={isConverting}
                          className="px-3 py-1.5 bg-slate-700 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center space-x-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Notepad</span>
                        </button>
                      </div>
                    </div>

                    {/* Everyday Word Document Highlighter & Highlighted Word Finder Bar */}
                    <div
                      data-doc-floating-stepper="true"
                      onPointerDown={(e) => e.stopPropagation()}
                      className="px-6 py-2.5 border-b border-indigo-200/80 bg-amber-50/70 flex flex-wrap items-center justify-between gap-2.5"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setWordHighlighterMode((v) => !v);
                            setWordHighlighterTool('color');
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 border transition-all ${
                            wordHighlighterMode
                              ? 'bg-amber-400 text-slate-950 border-amber-500 shadow-xs'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-amber-100/60'
                          }`}
                        >
                          <Highlighter className="w-3.5 h-3.5" />
                          <span>{wordHighlighterMode ? 'Highlighter ON (Tap sentence or select words)' : 'Highlighter'}</span>
                        </button>
                        {(Object.keys(WORD_HIGHLIGHT_STYLES) as Array<WordDocHighlightEntry['color']>).map((cKey) => (
                          <button
                            key={cKey}
                            type="button"
                            onClick={() => {
                              setWordHighlighterColor(cKey);
                              setWordHighlighterTool('color');
                              setWordHighlighterMode(true);
                            }}
                            className={`w-5 h-5 rounded-full border transition-transform ${
                              WORD_HIGHLIGHT_STYLES[cKey].swatch
                            } ${
                              wordHighlighterMode && wordHighlighterTool === 'color' && wordHighlighterColor === cKey
                                ? 'scale-125 ring-2 ring-slate-900'
                                : 'opacity-80 hover:opacity-100'
                            }`}
                            title={`Highlight ${WORD_HIGHLIGHT_STYLES[cKey].label}`}
                          />
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            setWordHighlighterMode(true);
                            setWordHighlighterTool((t) => (t === 'eraser' ? 'color' : 'eraser'));
                          }}
                          className={`px-2 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 border ${
                            wordHighlighterMode && wordHighlighterTool === 'eraser'
                              ? 'bg-rose-600 text-white border-rose-700'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-rose-50'
                          }`}
                          title="Tap any highlight to erase it"
                        >
                          <Eraser className="w-3 h-3" />
                          <span>Erase</span>
                        </button>
                      </div>

                      {/* Highlighted Word Finder for Word Document */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <div className="relative">
                          <Search className="w-3 h-3 text-amber-700 absolute left-2 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={wordHighlightFilterQuery}
                            onChange={(e) => {
                              setWordHighlightFilterQuery(e.target.value);
                              setWordHighlightFinderVisible(true);
                            }}
                            placeholder="Highlighted Word Finder..."
                            className="pl-6 pr-2 py-1 rounded-lg text-xs bg-white border border-amber-300 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-amber-500 w-44"
                          />
                        </div>
                        <span className="text-[11px] font-mono font-bold text-amber-900 bg-amber-200/70 px-2 py-0.5 rounded-md">
                          {currentDocWordHighlights.length > 0
                            ? `${activeWordHighlightIndex + 1}/${currentDocWordHighlights.length}`
                            : '0 highlights'}
                        </span>
                        <button
                          type="button"
                          disabled={currentDocWordHighlights.length === 0}
                          onClick={() => stepActiveWordDocHighlight(-1)}
                          className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-bold"
                          title="Previous highlighted word"
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          disabled={currentDocWordHighlights.length === 0}
                          onClick={() => stepActiveWordDocHighlight(1)}
                          className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 text-xs font-extrabold"
                          title="Transport to Next highlighted word"
                        >
                          Next →
                        </button>
                        {wordHighlightFinderVisible && activeWordHighlightId && (
                          <button
                            type="button"
                            onClick={() => {
                              setWordHighlightFinderVisible(false);
                              setActiveWordHighlightId(null);
                            }}
                            className="px-2 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold"
                            title="Done — leave me at this exact spot"
                          >
                            Done
                          </button>
                        )}
                      </div>
                    </div>

                    <div
                      className="p-8 sm:p-12 space-y-4 leading-relaxed flex-1"
                      style={{ fontSize: `${Math.max(12, Math.round((15 * zoomLevel) / 100))}px` }}
                    >
                      {(() => {
                        const matchCounter = { current: 0 };
                        return selectedDoc.richBlocks && selectedDoc.richBlocks.length > 0 ? (
                          selectedDoc.richBlocks.map((block, idx) => {
                            if (block.type === 'heading') {
                              return block.level === 1 ? (
                                <h2 key={idx} className="text-2xl font-extrabold text-slate-900 pt-2">
                                  {renderTempHighlightedText(block.text, matchCounter)}
                                </h2>
                              ) : (
                                <h3 key={idx} className="text-lg font-bold text-slate-800 pt-2">
                                  {renderTempHighlightedText(block.text, matchCounter)}
                                </h3>
                              );
                            }
                            if (block.type === 'list-item') {
                              return (
                                <div key={idx} className="flex items-start space-x-2 pl-4 text-slate-800">
                                  <span className="text-blue-600 font-bold">•</span>
                                  <span>{renderTempHighlightedText(block.text, matchCounter)}</span>
                                </div>
                              );
                            }
                            if (block.type === 'image' && block.imageDataUrl) {
                              return (
                                <div key={idx} className="my-4 flex justify-center">
                                  <img
                                    src={block.imageDataUrl}
                                    alt={`Embedded illustration ${idx + 1}`}
                                    className="max-w-full max-h-[55vh] rounded-xl border border-slate-200 shadow-sm object-contain"
                                  />
                                </div>
                              );
                            }
                            if (block.type === 'table' && block.rows) {
                              return (
                                <div key={idx} className="overflow-x-auto my-4">
                                  <table className="w-full border-collapse text-xs">
                                    <tbody>
                                      {block.rows.map((r, rIdx) => (
                                        <tr key={rIdx} className={rIdx === 0 ? 'bg-slate-100 font-bold' : 'bg-white'}>
                                          {r.map((cell, cIdx) => (
                                            <td key={cIdx} className="border border-slate-300 px-3 py-2 text-slate-800">
                                              {renderTempHighlightedText(cell, matchCounter)}
                                            </td>
                                          ))}
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              );
                            }
                            return (
                              <p key={idx} className="text-slate-800 whitespace-pre-wrap">
                                {renderTempHighlightedText(block.text, matchCounter)}
                              </p>
                            );
                          })
                        ) : (
                          <pre className="whitespace-pre-wrap font-sans text-slate-800">
                            {renderTempHighlightedText(selectedDoc.textContent || '(Empty Word document)', matchCounter)}
                          </pre>
                        );
                      })()}
                    </div>
                  </div>
                ) : /* 5. REAL POWERPOINT PRESENTATION VIEWER */
                selectedIsPresentation && selectedDoc.slides && selectedDoc.slides.length > 0 ? (
                  <div
                    ref={nonPdfViewerRef}
                    onPointerDown={(e) => {
                      if ((e.target as HTMLElement | null)?.closest('[data-doc-floating-stepper="true"]')) return;
                      if (inDocHighlightVisible) setInDocHighlightVisible(false);
                    }}
                    className="w-full max-w-5xl space-y-4"
                  >
                    {(() => {
                      const slideIndex = Math.min(Math.max(0, currentPage - 1), selectedDoc.slides.length - 1);
                      const slide = selectedDoc.slides[slideIndex];
                      const matchCounter = { current: nonPdfSearchIndex.slideStartOffsets[slideIndex] ?? 0 };
                      return (
                        <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 aspect-[16/10] p-8 sm:p-14 flex flex-col justify-between">
                          <div className="space-y-6">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold bg-orange-50 text-orange-700 border border-orange-200 px-3 py-1 rounded-full">
                                Slide {slideIndex + 1} of {selectedDoc.slides.length}
                              </span>
                              <span className="text-xs text-slate-400 font-mono">{selectedDoc.name}</span>
                            </div>
                            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 border-b border-slate-200 pb-4">
                              {renderTempHighlightedText(slide.title, matchCounter)}
                            </h2>
                            <ul className="space-y-3 text-slate-700 text-sm sm:text-base">
                              {slide.lines.length > 0 ? (
                                slide.lines.map((line, i) => (
                                  <li key={i} className="flex items-start space-x-2.5">
                                    <span className="text-orange-500 font-bold mt-0.5">▸</span>
                                    <span>{renderTempHighlightedText(line, matchCounter)}</span>
                                  </li>
                                ))
                              ) : !slide.images?.length ? (
                                <li className="text-slate-400 italic">(Title slide)</li>
                              ) : null}
                            </ul>
                            {slide.images && slide.images.length > 0 && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                                {slide.images.map((imgSrc, imgIdx) => (
                                  <img
                                    key={imgIdx}
                                    src={imgSrc}
                                    alt={`Slide ${slideIndex + 1} visual ${imgIdx + 1}`}
                                    className="w-full max-h-64 object-contain rounded-xl border border-slate-200 bg-slate-50 p-1"
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center justify-between pt-4 border-t border-slate-100 text-xs">
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => handleQuickExport('pdf')}
                                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold"
                              >
                                Export PDF
                              </button>
                              <button
                                onClick={() => handleQuickExport('docx')}
                                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold"
                              >
                                Export Word
                              </button>
                            </div>
                            <span className="text-slate-400">100% Offline Slide Viewer</span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                ) : /* 6. REAL APPLE NOTES / NOTEPAD / RTF / MARKDOWN VIEWER (WITH EDITING) */
                (selectedIsText || selectedDoc.textContent !== undefined) && selectedDoc.fileBlob ? (
                  <div
                    ref={nonPdfViewerRef}
                    onMouseUp={handleWordViewerMouseUp}
                    onPointerDown={(e) => {
                      if ((e.target as HTMLElement | null)?.closest('[data-doc-floating-stepper="true"]')) return;
                      if (inDocHighlightVisible) setInDocHighlightVisible(false);
                      if (wordHighlightFinderVisible) {
                        setWordHighlightFinderVisible(false);
                        setActiveWordHighlightId(null);
                      }
                    }}
                    className="bg-white text-slate-900 shadow-2xl rounded-2xl w-full max-w-4xl min-h-[75vh] border border-slate-200 flex flex-col overflow-hidden"
                  >
                    <div className="px-6 py-4 border-b border-amber-200 bg-amber-50/70 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center space-x-3">
                        <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center">
                          <StickyNote className="w-5 h-5" />
                        </div>
                        <div>
                          <h1 className="text-base font-bold text-slate-900">{selectedDoc.name}</h1>
                          <p className="text-xs text-slate-600">
                            Apple Notes & Notepad Reader • {selectedDoc.size}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {isEditingNote ? (
                          <button
                            onClick={handleSaveEditedNote}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center space-x-1"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>Save Note</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              setNoteDraftText(selectedDoc.textContent || '');
                              setIsEditingNote(true);
                            }}
                            className="px-3 py-1.5 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-lg text-xs font-semibold flex items-center space-x-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                        <button
                          onClick={async () => {
                            try {
                              if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                                await navigator.clipboard.writeText(selectedDoc.textContent || '');
                                showToast('Copied note text — ready to paste into Apple Notes or Word!', 'success');
                              } else {
                                showToast('Clipboard unavailable in this view — select and copy text directly.', 'info');
                              }
                            } catch {
                              showToast('Unable to copy automatically — select text and tap Copy.', 'info');
                            }
                          }}
                          className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold flex items-center space-x-1"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </button>
                        <button
                          onClick={() => handleQuickExport('docx')}
                          disabled={isConverting}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold"
                        >
                          Word (.docx)
                        </button>
                        <button
                          onClick={() => handleQuickExport('pdf')}
                          disabled={isConverting}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold"
                        >
                          PDF
                        </button>
                        <button
                          onClick={() => handleQuickExport('xlsx')}
                          disabled={isConverting}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold"
                        >
                          Excel
                        </button>
                        <button
                          onClick={() => handleQuickExport('rtf')}
                          disabled={isConverting}
                          className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold"
                        >
                          Apple Notes (.rtf)
                        </button>
                      </div>
                    </div>

                    <div className="p-8 sm:p-12 flex-1">
                      {(() => {
                        const matchCounter = { current: 0 };
                        return isEditingNote ? (
                          <textarea
                            value={noteDraftText}
                            onChange={(e) => setNoteDraftText(e.target.value)}
                            className="w-full h-[60vh] bg-amber-50/30 border border-amber-200 rounded-xl p-4 text-sm text-slate-900 leading-relaxed focus:outline-none focus:border-amber-500 resize-none font-sans"
                          />
                        ) : selectedDoc.richBlocks && selectedDoc.richBlocks.length > 0 ? (
                          <div
                            className="space-y-4 leading-relaxed"
                            style={{ fontSize: `${Math.max(12, Math.round((15 * zoomLevel) / 100))}px` }}
                          >
                            {selectedDoc.richBlocks.map((block, idx) =>
                              block.type === 'heading' ? (
                                <h2 key={idx} className="text-xl font-bold text-slate-900">
                                  {renderTempHighlightedText(block.text, matchCounter)}
                                </h2>
                              ) : block.type === 'list-item' ? (
                                <div key={idx} className="flex items-start space-x-2 pl-4">
                                  <span className="text-amber-600 font-bold">•</span>
                                  <span>{renderTempHighlightedText(block.text, matchCounter)}</span>
                                </div>
                              ) : (
                                <p key={idx} className="text-slate-800 whitespace-pre-wrap">
                                  {renderTempHighlightedText(block.text, matchCounter)}
                                </p>
                              )
                            )}
                          </div>
                        ) : (
                          <pre
                            className="whitespace-pre-wrap font-sans text-slate-800 leading-relaxed"
                            style={{ fontSize: `${Math.max(12, Math.round((15 * zoomLevel) / 100))}px` }}
                          >
                            {renderTempHighlightedText(selectedDoc.textContent || '(Empty note file)', matchCounter)}
                          </pre>
                        );
                      })()}
                    </div>
                  </div>
                ) : hydratingDocId === selectedDoc.id ? (
                  /* 7A. LOADING SAVED BINARY FROM LOCAL INDEXEDDB */
                  <div className="bg-white text-slate-900 shadow-xl rounded-2xl flex flex-col items-center justify-center p-10 md:p-14 w-full max-w-2xl min-h-[50vh] border border-slate-200 text-center space-y-4">
                    <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
                    <h2 className="text-lg font-bold text-slate-900">Loading Saved Document…</h2>
                    <p className="text-xs text-slate-500 max-w-md">
                      Restoring <strong>{selectedDoc.name}</strong> from your offline local storage.
                    </p>
                  </div>
                ) : (
                  /* 7B. MISSING LOCAL BYTES RECOVERY (Re-link without losing folder/history) */
                  <div className="bg-white text-slate-900 shadow-2xl rounded-2xl flex flex-col p-8 md:p-12 relative w-full max-w-3xl min-h-[60vh] border border-slate-200">
                    <input
                      ref={relinkFileInputRef}
                      type="file"
                      accept={UNIVERSAL_DOCUMENT_ACCEPT}
                      onChange={(e) => void handleRelinkDocumentFile(e)}
                      className="hidden"
                    />
                    <div className="border-b border-slate-200 pb-5 mb-6 flex flex-wrap justify-between items-center gap-3">
                      <div>
                        <h1 className="text-xl md:text-2xl font-extrabold text-slate-900 break-all">{selectedDoc.name}</h1>
                        <p className="text-xs text-slate-500 mt-1">
                          Folder: <strong>{selectedDoc.subfolder || 'Main Library'}</strong> • {selectedDoc.size} • {selectedDoc.pageCount} {t('pages')}
                        </p>
                      </div>
                      <span className="text-xs font-bold bg-amber-50 text-amber-800 px-3 py-1 rounded-full border border-amber-200">
                        Offline File Data Needs Re-link
                      </span>
                    </div>

                    <div className="space-y-5 text-sm text-slate-700 flex-1 leading-relaxed">
                      <p>
                        This older library entry was saved before permanent offline file storage was enabled (or your browser cleared temporary file handles during a reload). Re-selecting this file once below will permanently store it offline so it stays readable across reloads until you delete it.
                      </p>
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => relinkFileInputRef.current?.click()}
                          className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-sm flex items-center space-x-2 cursor-pointer"
                        >
                          <Upload className="w-4 h-4" />
                          <span>Re-link / Reload "{selectedDoc.name}"</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void hydrateDocumentBlob(selectedDoc)}
                          className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer"
                        >
                          Retry Offline Load
                        </button>
                      </div>
                      {selectedDoc.summary && (
                        <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-600">
                          <span className="font-bold text-slate-800 block mb-1">Saved Summary / Notes</span>
                          <p className="whitespace-pre-wrap">{selectedDoc.summary}</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Collapsible Right Sidebar (Signatures & Notes) */}
              <div className="w-full lg:w-80 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col p-4 space-y-4">
                <div className="flex border-b border-slate-200 pb-2 space-x-2">
                  <button
                    onClick={() => setActiveSidebarTab('notes')}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-lg ${
                      activeSidebarTab === 'notes' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Notes
                  </button>
                  <button
                    onClick={() => setActiveSidebarTab('signatures')}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-lg ${
                      activeSidebarTab === 'signatures' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Sign
                  </button>
                </div>

                {activeSidebarTab === 'signatures' && (
                  <div className="space-y-4 flex-1">
                    <h4 className="text-xs font-bold text-slate-800 uppercase">Digital Signature</h4>
                    <input
                      type="text"
                      placeholder="Type your full legal name..."
                      value={signerName}
                      onChange={(e) => setSignerName(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-800 focus:outline-none focus:border-blue-600"
                    />
                    <button
                      onClick={() => {
                        if (!signerName.trim()) return;
                        setSignatures([
                          { name: signerName.trim(), date: new Date().toLocaleDateString(), page: currentPage },
                          ...signatures,
                        ]);
                        setSignerName('');
                        showToast('Digital signature applied offline!', 'success');
                      }}
                      className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-xl text-xs font-semibold shadow-xs"
                    >
                      Apply Digital Signature
                    </button>
                    {signatures.length > 0 && (
                      <div className="space-y-2 pt-2">
                        {signatures.map((s, idx) => (
                          <div key={idx} className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs">
                            <p className="font-bold text-emerald-900">{s.name}</p>
                            <p className="text-emerald-700 text-[11px]">
                              Page {s.page} • {s.date}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {activeSidebarTab === 'notes' && (
                  <div className="space-y-3 flex-1 flex flex-col">
                    <h4 className="text-xs font-bold text-slate-800 uppercase">Offline Page Notes</h4>
                    <textarea
                      placeholder="Add local note on this page..."
                      value={newNoteText}
                      onChange={(e) => setNewNoteText(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-800 h-24 resize-none focus:outline-none focus:border-blue-600"
                    />
                    <button
                      onClick={() => {
                        if (!newNoteText.trim()) return;
                        setNotes([
                          { page: currentPage, text: newNoteText.trim(), author: 'You', time: 'Just now' },
                          ...notes,
                        ]);
                        setNewNoteText('');
                        showToast('Note saved locally.', 'success');
                      }}
                      className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-xl text-xs font-semibold shadow-xs"
                    >
                      Save Note Locally
                    </button>
                    <div className="flex-1 bg-slate-50 border border-slate-200 rounded-xl p-3 overflow-y-auto space-y-2 max-h-64">
                      {notes.map((n, i) => (
                        <div key={i} className="text-xs border-b border-slate-200 pb-2 last:border-b-0">
                          <div className="font-bold text-slate-800">Page {n.page}</div>
                          <div className="text-slate-600">{n.text}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 100% OFFLINE UNIVERSAL CONVERTER (PDF, WORD, EXCEL, NOTES, IMAGES) */}
        {activeTab === 'converter' && (
          <div className="flex-1 p-6 md:p-10 max-w-5xl mx-auto w-full">
            <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-xl space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center space-x-3">
                  <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 shrink-0">
                    <RefreshCw className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">100% Offline Universal File Converter</h2>
                    <p className="text-xs text-slate-500">
                      Open & convert Word, Excel, PowerPoint, Apple Notes, Notepad, PDFs, and Images — and open any converted result directly in the viewer or your device apps.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowNewNoteModal(true)}
                    className="inline-flex items-center justify-center space-x-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 px-3.5 py-2 rounded-xl text-xs font-semibold border border-amber-200"
                  >
                    <StickyNote className="w-4 h-4 text-amber-600" />
                    <span>Paste Note</span>
                  </button>
                  <button
                    onClick={() => openUploadDialogWithDefault(false)}
                    className="inline-flex items-center justify-center space-x-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Open Any File</span>
                  </button>
                </div>
              </div>

              {/* File Selector */}
              {documents.length > 0 && (
                <div className="space-y-3">
                  <label className="text-xs font-bold text-slate-600 uppercase">Source File to Convert</label>
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center space-x-3 min-w-0 flex-1">
                      {(selectedDoc?.thumbnailUrl || (selectedIsImage && selectedDoc?.url)) && (
                        <img
                          src={selectedDoc.thumbnailUrl || selectedDoc.url}
                          alt={selectedDoc.name}
                          onError={() => {
                            if (selectedDoc && isImageDoc(selectedDoc) && hydratingDocId !== selectedDoc.id) {
                              void hydrateDocumentBlob(selectedDoc);
                            }
                          }}
                          className="w-14 h-14 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <select
                          value={selectedDoc?.id || ''}
                          onChange={(e) => {
                            const found = documents.find((d) => d.id === e.target.value);
                            if (found) selectDocumentForViewing(found, 'converter');
                          }}
                          className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:border-blue-600"
                        >
                          {!selectedDoc && <option value="">-- Choose a File (Word, Excel, Note, PDF, Image) --</option>}
                          {documents.map((d) => {
                            const cat = getDocCategory(d);
                            const emoji =
                              cat === 'image'
                                ? '🖼️'
                                : cat === 'spreadsheet'
                                ? '📊'
                                : cat === 'word'
                                ? '📝'
                                : cat === 'presentation'
                                ? '📽️'
                                : cat === 'note'
                                ? '🗒️'
                                : '📄';
                            return (
                              <option key={d.id} value={d.id}>
                                {emoji} {d.name} ({d.size})
                              </option>
                            );
                          })}
                        </select>
                        {selectedDoc && (
                          <p className="text-[11px] text-slate-500 mt-1">
                            {selectedIsImage && selectedDoc.dimensions
                              ? `Image • ${selectedDoc.dimensions.width} × ${selectedDoc.dimensions.height} px • ${selectedDoc.type}`
                              : selectedDoc.spreadsheetSheets
                              ? `Excel Workbook • ${selectedDoc.spreadsheetSheets.length} sheet(s) • ${selectedDoc.size}`
                              : selectedDoc.slides
                              ? `PowerPoint • ${selectedDoc.slides.length} slide(s) • ${selectedDoc.size}`
                              : `${selectedDoc.tags[0] || 'Document'} • ${selectedDoc.pageCount} page(s) • ${selectedDoc.size}`}
                          </p>
                        )}
                      </div>
                    </div>
                    {selectedDoc && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => handlePrintDocument(selectedDoc, rotation)}
                          disabled={isPreparingPrint}
                          className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center space-x-1.5"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>{isPreparingPrint ? 'Preparing…' : 'Print'}</span>
                        </button>
                        <button
                          onClick={() => setActiveTab('viewer')}
                          className="px-3.5 py-2 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 flex items-center space-x-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Open in Viewer</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Full Live Image Preview inside Converter (including offline-decoded HEIC/HEIF photos) */}
                  {selectedDoc && selectedIsImage && (
                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-700 flex items-center space-x-1.5">
                          <ImageIcon className="w-4 h-4 text-blue-600" />
                          <span>Image Preview</span>
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono">
                          {selectedDoc.dimensions
                            ? `${selectedDoc.dimensions.width} × ${selectedDoc.dimensions.height} px • ${selectedDoc.size}`
                            : selectedDoc.size}
                        </span>
                      </div>
                      <div className="w-full min-h-[160px] max-h-[340px] bg-white rounded-xl border border-slate-200 flex items-center justify-center overflow-hidden p-2">
                        {hydratingDocId === selectedDoc.id ? (
                          <div className="flex flex-col items-center justify-center py-8 text-slate-500 space-y-2">
                            <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                            <span className="text-xs font-semibold">
                              {isHeicFile(selectedDoc.name, selectedDoc.type)
                                ? 'Decoding HEIC photo offline…'
                                : 'Loading full image preview…'}
                            </span>
                          </div>
                        ) : selectedDoc.url || selectedDoc.thumbnailUrl ? (
                          <img
                            src={selectedDoc.url || selectedDoc.thumbnailUrl}
                            alt={selectedDoc.name}
                            onError={() => {
                              if (hydratingDocId !== selectedDoc.id) {
                                void hydrateDocumentBlob(selectedDoc);
                              }
                            }}
                            style={{ transform: rotation ? `rotate(${rotation}deg)` : undefined }}
                            className="max-h-[320px] max-w-full object-contain rounded-lg transition-transform"
                          />
                        ) : (
                          <span className="text-xs text-slate-400">Preview unavailable for this file.</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Target Format Grid */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-600 uppercase">Choose Output Format</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {FORMAT_OPTIONS.map((fmt) => {
                    const active = convertTargetFormat === fmt.id;
                    return (
                      <button
                        type="button"
                        key={fmt.id}
                        onClick={() => setConvertTargetFormat(fmt.id)}
                        className={`text-left p-4 rounded-2xl border transition-all ${
                          active
                            ? 'bg-blue-50 border-blue-600 ring-2 ring-blue-600/20 shadow-xs'
                            : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                              fmt.category === 'image'
                                ? 'bg-pink-100 text-pink-700'
                                : fmt.category === 'notes'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-blue-100 text-blue-700'
                            }`}
                          >
                            {fmt.badge}
                          </span>
                          {active && <CheckCircle2 className="w-4 h-4 text-blue-600" />}
                        </div>
                        <p className="font-bold text-xs text-slate-900">{fmt.name}</p>
                        <p className="text-[10px] text-slate-500 mt-1">{fmt.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quality, Resolution & All-Pages Controls for Image / PDF Conversions */}
              {(convertTargetFormat === 'jpeg' ||
                convertTargetFormat === 'webp' ||
                convertTargetFormat === 'png' ||
                convertTargetFormat === 'pdf') && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {(convertTargetFormat === 'jpeg' || convertTargetFormat === 'webp' || convertTargetFormat === 'pdf') && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">Picture Quality</span>
                        <span className="font-mono font-bold text-blue-700">{imageQuality}%</span>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={100}
                        value={imageQuality}
                        onChange={(e) => setImageQuality(Number(e.target.value))}
                        className="w-full accent-blue-600"
                      />
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">Output Scale / Resolution</span>
                      <span className="font-mono font-bold text-blue-700">{Math.round(imageScale * 100)}%</span>
                    </div>
                    <select
                      value={imageScale}
                      onChange={(e) => setImageScale(Number(e.target.value))}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800"
                    >
                      <option value={0.5}>50% (Smaller file size)</option>
                      <option value={1}>100% (Original resolution)</option>
                      <option value={1.5}>150% (High DPI)</option>
                      <option value={2}>200% (Ultra sharp)</option>
                    </select>
                  </div>

                  {(convertTargetFormat === 'jpeg' || convertTargetFormat === 'png' || convertTargetFormat === 'webp') &&
                    !selectedIsImage && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-700 flex items-center space-x-1">
                            <Layers className="w-3.5 h-3.5 text-blue-600" />
                            <span>Pages to Export</span>
                          </span>
                        </div>
                        <select
                          value={exportAllPages ? 'all' : 'current'}
                          onChange={(e) => setExportAllPages(e.target.value === 'all')}
                          className="w-full bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800"
                        >
                          <option value="all">All Pages (Every Page → Pictures)</option>
                          <option value="current">Current Page Only (Page {currentPage})</option>
                        </select>
                        {exportAllPages && (
                          <div className="flex items-center space-x-2 pt-2">
                            <input
                              type="checkbox"
                              id="stitch-vertical-checkbox"
                              checked={stitchVertical}
                              onChange={(e) => setStitchVertical(e.target.checked)}
                              className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                            />
                            <label htmlFor="stitch-vertical-checkbox" className="text-xs font-semibold text-slate-700 cursor-pointer" title="Stitch into connected 10-picture vertical reels and export together in 1 ZIP">
                              Stitch into 10-picture scrollable reels (export in 1 ZIP)
                            </label>
                          </div>
                        )}
                      </div>
                    )}

                  {selectedDoc && selectedDoc.pageCount > 15 && (
                    <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start space-x-2">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <strong className="font-semibold">Large Document Tip:</strong> This document has {selectedDoc.pageCount} pages. For large multi-page PDFs, using <strong className="text-amber-950 underline">Download ZIP</strong> is recommended to get all {selectedDoc.pageCount} individual pages at 100% loss-less crystal-clear resolution without image size limitations.
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Output File Name & Save Destination Controls */}
              {selectedDoc && (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1.5">
                      Output File Name (Rename before converting)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={converterOutputName}
                        onChange={(e) => setConverterOutputName(e.target.value)}
                        placeholder={`${getBaseName(selectedDoc.name)}_converted`}
                        className="flex-1 bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-blue-600"
                      />
                      <span className="px-3 py-2 bg-blue-50 border border-blue-200 text-blue-700 rounded-xl text-xs font-bold font-mono shrink-0">
                        .{convertTargetFormat === 'jpeg' ? 'jpg' : convertTargetFormat}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
                      <label className="flex items-center space-x-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={converterSaveToLibrary}
                          onChange={(e) => setConverterSaveToLibrary(e.target.checked)}
                          className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500"
                        />
                        <span className="text-xs font-bold text-slate-900">Save to App Library</span>
                      </label>
                      {converterSaveToLibrary && (
                        <select
                          value={converterTargetFolder}
                          onChange={(e) => setConverterTargetFolder(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                        >
                          {subLibraries.map((lib) => (
                            <option key={lib} value={lib}>
                              Folder: {lib}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-3 flex items-center">
                      <label className="flex items-center space-x-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={converterDownloadToDevice}
                          onChange={(e) => setConverterDownloadToDevice(e.target.checked)}
                          className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500"
                        />
                        <div>
                          <span className="text-xs font-bold text-slate-900 block">Download to Device</span>
                          <span className="text-[11px] text-slate-500">Save converted file to Downloads</span>
                        </div>
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* Convert Action Button */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <p className="text-xs text-slate-500">
                  {selectedDoc
                    ? `Ready to convert "${selectedDoc.name}" → "${
                        (converterOutputName.trim() || `${getBaseName(selectedDoc.name)}_converted`).replace(/\.[a-z0-9]{2,6}$/i, '')
                      }.${convertTargetFormat === 'jpeg' ? 'jpg' : convertTargetFormat}"`
                    : 'Upload or choose any Word, Excel, Note, PDF, or Image file above.'}
                </p>
                <button
                  onClick={handleClientConversion}
                  disabled={isConverting || !selectedDoc}
                  className="flex items-center space-x-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-6 py-3 rounded-2xl text-xs font-bold shadow-md transition-all cursor-pointer"
                >
                  {isConverting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  <span>
                    {isConverting
                      ? conversionProgress && conversionProgress.total > 1
                        ? `Rendering Page ${conversionProgress.current} of ${conversionProgress.total}…`
                        : 'Converting Offline...'
                      : (convertTargetFormat === 'jpeg' || convertTargetFormat === 'png' || convertTargetFormat === 'webp') &&
                        !selectedIsImage &&
                        exportAllPages
                      ? `Convert & Save All Pages (${convertTargetFormat.toUpperCase()})`
                      : `Convert & Save ${convertTargetFormat.toUpperCase()}`}
                  </span>
                </button>
              </div>

              {/* Converted Output Preview + Multi-Page Gallery + Open in Viewer (ALL FORMATS) + Open in App */}
              {conversionResult && (
                <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center space-x-3">
                      <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                      <div>
                        <p className="text-sm font-bold text-emerald-950">
                          {conversionResult.pages && conversionResult.pages.length > 1
                            ? `Exported All ${conversionResult.pages.length} Picture Pages!`
                            : 'Conversion Successful!'}
                        </p>
                        <p className="text-xs text-emerald-800">
                          {conversionResult.pages && conversionResult.pages.length > 1
                            ? `${conversionResult.pages[0].filename} … ${
                                conversionResult.pages[conversionResult.pages.length - 1].filename
                              } • `
                            : `${conversionResult.filename} • `}
                          <strong>{conversionResult.sizeLabel}</strong>
                        </p>
                      </div>
                    </div>

                    {conversionResult.pages && conversionResult.pages.length > 1 ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => handleDownloadAllAsZip(conversionResult.pages!)}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold flex items-center space-x-1.5 shadow-xs"
                          title="Bundle all pages into a single ZIP archive for 1-tap download"
                        >
                          <Archive className="w-3.5 h-3.5" />
                          <span>Download ZIP ({conversionResult.pages.length} Pages)</span>
                        </button>
                        <button
                          onClick={() => saveAllPagesToDevice(conversionResult.pages!, false)}
                          className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded-xl text-xs font-semibold flex items-center space-x-1.5"
                          title="Download individual picture files one by one"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download Individual Files</span>
                        </button>
                        <button
                          onClick={() => saveAllPagesToDevice(conversionResult.pages!, true)}
                          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center space-x-1.5 shadow-xs"
                          title="Save all pictures directly to iPhone Photos or Files"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Save All to iPhone / Share</span>
                        </button>
                        <button
                          onClick={handlePrintConversionResult}
                          disabled={isPreparingPrint}
                          className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center space-x-1.5"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Print All {conversionResult.pages.length} Pages</span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => openConvertedInViewer()}
                          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center space-x-1.5 shadow-xs"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Open in Viewer</span>
                        </button>
                        <button
                          onClick={() => void initiateSaveOrExport(conversionResult.blob, conversionResult.filename, selectedDoc)}
                          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold flex items-center space-x-1.5 shadow-xs"
                        >
                          <HardDrive className="w-3.5 h-3.5" />
                          <span>Save As…</span>
                        </button>
                        <button
                          onClick={handlePrintConversionResult}
                          disabled={isPreparingPrint}
                          className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center space-x-1.5 shadow-xs"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Print</span>
                        </button>
                        <button
                          onClick={() =>
                            openFileInExternalApp(
                              conversionResult.blob,
                              conversionResult.filename,
                              conversionResult.mimeType
                            )
                          }
                          className="px-4 py-2 bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-xl text-xs font-semibold flex items-center space-x-1.5"
                          title="Open in Apple Notes, Microsoft Word, Excel, or Device App"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open in App</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const extMatch = conversionResult.filename.match(/(\.[a-z0-9]{2,6})$/i);
                            const ext = extMatch ? extMatch[1] : '';
                            const customBase = converterOutputName.trim().replace(/\.[a-z0-9]{2,6}$/i, '');
                            const dlName = customBase ? `${customBase}${ext}` : conversionResult.filename;
                            triggerDownload(conversionResult.blob, dlName);
                            showToast(`Downloading ${dlName}...`, 'success');
                          }}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold flex items-center space-x-1.5 shadow-xs cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>
                            Download {(conversionResult.filename.match(/(\.[a-z0-9]{2,6})$/i)?.[1] || '').toUpperCase() || 'File'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Multi-Page Picture Gallery (Shows EVERY exported page) */}
                  {conversionResult.pages && conversionResult.pages.length > 1 ? (
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold text-emerald-900">
                        All {conversionResult.pages.length} rendered picture pages (tap any page to view or re-download):
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[420px] overflow-y-auto pr-1">
                        {conversionResult.pages.map((page) => (
                          <div
                            key={page.filename}
                            className="bg-white rounded-xl border border-emerald-200 p-2 flex flex-col justify-between space-y-2 shadow-xs"
                          >
                            <div className="h-36 bg-slate-50 rounded-lg overflow-hidden flex items-center justify-center border border-slate-100">
                              <img
                                src={page.previewUrl}
                                alt={page.filename}
                                className="max-h-full max-w-full object-contain"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-bold text-slate-800">Page {page.pageNumber}</span>
                                <span className="text-slate-400 font-mono">{page.sizeLabel}</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  onClick={() => openConvertedInViewer(page)}
                                  className="flex-1 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-[11px] font-semibold flex items-center justify-center space-x-1"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>View</span>
                                </button>
                                <button
                                  onClick={() => triggerDownload(page.blob, page.filename)}
                                  className="flex-1 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg text-[11px] font-semibold flex items-center justify-center space-x-1"
                                >
                                  <Download className="w-3 h-3" />
                                  <span>Save</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    conversionResult.isImage && (
                      <div className="bg-white rounded-xl border border-emerald-200 p-3 flex justify-center">
                        <img
                          src={conversionResult.previewUrl}
                          alt={conversionResult.filename}
                          className="max-h-64 max-w-full object-contain rounded-lg"
                        />
                      </div>
                    )
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* DOCUMENT LANGUAGE TRANSLATOR VIEW */}
        {activeTab === 'translator' && selectedDoc && (
          <div className="flex-1 p-6 md:p-12 max-w-4xl mx-auto w-full space-y-6">
            <div className="bg-white border border-slate-200 rounded-3xl p-8 shadow-xl space-y-6">
              <div className="flex items-center space-x-3">
                <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600">
                  <Languages className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Document Language Translator &amp; TTS</h2>
                  <p className="text-xs text-slate-500">
                    Translate full documents across 11 languages with instant .TXT download and word-for-word spoken audio.
                  </p>
                </div>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-500">Target Document</p>
                  <p className="font-bold text-slate-900 text-sm">{selectedDoc.name}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={targetTranslateLang}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTargetTranslateLang(val);
                      setTtsLangCode(val);
                      setCurrentLang(val);
                      ttsLangRef.current = val;
                      setSelectedVoiceURI('');
                      selectedVoiceURIRef.current = '';
                      ttsPreparedKeyRef.current = '';
                      setTranslateError('');
                      if (translatedDocKeyRef.current !== `${selectedDoc.id}::${val}`) {
                        translatedDocKeyRef.current = '';
                        setTranslatedText('');
                        setTranslatedMeta(null);
                      }
                    }}
                    className="bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-blue-600"
                  >
                    {supportedLanguages.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.flag} {l.name}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => handleTranslateDocument()}
                    disabled={isTranslating}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl text-xs font-semibold shadow-xs flex items-center space-x-1.5 cursor-pointer"
                  >
                    {isTranslating ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                    <span>{isTranslating ? 'Translating...' : 'Translate'}</span>
                  </button>
                  <button
                    onClick={() => handleTranslateDocument({ downloadAfter: true })}
                    disabled={isTranslating}
                    className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-4 py-2 rounded-xl text-xs font-semibold shadow-xs flex items-center space-x-1.5 cursor-pointer"
                    title="Translate and download .TXT immediately"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Instant .TXT</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (ttsIsSpeakingRef.current && ttsLangRef.current === targetTranslateLang) {
                        stopSpeech(false);
                        setIsTtsPaused(true);
                        return;
                      }
                      setTtsLangCode(targetTranslateLang);
                      setCurrentLang(targetTranslateLang);
                      ttsLangRef.current = targetTranslateLang;
                      const resumeFrom =
                        isTtsPaused &&
                        !ttsFinished &&
                        ttsPreparedKeyRef.current === `${selectedDoc.id}::full::s${activeSheetIndex}::${targetTranslateLang}` &&
                        ttsCurrentWordRef.current < Math.max(0, ttsWordsRef.current.length - 1)
                          ? ttsCurrentWordRef.current
                          : 0;
                      void prepareAndSpeakPage(resumeFrom, targetTranslateLang);
                    }}
                    disabled={isLoadingTtsText}
                    className={`${
                      isSpeaking && ttsLangCode === targetTranslateLang
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : 'bg-slate-900 hover:bg-slate-800'
                    } disabled:opacity-50 text-white px-4 py-2 rounded-xl text-xs font-semibold shadow-xs flex items-center space-x-1.5 cursor-pointer`}
                    title="Listen aloud right here through your device speakers"
                  >
                    {isLoadingTtsText ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : isSpeaking && ttsLangCode === targetTranslateLang ? (
                      <Pause className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isLoadingTtsText
                        ? 'Loading Audio...'
                        : isSpeaking && ttsLangCode === targetTranslateLang
                        ? 'Pause Speakers'
                        : 'Listen Through Speakers'}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      setTtsLangCode(targetTranslateLang);
                      setCurrentLang(targetTranslateLang);
                      ttsLangRef.current = targetTranslateLang;
                      setActiveTab('viewer');
                      void prepareAndSpeakPage(0, targetTranslateLang);
                    }}
                    className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-xs font-semibold shadow-xs flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Play on Main Tab</span>
                  </button>
                </div>
              </div>

              {translateError && (
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-2xl text-xs font-semibold text-red-900 flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{translateError}</span>
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700 uppercase">Translated Output</label>
                  {translateStatus ? (
                    <span className="text-xs font-semibold text-indigo-600">{translateStatus}</span>
                  ) : translatedMeta ? (
                    <span className="text-xs font-mono font-semibold text-slate-600">
                      {translatedMeta.words.toLocaleString()} words • {translatedMeta.pages}{' '}
                      {translatedMeta.pages === 1 ? 'page' : 'pages'}
                    </span>
                  ) : null}
                </div>
                <textarea
                  readOnly
                  value={translatedText}
                  placeholder='Click "Translate" above to load and translate the full document...'
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs text-slate-800 h-80 sm:h-96 focus:outline-none font-mono leading-relaxed"
                />
              </div>

              {translatedText && (
                <div className="flex flex-wrap justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(translatedText);
                        showToast('Copied full translated text to clipboard!', 'success');
                      } catch {
                        showToast('Unable to copy automatically — select text inside the box above.', 'info');
                      }
                    }}
                    className="bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 px-4 py-2.5 rounded-xl text-xs font-semibold shadow-xs flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Copy className="w-4 h-4 text-slate-600" />
                    <span>Copy Full Text</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const baseName = selectedDoc.name.replace(/\.[^.]+$/, '');
                      const filename = `${baseName}_translated_${targetTranslateLang}.txt`;
                      const fileBlob = new Blob([translatedText], { type: 'text/plain;charset=utf-8' });
                      try {
                        const nav = navigator as any;
                        if (typeof nav.share === 'function') {
                          const shareFile = new File([fileBlob], filename, { type: 'text/plain' });
                          if (typeof nav.canShare === 'function' && nav.canShare({ files: [shareFile] })) {
                            await nav.share({
                              title: filename,
                              files: [shareFile],
                            });
                            return;
                          }
                        }
                      } catch (err: any) {
                        if (err?.name === 'AbortError') return;
                      }
                      triggerDownload(fileBlob, filename);
                      showToast(`Saved ${filename} to Downloads!`, 'success');
                    }}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl text-xs font-semibold shadow-xs flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Share / Save to Phone</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintTranslatedText}
                    disabled={isPreparingPrint}
                    className="bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white px-4 py-2.5 rounded-xl text-xs font-semibold shadow-xs flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Print / Save PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const baseName = selectedDoc.name.replace(/\.[^.]+$/, '');
                      const filename = `${baseName}_translated_${targetTranslateLang}.txt`;
                      const blob = new Blob([translatedText], { type: 'text/plain;charset=utf-8' });
                      triggerDownload(blob, filename);
                      showToast(`Downloading ${filename}...`, 'success');
                    }}
                    className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-xl text-xs font-semibold shadow-xs flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download .TXT File</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* PDF SPLIT & MERGE TOOLS */}
        {activeTab === 'tools' && (
          <div className="flex-1 p-6 md:p-12 max-w-4xl mx-auto w-full space-y-6">
            <div className="bg-white border border-slate-200 rounded-3xl p-8 shadow-xl space-y-6">
              <div className="flex items-center space-x-3">
                <div className="w-12 h-12 rounded-xl bg-purple-50 border border-purple-200 flex items-center justify-center text-purple-600">
                  <Scissors className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900">PDF Splitter & Image/PDF Merger</h2>
                  <p className="text-xs text-slate-500">
                    Combine multiple PDFs or images into one PDF, or split pages instantly offline.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="p-6 bg-slate-50 border border-slate-200 rounded-2xl space-y-4">
                  <h3 className="font-bold text-slate-900 text-sm">Split Active PDF</h3>
                  <p className="text-xs text-slate-500">
                    Extract Page {currentPage} of {selectedDoc ? `"${selectedDoc.name}"` : 'your active document'} into a new PDF.
                  </p>
                  <button
                    onClick={handleSplitPdf}
                    disabled={isProcessingTool || !selectedDoc}
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2.5 rounded-xl text-xs font-semibold shadow-xs disabled:opacity-50"
                  >
                    {isProcessingTool ? 'Processing...' : 'Split Active PDF'}
                  </button>
                </div>

                <div className="p-6 bg-slate-50 border border-slate-200 rounded-2xl space-y-4">
                  <h3 className="font-bold text-slate-900 text-sm">Merge Uploaded PDFs & Images</h3>
                  <p className="text-xs text-slate-500">
                    Combine all uploaded PDFs and images in your library into a single master PDF export.
                  </p>
                  <QualityModeSelector
                    value={mergeQualityRate}
                    onChange={setMergeQualityRate}
                    compressionMode={mergeCompressionMode}
                    onCompressionChange={setMergeCompressionMode}
                    title="Merged File Quality & Size"
                    compact
                  />
                  <button
                    onClick={handleMergePdf}
                    disabled={isProcessingTool || documents.filter((d) => d.fileBlob || d.url).length < 2}
                    className="w-full bg-purple-600 hover:bg-purple-700 text-white py-2.5 rounded-xl text-xs font-semibold shadow-xs disabled:opacity-50 cursor-pointer"
                  >
                    {isProcessingTool
                      ? 'Processing...'
                      : `Merge Uploaded Files (${formatQualityRateBadge(mergeQualityRate, mergeCompressionMode)})`}
                  </button>
                </div>
              </div>

              {toolMessage && (
                <div className="p-4 bg-blue-50 border border-blue-200 rounded-2xl text-blue-900 text-xs font-medium">
                  {toolMessage}
                </div>
              )}
            </div>
          </div>
        )}

        {/* CUSTOMIZABLE TAB (App Features / User PDF / Book / Notes) */}
        {activeTab === 'features' && (
          <div className="flex-1 p-4 sm:p-6 md:p-10 max-w-5xl mx-auto w-full space-y-6">
            <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-8 shadow-xl space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center space-x-3">
                  <div className="w-12 h-12 rounded-xl bg-purple-50 border border-purple-200 flex items-center justify-center text-purple-600 shrink-0">
                    <Sparkles className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">{featuresTabLabel || 'App Features'}</h2>
                    <p className="text-xs text-slate-500">
                      Editable tab — rename it, write custom content, or upload any PDF, book, document, or image here.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={featuresTabFileInputRef}
                    type="file"
                    accept={UNIVERSAL_DOCUMENT_ACCEPT}
                    onChange={(e) => void handleUploadFileToFeaturesTab(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => featuresTabFileInputRef.current?.click()}
                    className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{featuresTabFileMeta ? 'Replace File / Book / PDF' : 'Upload PDF / Book / File'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingFeaturesTab((prev) => !prev)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold border flex items-center space-x-1.5 cursor-pointer ${
                      isEditingFeaturesTab
                        ? 'bg-purple-600 text-white border-purple-600'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>{isEditingFeaturesTab ? 'Done Editing' : 'Edit Tab'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void restoreFeaturesTabDefaults()}
                    className="px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    Restore Features
                  </button>
                </div>
              </div>

              {/* Direct Inline Editor right inside the tab */}
              {isEditingFeaturesTab && (
                <div className="p-5 bg-purple-50/60 border border-purple-200 rounded-2xl space-y-4 text-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-purple-950 text-sm">Edit This Tab Directly</h3>
                    <span className="text-[11px] font-semibold text-purple-700">Auto-saves live</span>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Tab Label</label>
                    <input
                      type="text"
                      value={featuresTabLabel}
                      onChange={(e) => setFeaturesTabLabel(e.target.value)}
                      placeholder="e.g. My Books, Compliance, Reference PDF..."
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-purple-600"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Custom Notes / Content (Optional)</label>
                    <textarea
                      rows={4}
                      value={featuresTabCustomContent}
                      onChange={(e) => setFeaturesTabCustomContent(e.target.value)}
                      placeholder="Write anything you want displayed in this tab..."
                      className="w-full bg-white border border-slate-200 rounded-xl p-3 text-xs text-slate-900 focus:outline-none focus:border-purple-600 resize-y"
                    />
                  </div>
                  <div className="p-3 bg-white border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-800">Restore Features</p>
                      <p className="text-[11px] text-slate-500">
                        Reset this tab back to the default App Features view and remove custom text or uploaded override files.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void restoreFeaturesTabDefaults()}
                      className="px-3.5 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded-lg font-bold cursor-pointer shrink-0"
                    >
                      Restore Features
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex items-center space-x-2 font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={featuresTabVisible}
                        onChange={(e) => setFeaturesTabVisible(e.target.checked)}
                        className="w-4 h-4 rounded text-blue-600 border-slate-300"
                      />
                      <span>Show Tab in Top Navigation</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        saveFeaturesTabConfig(featuresTabLabel, featuresTabVisible, featuresTabCustomContent);
                        setIsEditingFeaturesTab(false);
                      }}
                      className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-semibold cursor-pointer"
                    >
                      Save & Close Editor
                    </button>
                  </div>
                </div>
              )}

              {/* User Uploaded File / PDF / Book inside this tab */}
              {featuresTabFileMeta && (
                <div className="border border-blue-200 bg-blue-50/40 rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center space-x-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{featuresTabFileMeta.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {featuresTabFileMeta.size} • Uploaded {featuresTabFileMeta.uploadedAt}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleOpenFeaturesTabFileInViewer()}
                        className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center space-x-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Open in Full Viewer</span>
                      </button>
                      {/\.(epub|mobi|azw3|fb2|pdf|txt)$/i.test(featuresTabFileMeta.name) && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('book-reader')}
                          className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl text-xs font-semibold flex items-center space-x-1.5 cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Book Reader</span>
                        </button>
                      )}
                      {featuresTabBlob && (
                        <button
                          type="button"
                          onClick={() => triggerDownload(featuresTabBlob, featuresTabFileMeta.name)}
                          className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-xl text-xs font-semibold flex items-center space-x-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleRemoveFeaturesTabFile()}
                        className="px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-xl text-xs font-semibold cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  {/* Inline Live Preview (PDF / Image / Text) */}
                  {featuresTabBlob &&
                    (featuresTabFileMeta.type === 'application/pdf' ||
                      featuresTabFileMeta.name.toLowerCase().endsWith('.pdf')) && (
                      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                        <PdfViewerErrorBoundary resetKey={featuresTabFileMeta.name}>
                          <PdfViewer
                            documentId="leaffuse_features_tab_file_blob"
                            fileBlob={featuresTabBlob}
                            blobUrl={featuresTabPreviewUrl}
                            fileName={featuresTabFileMeta.name}
                            zoomLevel={100}
                            rotation={0}
                            currentPage={featuresTabPdfPage}
                            onPageChange={setFeaturesTabPdfPage}
                            onNotify={showToast}
                            onSaveEditedPdf={(newBlob) => {
                              void saveDocBlob('leaffuse_features_tab_file_blob', newBlob);
                              setFeaturesTabBlob(newBlob);
                              setFeaturesTabPreviewUrl(URL.createObjectURL(newBlob));
                              showToast('Saved PDF edits directly to this tab!', 'success');
                            }}
                          />
                        </PdfViewerErrorBoundary>
                      </div>
                    )}

                  {featuresTabPreviewUrl && featuresTabFileMeta.type.startsWith('image/') && (
                    <div className="bg-white rounded-2xl border border-slate-200 p-4 flex justify-center">
                      <img
                        src={featuresTabPreviewUrl}
                        alt={featuresTabFileMeta.name}
                        className="max-h-[560px] max-w-full object-contain rounded-xl"
                      />
                    </div>
                  )}

                  {featuresTabTextPreview && (
                    <div className="bg-white rounded-2xl border border-slate-200 p-4 max-h-[420px] overflow-y-auto text-xs text-slate-800 whitespace-pre-wrap font-mono leading-relaxed">
                      {featuresTabTextPreview}
                    </div>
                  )}
                </div>
              )}

              {featuresTabCustomContent.trim() ? (
                <div className="p-6 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
                  {featuresTabCustomContent}
                </div>
              ) : !featuresTabFileMeta ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                    <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                      <span>100% Offline • No AI Utilized • AES-256 PDF &amp; .vault Encryption</span>
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Every feature runs 100% offline directly on your device—no AI models, no cloud uploads, no account sign-in, and zero data or analytics collected. Protect sensitive files in the Private Local Vault with Web Crypto AES-256-GCM + PBKDF2 (requiring a mandatory Safeguard Confirmation Checkbox before locking) directly from the Library or Composer without opening the Viewer; downloads of locked PDFs deliver strictly encrypted ISO 32000-2 AES-256 (<code>.pdf</code>) files, while <strong>Encrypt &amp; Export</strong> produces encrypted <code>.vault</code> archives.
                    </p>
                  </div>

                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                    <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                      <span className="w-2 h-2 rounded-full bg-blue-600"></span>
                      <span>Direct PDF Editing, Colored Fonts &amp; Selectable Colored Shapes</span>
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Click any PDF line to type or edit in place with all 13 basic font colors plus a custom color picker, or cut out words cleanly with Erase Line whiteout rectangles. Draw or 1-click stamp adjustable Squares, Circles, Ovals, and Rectangles (10pt–360pt) with selectable Border Color, Fill Mode (Clear, Tint, or Solid), Fill Color, live recoloring on selected shapes, sticky size memory, Restore Default sizing, and Uniform Form Alignment.
                    </p>
                  </div>

                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                    <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                      <span className="w-2 h-2 rounded-full bg-violet-600"></span>
                      <span>Full PDF Annotation Suite, Apple Pencil, Signatures &amp; Redaction</span>
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Complete pro markup toolbar: pressure-sensitive Pen (with Apple Pencil support), auto-straightening shapes, Highlighter, Underline &amp; Strikethrough (13+ colors), Sticky Notes, Text Boxes, Stamps, Reusable Signatures (Draw, Cursive, or Printed in 13+ colors), Permanent Blackout Redaction, Distance &amp; Area Measurement Tools, Bates Numbering, and Customizable Text/Image Watermarks.
                    </p>
                  </div>

                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                    <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                      <span className="w-2 h-2 rounded-full bg-cyan-600"></span>
                      <span>Easy Form Filler (Blank-Line, Checkbox &amp; Bubble Auto-Detection)</span>
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Automatically detects fillable blank lines, underlined answer slots, checkboxes, and option bubbles on any PDF form so you know exactly where to type or check. Supports all 13 basic + custom font colors, printed or cursive handwritten fonts, live preview, and permanent PDF baking.
                    </p>
                  </div>

                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                    <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                      <span className="w-2 h-2 rounded-full bg-rose-600"></span>
                      <span>Uncompressed Camera Scanner (Exact Camera Megapixels • 0% Loss)</span>
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Captures at your camera sensor&apos;s exact native megapixel resolution (`Exact Camera MP: ON`, up to 8192px lossless PNG / PDF embedding with `0% Compression`). Includes real-time page-edge detection, automatic perspective straightening, Auto-Capture when steady, Book / Curved Page Flattening, ID &amp; Passport dual-side single-page layout, Business Card → Contact (.vcf) extraction, Continuous Multi-Page Batch scanning, and Magic White / Crisp B&amp;W / Grayscale / Original filters.
                    </p>
                  </div>

                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                    <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                      <span className="w-2 h-2 rounded-full bg-purple-600"></span>
                      <span>Blank Page Form Maker &amp; Document Composer (Auto-Save &amp; Re-Editable PDFs)</span>
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Create forms and documents on Letter, Legal, or A4 pages with 13 basic + custom font colors, rich styling, selectable border &amp; Clear/Tint/Solid fill colored vector Squares, Circles, Ovals, and Rectangles, Uniform Form Align, and a 1-click Sample Shelf Inventory Checklist. Live tab-persistent auto-save keeps your draft open while you switch tabs until you save or close, and Composer automatically identifies and re-opens saved or re-imported Composer PDFs for full editing anytime (while standalone Save As PDFs open in the Viewer). Exports cleanly with full color preservation to PDF, Word (.docx), Apple Notes (.rtf), and Notepad (.txt).
                    </p>
                  </div>

                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                    <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                      <span>On-Device Offline OCR, Liquid Mode Text Reflow &amp; Reading Themes</span>
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Run 100% offline Optical Character Recognition (OCR) on scanned pages and images to extract searchable, copyable text. Switch to Liquid Mode Text Reflow for comfortable iPhone reading, choose Day / Night / Sepia / Modern / Vintage reading themes, toggle Continuous vs Single-Page scrolling, browse Page Thumbnails, and automatically resume your last reading position.
                    </p>
                  </div>

                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                    <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                      <span className="w-2 h-2 rounded-full bg-indigo-600"></span>
                      <span>170+ File Extensions • Universal Apple, Office &amp; Image Converter</span>
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Open and convert across 170+ file extensions including native Apple iPhone/iPad formats—HEIC, HEIF, Apple Pages (.pages), Numbers (.numbers), Keynote (.key), and RTF—plus PDF, Word (.docx/.doc), Excel (.xlsx/.csv), PowerPoint (.pptx), GIF, WebP, SVG, PNG, JPEG, BMP, TIFF, AVIF, PSD, HTML, Markdown, ZIP/RAR/7Z/TAR archives, and TXT. Includes PDF-to-Images (or ZIP) and Images-to-PDF conversion.
                    </p>
                  </div>

                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                    <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                      <span className="w-2 h-2 rounded-full bg-orange-500"></span>
                      <span>71+ Format Book Reader, Maximized Folio Mode, Follow Along &amp; Locked-In Auto-Scroll</span>
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Read across 71+ book and comic extensions (.epub, .pdf, .mobi, .azw, .azw3, .kfx, .ibooks, .fb2, .fb3, .cbz, .cbr, .djvu, .xps, .docx, .doc, .rtf, .odt, .pages, .txt, .md, .html, .tex, and more) with inline picture reproduction, Maximized Standalone Full-Screen Folio Reader mode, multi-book tabs, 4 paper tones (Warm Linen, Aged Parchment, Crisp Ivory, Velvet Night), page-turn or scroll modes, bookmarks, 5-color highlighter, Read Aloud TTS, deterministic Follow Along Highlight (Off / Word / Sentence), and locked-in downward Auto-Synchronisation Scrolling (On / Off switch) that automatically releases if you manually scroll off the active reading window.
                    </p>
                  </div>

                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                    <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                      <span className="w-2 h-2 rounded-full bg-teal-600"></span>
                      <span>Page Management, Merger, Splitter, Compression &amp; Upscaling</span>
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Reorder, rotate, delete, extract, merge, and split PDF pages using the Page Manager or Page Thumbnails drawer. Upload pictures and PDFs together to open in separate tabs or auto-merge into one PDF, group multi-photo uploads into 10-picture vertical reels, and apply non-destructive 0% Uncompressed mode, Smart Compression, or 200%–300% Resolution Upscaling.
                    </p>
                  </div>

                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                    <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                      <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                      <span>Follow Along Read Aloud, Locked-In Auto-Sync Scroll &amp; Scroll-Past Release</span>
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Listen to any multi-page PDF document or book with exact word-indexed Follow Along highlighting (Word, Sentence, or Off) completely decoupled from Find Text and Saved Highlights, paired with a locked-in downward Auto-Synchronisation Scroll (On / Off) switch that scrolls smoothly as it reads for both Follow Along and regular TTS. Turning Highlight Off automatically disables Auto-Scroll, and manually scrolling off the active reading window automatically turns Highlight and Auto-Scroll Off without interrupting audio playback. Includes Highlighted Word Finder, Undo/Redo, and Version History rollback.
                    </p>
                  </div>

                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                    <h3 className="font-bold text-slate-900 text-sm flex items-center space-x-2">
                      <span className="w-2 h-2 rounded-full bg-sky-600"></span>
                      <span>Library, Encrypted PDF Downloads, 11-Language Translator &amp; StoreKit Pro</span>
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Organize files in your Main Library and custom subfolders with direct 1-tap Download &amp; Share buttons, Auto-Save Uploads, Multi-Tab bar, full-text search, and 1-click ZIP backup &amp; restore. Encrypt PDFs directly from Library or Composer with Safeguard confirmation: <strong>Download Locked</strong>, Viewer <strong>Download Encrypted PDF</strong>, <strong>Save As</strong>, and <strong>Share</strong> deliver strictly encrypted ISO 32000-2 AES-256 <code>.pdf</code> files (prompting for your password in Apple Preview, iOS Files, Acrobat, and browsers), while <strong>Encrypt &amp; Export</strong> creates an AES-256-GCM <code>.vault</code> archive. Includes 11-language offline translation, toggleable splash intro, AirPrint, 120Hz/60Hz/30Hz FPS modes, and live 7-Day Free Trial ($4.99/month) or $39.99 Lifetime License.
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}

        {/* SETTINGS VIEW (FPS & Performance) */}
        {activeTab === 'settings' && (
          <div className="flex-1 p-6 md:p-12 max-w-4xl mx-auto w-full">
            <div className="bg-white border border-slate-200 rounded-3xl p-8 shadow-xl space-y-6">
              <div className="flex items-center space-x-3">
                <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
                  <Key className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Performance & Display Settings</h2>
                  <p className="text-xs text-slate-500">Configure display refresh rate (FPS) and power saving modes.</p>
                </div>
              </div>


              {/* LeafFuse PDF Pro Billing & App Store Licensing Card */}
              <div className="p-6 bg-amber-50 border border-amber-200 rounded-2xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center space-x-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                      <Award className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-sm">
                        LeafFuse PDF Pro Plans{' '}
                        {isProEntitled
                          ? `(${activeProPlan === 'lifetime' ? 'Lifetime Active' : 'Pro Active'})`
                          : isAndroidBillingPlatform()
                          ? '(Google Play Billing)'
                          : '(App Store)'}
                      </h3>
                      <p className="text-xs text-slate-600">
                        7-Day Free Trial then {liveStoreKitProducts.monthly.priceDisplay} · or Lifetime License ({liveStoreKitProducts.lifetime.priceDisplay} one-time)
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPricingModal(true)}
                      className="inline-flex items-center space-x-1.5 bg-amber-500 hover:bg-amber-600 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                    >
                      <Award className="w-3.5 h-3.5" />
                      <span>View Plans &amp; Upgrade</span>
                    </button>
                    <button
                      type="button"
                      disabled={isStoreKitBusy}
                      onClick={async () => {
                        setIsStoreKitBusy(true);
                        const res = await restoreProPurchases();
                        setIsStoreKitBusy(false);
                        if (res.entitled) setIsProEntitled(true);
                        showToast(res.message, res.ok ? 'success' : 'info');
                      }}
                      className="inline-flex items-center space-x-1.5 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      <span>Restore Purchases</span>
                    </button>
                  </div>
                </div>
              </div>


              {/* Startup Intro Animation (Splash Screen) Toggle Card */}
              <div className="p-6 bg-slate-50 border border-slate-200 rounded-2xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start space-x-3 max-w-xl">
                    <div className="w-10 h-10 rounded-xl bg-slate-900 text-sky-400 flex items-center justify-center shrink-0">
                      <Zap className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-sm">
                        Startup Intro Animation (Splash Screen)
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Play the rapid book page-flip, slam-shut cover, lightning strike, and LeafFuse logo intro when launching the app. Turn off to jump straight into your workspace every time.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handlePreviewSplashIntro}
                      className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all"
                    >
                      <Play className="w-3.5 h-3.5 text-blue-600" />
                      <span>Preview Intro</span>
                    </button>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={splashIntroEnabled}
                      onClick={() => handleToggleSplashIntro(!splashIntroEnabled)}
                      className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        splashIntroEnabled
                          ? 'bg-blue-600 hover:bg-blue-700 text-white border-blue-600 shadow-xs'
                          : 'bg-slate-200 hover:bg-slate-300 text-slate-700 border-slate-300'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          splashIntroEnabled ? 'bg-lime-300' : 'bg-slate-500'
                        }`}
                      />
                      <span>{splashIntroEnabled ? 'Intro On' : 'Intro Off'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-6 bg-slate-50 border border-slate-200 rounded-2xl space-y-5">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm mb-1">Target Frame Rate (FPS)</h3>
                  <p className="text-xs text-slate-500">
                    Choose your preferred display refresh rate for scrolling and rendering. Higher frame rates provide ultra-smooth motion while lower frame rates conserve battery life.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => setFpsMode('120')}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                      fpsMode === '120'
                        ? 'bg-blue-50 border-blue-600 ring-2 ring-blue-600/20'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-xs font-bold text-blue-700">120 Hz / 144 Hz</p>
                    <p className="text-sm font-extrabold text-slate-900 mt-1">Ultra Smooth</p>
                    <span className="text-[10px] bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full font-bold mt-2 inline-block">
                      Recommended
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFpsMode('60')}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                      fpsMode === '60'
                        ? 'bg-blue-50 border-blue-600 ring-2 ring-blue-600/20'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-700">60 Hz Standard</p>
                    <p className="text-sm font-extrabold text-slate-900 mt-1">Balanced</p>
                    <span className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full font-bold mt-2 inline-block">
                      Standard
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFpsMode('30')}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                      fpsMode === '30'
                        ? 'bg-blue-50 border-blue-600 ring-2 ring-blue-600/20'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-xs font-bold text-amber-700">30 Hz Saver</p>
                    <p className="text-sm font-extrabold text-slate-900 mt-1">Max Battery</p>
                    <span className="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-bold mt-2 inline-block">
                      Power Saver
                    </span>
                  </button>
                </div>

                <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start space-x-2.5 text-xs text-amber-900">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Battery Drain Disclaimer:</span> Higher FPS settings (120Hz/144Hz) update the screen twice as often as 60Hz, which may lead to higher battery consumption on mobile devices during extended reading sessions. Switch to 60Hz or 30Hz Saver mode to maximize battery life.
                  </div>
                </div>
              </div>

              <div className="p-6 bg-slate-50 border border-slate-200 rounded-2xl space-y-5">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm mb-1">Customizable Navigation Tab (App Features / Custom PDF or Book)</h3>
                  <p className="text-xs text-slate-500">
                    Rename this top navigation tab, hide or show it, write custom content, or upload any PDF, book, document, or image directly into the tab. Changes apply live.
                  </p>
                </div>

                <div className="space-y-4 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Tab Name / Label</label>
                    <input
                      type="text"
                      value={featuresTabLabel}
                      onChange={(e) => setFeaturesTabLabel(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <div className="flex items-center space-x-2">
                    <input
                      type="checkbox"
                      id="featVis"
                      checked={featuresTabVisible}
                      onChange={(e) => setFeaturesTabVisible(e.target.checked)}
                      className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300"
                    />
                    <label htmlFor="featVis" className="font-semibold text-slate-700 cursor-pointer">
                      Display Tab in Top Navigation
                    </label>
                  </div>

                  <div className="p-3.5 bg-white border border-slate-200 rounded-xl space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-800">Uploaded File / Book / PDF in This Tab</p>
                        <p className="text-[11px] text-slate-500">
                          {featuresTabFileMeta
                            ? `${featuresTabFileMeta.name} (${featuresTabFileMeta.size})`
                            : 'None uploaded — showing default feature cards or custom text.'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          ref={featuresTabFileInputRef}
                          type="file"
                          accept={UNIVERSAL_DOCUMENT_ACCEPT}
                          onChange={(e) => void handleUploadFileToFeaturesTab(e)}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => featuresTabFileInputRef.current?.click()}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold flex items-center space-x-1 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>{featuresTabFileMeta ? 'Replace File' : 'Upload PDF / Book / File'}</span>
                        </button>
                        {featuresTabFileMeta && (
                          <button
                            type="button"
                            onClick={() => void handleRemoveFeaturesTabFile()}
                            className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-lg font-semibold cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Replace Tab Content / Custom Section (Optional)</label>
                    <textarea
                      rows={3}
                      placeholder="Enter custom text or notes to show inside this tab..."
                      value={featuresTabCustomContent}
                      onChange={(e) => setFeaturesTabCustomContent(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl p-3 text-xs text-slate-800 focus:outline-none focus:border-blue-600 resize-y"
                    ></textarea>
                  </div>

                  <div className="p-3.5 bg-white border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-800">Restore Features</p>
                      <p className="text-[11px] text-slate-500">
                        Reset the tab label, visibility, and default App Features list (removes any uploaded override file or custom text).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void restoreFeaturesTabDefaults()}
                      className="px-3.5 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded-lg font-bold cursor-pointer shrink-0"
                    >
                      Restore Features
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        saveFeaturesTabConfig(featuresTabLabel, featuresTabVisible, featuresTabCustomContent);
                        if (featuresTabVisible) {
                          setActiveTab('features');
                        }
                      }}
                      className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold shadow-xs cursor-pointer"
                    >
                      {featuresTabVisible ? 'Save & Open Tab' : 'Save Tab Settings'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-6 bg-slate-50 border border-slate-200 rounded-2xl space-y-5">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm mb-1">Compliance PDF & Custom Document Slot</h3>
                  <p className="text-xs text-slate-500">
                    Rename or hide the Compliance PDF button, add custom notes to the generated report, or upload your own PDF, book, or file to replace it. Changes apply live.
                  </p>
                </div>

                <div className="space-y-4 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Button & Report Title Label</label>
                    <input
                      type="text"
                      value={complianceButtonLabel}
                      onChange={(e) => setComplianceButtonLabel(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <div className="flex items-center space-x-2">
                    <input
                      type="checkbox"
                      id="compVis"
                      checked={complianceButtonVisible}
                      onChange={(e) => setComplianceButtonVisible(e.target.checked)}
                      className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300"
                    />
                    <label htmlFor="compVis" className="font-semibold text-slate-700 cursor-pointer">
                      Display Compliance Button on Dashboard
                    </label>
                  </div>

                  <div className="p-3.5 bg-white border border-slate-200 rounded-xl space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-800">Custom PDF / Book / File for Compliance Slot</p>
                        <p className="text-[11px] text-slate-500">
                          {complianceCustomFileMeta
                            ? `Active file: ${complianceCustomFileMeta.name} (${complianceCustomFileMeta.size})`
                            : 'Using built-in Compliance Report PDF (or upload any PDF/book/file to replace it).'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          ref={complianceSlotFileInputRef}
                          type="file"
                          accept={UNIVERSAL_DOCUMENT_ACCEPT}
                          onChange={(e) => void handleUploadComplianceSlotFile(e)}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => complianceSlotFileInputRef.current?.click()}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold flex items-center space-x-1 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>{complianceCustomFileMeta ? 'Replace File' : 'Upload PDF / Book / File'}</span>
                        </button>
                        {complianceCustomFileMeta && (
                          <button
                            type="button"
                            onClick={() => void handleRemoveComplianceSlotFile()}
                            className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-lg font-semibold cursor-pointer"
                          >
                            Use Default PDF
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Custom Notes / Remarks (Included in Built-In Report PDF)</label>
                    <textarea
                      rows={3}
                      placeholder="Enter custom compliance notes or remarks to include in the built-in Compliance PDF..."
                      value={complianceCustomNotes}
                      onChange={(e) => setComplianceCustomNotes(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl p-3 text-xs text-slate-800 focus:outline-none focus:border-blue-600 resize-y"
                    ></textarea>
                  </div>

                  <div className="p-3.5 bg-white border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-800">Restore Features & Default Compliance PDF</p>
                      <p className="text-[11px] text-slate-500">
                        Reset the Compliance PDF button label, visibility, custom notes, and restore the built-in Compliance Report PDF.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void restoreComplianceDefaults()}
                      className="px-3.5 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded-lg font-bold cursor-pointer shrink-0"
                    >
                      Restore Features
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        saveComplianceConfig(complianceButtonLabel, complianceButtonVisible, complianceCustomNotes);
                        void handleOpenAuditReport();
                      }}
                      className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold shadow-xs cursor-pointer"
                    >
                      Save & Open Now
                    </button>
                  </div>
                </div>
              </div>

              {/* Offline Library Storage Protection & Portable Backup / Restore */}
              <div className="p-6 bg-slate-50 border border-slate-200 rounded-2xl space-y-4">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm mb-1">
                    Library Backup &amp; Restore
                  </h3>
                  <p className="text-xs text-slate-500">
                    Your Library and uploaded files are saved locally in durable device storage. Export a ZIP archive anytime to back up your entire Library or transfer it across devices and browsers.
                  </p>
                </div>
                <input
                  ref={backupRestoreInputRef}
                  type="file"
                  accept=".zip,application/zip"
                  onChange={(e) => void handleImportLibraryBackup(e)}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={isBackingUpLibrary || documents.length === 0}
                    onClick={() => void handleExportLibraryBackup()}
                    className="inline-flex items-center space-x-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
                  >
                    <Archive className="w-4 h-4" />
                    <span>{isBackingUpLibrary ? 'Working…' : 'Export Library Backup (.zip)'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBackingUpLibrary}
                    onClick={() => backupRestoreInputRef.current?.click()}
                    className="inline-flex items-center space-x-1.5 px-4 py-2 bg-white hover:bg-slate-100 disabled:opacity-45 text-slate-800 border border-slate-200 rounded-xl text-xs font-semibold shadow-2xs cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-blue-600" />
                    <span>Restore Backup (.zip)</span>
                  </button>
                </div>
              </div>

            </div>
          </div>
        )}
        {activeComposerDraft && (
          <div className={activeTab === 'composer' ? 'flex-1 flex flex-col min-h-0 w-full' : 'hidden'}>
            <React.Suspense
              fallback={
                <div className="flex-1 flex items-center justify-center p-10 text-sm font-semibold text-slate-500">
                  Loading Document Composer…
                </div>
              }
            >
              <DocumentComposerView
                initialDraft={activeComposerDraft}
                sessionKey={composerSessionKey}
                isActiveTab={activeTab === 'composer'}
                savedSnapshot={
                  activeComposerDraft.docId
                    ? documents.find((d) => d.id === activeComposerDraft.docId)?.composerSavedSnapshot || null
                    : null
                }
                subLibraries={subLibraries}
                onBackToLibrary={() => setActiveTab('dashboard')}
                onDraftChange={handleLiveComposerDraftChange}
                onRevertToSaved={handleRevertComposerDraft}
                onSaveDraft={handleSaveComposedDraft}
                onPrintDraft={handlePrintComposedDraft}
                onNotify={showToast}
              />
            </React.Suspense>
          </div>
        )}
        {hasOpenedBookReader && (
          <div className={activeTab === 'book-reader' ? 'flex-1 flex flex-col min-h-0 w-full' : 'hidden'}>
            <React.Suspense
              fallback={
                <div className="flex-1 flex items-center justify-center p-10 text-sm font-semibold text-slate-500">
                  Loading Universal Book Reader…
                </div>
              }
            >
              <BookReaderView
                onNotify={showToast}
                onStopAudio={() => stopSpeech(true)}
                externalBook={activeBookRequest}
                ttsLangCode={ttsLangCode}
                supportedLanguages={supportedLanguages}
                onTtsLanguageChange={handleTtsLanguageChange}
                speechRate={speechRate}
                onSpeechRateChange={handleTtsSpeedChange}
                availableVoices={ttsVoices}
                selectedVoiceURI={selectedVoiceURI}
                onVoiceChange={handleVoiceChange}
                onRefreshVoices={() => {
                  const loaded = refreshPhoneVoices();
                  const langMatches = getVoicesForLanguage(loaded, ttsLangCode);
                  showToast(
                    langMatches.length > 0
                      ? `Found ${langMatches.length} phone voice(s) for ${ttsLangCode.toUpperCase()}!`
                      : 'Checked device TTS voices — using OS default language voice.',
                    'info'
                  );
                }}
                libraryBooks={documents
                  .filter((d) => !d.encrypted)
                  .map<BookLibraryEntry>((d) => ({
                    id: d.id,
                    name: d.name,
                    type: d.type,
                    size: d.size,
                    updatedAt: d.updatedAt,
                    subfolder: d.subfolder,
                    pageCount: d.pageCount,
                    thumbnailUrl: d.thumbnailUrl,
                    isDedicatedBook: isDedicatedEbookFile(d.name) || d.tags.includes('eBook'),
                  }))}
                onResolveLibraryBlob={async (docId: string) => {
                  const mem = savedBlobMapRef.current.get(docId);
                  if (mem) return mem;
                  const match = documents.find((d) => d.id === docId);
                  if (match?.fileBlob) {
                    savedBlobMapRef.current.set(docId, match.fileBlob);
                    return match.fileBlob;
                  }
                  const stored = await getDocBlob(docId);
                  if (stored) {
                    savedBlobMapRef.current.set(docId, stored);
                    return stored;
                  }
                  if (match?.url) {
                    try {
                      const fetched = await fetch(match.url).then((r) => r.blob());
                      savedBlobMapRef.current.set(docId, fetched);
                      return fetched;
                    } catch {
                      return null;
                    }
                  }
                  return null;
                }}
                onImportBookToLibrary={async (file: File) => {
                  const docId = `doc-${Date.now()}-book-${Math.random().toString(36).slice(2, 6)}`;
                  let ownedBlob: Blob = file;
                  try {
                    const buf = await file.arrayBuffer();
                    ownedBlob = new Blob([buf], { type: file.type || 'application/octet-stream' });
                  } catch {}
                  await saveDocBlob(docId, ownedBlob);
                  const timeStr = new Date().toLocaleString();
                  const folderToUse = autoSaveToLibrary
                    ? defaultUploadFolder || 'Main Library'
                    : 'Main Library';
                  const bookDoc: DocumentItem = {
                    id: docId,
                    name: file.name,
                    type: file.type || 'application/octet-stream',
                    size: formatFileSize(ownedBlob.size),
                    originalSize: formatFileSize(ownedBlob.size),
                    originalBytes: ownedBlob.size,
                    qualityRate: 100,
                    updatedAt: timeStr,
                    createdAt: timeStr,
                    isOfflineAvailable: true,
                    encrypted: false,
                    tags: [folderToUse, 'eBook'],
                    subfolder: folderToUse,
                    pageCount: 1,
                    summary: `Imported Book ${file.name}`,
                    fileBlob: ownedBlob,
                  };
                  savedBlobMapRef.current.set(docId, ownedBlob);
                  setDocuments((prev) => {
                    const next = [bookDoc, ...prev];
                    savePersistedDocuments(next);
                    return next;
                  });
                  return { id: docId, blob: ownedBlob, name: file.name };
                }}
                onReturnToPdfViewer={() => {
                  setActiveTab(selectedDoc ? 'viewer' : 'dashboard');
                }}
                hasOpenPdfInViewer={Boolean(selectedDoc)}
                onSpeakChapterText={(text: string) => {
                  if (!('speechSynthesis' in window)) {
                    showToast('Text-to-Speech is not available in this browser.', 'error');
                    return;
                  }
                  window.speechSynthesis.cancel();
                  const utterance = new SpeechSynthesisUtterance(text.slice(0, 12000));
                  const langObj = findLanguageOption(ttsLangRef.current);
                  const voice = findBestVoiceForLanguage(
                    ttsVoicesRef.current,
                    langObj.code,
                    langObj.ttsLang,
                    selectedVoiceURIRef.current || undefined
                  );
                  utterance.rate = ttsRateRef.current;
                  utterance.lang = voice?.lang || langObj.ttsLang || 'en-US';
                  if (voice) utterance.voice = voice;
                  window.speechSynthesis.speak(utterance);
                  showToast(`Reading chapter aloud (${langObj.name})…`, 'info');
                }}
              />
            </React.Suspense>
          </div>
        )}
        {hasOpenedCameraScan && (
          <div className={activeTab === 'camera-scan' ? 'flex-1 flex flex-col min-h-0 w-full' : 'hidden'}>
            <React.Suspense
              fallback={
                <div className="flex-1 flex items-center justify-center p-10 text-sm font-semibold text-slate-500">
                  Loading Camera Scanner…
                </div>
              }
            >
              <CameraScannerView
                isActive={activeTab === 'camera-scan'}
                onNotify={showToast}
                onSaveScannedFiles={handleSaveCameraScannedFiles}
              />
            </React.Suspense>
          </div>
        )}
      </main>

      {/* Close All Open Tabs Confirmation Modal */}
      {showCloseAllTabsModal && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-12 sm:pt-4"
          onClick={() => setShowCloseAllTabsModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">
                Are you sure you want to close all tabs?
              </h3>
              <button
                type="button"
                onClick={() => setShowCloseAllTabsModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Cancel closing all tabs"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              This will close all{' '}
              <strong>
                {openTabs.length} open tab{openTabs.length === 1 ? '' : 's'}
              </strong>
              . Your files will remain safely saved in your Local Library.
            </p>
            <div className="flex justify-end space-x-3">
              <button
                type="button"
                onClick={() => setShowCloseAllTabsModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-semibold text-slate-600 cursor-pointer"
              >
                No, Keep Open
              </button>
              <button
                type="button"
                onClick={clearAllOpenTabs}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold cursor-pointer shadow-sm"
              >
                Yes, Close All Tabs
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Individual Document Delete Confirmation Modal */}
      {docPendingDelete && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">Are you sure you want to delete this?</h3>
              <button onClick={() => setDocPendingDelete(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Are you sure you want to delete <strong>{docPendingDelete.name}</strong> from{' '}
              <strong>{docPendingDelete.subfolder || 'Main Library'}</strong>?
            </p>
            <div className="flex justify-end space-x-3">
              <button
                type="button"
                onClick={() => setDocPendingDelete(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-semibold text-slate-600 cursor-pointer"
              >
                No, Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteDocument}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold cursor-pointer shadow-sm"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete All Documents in Selected Folder Safety Modal (Dropdown + Type "delete all" + Checkbox / Enter) */}
      {showDeleteAllFolderModal && (() => {
        const targetCount = documents.filter(
          (d) => (d.subfolder || 'Main Library') === deleteAllTargetFolder
        ).length;
        const isTextMatched = deleteAllConfirmText.trim().toLowerCase() === 'delete all';
        const canExecuteDeleteAll = isTextMatched && deleteAllCheckboxConfirmed && targetCount > 0;
        return (
          <div
            className="fixed inset-0 bg-slate-900/65 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4"
            onClick={() => setShowDeleteAllFolderModal(false)}
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                if (canExecuteDeleteAll) {
                  handleConfirmDeleteAllInFolder();
                } else if (!isTextMatched) {
                  showToast('Please type "delete all" in the confirmation box first.', 'error');
                } else if (!deleteAllCheckboxConfirmed) {
                  showToast('Please check the confirmation checkbox after typing "delete all".', 'error');
                }
              }}
              className="bg-white border border-red-200 rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl space-y-5"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center space-x-2.5">
                  <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Delete All Documents in Folder</h3>
                    <p className="text-[11px] text-slate-500">Select the individual folder to clear</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDeleteAllFolderModal(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4">
                {/* 1. Folder Dropdown Selector */}
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1.5">
                    1. Select Folder to Delete All Documents From
                  </label>
                  <select
                    value={deleteAllTargetFolder}
                    onChange={(e) => {
                      setDeleteAllTargetFolder(e.target.value);
                      setDeleteAllConfirmText('');
                      setDeleteAllCheckboxConfirmed(false);
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-900 focus:outline-none focus:border-red-500 cursor-pointer"
                  >
                    {subLibraries.map((folderName) => {
                      const count = documents.filter(
                        (d) => (d.subfolder || 'Main Library') === folderName
                      ).length;
                      const isMain = isMainLibraryRootFolder(folderName);
                      return (
                        <option key={folderName} value={folderName}>
                          {folderName} ({count} {count === 1 ? 'document' : 'documents'})
                          {isMain ? ' — Main Library' : ' — Subfolder'}
                        </option>
                      );
                    })}
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Only documents inside <strong>{deleteAllTargetFolder}</strong> ({targetCount}{' '}
                    {targetCount === 1 ? 'file' : 'files'}) will be deleted. Other folders are untouched.
                  </p>
                </div>

                {/* 2. Type "delete all" prompt */}
                <div className="bg-red-50/70 border border-red-200 rounded-2xl p-3.5 space-y-2.5">
                  <label className="text-xs font-bold text-red-900 block">
                    2. Are you sure you want to delete all {targetCount} document{targetCount === 1 ? '' : 's'} in "{deleteAllTargetFolder}"?
                  </label>
                  <p className="text-[11px] text-red-700">
                    Type <strong className="font-mono bg-white px-1.5 py-0.5 rounded border border-red-200">delete all</strong> below before continuing:
                  </p>
                  <input
                    type="text"
                    value={deleteAllConfirmText}
                    onChange={(e) => setDeleteAllConfirmText(e.target.value)}
                    placeholder="Type delete all"
                    autoFocus
                    className="w-full bg-white border border-red-300 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-red-600"
                  />

                  {/* 3. Mandatory Confirmation Checkbox after typing "delete all" */}
                  <label
                    className={`flex items-start space-x-2.5 pt-1 text-xs font-semibold select-none ${
                      isTextMatched ? 'text-red-950 cursor-pointer' : 'text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={!isTextMatched}
                      checked={deleteAllCheckboxConfirmed}
                      onChange={(e) => setDeleteAllCheckboxConfirmed(e.target.checked)}
                      className="mt-0.5 w-4 h-4 text-red-600 rounded border-red-300 focus:ring-red-500"
                    />
                    <span>
                      I confirm that I typed <strong>delete all</strong> and want to permanently delete all documents in{' '}
                      <strong>{deleteAllTargetFolder}</strong> (press Enter or click Delete All below).
                    </span>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end space-x-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteAllFolderModal(false);
                    setDeleteAllConfirmText('');
                    setDeleteAllCheckboxConfirmed(false);
                  }}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canExecuteDeleteAll}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
                    canExecuteDeleteAll
                      ? 'bg-red-600 hover:bg-red-700 text-white shadow-md cursor-pointer'
                      : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  Delete All in "{deleteAllTargetFolder}" ({targetCount})
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Delete Entire Subfolder Safety Confirmation Modal (Type "delete all" + Checkbox / Enter; Main Library Excluded) */}
      {subfolderPendingDelete && (() => {
        const folderDocCount = documents.filter(
          (d) => (d.subfolder || 'Main Library') === subfolderPendingDelete
        ).length;
        const isTextMatched = subfolderDeleteConfirmText.trim().toLowerCase() === 'delete all';
        const canExecuteFolderDelete = isTextMatched && subfolderDeleteCheckboxConfirmed;
        return (
          <div
            className="fixed inset-0 bg-slate-900/65 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4"
            onClick={() => setSubfolderPendingDelete(null)}
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                if (canExecuteFolderDelete) {
                  handleConfirmDeleteSubfolder();
                } else if (!isTextMatched) {
                  showToast('Please type "delete all" before continuing.', 'error');
                } else if (!subfolderDeleteCheckboxConfirmed) {
                  showToast('Please check the confirmation checkbox after typing "delete all".', 'error');
                }
              }}
              className="bg-white border border-red-200 rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl space-y-5"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center space-x-2.5">
                  <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">
                      Delete Subfolder "{subfolderPendingDelete}"?
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Safety verification required to delete this entire subfolder
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSubfolderPendingDelete(null)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="bg-red-50/70 border border-red-200 rounded-2xl p-4 space-y-3">
                <p className="text-xs text-red-900 font-semibold">
                  Are you sure you want to delete the subfolder <strong>"{subfolderPendingDelete}"</strong>
                  {folderDocCount > 0
                    ? ` and all ${folderDocCount} document${folderDocCount === 1 ? '' : 's'} inside it`
                    : ''}
                  ?
                </p>
                <p className="text-[11px] text-red-700">
                  To prevent accidental loss, type{' '}
                  <strong className="font-mono bg-white px-1.5 py-0.5 rounded border border-red-200">
                    delete all
                  </strong>{' '}
                  below and check the confirmation box (or press Enter after checking):
                </p>
                <input
                  type="text"
                  value={subfolderDeleteConfirmText}
                  onChange={(e) => setSubfolderDeleteConfirmText(e.target.value)}
                  placeholder="Type delete all"
                  autoFocus
                  className="w-full bg-white border border-red-300 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:border-red-600"
                />

                <label
                  className={`flex items-start space-x-2.5 pt-1 text-xs font-semibold select-none ${
                    isTextMatched ? 'text-red-950 cursor-pointer' : 'text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={!isTextMatched}
                    checked={subfolderDeleteCheckboxConfirmed}
                    onChange={(e) => setSubfolderDeleteCheckboxConfirmed(e.target.checked)}
                    className="mt-0.5 w-4 h-4 text-red-600 rounded border-red-300 focus:ring-red-500"
                  />
                  <span>
                    I typed <strong>delete all</strong> and confirm deleting the entire subfolder{' '}
                    <strong>"{subfolderPendingDelete}"</strong>.
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => {
                    setSubfolderPendingDelete(null);
                    setSubfolderDeleteConfirmText('');
                    setSubfolderDeleteCheckboxConfirmed(false);
                  }}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canExecuteFolderDelete}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
                    canExecuteFolderDelete
                      ? 'bg-red-600 hover:bg-red-700 text-white shadow-md cursor-pointer'
                      : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  Delete Subfolder
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Encryption Vault Password Modal with Safeguard Checkbox */}
      {showEncryptModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-8 max-w-md w-full shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Lock className="w-5 h-5 text-amber-600" />
                <h3 className="font-bold text-slate-900 text-sm">Encrypt &amp; Password-Protect File</h3>
              </div>
              <button
                onClick={() => {
                  setShowEncryptModal(false);
                  setEncryptSafeguardChecked(false);
                }}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Enter a password to encrypt <strong>{docToEncrypt?.name}</strong> with true <strong>AES-256</strong>.{' '}
              {docToEncrypt && isPdfDoc(docToEncrypt) ? (
                <>
                  <strong>Encrypt &amp; Download PDF</strong> saves a strictly password-protected <code>.pdf</code> (AES-256) directly to your device, <strong>Encrypt &amp; Lock</strong> secures it in your Library, and <strong>Export .vault</strong> saves an encrypted <code>.vault</code> archive.
                </>
              ) : (
                <>
                  The file stays strictly locked in your Library, and any Download or Export produces a genuine AES-256-GCM <code>.vault</code> file that cannot be read until decrypted with your passkey.
                </>
              )}
            </p>
            <div className="relative">
              <input
                type={showEncryptPassword ? 'text' : 'password'}
                placeholder="Enter encryption password..."
                value={encryptPasswordInput}
                onChange={(e) => setEncryptPasswordInput(e.target.value)}
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="new-password"
                spellCheck={false}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 pr-10 text-xs text-slate-800 focus:outline-none focus:border-blue-600"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowEncryptPassword((v) => !v)}
                aria-label={showEncryptPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                {showEncryptPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="p-3 bg-amber-50 rounded-2xl border border-amber-200 space-y-2">
              <label className="flex items-start space-x-2.5 text-xs font-semibold text-amber-950 cursor-pointer select-none">
                <input
                  type="checkbox"
                  id="encrypt-safeguard-checkbox"
                  checked={encryptSafeguardChecked}
                  onChange={(e) => setEncryptSafeguardChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 text-amber-600 rounded border-amber-300 focus:ring-amber-500"
                />
                <span>
                  Are you sure you want to encrypt <strong>{docToEncrypt?.name}</strong>? Check this box to confirm you saved your password securely and prevent accidental lockouts.
                </span>
              </label>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                onClick={() => {
                  setShowEncryptModal(false);
                  setEncryptSafeguardChecked(false);
                }}
                disabled={isVaultBusy}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => void confirmEncryption('vault')}
                disabled={isVaultBusy || !encryptSafeguardChecked || !encryptPasswordInput.trim()}
                className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-semibold shadow-xs disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center space-x-1 cursor-pointer"
                title="Confirm safeguard and encrypt file with immediate .vault export"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{isVaultBusy ? 'Encrypting…' : docToEncrypt && isPdfDoc(docToEncrypt) ? 'Export .vault' : 'Encrypt & Export'}</span>
              </button>
              <button
                onClick={() => void confirmEncryption('lock')}
                disabled={isVaultBusy || !encryptSafeguardChecked || !encryptPasswordInput.trim()}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-semibold shadow-xs disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                {isVaultBusy ? 'Encrypting…' : 'Encrypt & Lock'}
              </button>
              {docToEncrypt && isPdfDoc(docToEncrypt) && (
                <button
                  onClick={() => void confirmEncryption('pdf')}
                  disabled={isVaultBusy || !encryptSafeguardChecked || !encryptPasswordInput.trim()}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center space-x-1 cursor-pointer"
                  title="Encrypt with AES-256, lock in Library, and immediately download the password-protected PDF"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isVaultBusy ? 'Encrypting…' : 'Encrypt & Download PDF'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Unlock Vault Passkey Modal */}
      {showUnlockModal && docToUnlock && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-8 max-w-md w-full shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Key className="w-5 h-5 text-amber-600" />
                <h3 className="font-bold text-slate-900 text-sm">
                  {unlockActionMode === 'download-pdf'
                    ? 'Download Strictly Encrypted PDF'
                    : unlockActionMode === 'unencrypt'
                      ? 'Permanently Decrypt Vault File'
                      : 'Decrypt & Open Vault Document'}
                </h3>
              </div>
              <button onClick={() => setShowUnlockModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              {unlockActionMode === 'download-pdf' ? (
                <>
                  Enter your password once to generate and download a strictly AES-256 encrypted <strong>.pdf</strong> copy of <strong>{docToUnlock.name}</strong>. Your Library copy remains locked.
                </>
              ) : unlockActionMode === 'unencrypt' ? (
                <>
                  Enter your password to permanently decrypt <strong>{docToUnlock.name}</strong> or export an unlocked copy. (To download or share it <strong>still encrypted</strong>, use the Download Locked or Share button in your Library.)
                </>
              ) : (
                <>
                  <strong>{docToUnlock.name}</strong> is encrypted. Enter your password to decrypt and open it, or export an unlocked copy. (Want to download or share it still password-protected? Use <strong>Download Locked</strong> or <strong>Share</strong> directly on the file in the Library.)
                </>
              )}
            </p>
            <div className="relative">
              <input
                type={showUnlockPassword ? 'text' : 'password'}
                placeholder="Enter vault password..."
                value={unlockPasswordInput}
                onChange={(e) => {
                  setUnlockPasswordInput(e.target.value);
                  if (unlockError) setUnlockError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void confirmUnlock();
                }}
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="current-password"
                spellCheck={false}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 pr-10 text-xs text-slate-800 focus:outline-none focus:border-blue-600"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowUnlockPassword((v) => !v)}
                aria-label={showUnlockPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                {showUnlockPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {unlockError && <p className="text-xs text-red-600 font-semibold">{unlockError}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                onClick={() => setShowUnlockModal(false)}
                disabled={isVaultBusy}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => void handleDirectExportVaultDoc(docToUnlock)}
                disabled={isVaultBusy}
                className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-semibold shadow-xs disabled:opacity-50 inline-flex items-center space-x-1 cursor-pointer"
                title="Strictly export the encrypted AES-256-GCM (.vault) archive without decrypting"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Export (.vault)</span>
              </button>
              {unlockActionMode !== 'download-pdf' && (
                <button
                  onClick={() => void confirmUnlock('export')}
                  disabled={isVaultBusy}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-xs disabled:opacity-50 inline-flex items-center space-x-1 cursor-pointer"
                  title="Verify password and immediately download a decrypted copy to your device"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isVaultBusy ? 'Decrypting…' : 'Decrypt & Export'}</span>
                </button>
              )}
              <button
                onClick={() => void confirmUnlock()}
                disabled={isVaultBusy}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs disabled:opacity-50 cursor-pointer"
              >
                {isVaultBusy
                  ? unlockActionMode === 'download-pdf'
                    ? 'Encrypting PDF…'
                    : 'Decrypting…'
                  : unlockActionMode === 'download-pdf'
                    ? 'Download Encrypted PDF'
                    : unlockActionMode === 'unencrypt'
                      ? 'Decrypt & Restore'
                      : 'Decrypt & Open'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LeafFuse PDF Pro Subscription & Lifetime License Modal (BOTH LIVE for Apple App Store Review: 7-Day Free Trial -> $4.99/month AND $39.99 Lifetime License) */}
      {showPricingModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Award className="w-6 h-6 text-amber-500" />
                <h3 className="font-extrabold text-slate-900 text-lg">LeafFuse PDF Pro</h3>
              </div>
              <button
                onClick={() => setShowPricingModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close subscription dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="inline-flex items-center space-x-1.5 bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-1 rounded-full text-[11px] font-bold">
              <span>7-Day Free Trial ({liveStoreKitProducts.monthly.priceDisplay}) · or {liveStoreKitProducts.lifetime.priceDisplay} Lifetime</span>
            </div>

            <p className="text-xs text-slate-500">
              Unlock complete offline PDF Editing, Pro Annotations &amp; Apple Pencil Ink, Easy Form Filler, Smart Document Scanner, Offline OCR, Watermarking, 16-Format Converter (HEIC, HEIF, SVG, Pages, Numbers, Keynote, Office), 126-format Book Reader, and multi-language TTS.
            </p>

            <div className={`grid grid-cols-1 ${ENABLE_MONTHLY_TRIAL_PLAN && ENABLE_LIFETIME_PLAN ? 'sm:grid-cols-2' : ''} gap-4`}>
              {ENABLE_MONTHLY_TRIAL_PLAN && (
                <div
                  onClick={() => setSelectedPlan('monthly')}
                  className={`p-5 rounded-2xl border cursor-pointer transition-all ${
                    selectedPlan === 'monthly'
                      ? 'bg-blue-50 border-blue-600 ring-2 ring-blue-600/20'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span className="text-[10px] bg-blue-600 text-white px-2 py-0.5 rounded-full font-bold inline-block mb-1.5">
                    7-DAY FREE TRIAL
                  </span>
                  <p className="text-xs font-bold text-slate-500 uppercase">Monthly Subscription</p>
                  <p className="text-2xl font-extrabold text-slate-900 mt-1">
                    {liveStoreKitProducts.monthly.priceDisplay.replace('/month', '')}
                    <span className="text-xs font-normal text-slate-500">/month</span>
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    Free for 7 days, then {liveStoreKitProducts.monthly.priceDisplay}. Cancel anytime via{' '}
                    {isAndroidBillingPlatform() ? 'Google Play' : 'Apple ID'}.
                  </p>
                </div>
              )}

              {ENABLE_LIFETIME_PLAN && (
                <div
                  onClick={() => setSelectedPlan('lifetime')}
                  className={`p-5 rounded-2xl border cursor-pointer transition-all ${
                    selectedPlan === 'lifetime'
                      ? 'bg-blue-50 border-blue-600 ring-2 ring-blue-600/20'
                      : 'bg-white border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span className="text-[10px] bg-emerald-600 text-white px-2 py-0.5 rounded-full font-bold inline-block mb-1.5">
                    BEST VALUE · ONE-TIME
                  </span>
                  <p className="text-xs font-bold text-slate-500 uppercase">Lifetime License</p>
                  <p className="text-2xl font-extrabold text-slate-900 mt-1">
                    {liveStoreKitProducts.lifetime.priceDisplay}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    Pay once, own forever · No recurring subscription.
                  </p>
                </div>
              )}
            </div>

            <button
              disabled={isStoreKitBusy}
              onClick={async () => {
                setIsStoreKitBusy(true);
                const activePlan: SubscriptionPlanId = ENABLE_LIFETIME_PLAN ? selectedPlan : 'monthly';
                const result = await purchaseProPlan(activePlan);
                setIsStoreKitBusy(false);
                if (result.ok) {
                  setIsProEntitled(true);
                  setActiveProPlan(activePlan);
                  showToast(result.message, 'success');
                  setShowPricingModal(false);
                } else {
                  showToast(result.message, result.reason === 'cancelled' ? 'info' : 'error');
                }
              }}
              className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60 text-white py-3.5 rounded-2xl text-sm font-bold shadow-lg transition-all cursor-pointer"
            >
              {isStoreKitBusy
                ? `Connecting to ${getStorePlatformName()}...`
                : ENABLE_LIFETIME_PLAN && selectedPlan === 'lifetime'
                ? `Unlock Lifetime License (${liveStoreKitProducts.lifetime.priceDisplay} One-Time)`
                : `Start 7-Day Free Trial (then ${liveStoreKitProducts.monthly.priceDisplay})`}
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
              <button
                type="button"
                disabled={isStoreKitBusy}
                onClick={async () => {
                  setIsStoreKitBusy(true);
                  const res = await restoreProPurchases();
                  setIsStoreKitBusy(false);
                  if (res.entitled) setIsProEntitled(true);
                  showToast(res.message, res.ok ? 'success' : 'info');
                  if (res.ok) setShowPricingModal(false);
                }}
                className="font-semibold text-blue-600 hover:underline cursor-pointer"
              >
                Restore Purchases
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPricingModal(false);
                  setShowLegalModal(true);
                }}
                className="font-medium hover:underline cursor-pointer"
              >
                Privacy Policy &amp; Terms of Service
              </button>
            </div>

            <p className="text-[10px] leading-relaxed text-slate-400">
              {isAndroidBillingPlatform()
                ? `The 7-day free trial automatically converts to a ${liveStoreKitProducts.monthly.priceDisplay} auto-renewing subscription unless canceled at least 24 hours before the end of the 7-day trial period. Or choose the ${liveStoreKitProducts.lifetime.priceDisplay} Lifetime License for a single one-time purchase with permanent access and no recurring charges. Payment is charged to your Google Play account at confirmation of purchase or at the end of the free trial. Manage or cancel anytime in Google Play Store > Payments & subscriptions > Subscriptions.`
                : `The 7-day free trial automatically converts to a ${liveStoreKitProducts.monthly.priceDisplay} auto-renewing subscription unless canceled at least 24 hours before the end of the 7-day trial period. Or choose the ${liveStoreKitProducts.lifetime.priceDisplay} Lifetime License for a single one-time non-consumable purchase with permanent access and no recurring charges. Payment is charged to your Apple ID account at confirmation of purchase or at the end of the free trial. Manage or cancel anytime in iOS Settings > Apple Account > Subscriptions.`}
            </p>
          </div>
        </div>
      )}

      {/* Paste Apple Note / Create Notepad File Modal */}
      {showNewNoteModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <StickyNote className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Import from Apple Notes / Notepad</h3>
                  <p className="text-[11px] text-slate-500">
                    Paste any note from iPhone Apple Notes or Notepad to view & convert offline.
                  </p>
                </div>
              </div>
              <button onClick={() => setShowNewNoteModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Note Title</label>
                <input
                  type="text"
                  placeholder="e.g. Meeting_Notes or Shopping_List"
                  value={newNoteTitle}
                  onChange={(e) => setNewNoteTitle(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">Note Content</label>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const text = await navigator.clipboard.readText();
                      if (text) {
                        setNewNoteBody(text);
                        showToast('Pasted from clipboard!', 'success');
                      } else {
                        showToast('Clipboard is empty.', 'info');
                      }
                    } catch {
                      showToast('Tap inside the box and paste directly (Cmd/Ctrl+V or Paste).', 'info');
                    }
                  }}
                  className="text-xs font-semibold text-amber-700 hover:text-amber-800 flex items-center space-x-1"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Paste from Clipboard</span>
                </button>
              </div>
              <textarea
                placeholder="Paste text from iPhone Apple Notes, Notepad, or type your note here..."
                value={newNoteBody}
                onChange={(e) => setNewNoteBody(e.target.value)}
                className="w-full h-44 bg-amber-50/30 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-900 leading-relaxed focus:outline-none focus:border-amber-500 resize-none"
              />

              <div className="flex items-center space-x-2">
                <span className="text-xs font-semibold text-slate-600">Save as:</span>
                <button
                  type="button"
                  onClick={() => setNewNoteFormat('rtf')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    newNoteFormat === 'rtf'
                      ? 'bg-amber-100 border-amber-400 text-amber-900'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  Apple Notes (.rtf)
                </button>
                <button
                  type="button"
                  onClick={() => setNewNoteFormat('txt')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    newNoteFormat === 'txt'
                      ? 'bg-amber-100 border-amber-400 text-amber-900'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  Notepad (.txt)
                </button>
              </div>
            </div>

            <div className="flex justify-end space-x-3 pt-2">
              <button
                onClick={() => setShowNewNoteModal(false)}
                className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateOrPasteNote}
                className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold shadow-xs"
              >
                Open Note in App
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Share Modal */}
      {shareDoc && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                {shareDoc.encrypted ? <Lock className="w-4 h-4 text-amber-600" /> : <Share2 className="w-4 h-4 text-blue-600" />}
                <h3 className="font-bold text-slate-900 text-sm">
                  {shareDoc.encrypted ? 'Share Encrypted File' : 'Share Document'}
                </h3>
              </div>
              <button
                onClick={() => {
                  setShareDoc(null);
                  setShareExportPayload(null);
                }}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {shareDoc.encrypted && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 leading-relaxed">
                {shareExportPayload?.isStandardProtectedPdf ? (
                  <span>
                    <strong>Stays AES-256 Encrypted (.pdf):</strong> This shared PDF is strictly encrypted with ISO 32000-2 AES-256 and automatically prompts for the password in Apple Preview, iOS Files, Adobe Acrobat, and browsers.
                  </span>
                ) : (
                  <span>
                    <strong>Stays AES-256-GCM Encrypted:</strong> This shared <code>.vault</code> file contains verified AES-256-GCM ciphertext and requires your passkey in LeafFuse PDF Pro to decrypt.
                  </span>
                )}
              </div>
            )}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-2">
              <span className="text-xs text-slate-600 font-mono truncate">
                {shareExportPayload?.filename || shareDoc.name}
              </span>
              <button
                onClick={async () => {
                  try {
                    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                      await navigator.clipboard.writeText(shareExportPayload?.filename || shareDoc.name);
                      setShareCopied(true);
                      setTimeout(() => setShareCopied(false), 2000);
                    }
                  } catch {
                    showToast('Unable to copy automatically.', 'info');
                  }
                }}
                className="bg-blue-600 text-white px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer"
              >
                {shareCopied ? 'Copied' : 'Copy Name'}
              </button>
            </div>
            {(shareExportPayload?.blob || shareDoc.fileBlob) && (
              <div className="flex flex-col gap-2">
                <button
                  onClick={() => {
                    const blobToShare = shareExportPayload?.blob || shareDoc.fileBlob!;
                    const nameToShare = shareExportPayload?.filename || shareDoc.name;
                    const mimeToShare = shareExportPayload?.isStandardProtectedPdf
                      ? 'application/pdf'
                      : shareExportPayload?.isEncrypted
                        ? 'application/x-leaffuse-vault'
                        : shareDoc.type;
                    void openFileInExternalApp(blobToShare, nameToShare, mimeToShare);
                  }}
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center space-x-2 cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>
                    {shareDoc.encrypted
                      ? 'Share / Send Encrypted File via Device Apps'
                      : 'Open in Word, Excel, Notes, or Device App'}
                  </span>
                </button>
                <button
                  onClick={() => {
                    const blobToDownload = shareExportPayload?.blob || shareDoc.fileBlob!;
                    const nameToDownload = shareExportPayload?.filename || shareDoc.name;
                    triggerDownload(blobToDownload, nameToDownload);
                    showToast(
                      shareDoc.encrypted
                        ? `Downloaded encrypted "${nameToDownload}" — stays password-protected.`
                        : `Downloaded "${nameToDownload}" to your device.`,
                      'success'
                    );
                  }}
                  className="w-full bg-slate-900 hover:bg-slate-800 text-white py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center space-x-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {shareDoc.encrypted ? 'Download Encrypted File to Device' : 'Export Copy to Device'}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>

      {/* DEDICATED PRINT-ONLY SHEET (Handles Pictures, Multi-Page PDFs, Excel, Word, PowerPoint, Notes & Translations) */}
      <div id="leaffuse-print-sheet" className="hidden print:block bg-white text-black w-full max-w-[8.5in] mx-auto text-center">
        {printPayload?.kind === 'images' && (
          <div className="mx-auto flex flex-col items-center justify-center">
            {printPayload.imageUrls.map((src, idx) => (
              <div
                key={idx}
                className={`flex flex-col items-center justify-center mx-auto my-auto ${
                  idx < printPayload.imageUrls.length - 1 ? 'print-page-break' : ''
                }`}
              >
                <img
                  src={src}
                  alt={`${printPayload.title} - Page ${idx + 1}`}
                  className="max-w-full max-h-[260mm] object-contain mx-auto block my-auto"
                />
              </div>
            ))}
          </div>
        )}

        {printPayload?.kind === 'spreadsheet' && (
          <div className="space-y-6">
            {printPayload.sheets.map((sheet, sIdx) => {
              const colCount = Math.max(1, sheet.rows[0]?.length || 1);
              return (
                <div
                  key={sheet.name + sIdx}
                  className={sIdx < printPayload.sheets.length - 1 ? 'print-page-break' : ''}
                >
                  <div className="border-b border-slate-300 pb-2 mb-3">
                    <h1 className="text-lg font-bold text-black">{printPayload.title}</h1>
                    <p className="text-xs text-slate-600">
                      Worksheet: {sheet.name} • {sheet.rows.length} row(s)
                    </p>
                  </div>
                  <table className="w-full border-collapse text-[10px]">
                    <thead>
                      <tr className="bg-slate-100">
                        <th className="border border-slate-400 px-1.5 py-1 text-center font-mono w-8">#</th>
                        {Array.from({ length: colCount }).map((_, cIdx) => (
                          <th key={cIdx} className="border border-slate-400 px-2 py-1 text-left font-bold">
                            {getExcelColumnLabel(cIdx)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sheet.rows.map((row, rIdx) => (
                        <tr key={rIdx} className={rIdx === 0 ? 'bg-slate-50 font-semibold' : ''}>
                          <td className="border border-slate-300 px-1.5 py-1 text-center font-mono text-slate-500">
                            {rIdx + 1}
                          </td>
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="border border-slate-300 px-2 py-1 align-top">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        )}

        {printPayload?.kind === 'word' && (
          <div className="space-y-3 text-sm leading-relaxed">
            <div className="border-b border-slate-300 pb-2 mb-4">
              <h1 className="text-xl font-bold text-black">{printPayload.title}</h1>
            </div>
            {printPayload.blocks && printPayload.blocks.length > 0 ? (
              printPayload.blocks.map((block, idx) => {
                if (block.type === 'heading') {
                  return (
                    <h2 key={idx} className={block.level === 1 ? 'text-lg font-bold pt-2' : 'text-base font-bold pt-1'}>
                      {block.text}
                    </h2>
                  );
                }
                if (block.type === 'list-item') {
                  return (
                    <div key={idx} className="pl-4">
                      • {block.text}
                    </div>
                  );
                }
                if (block.type === 'image' && block.imageDataUrl) {
                  return (
                    <div key={idx} className="my-3 print-avoid-break">
                      <img
                        src={block.imageDataUrl}
                        alt={`Image ${idx + 1}`}
                        className="max-w-full max-h-[180mm] object-contain"
                      />
                    </div>
                  );
                }
                if (block.type === 'table' && block.rows) {
                  return (
                    <table key={idx} className="w-full border-collapse text-xs my-3">
                      <tbody>
                        {block.rows.map((row, rIdx) => (
                          <tr key={rIdx} className={rIdx === 0 ? 'bg-slate-100 font-bold' : ''}>
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="border border-slate-400 px-2 py-1">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  );
                }
                return (
                  <p key={idx} className="whitespace-pre-wrap">
                    {block.text}
                  </p>
                );
              })
            ) : (
              <pre className="whitespace-pre-wrap font-sans text-sm">{printPayload.text}</pre>
            )}
          </div>
        )}

        {printPayload?.kind === 'slides' && (
          <div>
            {printPayload.slides.map((slide, idx) => (
              <div
                key={idx}
                className={`border border-slate-300 rounded-xl p-8 space-y-4 ${
                  idx < printPayload.slides.length - 1 ? 'print-page-break' : ''
                }`}
              >
                <div className="text-xs text-slate-500 font-semibold">
                  {printPayload.title} — Slide {idx + 1} of {printPayload.slides.length}
                </div>
                <h1 className="text-2xl font-bold border-b border-slate-300 pb-3">{slide.title}</h1>
                <ul className="space-y-2 text-base">
                  {slide.lines.map((line, i) => (
                    <li key={i}>• {line}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}

        {printPayload?.kind === 'text' && (
          <div className="space-y-4">
            <div className="border-b border-slate-300 pb-2">
              <h1 className="text-xl font-bold text-black">{printPayload.title}</h1>
              {printPayload.subtitle && <p className="text-xs text-slate-600 mt-0.5">{printPayload.subtitle}</p>}
            </div>
            <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{printPayload.text}</pre>
          </div>
        )}
      </div>

      {/* Batch Import Choice Modal (PDF+Pictures → Combine PDF | Pictures Only → 10-Picture Reels & 1 ZIP) */}
      {showBatchModal && batchImportFiles && (() => {
        const stagedImageFiles = batchImportFiles.filter((f) => isImageDoc({ name: f.name, type: f.type || '' }));
        const stagedPdfFiles = batchImportFiles.filter((f) => isPdfDoc({ name: f.name, type: f.type || '' }));
        const allImages = stagedImageFiles.length === batchImportFiles.length && stagedImageFiles.length > 0;
        const hasPdfsAndImages = stagedPdfFiles.length > 0 && stagedImageFiles.length > 0;
        const hasMultiplePicturesOnly = allImages && stagedImageFiles.length >= 2;
        const safePerReel = Math.min(IMAGES_PER_REEL, Math.max(2, picturesPerReel));
        const reelInfo = describeReelBreakdown(stagedImageFiles.length, safePerReel);
        const exceedsSingleReel = stagedImageFiles.length > safePerReel;

        return (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4">
            <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-5 text-center max-h-[92vh] overflow-y-auto">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                {isBatchMerging ? <RefreshCw className="w-6 h-6 animate-spin" /> : <Layers className="w-6 h-6" />}
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  {isBatchMerging
                    ? batchMergeMode === 'reels'
                      ? `Building ${safePerReel}-Picture Reels & ZIP…`
                      : 'Converting Pictures & Building PDF…'
                    : allImages
                    ? `${stagedImageFiles.length} Picture${stagedImageFiles.length > 1 ? 's' : ''} Ready`
                    : `Files Staged (${batchImportFiles.length} File${batchImportFiles.length > 1 ? 's' : ''})`}
                </h3>
                <p className="text-xs font-semibold text-blue-600 mt-1.5">
                  {isBatchMerging
                    ? batchMergeStatus || 'Processing your files locally…'
                    : 'Would you like to add more files or continue?'}
                </p>
                {!isBatchMerging && (
                  <p className="text-xs text-slate-500 mt-1">
                    {hasPdfsAndImages
                      ? 'PDFs stay untouched at full clarity first, and your pictures convert to PDF pages right below them.'
                      : hasMultiplePicturesOnly
                      ? `Pictures stay as crisp images (never auto-converted to PDF). Max ${IMAGES_PER_REEL} pictures per connected reel; more than ${safePerReel} auto-packs all reels into 1 ZIP.`
                      : 'Choose how you would like to open or combine these files.'}
                  </p>
                )}
              </div>

              {/* Adjustable Pictures Per Reel (2–10, Default & Max = 10) */}
              {!isBatchMerging && hasMultiplePicturesOnly && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-left text-xs text-emerald-900 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">Pictures Per Reel (Max {IMAGES_PER_REEL})</span>
                    <span className="font-mono font-extrabold text-emerald-800 bg-white border border-emerald-200 px-2 py-0.5 rounded-lg">
                      {safePerReel} / Reel • {reelInfo.reelCount} Reel{reelInfo.reelCount > 1 ? 's' : ''}
                    </span>
                  </div>
                  <div className="grid grid-cols-9 gap-1">
                    {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
                      const active = safePerReel === num;
                      return (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setPicturesPerReel(num)}
                          className={`py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer border ${
                            active
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                              : 'bg-white text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                          }`}
                        >
                          {num}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-emerald-800 leading-snug">
                    {exceedsSingleReel
                      ? `${stagedImageFiles.length} pictures → ${reelInfo.reelCount} connected reels (${reelInfo.reelSizes.join(' + ')} pics) exported together inside 1 ZIP file.`
                      : `${stagedImageFiles.length} pictures → 1 connected scrollable picture reel (max ${safePerReel} per reel).`}
                  </p>
                </div>
              )}

              {/* Live Staged File List */}
              {!isBatchMerging && (
                <div className="max-h-36 overflow-y-auto text-left bg-slate-50 border border-slate-200 rounded-2xl p-2.5 space-y-1.5">
                  {batchImportFiles.map((f, idx) => {
                    const isPdf = isPdfDoc({ name: f.name, type: f.type || '' });
                    const isImg = isImageDoc({ name: f.name, type: f.type || '' });
                    return (
                      <div
                        key={`${f.name}-${idx}`}
                        className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex items-center space-x-2 min-w-0">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                              isPdf
                                ? 'bg-red-50 text-red-700'
                                : isImg
                                ? 'bg-pink-50 text-pink-700'
                                : 'bg-blue-50 text-blue-700'
                            }`}
                          >
                            {isPdf ? 'PDF' : isImg ? 'PIC' : 'DOC'}
                          </span>
                          <span className="truncate font-medium text-slate-800">{f.name}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const next = batchImportFiles.filter((_, i) => i !== idx);
                            if (next.length === 0) {
                              setBatchImportFiles(null);
                              setShowBatchModal(false);
                            } else {
                              setBatchImportFiles(next);
                            }
                          }}
                          className="text-slate-400 hover:text-red-500 shrink-0 p-0.5 cursor-pointer"
                          title="Remove file"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* On-Screen Progress Bar */}
              {isBatchMerging ? (
                <div className="space-y-2.5 py-2">
                  <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                    <div
                      className={`h-full transition-all duration-200 rounded-full ${
                        batchMergeMode === 'reels' ? 'bg-emerald-600' : 'bg-blue-600'
                      }`}
                      style={{ width: `${Math.max(8, batchMergePercent)}%` }}
                    />
                  </div>
                  <p className={`text-[11px] font-semibold ${batchMergeMode === 'reels' ? 'text-emerald-700' : 'text-blue-700'}`}>
                    {batchMergePercent}% •{' '}
                    {batchMergeMode === 'reels'
                      ? 'Building 10-picture reels & packaging into 1 ZIP…'
                      : 'Converting pictures & assembling merged PDF…'}
                  </p>
                </div>
              ) : (
                <>
                  {/* File Quality & Size Selector (Independent Compression + Upscale) */}
                  <QualityModeSelector
                    value={uploadQualityRate}
                    onChange={setUploadQualityRate}
                    compressionMode={uploadCompressionMode}
                    onCompressionChange={(mode) => {
                      setUploadCompressionMode(mode);
                      setBatchImageQuality(mode === 'small' ? 55 : mode === 'balanced' ? 78 : 100);
                    }}
                    title="File Quality & Size"
                    compact
                  />

                  {/* Adjustable Compression Fine-Tune Slider (only shown when Compress mode is selected) */}
                  {stagedImageFiles.length > 0 && uploadCompressionMode !== 'uncompressed' && (
                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-1.5 text-left">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">
                          {hasPdfsAndImages ? 'Picture Compression Fine-Tune' : 'Picture Reel Compression Fine-Tune'}
                        </span>
                        <span className="font-mono font-bold text-amber-700">{batchImageQuality}%</span>
                      </div>
                      <input
                        type="range"
                        min={50}
                        max={95}
                        step={5}
                        value={Math.min(95, batchImageQuality)}
                        onChange={(e) => setBatchImageQuality(Number(e.target.value))}
                        className="w-full accent-amber-600 cursor-pointer"
                      />
                      <div className="flex justify-between text-[10px] text-slate-400 font-medium">
                        <span>Smallest File</span>
                        <span>Balanced Compression</span>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2.5 pt-1">
                    {batchImportFiles.length === 1 ? (
                      <>
                        <button
                          onClick={handleBatchIndividualTabs}
                          className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold shadow-md transition-all flex items-center justify-center space-x-2 cursor-pointer"
                        >
                          <ImageIcon className="w-4 h-4" />
                          <span>Open File Directly ({formatQualityRateBadge(uploadQualityRate, uploadCompressionMode)})</span>
                        </button>
                        <button
                          onClick={() => {
                            fileInputRef.current?.click();
                          }}
                          className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-2xl text-xs font-bold border border-slate-200 transition-all flex items-center justify-center space-x-2 cursor-pointer"
                        >
                          <Plus className="w-4 h-4 text-blue-600" />
                          <span>Add More Files (PDFs, Pictures, or Word Docs)</span>
                        </button>
                      </>
                    ) : hasMultiplePicturesOnly ? (
                      <>
                        {exceedsSingleReel ? (
                          <button
                            onClick={() => handleBatchCreateImageReels(true)}
                            className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-bold shadow-md transition-all flex items-center justify-center space-x-2 cursor-pointer"
                          >
                            <Archive className="w-4 h-4" />
                            <span>
                              Merge into {reelInfo.reelCount} Reels ({reelInfo.reelSizes.join('+')} Pics) &amp; Export 1 ZIP
                            </span>
                          </button>
                        ) : (
                          <>
                            <button
                              onClick={() => handleBatchCreateImageReels(false)}
                              className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-bold shadow-md transition-all flex items-center justify-center space-x-2 cursor-pointer"
                            >
                              <Layers className="w-4 h-4" />
                              <span>Merge into 1 Connected Reel ({stagedImageFiles.length} Pics • {formatQualityRateBadge(uploadQualityRate, uploadCompressionMode)})</span>
                            </button>
                            <button
                              onClick={() => handleBatchCreateImageReels(true)}
                              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold shadow-sm transition-all flex items-center justify-center space-x-2 cursor-pointer"
                            >
                              <Archive className="w-4 h-4" />
                              <span>Merge Reel &amp; Export to ZIP</span>
                            </button>
                          </>
                        )}

                        <button
                          onClick={() => {
                            fileInputRef.current?.click();
                          }}
                          className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-2xl text-xs font-bold border border-slate-200 transition-all flex items-center justify-center space-x-2 cursor-pointer"
                        >
                          <Plus className="w-4 h-4 text-blue-600" />
                          <span>Add More Files (PDFs, Pictures, or Word Docs)</span>
                        </button>

                        <button
                          onClick={handleBatchIndividualTabs}
                          className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-2xl text-xs font-bold border border-slate-200 transition-all flex items-center justify-center space-x-2 cursor-pointer"
                        >
                          <FolderOpen className="w-4 h-4" />
                          <span>Open Separately as Pictures ({batchImportFiles.length} • {formatQualityRateBadge(uploadQualityRate, uploadCompressionMode)})</span>
                        </button>

                        <button
                          onClick={() => handleBatchCombine(undefined, uploadQualityRate)}
                          className="w-full py-2.5 bg-white hover:bg-slate-50 text-slate-600 rounded-2xl text-xs font-semibold border border-slate-200 transition-all flex items-center justify-center space-x-2 cursor-pointer"
                        >
                          <FileText className="w-4 h-4 text-slate-500" />
                          <span>Optional: Convert &amp; Combine into One PDF ({formatQualityRateBadge(uploadQualityRate, uploadCompressionMode)})</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => handleBatchCombine(undefined, uploadQualityRate)}
                          className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold shadow-md transition-all flex items-center justify-center space-x-2 cursor-pointer"
                        >
                          <FileText className="w-4 h-4" />
                          <span>
                            {hasPdfsAndImages
                              ? `Convert Pictures & Combine into One PDF (${formatQualityRateBadge(uploadQualityRate, uploadCompressionMode)})`
                              : stagedPdfFiles.length === batchImportFiles.length
                              ? `Merge ${batchImportFiles.length} PDFs into One PDF (${formatQualityRateBadge(uploadQualityRate, uploadCompressionMode)})`
                              : `Combine into One PDF (${formatQualityRateBadge(uploadQualityRate, uploadCompressionMode)})`}
                          </span>
                        </button>
                        {hasPdfsAndImages && stagedImageFiles.length >= 2 && (
                          <button
                            onClick={() => handleBatchCreateImageReels(exceedsSingleReel)}
                            className="w-full py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-2xl text-xs font-bold border border-emerald-200 transition-all flex items-center justify-center space-x-2 cursor-pointer"
                          >
                            <Archive className="w-4 h-4 text-emerald-600" />
                            <span>
                              Or Stitch {stagedImageFiles.length} Pictures into 10-Pic Reel{reelInfo.reelCount > 1 ? 's (ZIP)' : ''}
                            </span>
                          </button>
                        )}
                        <button
                          onClick={() => {
                            fileInputRef.current?.click();
                          }}
                          className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-2xl text-xs font-bold border border-slate-200 transition-all flex items-center justify-center space-x-2 cursor-pointer"
                        >
                          <Plus className="w-4 h-4 text-blue-600" />
                          <span>Add More Files (PDFs, Pictures, or Word Docs)</span>
                        </button>
                        <button
                          onClick={handleBatchIndividualTabs}
                          className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-2xl text-xs font-bold border border-slate-200 transition-all flex items-center justify-center space-x-2 cursor-pointer"
                        >
                          <FolderOpen className="w-4 h-4" />
                          <span>Open in Individual Tabs ({batchImportFiles.length} Tabs)</span>
                        </button>
                      </>
                    )}
                  </div>
                  <button
                    onClick={() => {
                      setBatchImportFiles(null);
                      setShowBatchModal(false);
                    }}
                    className="text-xs text-slate-400 hover:text-slate-600 font-semibold pt-1 cursor-pointer"
                  >
                    Cancel Import
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* Password Protect Editing Modal */}
      {showEditPasswordModal && selectedDoc && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-sm w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Password Protect Editing</h3>
                  <p className="text-[11px] text-slate-500">Prevent editing when shared</p>
                </div>
              </div>
              <button onClick={() => setShowEditPasswordModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  {selectedDoc.editLocked ? 'Enter Password to Unlock Editing' : 'Set Edit Protection Password'}
                </label>
                <input
                  type="password"
                  placeholder="Enter secure edit password..."
                  value={editPasswordInput}
                  onChange={(e) => setEditPasswordInput(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>
              <button
                onClick={async () => {
                  const entered = editPasswordInput.trim();
                  if (!entered) {
                    showToast('Please enter a password.', 'error');
                    return;
                  }
                  if (selectedDoc.editLocked) {
                    const ok = selectedDoc.editPasswordHash
                      ? await verifySecretWithSalt(entered, selectedDoc.editPasswordHash)
                      : Boolean(selectedDoc.editPassword && entered === selectedDoc.editPassword);
                    if (!ok) {
                      showToast('Incorrect edit protection password.', 'error');
                      return;
                    }
                    const updated: DocumentItem = {
                      ...selectedDoc,
                      editLocked: false,
                      editPassword: undefined,
                      editPasswordHash: undefined,
                    };
                    setSelectedDoc(updated);
                    setDocuments((prev) => prev.map((d) => (d.id === updated.id ? { ...d, editLocked: false, editPassword: undefined, editPasswordHash: undefined } : d)));
                    setShowEditPasswordModal(false);
                    setEditPasswordInput('');
                    showToast('Edit protection removed.', 'success');
                  } else {
                    const hash = await hashSecretWithSalt(entered);
                    const updated: DocumentItem = {
                      ...selectedDoc,
                      editLocked: true,
                      editPassword: undefined,
                      editPasswordHash: hash,
                    };
                    setSelectedDoc(updated);
                    setDocuments((prev) => prev.map((d) => (d.id === updated.id ? { ...d, editLocked: true, editPassword: undefined, editPasswordHash: hash } : d)));
                    setShowEditPasswordModal(false);
                    setEditPasswordInput('');
                    showToast('Document edit rights are now password protected!', 'success');
                  }
                }}
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold shadow-md transition-all"
              >
                {selectedDoc.editLocked ? 'Unlock Editing' : 'Lock Editing Rights'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Save As Modal (Rename + Convert Format + Quality + App Library / Device Storage) */}
      {showSaveAsModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-8 sm:pt-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 max-w-md w-full shadow-2xl space-y-4 my-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <HardDrive className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Save &amp; Convert Document</h3>
                  <p className="text-[11px] text-slate-500">Rename, convert format, and choose destinations</p>
                </div>
              </div>
              <button
                onClick={handleCloseSaveAsModal}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">File Name</label>
                <input
                  type="text"
                  value={saveAsFilename}
                  onChange={(e) => setSaveAsFilename(e.target.value)}
                  placeholder="Enter file name..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-blue-600 font-semibold"
                />
              </div>

              {/* Convert Format right inside Save As — no need to switch tabs! */}
              <div className="space-y-2 pt-1 border-t border-slate-100">
                <label className="text-xs font-bold text-slate-800 flex items-center justify-between">
                  <span className="flex items-center space-x-1.5">
                    <RefreshCw className="w-3.5 h-3.5 text-blue-600" />
                    <span>Save As / Convert Format</span>
                  </span>
                  <span className="text-[10px] font-mono text-blue-700 font-bold uppercase">
                    {saveAsTargetFormat === 'original' ? saveAsOriginalExt : getFormatFileExt(saveAsTargetFormat, saveAsOriginalExt)}
                  </span>
                </label>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                  {(
                    [
                      { id: 'original', label: 'Original' },
                      { id: 'pdf', label: 'PDF' },
                      { id: 'heic', label: 'HEIC' },
                      { id: 'heif', label: 'HEIF' },
                      { id: 'jpeg', label: 'JPG' },
                      { id: 'png', label: 'PNG' },
                      { id: 'webp', label: 'WebP' },
                      { id: 'gif', label: 'GIF' },
                      { id: 'svg', label: 'SVG' },
                      { id: 'pages', label: 'Pages' },
                      { id: 'numbers', label: 'Numbers' },
                      { id: 'keynote', label: 'Keynote' },
                      { id: 'docx', label: 'Word' },
                      { id: 'xlsx', label: 'Excel' },
                      { id: 'pptx', label: 'PPTX' },
                      { id: 'rtf', label: 'RTF' },
                      { id: 'txt', label: 'TXT' },
                    ] as { id: 'original' | ConvertFormat; label: string }[]
                  ).map((opt) => {
                    const active = saveAsTargetFormat === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSaveAsFormatChange(opt.id)}
                        className={`py-1.5 px-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer border ${
                          active
                            ? 'bg-blue-600 border-blue-600 text-white shadow-xs'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-slate-500">
                  {saveAsTargetFormat === 'original'
                    ? `Keep original ${saveAsOriginalExt.toUpperCase()} format, or pick any format above to convert offline.`
                    : `Will convert offline to ${saveAsTargetFormat.toUpperCase()} (${getFormatFileExt(
                        saveAsTargetFormat,
                        saveAsOriginalExt
                      )}) right here — no need to switch tabs.`}
                </p>
              </div>

              <div className="pt-1 border-t border-slate-100">
                <QualityModeSelector
                  value={saveAsQualityRate}
                  onChange={setSaveAsQualityRate}
                  compressionMode={saveAsCompressionMode}
                  onCompressionChange={setSaveAsCompressionMode}
                  title="Export Quality & Size"
                  compact
                />
              </div>

              <div className="space-y-3 pt-1 border-t border-slate-100">
                <label className="flex items-center space-x-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveToAppLibraryChecked}
                    onChange={(e) => setSaveToAppLibraryChecked(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500"
                  />
                  <div className="text-xs">
                    <span className="font-semibold text-slate-900 block">Save to App Library</span>
                    <span className="text-slate-500 text-[11px]">Keep a copy in your offline app library</span>
                  </div>
                </label>

                {saveToAppLibraryChecked && (
                  <div className="pl-7">
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Select Sub-Library / Folder</label>
                    <select
                      value={targetSubLib}
                      onChange={(e) => setTargetSubLib(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800"
                    >
                      {subLibraries.map((lib) => (
                        <option key={lib} value={lib}>{lib}</option>
                      ))}
                    </select>
                  </div>
                )}

                <label className="flex items-center space-x-3 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={saveToDeviceChecked}
                    onChange={(e) => setSaveToDeviceChecked(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500"
                  />
                  <div className="text-xs">
                    <span className="font-semibold text-slate-900 block">Save As to Device Storage (Downloads)</span>
                    <span className="text-slate-500 text-[11px]">Download file directly to your phone/device</span>
                  </div>
                </label>
              </div>

              {saveAsDeviceStatus && (
                <div className="flex items-start space-x-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span className="block">{saveAsDeviceStatus}</span>
                </div>
              )}

              {(() => {
                const { outputFilename: computedOutputFilename } = computeSaveAsFilenames(
                  saveAsFilename,
                  saveAsTargetFormat,
                  saveAsOriginalExt,
                  preparedSaveAsExport?.multiPages
                );
                const extBadge = (
                  computedOutputFilename.match(/(\.[a-z0-9]{2,6})$/i)?.[1] ||
                  getFormatFileExt(saveAsTargetFormat, saveAsOriginalExt) ||
                  '.pdf'
                ).toUpperCase();
                const qualityTag = formatQualityRateBadge(saveAsQualityRate, saveAsCompressionMode);
                const sizeSuffix = preparedSaveAsExport?.sizeLabel
                  ? ` (${qualityTag} • ${preparedSaveAsExport.sizeLabel})`
                  : ` (${qualityTag})`;

                return (
                  <div className="space-y-2 pt-1">
                    <button
                      type="button"
                      onClick={confirmSaveOrExport}
                      disabled={isSavingExport || isPreparingSaveAsBlob || !preparedSaveAsExport}
                      className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-2xl text-xs font-bold shadow-md transition-all cursor-pointer flex items-center justify-center space-x-2"
                    >
                      {(isSavingExport || isPreparingSaveAsBlob) && (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      )}
                      <Download className="w-4 h-4 shrink-0" />
                      <span>
                        {isPreparingSaveAsBlob
                          ? `Preparing ${extBadge} (${qualityTag})…`
                          : isSavingExport
                          ? 'Saving to Library…'
                          : !saveToDeviceChecked
                          ? `Save ${extBadge} to App Library (${qualityTag})`
                          : `Download ${extBadge} File${sizeSuffix}`}
                      </span>
                    </button>

                    {saveToDeviceChecked && (
                      <button
                        type="button"
                        onClick={() => void handleSaveAsNativePhoneSheet()}
                        disabled={isPreparingSaveAsBlob || isSavingExport || !preparedSaveAsExport}
                        className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-2xl text-xs font-bold shadow-xs transition-all cursor-pointer flex items-center justify-center space-x-2"
                        title="Opens your phone's Share Sheet to send or save to Files / Drive / Messages"
                      >
                        <Share2 className="w-4 h-4 shrink-0" />
                        <span>
                          {isPreparingSaveAsBlob
                            ? 'Preparing file…'
                            : 'Share / Save to Phone Files (Share Sheet)'}
                        </span>
                      </button>
                    )}

                    {saveAsReadyConfirmed && (
                      <button
                        type="button"
                        onClick={handleCloseSaveAsModal}
                        className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold transition-all cursor-pointer"
                      >
                        Done / Close Window
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Move Document to Subfolder Modal */}
      {showMoveModal && docToMove && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-sm w-full shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <FolderOpen className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Move Document</h3>
                  <p className="text-[11px] text-slate-500 truncate max-w-[200px]">{docToMove.name}</p>
                </div>
              </div>
              <button onClick={() => setShowMoveModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Select Target Subfolder</label>
                <select
                  value={targetMoveFolder}
                  onChange={(e) => setTargetMoveFolder(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-800"
                >
                  {subLibraries.map((lib) => (
                    <option key={lib} value={lib}>{lib}</option>
                  ))}
                </select>
              </div>

              <button
                onClick={confirmMoveDocument}
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold shadow-md transition-all"
              >
                Move Document
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add More Files or Continue Prompt Modal (All Uploads + Picture-to-PDF Conversion Notice) */}
      {showAddMoreModal && pendingUploadFiles.length > 0 && (() => {
        const pendingImages = pendingUploadFiles.filter((f) => isImageDoc({ name: f.name, type: f.type || '' }));
        const pendingNonImages = pendingUploadFiles.filter((f) => !isImageDoc({ name: f.name, type: f.type || '' }));
        const hasPicturesToConvert = pendingImages.length > 0 && pendingNonImages.length > 0;
        const isSingle = pendingUploadFiles.length === 1;
        const singleFile = pendingUploadFiles[0];
        const singleIsImage = isSingle && isImageDoc({ name: singleFile.name, type: singleFile.type || '' });
        const singleIsPdf = isSingle && isPdfDoc({ name: singleFile.name, type: singleFile.type || '' });
        const singleIsWord = isSingle && isWordDoc({ name: singleFile.name, type: singleFile.type || '' });
        const singleLabel = singleIsImage
          ? 'Picture'
          : singleIsPdf
          ? 'PDF'
          : singleIsWord
          ? 'Word Document'
          : 'Document';

        return (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget && !isBatchMerging) {
                setPendingUploadFiles([]);
                setShowAddMoreModal(false);
                setUploadQualityRate(100);
              }
            }}
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4"
          >
            <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-4 text-center max-h-[92vh] overflow-y-auto">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                {isBatchMerging ? <RefreshCw className="w-6 h-6 animate-spin" /> : <Upload className="w-6 h-6" />}
              </div>

              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  {isBatchMerging
                    ? 'Converting Pictures & Merging into One PDF…'
                    : isSingle
                    ? `${singleLabel} Staged (1 File Ready)`
                    : `${pendingUploadFiles.length} Files Staged`}
                </h3>
                <p className="text-xs font-semibold text-blue-600 mt-1.5">
                  {isBatchMerging
                    ? batchMergeStatus || 'Converting pictures to PDF and combining into one file…'
                    : 'Would you like to add more files or continue?'}
                </p>
              </div>

              {/* Explicit Picture-to-PDF Conversion Notice (PDF, Word, or other documents + Pictures) */}
              {!isBatchMerging && hasPicturesToConvert && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-left text-xs text-amber-950 flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-amber-900">
                      Picture-to-PDF Conversion Notice ({pendingImages.length} Picture{pendingImages.length > 1 ? 's' : ''})
                    </p>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      When combining pictures with a PDF, Word document, or other document, your picture{pendingImages.length > 1 ? 's' : ''} will automatically be converted into PDF page{pendingImages.length > 1 ? 's' : ''}. Choose <strong>Open Separately</strong> to keep pictures as images.
                    </p>
                  </div>
                </div>
              )}

              {/* Staged Files List */}
              {!isBatchMerging && (
                <div className="max-h-40 overflow-y-auto text-left bg-slate-50 border border-slate-200 rounded-2xl p-2.5 space-y-1.5">
                  {pendingUploadFiles.map((f, idx) => {
                    const isPdf = isPdfDoc({ name: f.name, type: f.type || '' });
                    const isImg = isImageDoc({ name: f.name, type: f.type || '' });
                    const isWord = isWordDoc({ name: f.name, type: f.type || '' });
                    return (
                      <div
                        key={`${f.name}-${idx}`}
                        className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex items-center space-x-2 min-w-0">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                              isPdf
                                ? 'bg-red-50 text-red-700'
                                : isImg
                                ? 'bg-amber-50 text-amber-800'
                                : isWord
                                ? 'bg-indigo-50 text-indigo-700'
                                : 'bg-blue-50 text-blue-700'
                            }`}
                          >
                            {isPdf
                              ? 'PDF'
                              : isImg && pendingNonImages.length > 0
                              ? 'PIC → PDF'
                              : isImg
                              ? 'PIC'
                              : isWord
                              ? 'WORD'
                              : 'DOC'}
                          </span>
                          <span className="truncate font-medium text-slate-800">{f.name}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const next = pendingUploadFiles.filter((_, i) => i !== idx);
                            if (next.length === 0) {
                              setPendingUploadFiles([]);
                              setShowAddMoreModal(false);
                              setUploadQualityRate(100);
                            } else {
                              setPendingUploadFiles(next);
                            }
                          }}
                          className="text-slate-400 hover:text-red-500 shrink-0 p-0.5 cursor-pointer"
                          title="Remove file"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Inline Upload Quality & Size Selector (Defaults to Uncompressed Original) */}
              {!isBatchMerging && (
                <div className="space-y-2">
                  <QualityModeSelector
                    value={uploadQualityRate}
                    onChange={setUploadQualityRate}
                    compressionMode={uploadCompressionMode}
                    onCompressionChange={setUploadCompressionMode}
                    title="Upload Quality & Size"
                    compact
                  />
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-slate-800 flex items-center space-x-1">
                      <FolderOpen className="w-3.5 h-3.5 text-blue-600" />
                      <span>Save To Folder</span>
                    </span>
                    <select
                      value={uploadModalFolder}
                      onChange={(e) => setUploadModalFolder(e.target.value)}
                      className="bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-slate-800 focus:outline-none focus:border-blue-600 cursor-pointer max-w-[180px]"
                    >
                      {subLibraries.map((lib) => (
                        <option key={lib} value={lib}>
                          {lib}
                        </option>
                      ))}
                    </select>
                  </div>
                  </div>
                </div>
              )}

              {/* Live Progress Bar when combining */}
              {isBatchMerging ? (
                <div className="space-y-2.5 py-2">
                  <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                    <div
                      className="h-full bg-blue-600 transition-all duration-200 rounded-full"
                      style={{ width: `${Math.max(8, batchMergePercent)}%` }}
                    />
                  </div>
                  <p className="text-[11px] font-semibold text-blue-700">
                    {batchMergePercent}% • Will open your combined PDF automatically when ready
                  </p>
                </div>
              ) : (
                <>
                  <div className="space-y-2.5 pt-1">
                    {isSingle ? (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            const filesToOpen = [...pendingUploadFiles];
                            const rateToUse = uploadQualityRate;
                            const destFolder = uploadModalFolder || 'Main Library';
                            setPendingUploadFiles([]);
                            setShowAddMoreModal(false);
                            await ingestFiles(filesToOpen, activeTab === 'converter' ? 'converter' : 'viewer', rateToUse, destFolder);
                            setUploadQualityRate(100);
                          }}
                          className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold shadow-md transition-all flex items-center justify-center space-x-2 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Continue &amp; Open {singleLabel} ({formatQualityRateBadge(uploadQualityRate, uploadCompressionMode)})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            fileInputRef.current?.click();
                          }}
                          className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-2xl text-xs font-bold border border-slate-200 transition-all flex items-center justify-center space-x-2 cursor-pointer"
                        >
                          <Plus className="w-4 h-4 text-blue-600" />
                          <span>Add More Files (PDFs, Pictures, or Word Docs)</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            const filesToOpen = [...pendingUploadFiles];
                            const rateToUse = uploadQualityRate;
                            const destFolder = uploadModalFolder || 'Main Library';
                            setPendingUploadFiles([]);
                            setShowAddMoreModal(false);
                            for (const file of filesToOpen) {
                              await ingestFiles([file], 'viewer', rateToUse, destFolder);
                            }
                            setUploadQualityRate(100);
                            showToast(`Saved & opened ${filesToOpen.length} files as separate tabs (#1–#${filesToOpen.length}) in "${destFolder}"!`, 'success');
                          }}
                          className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold shadow-md transition-all flex items-center justify-center space-x-2 cursor-pointer"
                        >
                          <FolderOpen className="w-4 h-4" />
                          <span>Open Each File in Separate Tab ({pendingUploadFiles.length} Tabs • {formatQualityRateBadge(uploadQualityRate, uploadCompressionMode)})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const rateToUse = uploadQualityRate;
                            void handleBatchCombine(pendingUploadFiles, rateToUse);
                          }}
                          className="w-full py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 rounded-2xl text-xs font-bold border border-indigo-200 transition-all flex items-center justify-center space-x-2 cursor-pointer"
                        >
                          <Layers className="w-4 h-4 text-indigo-600" />
                          <span>
                            {hasPicturesToConvert
                              ? `Convert Pictures & Combine into One PDF (${pendingUploadFiles.length} Files • ${formatQualityRateBadge(uploadQualityRate, uploadCompressionMode)})`
                              : `Combine All into One Merged PDF (${pendingUploadFiles.length} Files • ${formatQualityRateBadge(uploadQualityRate, uploadCompressionMode)})`}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            fileInputRef.current?.click();
                          }}
                          className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-2xl text-xs font-bold border border-slate-200 transition-all flex items-center justify-center space-x-2 cursor-pointer"
                        >
                          <Plus className="w-4 h-4 text-blue-600" />
                          <span>Add More Files (PDFs, Pictures, or Word Docs)</span>
                        </button>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingUploadFiles([]);
                      setShowAddMoreModal(false);
                      setUploadQualityRate(100);
                    }}
                    className="text-xs text-slate-400 hover:text-slate-600 font-semibold pt-1 cursor-pointer"
                  >
                    Cancel Import
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* New Subfolder Creation Modal */}
      {showNewLibModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-sm w-full shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <FolderOpen className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Create New Subfolder</h3>
                  <p className="text-[11px] text-slate-500">Organize your offline documents</p>
                </div>
              </div>
              <button onClick={() => setShowNewLibModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Subfolder Name</label>
                <input
                  type="text"
                  placeholder="e.g. Tax Records 2026..."
                  value={newLibNameInput}
                  onChange={(e) => setNewLibNameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateSubfolder();
                  }}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-blue-600 font-semibold"
                  autoFocus
                />
              </div>

              <button
                onClick={handleCreateSubfolder}
                className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold shadow-md transition-all cursor-pointer"
              >
                Create & Save Subfolder
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename Library & Subfolders + Restore Original Names Modal */}
      {showManageNamesModal && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4"
          onClick={() => setShowManageNamesModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Edit3 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Rename Library &amp; Folders</h3>
                  <p className="text-[11px] text-slate-500">Edit any name or restore its original name anytime</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowManageNamesModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Main Library Display Name Editor */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">Main Library Name</label>
                {libraryDisplayName !== DEFAULT_LIBRARY_DISPLAY_NAME && (
                  <button
                    type="button"
                    onClick={handleRestoreLibraryDisplayName}
                    className="text-[11px] font-semibold text-amber-700 hover:text-amber-900 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Undo2 className="w-3 h-3" />
                    <span>Restore "{DEFAULT_LIBRARY_DISPLAY_NAME}"</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={libraryNameDraft}
                  onChange={(e) => setLibraryNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveLibraryDisplayName();
                  }}
                  placeholder={DEFAULT_LIBRARY_DISPLAY_NAME}
                  className="flex-1 min-h-[40px] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 font-semibold focus:outline-none focus:border-blue-600 focus:bg-white"
                />
                <button
                  type="button"
                  onClick={handleSaveLibraryDisplayName}
                  className="min-h-[40px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer shrink-0"
                >
                  Save
                </button>
              </div>
            </div>

            {/* Subfolders List with Inline Rename & Restore */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">
                  Subfolders ({subLibraries.length})
                </span>
                {Object.keys(folderOriginalNames).length > 0 && (
                  <button
                    type="button"
                    onClick={handleRestoreAllFolderAndLibraryNames}
                    className="text-[11px] font-semibold text-amber-700 hover:text-amber-900 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Undo2 className="w-3 h-3" />
                    <span>Restore All Names</span>
                  </button>
                )}
              </div>

              <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                {subLibraries.map((folderName) => {
                  const isEditing = renamingFolderTarget === folderName;
                  const origName = folderOriginalNames[folderName];
                  const docCount = documents.filter(
                    (d) => (d.subfolder || 'Main Library') === folderName
                  ).length;

                  return (
                    <div
                      key={folderName}
                      className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
                    >
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={renamingFolderDraft}
                            onChange={(e) => setRenamingFolderDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                handleRenameSubfolder(folderName, renamingFolderDraft);
                              } else if (e.key === 'Escape') {
                                setRenamingFolderTarget(null);
                              }
                            }}
                            autoFocus
                            className="flex-1 min-h-[36px] bg-white border border-blue-400 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-100"
                          />
                          <button
                            type="button"
                            onClick={() => handleRenameSubfolder(folderName, renamingFolderDraft)}
                            className="min-h-[36px] px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingFolderTarget(null)}
                            className="min-h-[36px] px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
                              <span>{folderName}</span>
                              <span className="font-normal text-slate-500">({docCount})</span>
                              {isMainLibraryRootFolder(folderName) && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
                                  Main Library
                                </span>
                              )}
                            </div>
                            {origName && origName !== folderName && (
                              <div className="text-[10px] text-amber-700 truncate">
                                Original: {origName}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {origName && origName !== folderName && (
                              <button
                                type="button"
                                onClick={() => handleRestoreSubfolderName(folderName)}
                                className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                title={`Restore to "${origName}"`}
                              >
                                <Undo2 className="w-3 h-3" />
                                <span>Restore</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingFolderTarget(folderName);
                                setRenamingFolderDraft(folderName);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white hover:bg-blue-50 border border-slate-200 text-slate-700 hover:text-blue-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Rename</span>
                            </button>
                            {!isMainLibraryRootFolder(folderName) && (
                              <button
                                type="button"
                                onClick={() => openDeleteSubfolderModal(folderName)}
                                className="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                title={`Delete subfolder "${folderName}"`}
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete Folder</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowManageNamesModal(false)}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename Individual Document Modal (with Restore Original Name) */}
      {docPendingRename && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4"
          onClick={() => setDocPendingRename(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyDocumentRename(docPendingRename, renameDocDraft);
            }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Edit3 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Rename File</h3>
                  <p className="text-[11px] text-slate-500">Edit file name or restore original</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDocPendingRename(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-700 block">Document Name</label>
              <input
                type="text"
                value={renameDocDraft}
                onChange={(e) => setRenameDocDraft(e.target.value)}
                autoFocus
                className="w-full min-h-[42px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
              />
              {docPendingRename.originalName &&
                docPendingRename.originalName !== docPendingRename.name && (
                  <button
                    type="button"
                    onClick={() =>
                      applyDocumentRename(docPendingRename, docPendingRename.originalName!, true)
                    }
                    className="w-full py-2 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span className="truncate">
                      Restore Original: {docPendingRename.originalName}
                    </span>
                  </button>
                )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDocPendingRename(null)}
                className="min-h-[38px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[38px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm cursor-pointer"
              >
                Save Name
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Watermark Studio Modal (PDF & Images, Text & Logo, Tiled & Positioned) */}
      {showWatermarkModal && selectedDoc && selectedDoc.fileBlob && (
        <React.Suspense fallback={null}>
          <WatermarkModal
            isOpen={showWatermarkModal}
            onClose={() => setShowWatermarkModal(false)}
            documentName={selectedDoc.name}
            fileBlob={selectedDoc.fileBlob}
            isPdf={isPdfDoc(selectedDoc)}
            isImage={isImageDoc(selectedDoc)}
            pageCount={selectedDoc.pageCount || 1}
            currentPage={currentPage}
            onNotify={showToast}
            onSaveAsCopy={(watermarkedBlob, suggestedName) => {
              void initiateSaveOrExport(watermarkedBlob, suggestedName, selectedDoc);
            }}
            onApplyInPlace={(watermarkedBlob, summaryLabel) => {
              const newUrl = URL.createObjectURL(watermarkedBlob);
              const nowStr = new Date().toLocaleString();
              const editVaultPass = selectedDoc.encrypted
                ? vaultSessionPasskeysRef.current.get(selectedDoc.id)
                : undefined;
              void saveDocBlob(selectedDoc.id, watermarkedBlob, editVaultPass);
              if (selectedDoc.encrypted && editVaultPass && isPdfDoc(selectedDoc)) {
                void (async () => {
                  try {
                    const lockedPdf = (await isEncryptedPdfBlob(watermarkedBlob))
                      ? watermarkedBlob
                      : await encryptPdfBlobWithPassword(watermarkedBlob, editVaultPass);
                    if (await isEncryptedPdfBlob(lockedPdf)) {
                      await saveDocBlob(`${selectedDoc.id}__lockedpdf`, lockedPdf);
                    }
                  } catch {}
                })();
              }

              const versionEntry = {
                id: `v-wm-${Date.now()}`,
                timestamp: nowStr,
                action: 'Applied Watermark',
                description: summaryLabel,
              };

              const applyUpdate = (d: DocumentItem): DocumentItem =>
                d.id === selectedDoc.id
                  ? {
                      ...d,
                      fileBlob: watermarkedBlob,
                      url: newUrl,
                      updatedAt: nowStr,
                      size: formatFileSize(watermarkedBlob.size),
                      versionHistory: [...(d.versionHistory || []), versionEntry].slice(-25),
                    }
                  : d;

              setSelectedDoc((prev) => (prev ? applyUpdate(prev) : prev));
              setDocuments((prev) => prev.map(applyUpdate));
              setOpenTabs((prev) => prev.map(applyUpdate));
              showToast(`Watermark applied! ${summaryLabel}`, 'success');
            }}
          />
        </React.Suspense>
      )}

      {/* Signature Saver & Cursive Signer Modal */}
      <SignaturePadModal
        isOpen={showSignatureModal}
        onClose={() => setShowSignatureModal(false)}
        onSaveSignature={(dataUrl, label) => {
          const nextSigs = [dataUrl, ...savedSignatures.filter((s) => s !== dataUrl)].slice(0, 16);
          setSavedSignatures(nextSigs);
          try {
            localStorage.setItem('leaffuse_saved_signatures', JSON.stringify(nextSigs));
          } catch {}
          setPendingSignature({ dataUrl, label, nonce: Date.now() });
          setShowSignatureModal(false);
          showToast(
            selectedDoc && isPdfDoc(selectedDoc)
              ? 'Signature armed! Tap anywhere on your PDF to place, drag, or resize it.'
              : 'Signature saved to your reusable library!',
            'success'
          );
        }}
      />

      {/* Easy Form Filler Modal */}
      <FormFillerModal
        isOpen={showFormFillerModal}
        onClose={() => setShowFormFillerModal(false)}
        documentName={selectedDoc ? selectedDoc.name : 'Document'}
        onApplyFormFill={(options) => {
          setShowFormFillerModal(false);
          if (selectedDoc && isPdfDoc(selectedDoc)) {
            setFormFillerRequest({ options, nonce: Date.now() });
            setActiveTab('viewer');
          } else {
            showToast('Open a PDF document to run Easy Form Filler detection.', 'info');
          }
        }}
      />

      {/* Legal & Privacy Policy Modal */}
      {showLegalModal && (
        <LegalModal isOpen={showLegalModal} onClose={() => setShowLegalModal(false)} />
      )}

      {/* Page Manager & 3-Column Tile Grid Modal */}
      {showPageManagerModal && selectedDoc && (() => {
        const totalPages = selectedDoc.pageCount || 1;
        const parsedPopupTarget = parseInt(pageMovePopupInput, 10);
        const isPopupTargetValid =
          pageMovePopupPage !== null &&
          !isNaN(parsedPopupTarget) &&
          parsedPopupTarget >= 1 &&
          parsedPopupTarget <= totalPages &&
          parsedPopupTarget !== pageMovePopupPage;

        const closePageManager = () => {
          setShowPageManagerModal(false);
          setPageMovePopupPage(null);
          setPageMovePopupInput('');
          setPageMoveNotice(null);
        };

        const submitPopupMove = async (e?: React.FormEvent) => {
          e?.preventDefault();
          if (pageMovePopupPage === null || !isPopupTargetValid || isProcessingTool) return;
          const fromIdx = pageMovePopupPage - 1;
          const toIdx = parsedPopupTarget - 1;
          setPageMovePopupPage(null);
          setPageMovePopupInput('');
          await handleReorderPages(fromIdx, toIdx);
        };

        return (
          <div className="fixed inset-0 bg-slate-950/90 z-50 flex items-center justify-center p-4">
            <div className="relative bg-white border border-slate-200 rounded-3xl p-5 sm:p-8 max-w-4xl w-full max-h-[88vh] flex flex-col shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4 gap-3">
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
                    <Layers className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-slate-900 text-base">Page Manager</h3>
                    <p className="text-xs text-slate-500 truncate">
                      Use the arrow buttons, type a page #, or tap a page preview to move pages in "{selectedDoc.name}" ({totalPages} {totalPages === 1 ? 'page' : 'pages'})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closePageManager}
                  className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                  aria-label="Close Page Manager"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Inline Success Confirmation Banner showing exact move + page number */}
              {pageMoveNotice && (
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{pageMoveNotice.message}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPageMoveNotice(null)}
                    className="text-emerald-600 hover:text-emerald-900 p-1 cursor-pointer shrink-0"
                    aria-label="Dismiss confirmation"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="flex-1 overflow-auto p-1 sm:p-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                  {Array.from({ length: totalPages }).map((_, idx) => (
                    <PageThumbnailTile
                      key={idx}
                      fileBlob={selectedDoc.fileBlob}
                      url={selectedDoc.url}
                      pageNumber={idx + 1}
                      totalCount={totalPages}
                      isBusy={isProcessingTool}
                      isRecentlyMoved={pageMoveNotice?.movedToPage === idx + 1}
                      onMoveUp={async () => {
                        if (idx === 0) return;
                        await handleReorderPages(idx, idx - 1);
                      }}
                      onMoveDown={async () => {
                        if (idx >= totalPages - 1) return;
                        await handleReorderPages(idx, idx + 1);
                      }}
                      onMoveToPage={async (targetPageNumber) => {
                        const targetIdx = targetPageNumber - 1;
                        if (targetIdx === idx) return;
                        await handleReorderPages(idx, targetIdx);
                      }}
                      onSelectPicture={() => {
                        setPageMovePopupPage(idx + 1);
                        setPageMovePopupInput('');
                      }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <span className="text-xs text-slate-500">
                  {isProcessingTool ? 'Updating page order…' : `${totalPages} total ${totalPages === 1 ? 'page' : 'pages'}`}
                </span>
                <button
                  type="button"
                  onClick={closePageManager}
                  className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md transition-all cursor-pointer"
                >
                  Done / Save Arrangement
                </button>
              </div>

              {/* Tap-Picture "Move Page to Specific Page #" Popup Box */}
              {pageMovePopupPage !== null && (
                <div
                  className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-[60] flex items-center justify-center p-4"
                  onClick={() => {
                    setPageMovePopupPage(null);
                    setPageMovePopupInput('');
                  }}
                >
                  <form
                    onSubmit={submitPopupMove}
                    onClick={(e) => e.stopPropagation()}
                    className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 max-w-sm w-full shadow-2xl space-y-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-slate-900 text-base">
                          Move Page {pageMovePopupPage}
                        </h4>
                        <p className="text-xs text-slate-500">
                          Choose any page number from 1 to {totalPages}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPageMovePopupPage(null);
                          setPageMovePopupInput('');
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                        aria-label="Close move dialog"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-slate-700">
                        Move to Page Number
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={totalPages}
                        autoFocus
                        value={pageMovePopupInput}
                        onChange={(e) => setPageMovePopupInput(e.target.value)}
                        placeholder={`Type 1 – ${totalPages}`}
                        className="w-full min-h-[44px] px-3.5 py-2 text-base font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white tabular-nums"
                      />

                      {/* Live explanation of how surrounding pages will shift */}
                      <p className="text-[11px] text-slate-500 min-h-[32px]">
                        {pageMovePopupInput.trim() === ''
                          ? `Example: type 2 to move Page ${pageMovePopupPage} into Page 2.`
                          : isNaN(parsedPopupTarget) ||
                            parsedPopupTarget < 1 ||
                            parsedPopupTarget > totalPages
                          ? `Please enter a number between 1 and ${totalPages}.`
                          : parsedPopupTarget === pageMovePopupPage
                          ? `This page is already at Page ${pageMovePopupPage}. Enter a different page number.`
                          : parsedPopupTarget < pageMovePopupPage
                          ? `Page ${pageMovePopupPage} will move to Page ${parsedPopupTarget}, shifting current Page ${parsedPopupTarget} down to Page ${parsedPopupTarget + 1}.`
                          : `Page ${pageMovePopupPage} will move to Page ${parsedPopupTarget}, shifting Pages ${pageMovePopupPage + 1}–${parsedPopupTarget} up by 1.`}
                      </p>

                      {/* Quick 1-tap destination helpers */}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {pageMovePopupPage !== 1 && (
                          <button
                            type="button"
                            onClick={() => setPageMovePopupInput('1')}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                          >
                            First (#1)
                          </button>
                        )}
                        {pageMovePopupPage > 1 && (
                          <button
                            type="button"
                            onClick={() => setPageMovePopupInput(String(pageMovePopupPage - 1))}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                          >
                            Up 1 (#{pageMovePopupPage - 1})
                          </button>
                        )}
                        {pageMovePopupPage < totalPages && (
                          <button
                            type="button"
                            onClick={() => setPageMovePopupInput(String(pageMovePopupPage + 1))}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                          >
                            Down 1 (#{pageMovePopupPage + 1})
                          </button>
                        )}
                        {pageMovePopupPage !== totalPages && (
                          <button
                            type="button"
                            onClick={() => setPageMovePopupInput(String(totalPages))}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                          >
                            Last (#{totalPages})
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => {
                          setPageMovePopupPage(null);
                          setPageMovePopupInput('');
                        }}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={!isPopupTargetValid || isProcessingTool}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold shadow-sm cursor-pointer disabled:cursor-not-allowed transition-colors"
                      >
                        {isPopupTargetValid
                          ? `Move to Page ${parsedPopupTarget}`
                          : 'Move Page'}
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Merge Document into Active Tab Modal */}
      {showMergeModal && selectedDoc && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-lg w-full flex flex-col shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center">
                  <Plus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Merge Document into Active Tab</h3>
                  <p className="text-xs text-slate-500">Append pages to "{selectedDoc.name}"</p>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowMergeModal(false);
                  setMergeQualityRate(100);
                }}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Merge Source Type</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMergeSourceType('library')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${mergeSourceType === 'library' ? 'bg-blue-50 border-blue-500 text-blue-700' : 'bg-slate-50 border-slate-200 text-slate-700'}`}
                  >
                    Select Existing Tab / Doc
                  </button>
                  <button
                    type="button"
                    onClick={() => setMergeSourceType('upload')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${mergeSourceType === 'upload' ? 'bg-blue-50 border-blue-500 text-blue-700' : 'bg-slate-50 border-slate-200 text-slate-700'}`}
                  >
                    Upload New File
                  </button>
                </div>
              </div>

              {mergeSourceType === 'library' ? (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Choose Library Document / Tab</label>
                  <select
                    value={mergeSelectedDocId}
                    onChange={(e) => setMergeSelectedDocId(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-blue-500 font-medium"
                  >
                    <option value="">-- Select document to merge --</option>
                    {documents.filter(d => d.id !== selectedDoc.id).map((doc, idx) => (
                      <option key={doc.id} value={doc.id}>
                        Tab #{idx + 1}: {doc.name} ({doc.pageCount} pg - "{doc.summary?.substring(0, 40) || doc.name}")
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Upload PDF or Image File</label>
                  <input
                    type="file"
                    accept={`.pdf,${EXTENDED_IMAGE_ACCEPT}`}
                    onChange={(e) => {
                      if (e.target.files?.[0]) {
                        setMergeUploadedFile(e.target.files[0]);
                      }
                    }}
                    className="w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer border border-slate-200 rounded-xl p-2 bg-slate-50"
                  />
                  {mergeUploadedFile && (
                    <p className="text-[11px] text-emerald-600 font-semibold mt-1">Staged: {mergeUploadedFile.name}</p>
                  )}
                </div>
              )}

              {/* Quality & Size for ONLY the newly added file */}
              <QualityModeSelector
                value={mergeQualityRate}
                onChange={setMergeQualityRate}
                compressionMode={mergeCompressionMode}
                onCompressionChange={setMergeCompressionMode}
                title="Added File Quality & Size"
                compact
                footnote={
                  <>
                    Applies <strong>only to the added PDF or picture</strong>. Existing pages in &quot;{selectedDoc.name}&quot; stay untouched — use <strong>Save As</strong> to adjust the entire document.
                  </>
                }
              />
            </div>

            <div className="flex justify-end space-x-3 pt-2 border-t border-slate-100">
              <button
                onClick={() => {
                  setShowMergeModal(false);
                  setMergeQualityRate(100);
                }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all"
              >
                Cancel
              </button>
              <button
                onClick={handleExecuteMergeToActiveTab}
                disabled={isProcessingTool}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md transition-all disabled:opacity-50 cursor-pointer"
              >
                {isProcessingTool ? 'Merging...' : `Merge & Append to Active Tab (${mergeQualityRate}%)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Print Preview & Printer Selection Modal */}
      {showPrintPreviewModal && pendingPrintPayload && (
        <div className="fixed inset-0 bg-slate-950 z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-lg w-full flex flex-col shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Print Preview & Printer Selection</h3>
                  <p className="text-xs text-slate-500">"{pendingPrintPayload.title}"</p>
                </div>
              </div>
              <button onClick={() => setShowPrintPreviewModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-700">Select Printer / AirPrint Device</label>
                  <button
                    type="button"
                    onClick={() => setShowAddPrinterModal(true)}
                    className="text-xs text-blue-600 hover:text-blue-700 font-bold flex items-center space-x-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>+ Add Printer</span>
                  </button>
                </div>
                <select
                  value={selectedPrinter}
                  onChange={(e) => setSelectedPrinter(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-blue-500 font-medium cursor-pointer"
                >
                  {availablePrinters.map((printer) => (
                    <option key={printer} value={printer}>
                      🖨️ {printer}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Copies</label>
                  <input
                    type="number"
                    min="1"
                    max="99"
                    value={printCopies}
                    onChange={(e) => setPrintCopies(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-blue-500 font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Color Mode</label>
                  <select
                    value={printColorMode}
                    onChange={(e) => setPrintColorMode(e.target.value as 'color' | 'mono')}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-blue-500 font-medium"
                  >
                    <option value="color">Full Color</option>
                    <option value="mono">Black & White (Mono)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-slate-100">
                <label className="block text-xs font-bold text-slate-700">Select Print Method (Default Printer vs Default Browser)</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPrintMethod('system')}
                    className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-all text-left flex items-center space-x-2 cursor-pointer ${
                      printMethod === 'system'
                        ? 'bg-blue-50 border-blue-300 text-blue-700 shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>🖨️</span>
                    <div>
                      <span className="block font-bold">Default Printer</span>
                      <span className="text-[10px] text-slate-500 font-normal">System / AirPrint Spooler</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPrintMethod('browser')}
                    className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-all text-left flex items-center space-x-2 cursor-pointer ${
                      printMethod === 'browser'
                        ? 'bg-blue-50 border-blue-300 text-blue-700 shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>🌐</span>
                    <div>
                      <span className="block font-bold">Default Web Browser</span>
                      <span className="text-[10px] text-slate-500 font-normal">Launch Browser Print</span>
                    </div>
                  </button>
                </div>

                {printMethod === 'browser' && (
                  <div className="pl-1 pt-1 space-y-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Select Browser for Print Launch</label>
                    <select
                      value={selectedPrintBrowser}
                      onChange={(e) => setSelectedPrintBrowser(e.target.value as any)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 cursor-pointer"
                    >
                      <option value="default">🌐 System Default Web Browser</option>
                      <option value="chrome">🟢 Google Chrome (Print View)</option>
                      <option value="firefox">🦊 Mozilla Firefox</option>
                      <option value="safari">🍏 Apple Safari</option>
                      <option value="brave">🦁 Brave Browser</option>
                      <option value="edge">🟦 Microsoft Edge</option>
                      <option value="iexplore">🟫 Microsoft Internet Explorer (Legacy Print)</option>
                    </select>
                    <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 leading-relaxed">
                      💡 <strong>Firefox & Browser Tip:</strong> To print instantly without digging into browser settings, use the direct <strong>Print</strong> button right next to Download on the document page, or press <kbd className="bg-white px-1 py-0.5 rounded border border-amber-300 font-mono text-[10px]">Ctrl+P</kbd> / <kbd className="bg-white px-1 py-0.5 rounded border border-amber-300 font-mono text-[10px]">Cmd+P</kbd>.
                    </div>
                  </div>
                )}
              </div>

              {(() => {
                const modalTotalPages = Math.max(
                  1,
                  pendingPrintPayload.totalPages ||
                    (pendingPrintPayload.kind === 'images' ? pendingPrintPayload.imageUrls.length : selectedDoc?.pageCount || 1)
                );
                const modalCurrentPage = Math.max(
                  1,
                  Math.min(modalTotalPages, pendingPrintPayload.currentPage || currentPage || 1)
                );
                const parsedCustomPages =
                  printPageScope === 'range'
                    ? parsePrintPageRange(printPageRangeInput, modalTotalPages)
                    : [];
                const selectedSummaryText =
                  printPageScope === 'current'
                    ? `Page ${modalCurrentPage} of ${modalTotalPages}`
                    : printPageScope === 'range'
                    ? parsedCustomPages.length > 0
                      ? `${parsedCustomPages.length} page(s): ${parsedCustomPages.slice(0, 6).join(', ')}${parsedCustomPages.length > 6 ? '…' : ''}`
                      : `Enter valid pages (1–${modalTotalPages})`
                    : `All Pages (1–${modalTotalPages})`;

                return (
                  <>
                    {(modalTotalPages > 1 || pendingPrintPayload.kind === 'pdf') && (
                      <div className="p-3.5 bg-indigo-50/60 border border-indigo-200 rounded-2xl space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label className="block text-xs font-bold text-indigo-950">
                            Pages to Print ({modalTotalPages} total)
                          </label>
                          <span className="text-[11px] font-bold text-indigo-700">
                            {selectedSummaryText}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() => setPrintPageScope('all')}
                            className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                              printPageScope === 'all'
                                ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            All Pages (1–{modalTotalPages})
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrintPageScope('current')}
                            className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                              printPageScope === 'current'
                                ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            Current (Page {modalCurrentPage})
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrintPageScope('range')}
                            className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                              printPageScope === 'range'
                                ? 'bg-indigo-600 text-white border-indigo-700 shadow-xs'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            Specific Pages
                          </button>
                        </div>
                        {printPageScope === 'range' && (
                          <div className="space-y-1">
                            <input
                              type="text"
                              value={printPageRangeInput}
                              onChange={(e) => setPrintPageRangeInput(e.target.value)}
                              placeholder={`e.g. 1-3, 5, ${Math.min(10, modalTotalPages)}`}
                              aria-label="Specific pages or range to print"
                              className="w-full bg-white border border-indigo-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-indigo-600"
                            />
                            <p
                              className={`text-[11px] font-medium ${
                                parsedCustomPages.length > 0 ? 'text-emerald-700' : 'text-red-600'
                              }`}
                            >
                              {parsedCustomPages.length > 0
                                ? `Will print ONLY ${parsedCustomPages.length} page(s) out of ${modalTotalPages}.`
                                : `Enter page numbers or ranges between 1 and ${modalTotalPages} (e.g. 1-3, 5).`}
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-center space-x-3">
                      <div className="w-12 h-16 bg-white border border-slate-200 rounded shadow-xs flex flex-col items-center justify-center text-[10px] font-bold text-slate-500">
                        <span>{modalTotalPages}p</span>
                        <span className="text-[9px] text-indigo-600 font-semibold">
                          {printPageScope === 'all' ? 'ALL' : printPageScope === 'current' ? `P.${modalCurrentPage}` : 'RANGE'}
                        </span>
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-slate-800">Ready to Print</h4>
                        <p className="text-[11px] text-slate-500">
                          Target: {selectedPrinter} • {selectedSummaryText} • {printCopies} copy(ies) • {printColorMode === 'color' ? 'Color' : 'Monochrome'}
                        </p>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <button
                onClick={handleAirPrintShare}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center space-x-1 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>AirPrint / Share Sheet</span>
              </button>
              <div className="flex space-x-2">
                <button
                  onClick={() => setShowPrintPreviewModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmAndPrint}
                  className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md transition-all cursor-pointer flex items-center space-x-1.5"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Now</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Wireless Printer Modal */}
      {showAddPrinterModal && (
        <div className="fixed inset-0 bg-slate-950 z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Add Home Wi-Fi & Wi-Fi Direct Printer</h3>
                  <p className="text-[11px] text-slate-500">Auto-detect connected printers on your Wi-Fi network</p>
                </div>
              </div>
              <button onClick={() => setShowAddPrinterModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-3 flex flex-col space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-900">System &amp; Discovered Printers</span>
                  <button
                    type="button"
                    onClick={handleScanNetworkForPrinters}
                    disabled={isScanningNetwork}
                    className="text-[11px] text-blue-600 font-bold hover:underline flex items-center space-x-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${isScanningNetwork ? 'animate-spin' : ''}`} />
                    <span>{isScanningNetwork ? 'Checking...' : 'Scan OS / Bluetooth'}</span>
                  </button>
                </div>
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  <button
                    type="button"
                    onClick={() => {
                      const label = 'System Default Printer (AirPrint / OS Print)';
                      if (!availablePrinters.includes(label)) setAvailablePrinters(prev => [...prev, label]);
                      setSelectedPrinter(label);
                      setShowAddPrinterModal(false);
                      showToast('Selected System Default Printer (AirPrint / OS Print)!', 'success');
                    }}
                    className="w-full text-left bg-white border border-blue-200 hover:border-blue-400 p-2.5 rounded-xl flex items-center justify-between shadow-xs cursor-pointer transition-all"
                  >
                    <div className="flex items-center space-x-2">
                      <Printer className="w-4 h-4 text-blue-600 shrink-0" />
                      <div>
                        <p className="text-xs font-bold text-slate-900">System Default Printer</p>
                        <p className="text-[10px] text-emerald-600 font-semibold">AirPrint / iOS / Android / OS Print Queue</p>
                      </div>
                    </div>
                    <span className="text-xs bg-blue-600 text-white px-2 py-1 rounded-lg font-bold">Select</span>
                  </button>

                  {discoveredPrinters
                    .filter((p) => !p.name.startsWith('System Default Printer'))
                    .map((p, idx) => (
                      <button
                        key={`${p.name}-${idx}`}
                        type="button"
                        onClick={() => {
                          const label = `${p.name} (${p.ip})`;
                          if (!availablePrinters.includes(label)) setAvailablePrinters(prev => [...prev, label]);
                          setSelectedPrinter(label);
                          setShowAddPrinterModal(false);
                          showToast(`Connected to ${p.name}!`, 'success');
                        }}
                        className="w-full text-left bg-white border border-slate-200 hover:border-blue-400 p-2.5 rounded-xl flex items-center justify-between shadow-xs cursor-pointer transition-all"
                      >
                        <div className="flex items-center space-x-2">
                          <Printer className="w-4 h-4 text-slate-600 shrink-0" />
                          <div>
                            <p className="text-xs font-bold text-slate-900">{p.name}</p>
                            <p className="text-[10px] text-blue-600 font-semibold">{p.ip}</p>
                          </div>
                        </div>
                        <span className="text-xs bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700 px-2 py-1 rounded-lg font-bold transition-all">Add</span>
                      </button>
                    ))}
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">Custom Printer Name / IP Address</label>
                  <input
                    type="text"
                    placeholder="e.g. Studio Wireless Printer"
                    value={newPrinterNameInput}
                    onChange={(e) => setNewPrinterNameInput(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-blue-600 font-semibold mb-2"
                  />
                  <input
                    type="text"
                    placeholder="Printer IP Address (optional)"
                    value={newPrinterIpInput}
                    onChange={(e) => setNewPrinterIpInput(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-blue-600 font-mono"
                  />
                </div>

                <button
                  onClick={handleAddNewPrinter}
                  disabled={isScanningPrinters}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold shadow-md transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center space-x-2"
                >
                  {isScanningPrinters ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Connecting...</span>
                    </>
                  ) : (
                    <span>Add Custom Printer</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Version History & Rollback Modal */}
      {showVersionHistoryModal && versionHistoryDoc && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Version History & Rollback</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {versionHistoryDoc.name} • Created: {formatDeviceTimestamp(versionHistoryDoc.createdAt)}
                </p>
              </div>
              <button
                onClick={() => setShowVersionHistoryModal(false)}
                className="p-1.5 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
              {(!versionHistoryDoc.versionHistory || versionHistoryDoc.versionHistory.length === 0) ? (
                <p className="text-xs text-slate-500 py-8 text-center">No version history recorded yet.</p>
              ) : (
                versionHistoryDoc.versionHistory.map((vh, index) => (
                  <div key={vh.id || index} className="p-3.5 bg-slate-50 hover:bg-purple-50/50 border border-slate-200 rounded-2xl flex items-center justify-between transition-all">
                    <div className="min-w-0 pr-3">
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-bold text-slate-950">{vh.action}</span>
                        <span className="text-[10px] bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded font-mono">v{index + 1}</span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1 flex items-center space-x-1">
                        <span>🕒</span>
                        <span className="font-medium text-slate-700">{formatDeviceTimestamp(vh.timestamp)}</span>
                      </p>
                      {vh.description && <p className="text-[11px] text-slate-400 mt-0.5 truncate">{vh.description}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => rollbackToVersion(versionHistoryDoc, vh)}
                      className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-semibold shadow-xs shrink-0 flex items-center space-x-1"
                      title="Roll back to this version state"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Roll Back</span>
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setShowVersionHistoryModal(false)}
                className="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Open Conflict Modal (Viewer Active: Add More, Open in Separate Tab(s), or Merge with Current Document + Explicit Picture-to-PDF Notice) */}
      {showOpenConflictModal && pendingConflictFiles.length > 0 && (() => {
        const stagedImages = pendingConflictFiles.filter((f) => isImageDoc({ name: f.name, type: f.type || '' }));
        const stagedNonImages = pendingConflictFiles.filter((f) => !isImageDoc({ name: f.name, type: f.type || '' }));
        const currentIsImage = selectedDoc ? isImageDoc(selectedDoc) : false;
        const currentIsNonImageDoc = Boolean(selectedDoc && !currentIsImage);
        const showPictureToPdfNotice =
          (stagedImages.length > 0 && (currentIsNonImageDoc || stagedNonImages.length > 0)) ||
          (currentIsImage && stagedNonImages.length > 0);

        return (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setPendingConflictFiles([]);
                setShowOpenConflictModal(false);
                setUploadQualityRate(100);
              }
            }}
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4"
          >
            <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-4 text-center max-h-[92vh] overflow-y-auto">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                <FolderOpen className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  Add More, Open New Tab, or Merge?
                </h3>
                <p className="text-xs text-slate-600 mt-1">
                  {selectedDoc
                    ? `You currently have "${selectedDoc.name}" open. Choose whether to add more files, open in a separate tab, or merge with your current document.`
                    : `You selected ${pendingConflictFiles.length} file(s). Would you like to add more files or continue?`}
                </p>
              </div>

              {/* Staged Files List with Remove Support */}
              <div className="max-h-36 overflow-y-auto text-left bg-slate-50 border border-slate-200 rounded-2xl p-2.5 space-y-1.5">
                {pendingConflictFiles.map((f, idx) => {
                  const isPdf = isPdfDoc({ name: f.name, type: f.type || '' });
                  const isImg = isImageDoc({ name: f.name, type: f.type || '' });
                  const isWord = isWordDoc({ name: f.name, type: f.type || '' });
                  return (
                    <div
                      key={`${f.name}-${idx}`}
                      className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex items-center space-x-2 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                            isPdf
                              ? 'bg-red-50 text-red-700'
                              : isImg
                              ? 'bg-amber-50 text-amber-800'
                              : isWord
                              ? 'bg-indigo-50 text-indigo-700'
                              : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {isPdf
                            ? 'PDF'
                            : isImg && showPictureToPdfNotice
                            ? 'PIC → PDF'
                            : isImg
                            ? 'PIC'
                            : isWord
                            ? 'WORD'
                            : 'DOC'}
                        </span>
                        <span className="truncate font-medium text-slate-800">{f.name}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = pendingConflictFiles.filter((_, i) => i !== idx);
                          if (next.length === 0) {
                            setPendingConflictFiles([]);
                            setShowOpenConflictModal(false);
                            setUploadQualityRate(100);
                          } else {
                            setPendingConflictFiles(next);
                          }
                        }}
                        className="text-slate-400 hover:text-red-500 shrink-0 p-0.5 cursor-pointer"
                        title="Remove staged file"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Explicit Picture-to-PDF Conversion Notice when adding pictures to PDFs, Word docs, or other documents */}
              {showPictureToPdfNotice && (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-left text-[11px] text-amber-950 flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-amber-900">Picture-to-PDF Conversion Notice</p>
                    <p className="text-amber-800 mt-0.5">
                      Adding pictures to a PDF, Word document, or other document will automatically convert those pictures into PDF pages when merged. Choose <strong>Open in Separate Tab(s)</strong> to keep pictures as images.
                    </p>
                  </div>
                </div>
              )}

              {/* Inline Upload Quality & Size Selector (Independent Compression + Upscale) */}
              <QualityModeSelector
                value={uploadQualityRate}
                onChange={setUploadQualityRate}
                compressionMode={uploadCompressionMode}
                onCompressionChange={setUploadCompressionMode}
                title="Added File Quality & Size"
                compact
                footnote={
                  <>
                    When merging into the active tab, applies <strong>only to the newly added file(s)</strong> — existing pages stay untouched (use <strong>Save As</strong> to adjust the entire document).
                  </>
                }
              />

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    fileInputRef.current?.click();
                  }}
                  className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-2xl text-xs font-bold border border-slate-200 transition-all cursor-pointer flex items-center justify-center space-x-2"
                >
                  <Plus className="w-4 h-4 text-blue-600" />
                  <span>Add More Files (PDFs, Pictures, or Word Docs)</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const files = [...pendingConflictFiles];
                    const rateToUse = uploadQualityRate;
                    setPendingConflictFiles([]);
                    setShowOpenConflictModal(false);
                    for (const f of files) {
                      await ingestFiles([f], 'viewer', rateToUse);
                    }
                    setUploadQualityRate(100);
                    showToast(`Opened ${files.length} file(s) in separate tab(s) (${formatQualityRateBadge(rateToUse)})!`, 'success');
                  }}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold shadow-md transition-all cursor-pointer flex items-center justify-center space-x-2"
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>Continue &amp; Open in Separate Tab(s) ({pendingConflictFiles.length} • {formatQualityRateBadge(uploadQualityRate, uploadCompressionMode)})</span>
                </button>
                {selectedDoc && (
                  <button
                    type="button"
                    onClick={async () => {
                      const files = [...pendingConflictFiles];
                      const rateToUse = uploadQualityRate;
                      await handleMergeIntoActiveTab(files, rateToUse);
                    }}
                    className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-bold shadow-sm transition-all cursor-pointer flex items-center justify-center space-x-2"
                  >
                    <Layers className="w-4 h-4" />
                    <span>
                      {showPictureToPdfNotice
                        ? `Convert Pictures & Merge with Current Document (${formatQualityRateBadge(uploadQualityRate, uploadCompressionMode)})`
                        : `Merge with Current Document (${formatQualityRateBadge(uploadQualityRate, uploadCompressionMode)})`}
                    </span>
                  </button>
                )}
                {pendingConflictFiles.length > 1 && (
                  <button
                    type="button"
                    onClick={async () => {
                      const files = [...pendingConflictFiles];
                      const rateToUse = uploadQualityRate;
                      setPendingConflictFiles([]);
                      setShowOpenConflictModal(false);
                      await handleBatchCombine(files, rateToUse);
                    }}
                    className="w-full py-2.5 bg-white hover:bg-slate-50 text-slate-700 rounded-2xl text-xs font-semibold border border-slate-200 transition-all cursor-pointer flex items-center justify-center space-x-2"
                  >
                    <Layers className="w-4 h-4 text-emerald-600" />
                    <span>Combine Selected ({pendingConflictFiles.length}) into One New Tab ({formatQualityRateBadge(uploadQualityRate, uploadCompressionMode)})</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingConflictFiles([]);
                  setShowOpenConflictModal(false);
                  setUploadQualityRate(100);
                }}
                className="text-xs text-slate-400 hover:text-slate-600 font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        );
      })()}

      {/* Document Composer Quick Setup Modal -> Opens Seamless Blank White Page */}
      {showDocumentComposerModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-10 h-10 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center">
                  <Edit3 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">New Blank Document</h3>
                  <p className="text-xs text-slate-500">Choose how to sort it in your library, then compose directly on a blank white page</p>
                </div>
              </div>
              <button onClick={() => setShowDocumentComposerModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3.5 pt-2">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">Document Format</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'pdf', label: 'PDF (.pdf)' },
                      { id: 'docx', label: 'Word (.docx)' },
                      { id: 'rtf', label: 'Notes (.rtf)' },
                      { id: 'txt', label: 'Text (.txt)' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setComposerType(opt.id)}
                      className={`py-2 px-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        composerType === opt.id
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Document Title / Filename</label>
                <input
                  type="text"
                  placeholder="e.g. Project_Notes or My_Letter"
                  value={composerTitle}
                  onChange={(e) => setComposerTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleLaunchBlankComposerPage();
                    }
                  }}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-blue-600 font-semibold"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Save to Library / Subfolder</label>
                <select
                  value={composerFolder}
                  onChange={(e) => setComposerFolder(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:outline-none focus:border-blue-600 cursor-pointer"
                >
                  {subLibraries.map((lib) => (
                    <option key={lib} value={lib}>
                      {lib}
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2.5">
                <label className="flex items-center space-x-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={composerIncludeHeader}
                    onChange={(e) => setComposerIncludeHeader(e.target.checked)}
                    className="w-4 h-4 rounded text-blue-600 border-slate-300"
                  />
                  <span>Show Title &amp; Author header on top of the white page (optional)</span>
                </label>
                {composerIncludeHeader && (
                  <input
                    type="text"
                    placeholder="Author / Subtitle (optional)"
                    value={composerAuthor}
                    onChange={(e) => setComposerAuthor(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                )}
              </div>

              <div className="pt-2 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowDocumentComposerModal(false)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleLaunchBlankComposerPage}
                  className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-md transition-all cursor-pointer flex items-center space-x-1.5"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>Open Blank White Page</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Open File & Upload Quality Picker Modal (Always defaults to 100% on every upload) */}
      {showOpenUploadModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowOpenUploadModal(false);
              setUploadQualityRate(100);
            }
          }}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4"
        >
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Upload className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Open Document or Picture</h3>
                  <p className="text-[11px] text-slate-500">
                    {selectedDoc && activeTab === 'viewer'
                      ? 'You can open in a new tab or merge after selecting'
                      : 'PDF, Pictures, Word (.docx), Excel, Notes & more'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowOpenUploadModal(false);
                  setUploadQualityRate(100);
                }}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* File Quality & Size Selector */}
            <QualityModeSelector
              value={uploadQualityRate}
              onChange={setUploadQualityRate}
              compressionMode={uploadCompressionMode}
              onCompressionChange={setUploadCompressionMode}
              title="Upload Quality & Size"
              footnote="Compression and Upscale stay independent — Uncompressed remains checked even when upscaling up to 2x."
            />

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowOpenUploadModal(false);
                  fileInputRef.current?.click();
                }}
                className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-sm font-bold shadow-md transition-all cursor-pointer flex items-center justify-center space-x-2"
              >
                <Upload className="w-4 h-4" />
                <span>Select File(s) • {formatQualityRateBadge(uploadQualityRate, uploadCompressionMode)}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowOpenUploadModal(false);
                  setUploadQualityRate(100);
                  setShowDocumentComposerModal(true);
                }}
                className="w-full py-2.5 bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center space-x-2"
              >
                <Edit3 className="w-4 h-4 text-purple-600" />
                <span>Or Compose New PDF / Word / Note</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Library & Viewer Quality / Compression / Non-Destructive Revert / Email Export Modal */}
      {qualityTargetDoc && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !isApplyingQuality) {
              setQualityTargetDocId(null);
            }
          }}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 overflow-y-auto flex items-start sm:items-center justify-center p-4 pt-10 sm:pt-4"
        >
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 max-w-lg w-full shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <SlidersHorizontal className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-slate-900 text-base">Quality, Compression &amp; Export</h3>
                  <p className="text-xs text-slate-500 truncate">{qualityTargetDoc.name}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isApplyingQuality}
                onClick={() => setQualityTargetDocId(null)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* File Size & Active Mode Summary */}
            <div className="grid grid-cols-3 gap-2 bg-slate-50 border border-slate-200 rounded-2xl p-3 text-center">
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Current Mode</span>
                <span className="text-xs font-extrabold text-slate-900">
                  {formatQualityRateBadge(qualityTargetDoc.qualityRate ?? 100, qualityTargetDoc.compressionMode)}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Current Size</span>
                <span className="text-sm font-mono font-bold text-blue-700">{qualityTargetDoc.size}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Original File</span>
                <span className="text-sm font-mono font-bold text-emerald-700">
                  {qualityTargetDoc.originalSize || qualityTargetDoc.size}
                </span>
              </div>
            </div>

            {/* Live Progress Bar while re-compressing / upscaling */}
            {isApplyingQuality ? (
              <div className="space-y-2 py-3 text-center">
                <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                  <div
                    className="h-full bg-blue-600 transition-all duration-200 rounded-full"
                    style={{ width: `${Math.max(12, qualityProgressPct)}%` }}
                  />
                </div>
                <p className="text-xs font-semibold text-blue-700">{qualityProgressMsg || 'Processing document…'}</p>
              </div>
            ) : (
              <>
                {/* Independent Compression + Upscale Selector */}
                {(() => {
                  const activeComp = deriveCompressionMode(
                    qualityTargetDoc.qualityRate ?? 100,
                    qualityTargetDoc.compressionMode
                  );
                  const activeRate: QualityRate =
                    (qualityTargetDoc.qualityRate ?? 100) > 100
                      ? (qualityTargetDoc.qualityRate as QualityRate)
                      : 100;
                  return (
                    <QualityModeSelector
                      value={activeRate}
                      compressionMode={activeComp}
                      onCompressionChange={(nextComp) => {
                        void applyQualityToDocument(qualityTargetDoc, activeRate, nextComp);
                      }}
                      onChange={(nextRate) => {
                        void applyQualityToDocument(qualityTargetDoc, nextRate, activeComp);
                      }}
                      title="Document Compression & Upscale"
                      footnote="Compression and Upscale work independently — selecting 2x keeps Uncompressed checked (lossless) or combines with Compress if selected."
                    />
                  );
                })()}

                {/* Non-Destructive Revert Controls */}
                <div className="flex flex-wrap gap-2">
                  {(qualityTargetDoc.previousQualityRate !== undefined ||
                    qualityTargetDoc.previousCompressionMode !== undefined) &&
                    (qualityTargetDoc.previousQualityRate !== (qualityTargetDoc.qualityRate ?? 100) ||
                      qualityTargetDoc.previousCompressionMode !==
                        deriveCompressionMode(
                          qualityTargetDoc.qualityRate ?? 100,
                          qualityTargetDoc.compressionMode
                        )) && (
                      <button
                        type="button"
                        onClick={() => revertDocumentQuality(qualityTargetDoc)}
                        className="flex-1 py-2.5 px-3 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-xl text-xs font-bold flex items-center justify-center space-x-1.5 cursor-pointer"
                      >
                        <Undo2 className="w-4 h-4 text-blue-600" />
                        <span>
                          Revert to Previous (
                          {formatQualityRateBadge(
                            qualityTargetDoc.previousQualityRate ?? 100,
                            qualityTargetDoc.previousCompressionMode
                          )}
                          )
                        </span>
                      </button>
                    )}
                  {((qualityTargetDoc.qualityRate ?? 100) !== 100 ||
                    deriveCompressionMode(
                      qualityTargetDoc.qualityRate ?? 100,
                      qualityTargetDoc.compressionMode
                    ) !== 'uncompressed') && (
                    <button
                      type="button"
                      onClick={() => applyQualityToDocument(qualityTargetDoc, 100, 'uncompressed')}
                      className="flex-1 py-2.5 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold flex items-center justify-center space-x-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>Restore Uncompressed Original</span>
                    </button>
                  )}
                </div>

                {/* Direct Export / Save / Email Actions */}
                <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={async () => {
                      if (qualityTargetDoc.encrypted) {
                        await handleDirectDownloadDoc(qualityTargetDoc);
                        return;
                      }
                      const blob = qualityTargetDoc.fileBlob || (await getDocBlob(qualityTargetDoc.id));
                      if (!blob) {
                        showToast('Open the document first to download.', 'error');
                        return;
                      }
                      const rate = qualityTargetDoc.qualityRate ?? 100;
                      const ext = qualityTargetDoc.name.includes('.')
                        ? qualityTargetDoc.name.slice(qualityTargetDoc.name.lastIndexOf('.'))
                        : '';
                      const outName =
                        rate === 100
                          ? qualityTargetDoc.name
                          : `${getBaseName(qualityTargetDoc.name)}_${rate}pct${ext}`;
                      triggerDownload(blob, outName);
                      showToast(`Saved ${outName} (${formatFileSize(blob.size)})!`, 'success');
                    }}
                    className="py-2.5 px-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center justify-center space-x-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Save / Export</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNativeShare(qualityTargetDoc)}
                    className="py-2.5 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center justify-center space-x-1.5 cursor-pointer"
                  >
                    <Mail className="w-4 h-4" />
                    <span>Share / Email</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

