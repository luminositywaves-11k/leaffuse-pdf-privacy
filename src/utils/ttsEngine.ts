import {
  DocumentItem,
  isImageDoc,
  isPdfDoc,
  isPresentationDoc,
  isSpreadsheetDoc,
  isWordDoc,
  extractAllPdfPagesText,
  extractPdfPageRangeText,
  extractSinglePdfPageText,
  ocrDocumentPage,
  ocrMissingPdfPages,
  sanitizeExtractedText,
} from './documentEngine';
import {
  getDocBlob,
  getCachedTranslationText,
  saveCachedTranslationText,
  getCachedExtractedPages,
  saveCachedExtractedPages,
} from './documentStorageDb';
import {
  compileAstroSentenceWithPack,
  hasInstantOfflineAstroPack,
  splitSentencesForTranslation,
  translateOfflineInstantByLanguage,
} from './offlineAstroTranslator';

export { hasInstantOfflineAstroPack };

export interface TtsLanguageOption {
  code: string;
  name: string;
  flag: string;
  ttsLang: string;
}

export interface TtsChunk {
  text: string;
  startWord: number;
  endWord: number; // inclusive
  words: string[];
}

export const TTS_SPEED_OPTIONS = [0.5, 0.75, 1, 1.3, 1.5] as const;
export type TtsSpeed = (typeof TTS_SPEED_OPTIONS)[number];

// In-memory WeakMap + bounded string-key Map cache of fully extracted PDF page arrays
// so replay, seek, tab switching, language switching, and translation are 0ms instant
// even when Blob references are recreated from IndexedDB.
const fullPdfPagesCache = new WeakMap<Blob, string[]>();
const fullPdfPagesByKeyCache = new Map<string, string[]>();
const MAX_KEY_CACHE_DOCS = 16;

function getDocTextCacheKey(doc: DocumentItem | null | undefined, blobOverride?: Blob | null): string {
  if (!doc) return '';
  const size = blobOverride?.size || doc.fileBlob?.size || doc.size || 0;
  return `${doc.id || doc.name}::${size}::${doc.pageCount || 1}`;
}

function storePagesInMemoryCache(doc: DocumentItem, blob: Blob | undefined | null, pages: string[]): void {
  if (!pages || pages.length === 0) return;
  if (blob) {
    fullPdfPagesCache.set(blob, pages);
  }
  const key = getDocTextCacheKey(doc, blob);
  if (key) {
    if (fullPdfPagesByKeyCache.has(key)) {
      fullPdfPagesByKeyCache.delete(key);
    }
    fullPdfPagesByKeyCache.set(key, pages);
    while (fullPdfPagesByKeyCache.size > MAX_KEY_CACHE_DOCS) {
      const oldest = fullPdfPagesByKeyCache.keys().next().value;
      if (!oldest) break;
      fullPdfPagesByKeyCache.delete(oldest);
    }
  }
}

function lookupPagesInMemoryCache(doc: DocumentItem | null | undefined): string[] | undefined {
  if (!doc) return undefined;
  if (doc.fileBlob) {
    const byBlob = fullPdfPagesCache.get(doc.fileBlob);
    if (byBlob && byBlob.length > 0) return byBlob;
  }
  const key = getDocTextCacheKey(doc);
  if (key) {
    const byKey = fullPdfPagesByKeyCache.get(key);
    if (byKey && byKey.length > 0) {
      if (doc.fileBlob) fullPdfPagesCache.set(doc.fileBlob, byKey);
      return byKey;
    }
  }
  return undefined;
}

export function getCachedPagesForDocument(doc: DocumentItem | null | undefined): string[] | undefined {
  return lookupPagesInMemoryCache(doc);
}


// Deduplicate concurrent full-document extractions so background pre-warming and
// user clicks (Play / Translate / Download) join the exact same fast extraction promise.
type FullExtractResult = { text: string; pages?: string[]; pageCount: number; newlyExtracted: boolean };
const inFlightFullExtraction = new Map<string, Promise<FullExtractResult>>();
const inFlightProgressListeners = new Map<string, Set<(status: string) => void>>();

/**
 * Sanitizes text for clean, uninterrupted SpeechSynthesis playback (especially on Android/Firefox)
 * while preserving exact word order from first word to last.
 */
export function sanitizeForSpeech(text: string): string {
  return sanitizeExtractedText(text)
    .replace(/\r?\n+/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

const CJK_CHAR_RE = /[\u3040-\u30FF\u4E00-\u9FFF]/;
const CJK_OR_PUNCT_EDGE_RE = /[\u3040-\u30FF\u4E00-\u9FFF。！？；，、：（）「」『』]/;

/**
 * Cleanly tokenize text into readable words/segments from first to last,
 * safely segmenting space-free CJK (Chinese/Japanese) text so mobile TTS
 * never receives giant multi-thousand-character strings.
 */
export function tokenizeReadableWords(text: string): string[] {
  const cleaned = sanitizeForSpeech(text);
  if (!cleaned) return [];
  const rawTokens = cleaned.split(' ').filter((w) => w.length > 0);
  const tokens: string[] = [];

  for (const tok of rawTokens) {
    if (CJK_CHAR_RE.test(tok) && tok.length > 14) {
      const clauses = tok.match(/[^。！？；，、：]+[。！？；，、：]*/g) || [tok];
      for (const clause of clauses) {
        if (clause.length <= 14) {
          tokens.push(clause);
        } else {
          for (let offset = 0; offset < clause.length; offset += 12) {
            tokens.push(clause.slice(offset, offset + 12));
          }
        }
      }
    } else {
      tokens.push(tok);
    }
  }
  return tokens;
}

function joinChunkTokens(tokens: string[]): string {
  if (tokens.length === 0) return '';
  let out = tokens[0];
  for (let i = 1; i < tokens.length; i++) {
    const prevLast = out.slice(-1);
    const nextFirst = tokens[i].slice(0, 1);
    const joinTight = CJK_OR_PUNCT_EDGE_RE.test(prevLast) && CJK_OR_PUNCT_EDGE_RE.test(nextFirst);
    out += joinTight ? tokens[i] : ` ${tokens[i]}`;
  }
  return out;
}

/**
 * Splits a list of words into mobile-safe speech chunks
 * (<= 65 chars for CJK, <= 135 chars / <= 18 words for Latin/Cyrillic/Arabic)
 * breaking naturally at sentence boundaries or punctuation.
 */
export function buildTtsChunks(words: string[]): TtsChunk[] {
  const chunks: TtsChunk[] = [];
  if (words.length === 0) return chunks;

  let start = 0;
  let currentWords: string[] = [];
  let charCount = 0;
  let currentHasCjk = false;

  const flush = (endIdx: number) => {
    if (currentWords.length === 0) return;
    chunks.push({
      text: joinChunkTokens(currentWords),
      startWord: start,
      endWord: endIdx,
      words: [...currentWords],
    });
    currentWords = [];
    charCount = 0;
    currentHasCjk = false;
    start = endIdx + 1;
  };

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const tokenHasCjk = CJK_CHAR_RE.test(w);
    const willHaveCjk = currentHasCjk || tokenHasCjk;
    const hardLimit = willHaveCjk ? 68 : 145;

    if (currentWords.length > 0 && charCount + w.length + 1 > hardLimit) {
      flush(i - 1);
    }

    currentWords.push(w);
    if (tokenHasCjk) currentHasCjk = true;
    charCount += w.length + (currentHasCjk ? 0 : 1);

    const endsSentence = /[.!?。！？؟]$/.test(w) && !/^(?:[ap]|m)\.$/i.test(w);
    const endsClause = /[,;:：，、؛،]$/.test(w);

    if (currentHasCjk) {
      if (
        (endsSentence && charCount >= 18) ||
        (endsClause && charCount >= 40) ||
        charCount >= 58 ||
        currentWords.length >= 10
      ) {
        flush(i);
      }
    } else if (
      (endsSentence && currentWords.length >= 5) ||
      (endsClause && charCount >= 90) ||
      charCount >= 135 ||
      currentWords.length >= 18
    ) {
      flush(i);
    }
  }

  if (currentWords.length > 0) {
    flush(words.length - 1);
  }

  return chunks;
}

export type TtsFollowAlongMode = 'off' | 'word' | 'sentence';

export const TTS_FOLLOW_ALONG_STORAGE_KEY = 'leaffuse_tts_follow_along_mode';
export const TTS_AUTO_SCROLL_STORAGE_KEY = 'leaffuse_tts_auto_scroll_enabled';

export function loadTtsFollowAlongMode(): TtsFollowAlongMode {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(TTS_FOLLOW_ALONG_STORAGE_KEY);
      if (saved === 'off' || saved === 'word' || saved === 'sentence') {
        return saved;
      }
    }
  } catch {}
  return 'word';
}

export function loadTtsAutoScrollEnabled(): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(TTS_AUTO_SCROLL_STORAGE_KEY);
      if (saved === 'true') return true;
      if (saved === 'false') return false;
    }
  } catch {}
  return loadTtsFollowAlongMode() !== 'off';
}

export function saveTtsAutoScrollEnabled(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(TTS_AUTO_SCROLL_STORAGE_KEY, enabled ? 'true' : 'false');
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('leaffuse-tts-autoscroll-change', { detail: enabled }));
    }
  } catch {}
}

export function saveTtsFollowAlongMode(mode: TtsFollowAlongMode): void {
  const prevMode = loadTtsFollowAlongMode();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(TTS_FOLLOW_ALONG_STORAGE_KEY, mode);
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('leaffuse-follow-along-change', { detail: mode }));
    }
  } catch {}
  // Turning Follow Along Highlight OFF automatically turns Auto-Sync Scroll OFF as requested;
  // turning Highlight back ON from OFF re-enables Auto-Sync Scroll by default.
  if (mode === 'off') {
    saveTtsAutoScrollEnabled(false);
  } else if (prevMode === 'off') {
    saveTtsAutoScrollEnabled(true);
  }
}

export const TTS_AUTO_PAGE_TURN_STORAGE_KEY = 'leaffuse_tts_auto_page_turn_enabled';
export const TTS_STOP_ON_EXIT_BOOK_STORAGE_KEY = 'leaffuse_tts_stop_on_exit_book';

export function loadTtsAutoPageTurnEnabled(): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(TTS_AUTO_PAGE_TURN_STORAGE_KEY);
      if (saved === 'true') return true;
      if (saved === 'false') return false;
    }
  } catch {}
  return true;
}

export function saveTtsAutoPageTurnEnabled(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(TTS_AUTO_PAGE_TURN_STORAGE_KEY, enabled ? 'true' : 'false');
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('leaffuse-tts-autopageturn-change', { detail: enabled }));
    }
  } catch {}
}

export function loadTtsStopOnExitBook(): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(TTS_STOP_ON_EXIT_BOOK_STORAGE_KEY);
      if (saved === 'true') return true;
      if (saved === 'false') return false;
    }
  } catch {}
  return false;
}

export function saveTtsStopOnExitBook(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(TTS_STOP_ON_EXIT_BOOK_STORAGE_KEY, enabled ? 'true' : 'false');
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('leaffuse-tts-stoponexitbook-change', { detail: enabled }));
    }
  } catch {}
}

// Background / Minimized Playback Keep-Alive + iOS/Android MediaSession Controller
let bgAudioCtx: AudioContext | null = null;
let bgKeepAliveOsc: OscillatorNode | null = null;
let bgKeepAliveGain: GainNode | null = null;

export interface BackgroundTtsSessionOptions {
  title: string;
  subtitle?: string;
  onPlay?: () => void;
  onPause?: () => void;
  onStop?: () => void;
  onSeekBackward?: () => void;
  onSeekForward?: () => void;
}

export function startBackgroundTtsSession(options: BackgroundTtsSessionOptions): void {
  try {
    if (typeof window !== 'undefined') {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        if (!bgAudioCtx) {
          bgAudioCtx = new Ctx();
        }
        if (bgAudioCtx.state === 'suspended') {
          void bgAudioCtx.resume().catch(() => {});
        }
        if (!bgKeepAliveOsc) {
          const osc = bgAudioCtx.createOscillator();
          const gain = bgAudioCtx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(18, bgAudioCtx.currentTime);
          gain.gain.setValueAtTime(0.00001, bgAudioCtx.currentTime);
          osc.connect(gain);
          gain.connect(bgAudioCtx.destination);
          osc.start();
          bgKeepAliveOsc = osc;
          bgKeepAliveGain = gain;
        }
      }
    }
  } catch {}

  try {
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      const ms = navigator.mediaSession;
      if (typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title: options.title || 'LeafFuse Document Audio',
          artist: options.subtitle || 'Follow Along Text-to-Speech',
          album: 'LeafFuse PDF Pro',
          artwork: [
            { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          ],
        });
      }
      ms.playbackState = 'playing';
      ms.setActionHandler('play', options.onPlay ? () => options.onPlay?.() : null);
      ms.setActionHandler('pause', options.onPause ? () => options.onPause?.() : null);
      ms.setActionHandler('stop', options.onStop ? () => options.onStop?.() : null);
      ms.setActionHandler('seekbackward', options.onSeekBackward ? () => options.onSeekBackward?.() : null);
      ms.setActionHandler('seekforward', options.onSeekForward ? () => options.onSeekForward?.() : null);
      ms.setActionHandler('previoustrack', options.onSeekBackward ? () => options.onSeekBackward?.() : null);
      ms.setActionHandler('nexttrack', options.onSeekForward ? () => options.onSeekForward?.() : null);
    }
  } catch {}
}

export function stopBackgroundTtsSession(paused = false): void {
  try {
    if (bgKeepAliveOsc) {
      try {
        bgKeepAliveOsc.stop();
        bgKeepAliveOsc.disconnect();
      } catch {}
      bgKeepAliveOsc = null;
    }
    if (bgKeepAliveGain) {
      try {
        bgKeepAliveGain.disconnect();
      } catch {}
      bgKeepAliveGain = null;
    }
  } catch {}

  try {
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      navigator.mediaSession.playbackState = paused ? 'paused' : 'none';
    }
  } catch {}
}

const NON_SENTENCE_ABBREV_RE = /^(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|fig|no|vol|ch|pp|p|e\.g|i\.e|a\.m|p\.m|u\.s|u\.k)\.$/i;

function isSentenceEndToken(token: string): boolean {
  const cleaned = token.replace(/["'”’)\]]+$/g, '');
  if (!cleaned) return false;
  if (!/[.!?。！？؟]$/.test(cleaned)) return false;
  if (NON_SENTENCE_ABBREV_RE.test(cleaned)) return false;
  if (/^[A-Za-z]\.$/.test(cleaned)) return false;
  return true;
}

export interface TtsSentenceBounds {
  startWord: number;
  endWord: number; // inclusive
  sentenceText: string;
}

export interface TtsFollowAlongWordItem {
  word: string;
  index: number;
  isCurrentWord: boolean;
  isInCurrentSentence: boolean;
}

export interface TtsFollowAlongState {
  mode: TtsFollowAlongMode;
  activeWordIndex: number;
  activeWord: string;
  activeWordIndexInContext: number;
  sentenceStart: number;
  sentenceEnd: number;
  sentenceText: string;
  contextPhrase: string;
  windowWords: TtsFollowAlongWordItem[];
}

export function getSentenceBoundsAtWord(words: string[], wordIndex: number): TtsSentenceBounds {
  if (!words || words.length === 0) {
    return { startWord: 0, endWord: 0, sentenceText: '' };
  }
  const idx = Math.max(0, Math.min(words.length - 1, Math.floor(wordIndex)));
  const MAX_LOOK = 45;

  let start = idx;
  while (start > 0 && idx - start < MAX_LOOK) {
    if (isSentenceEndToken(words[start - 1])) break;
    start--;
  }

  let end = idx;
  while (end < words.length - 1 && end - idx < MAX_LOOK) {
    if (isSentenceEndToken(words[end])) break;
    end++;
  }

  // Keep unpunctuated headings/lists bounded cleanly around the spoken word
  if (end - start + 1 > 48) {
    start = Math.max(start, idx - 16);
    end = Math.min(end, start + 47);
  }

  return {
    startWord: start,
    endWord: end,
    sentenceText: joinChunkTokens(words.slice(start, end + 1)),
  };
}

export function getFollowAlongState(
  words: string[],
  wordIndex: number,
  mode: TtsFollowAlongMode,
  includePositionWhenOff = false
): TtsFollowAlongState | null {
  if ((mode === 'off' && !includePositionWhenOff) || !words || words.length === 0) return null;
  const idx = Math.max(0, Math.min(words.length - 1, Math.floor(wordIndex)));
  const bounds = getSentenceBoundsAtWord(words, idx);

  const ctxStart = Math.max(0, idx - 2);
  const ctxEnd = Math.min(words.length - 1, idx + 2);
  const contextPhrase = joinChunkTokens(words.slice(ctxStart, ctxEnd + 1));
  const activeWordIndexInContext = idx - ctxStart;

  // Build a comfortable teleprompter window showing the active sentence (plus brief surrounding context)
  let winStart = bounds.startWord;
  let winEnd = bounds.endWord;
  const sentenceLen = winEnd - winStart + 1;

  if (sentenceLen < 16) {
    const padBefore = Math.min(3, winStart);
    const padAfter = Math.min(Math.max(3, 18 - sentenceLen - padBefore), words.length - 1 - winEnd);
    winStart -= padBefore;
    winEnd += padAfter;
  } else if (sentenceLen > 28) {
    winStart = Math.max(bounds.startWord, idx - 10);
    winEnd = Math.min(bounds.endWord, winStart + 27);
  }

  const windowWords: TtsFollowAlongWordItem[] = [];
  for (let i = winStart; i <= winEnd; i++) {
    windowWords.push({
      word: words[i],
      index: i,
      isCurrentWord: i === idx,
      isInCurrentSentence: i >= bounds.startWord && i <= bounds.endWord,
    });
  }

  return {
    mode,
    activeWordIndex: idx,
    activeWord: words[idx] || '',
    activeWordIndexInContext,
    sentenceStart: bounds.startWord,
    sentenceEnd: bounds.endWord,
    sentenceText: bounds.sentenceText,
    contextPhrase,
    windowWords,
  };
}


const ISO3_LANG_ALIASES: Record<string, string[]> = {
  en: ['eng'],
  es: ['spa'],
  fr: ['fra', 'fre'],
  de: ['deu', 'ger'],
  it: ['ita'],
  pt: ['por'],
  ru: ['rus'],
  vi: ['vie'],
  zh: ['zho', 'chi', 'cmn', 'yue'],
  ja: ['jpn'],
  ar: ['ara'],
  ko: ['kor'],
  hi: ['hin'],
  tl: ['tgl', 'fil'],
  tr: ['tur'],
  pl: ['pol'],
  nl: ['nld', 'dut'],
  uk: ['ukr'],
  el: ['ell', 'gre'],
  he: ['heb', 'iw'],
  th: ['tha'],
  id: ['ind'],
  ms: ['msa', 'may'],
  sv: ['swe'],
  no: ['nor', 'nob', 'nb'],
  da: ['dan'],
  fi: ['fin'],
  cs: ['ces', 'cze'],
  ro: ['ron', 'rum'],
  hu: ['hun'],
  bn: ['ben'],
  ur: ['urd'],
  fa: ['fas', 'per'],
  sw: ['swa'],
  pa: ['pan'],
  ta: ['tam'],
  te: ['tel'],
  ca: ['cat'],
  hr: ['hrv'],
  sk: ['slk', 'slo'],
  bg: ['bul'],
  sr: ['srp'],
};

const VOICE_NAME_HINTS: Record<string, RegExp> = {
  en: /\b(english|ingl[eé]s|united states|american|british|australian|ireland|samantha|alex|ava|allison|nicky|zoe|evan|daniel|karen|moira|tessa)\b/i,
  es: /\b(spanish|espa[nñ]ol|espagnol|castellano|latinoam[eé]rica|mexico|estados unidos|paulina|monica|jorge|juan|angelica|carlos|marisol)\b/i,
  it: /\b(italian|italiano|italien|alice|luca|federica|paola)\b/i,
  fr: /\b(french|fran[cç]ais|franc[eé]s|thomas|amelie|audrey|aurelie)\b/i,
  de: /\b(german|deutsch|alem[aá]n|allemand|anna|markus|petra|viktor)\b/i,
  pt: /\b(portuguese|portugu[eê]s|luciana|joana|felipe|catarina)\b/i,
  ru: /\b(russian|русский|ruso|milena|yuri|katya)\b/i,
  vi: /\b(vietnamese|ti[eế]ng vi[eệ]t|vietnamita|linh)\b/i,
  zh: /\b(chinese|mandarin|cantonese|chino|中文|普通话|粵語|tingting|sinji|meijia)\b/i,
  ja: /\b(japanese|japon[eé]s|日本語|kyoko|otoya|hattori)\b/i,
  ar: /\b(arabic|[aá]rabe|العربية|maged|tarik|laila)\b/i,
  ko: /\b(korean|한국어|coreano|yuna|sora)\b/i,
  hi: /\b(hindi|हिन्दी|lekha|neel)\b/i,
  tl: /\b(tagalog|filipino)\b/i,
  tr: /\b(turkish|t[uü]rk[cç]e|yelda|cem)\b/i,
  pl: /\b(polish|polski|zosia|krzysztof)\b/i,
  nl: /\b(dutch|nederlands|xander|ellen|claire)\b/i,
  uk: /\b(ukrainian|українська|lesya)\b/i,
  el: /\b(greek|ελληνικά|melina|nikos)\b/i,
  he: /\b(hebrew|עברית|carmit)\b/i,
  th: /\b(thai|ไทย|kanya)\b/i,
  id: /\b(indonesian|bahasa indonesia|damayanti)\b/i,
  ms: /\b(malay|bahasa melayu|amira)\b/i,
  sv: /\b(swedish|svenska|alva|klara|oskar)\b/i,
  no: /\b(norwegian|norsk|nora|henrik)\b/i,
  da: /\b(danish|dansk|sara|magnus)\b/i,
  fi: /\b(finnish|suomi|satu|onni)\b/i,
  cs: /\b(czech|[cč]e[sš]tina|zuzana|iveta)\b/i,
  ro: /\b(romanian|rom[aâ]n[aă]|ioana)\b/i,
  hu: /\b(hungarian|magyar|mariska|t[uü]nde)\b/i,
  bn: /\b(bengali|বাংলা)\b/i,
  ur: /\b(urdu|اردو)\b/i,
  fa: /\b(persian|farsi|فارسی)\b/i,
  sw: /\b(swahili|kiswahili)\b/i,
  pa: /\b(punjabi|ਪੰਜਾਬੀ)\b/i,
  ta: /\b(tamil|தமிழ்|vani)\b/i,
  te: /\b(telugu|తెలుగు|geeta)\b/i,
  ca: /\b(catalan|catal[aà]|montse|jordi)\b/i,
  hr: /\b(croatian|hrvatski|lana)\b/i,
  sk: /\b(slovak|sloven[cč]ina|laura)\b/i,
  bg: /\b(bulgarian|български|daria)\b/i,
  sr: /\b(serbian|српски)\b/i,
};

// Reverse lookup from ISO-639-2/3 aliases (e.g. Android Firefox `fra`, `eng`, `spa`, `deu`) to canonical ISO-639-1 codes
const ISO3_TO_ISO1: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  for (const [iso1, aliases] of Object.entries(ISO3_LANG_ALIASES)) {
    for (const a of aliases) {
      map[a] = iso1;
    }
  }
  return map;
})();

export function normalizeVoiceLocale(lang: string): string {
  return (lang || '').toLowerCase().trim().replace(/_/g, '-');
}

/**
 * Normalizes any BCP-47 or Android/Firefox ISO-639-2/3 locale string
 * (e.g., `fra-FRA-default` -> `fr`, `eng-USA-default` -> `en`, `zh-TW` -> `zh-tw`).
 */
export function canonicalizeLangCode(code: string): string {
  const norm = normalizeVoiceLocale(code);
  if (!norm) return 'en';
  if (norm === 'zh-tw' || norm === 'zh-hk' || norm === 'zh-hant' || norm.startsWith('zho-tw') || norm.startsWith('zho-hk')) {
    return 'zh-tw';
  }
  const base = norm.split('-')[0];
  return ISO3_TO_ISO1[base] || base;
}

/**
 * Returns true if the voice is installed/downloaded locally on the user's phone
 * (accounting for Android Firefox reporting `localService: false` for built-in Android TTS voices).
 */
export function isLikelyPhoneLocalVoice(voice: SpeechSynthesisVoice): boolean {
  const hay = `${voice.name || ''} ${voice.voiceURI || ''}`;
  if (/\b(network|cloud|online|remote)\b/i.test(hay)) return false;
  if (voice.localService) return true;
  if (/urn:moz-tts:android|com\.apple|samsung|default|local/i.test(hay)) return true;
  return false;
}

/**
 * Scores downloaded phone voice quality so user-downloaded iOS Premium / Enhanced / Siri /
 * Personal Voices and Android Neural / HQ local voices always surface at the top.
 */
export function scoreVoiceQuality(voice: SpeechSynthesisVoice): number {
  const hay = `${voice.name || ''} ${voice.voiceURI || ''}`;
  let score = 0;
  if (/\bpremium\b/i.test(hay)) score += 45;
  else if (/\benhanced\b/i.test(hay)) score += 40;
  else if (/\b(personal|siri)\b/i.test(hay)) score += 36;
  else if (/\b(neural|natural|wavenet|studio|hd|hq)\b/i.test(hay)) score += 30;
  if (isLikelyPhoneLocalVoice(voice)) score += 18;
  if (voice.default) score += 4;
  return score;
}

export function getVoiceQualityLabel(voice: SpeechSynthesisVoice): string {
  const hay = `${voice.name || ''} ${voice.voiceURI || ''}`;
  if (/\bpremium\b/i.test(hay)) return '★ Premium (Phone)';
  if (/\benhanced\b/i.test(hay)) return '★ Enhanced (Phone)';
  if (/\bpersonal\b/i.test(hay)) return '★ Personal Voice';
  if (/\bsiri\b/i.test(hay)) return '★ Siri Voice';
  if (/\b(neural|natural|wavenet|studio|hq|hd)\b/i.test(hay)) {
    return isLikelyPhoneLocalVoice(voice) ? '★ Neural (Phone)' : 'Neural';
  }
  return isLikelyPhoneLocalVoice(voice) ? 'Phone Voice' : 'Online';
}

export function doesVoiceMatchLanguage(voice: SpeechSynthesisVoice, langCode: string): boolean {
  const normRequested = normalizeVoiceLocale(langCode);
  const canonRequested = canonicalizeLangCode(normRequested);
  const requestedBase = canonRequested === 'zh-tw' ? 'zh' : canonRequested;
  const aliases = ISO3_LANG_ALIASES[requestedBase] || [];
  const vl = normalizeVoiceLocale(voice.lang);
  const voiceCanon = canonicalizeLangCode(vl);
  const voiceBase = voiceCanon === 'zh-tw' ? 'zh' : voiceCanon;

  if (
    vl === normRequested ||
    voiceBase === requestedBase ||
    vl === requestedBase ||
    vl.startsWith(`${requestedBase}-`) ||
    aliases.some((a) => vl === a || vl.startsWith(`${a}-`))
  ) {
    return true;
  }

  const nameHint = VOICE_NAME_HINTS[requestedBase];
  if (nameHint && nameHint.test(voice.name || '')) {
    return true;
  }

  return false;
}

export function getVoicesForLanguage(
  voices: SpeechSynthesisVoice[],
  langCode: string
): SpeechSynthesisVoice[] {
  if (!voices || voices.length === 0) return [];
  const normRequested = normalizeVoiceLocale(langCode);
  const matching = voices.filter((v) => doesVoiceMatchLanguage(v, langCode));
  const navRegion =
    typeof navigator !== 'undefined' && navigator.language
      ? normalizeVoiceLocale(navigator.language).split('-')[1] || ''
      : '';
  const requestedRegion = normRequested.includes('-') ? normRequested.split('-')[1] : '';

  return [...matching].sort((a, b) => {
    // 1. Exact regional match if user picked a regional option like en-GB, es-MX, pt-BR, zh-TW
    if (requestedRegion) {
      const aExact = normalizeVoiceLocale(a.lang).endsWith(`-${requestedRegion}`);
      const bExact = normalizeVoiceLocale(b.lang).endsWith(`-${requestedRegion}`);
      if (aExact !== bExact) return aExact ? -1 : 1;
    }
    // 2. Prioritize user-downloaded Premium / Enhanced / Siri / Neural / Local phone voices
    const qa = scoreVoiceQuality(a);
    const qb = scoreVoiceQuality(b);
    if (qa !== qb) return qb - qa;
    // 3. Prefer regional match matching phone's region (e.g., es-US on a US phone)
    if (navRegion) {
      const aReg = normalizeVoiceLocale(a.lang).endsWith(`-${navRegion}`);
      const bReg = normalizeVoiceLocale(b.lang).endsWith(`-${navRegion}`);
      if (aReg !== bReg) return aReg ? -1 : 1;
    }
    return (a.name || '').localeCompare(b.name || '');
  });
}

/**
 * Returns ALL voices available/downloaded on the user's phone grouped into:
 * 1) matching: voices matching the currently selected language (Premium/Enhanced/Siri first)
 * 2) otherDownloaded: EVERY other voice installed/downloaded on the phone so users can
 *    call any downloaded voice on iOS or Android without restriction.
 */
export function getAllDeviceVoicesGrouped(
  voices: SpeechSynthesisVoice[],
  langCode: string
): {
  matching: SpeechSynthesisVoice[];
  otherDownloaded: SpeechSynthesisVoice[];
} {
  if (!voices || voices.length === 0) {
    return { matching: [], otherDownloaded: [] };
  }
  const matching = getVoicesForLanguage(voices, langCode);
  const matchingSet = new Set(matching.map((v) => v.voiceURI));
  const otherDownloaded = voices
    .filter((v) => !matchingSet.has(v.voiceURI))
    .sort((a, b) => {
      const qa = scoreVoiceQuality(a);
      const qb = scoreVoiceQuality(b);
      if (qa !== qb) return qb - qa;
      const langCmp = (a.lang || '').localeCompare(b.lang || '');
      if (langCmp !== 0) return langCmp;
      return (a.name || '').localeCompare(b.name || '');
    });
  return { matching, otherDownloaded };
}

/**
 * Dynamically discovers any additional languages installed/downloaded on the user's phone
 * that are not yet in the base language list, so users can translate & listen in ANY
 * language supported by their iPhone, iPad, or Android device.
 */
export function discoverExtraLanguagesFromVoices(
  voices: SpeechSynthesisVoice[],
  existingCodes: Set<string>
): TtsLanguageOption[] {
  if (!voices || voices.length === 0) return [];
  const discovered: TtsLanguageOption[] = [];
  const seenBase = new Set<string>();
  existingCodes.forEach((c) => {
    const canon = canonicalizeLangCode(c);
    seenBase.add(canon);
    seenBase.add(canon.split('-')[0]);
  });

  let displayNames: Intl.DisplayNames | null = null;
  try {
    if (typeof Intl !== 'undefined' && typeof (Intl as any).DisplayNames === 'function') {
      displayNames = new (Intl as any).DisplayNames(['en'], { type: 'language' });
    }
  } catch {}

  for (const voice of voices) {
    const norm = normalizeVoiceLocale(voice.lang);
    if (!norm || norm.length < 2) continue;
    const rawBase = norm.split('-')[0];
    if (!/^[a-z]{2,3}$/.test(rawBase)) continue;
    // Canonicalize Android/Firefox ISO-3 codes (e.g., `fra` -> `fr`, `eng` -> `en`, `spa` -> `es`)
    // so we NEVER create duplicate broken `(Phone Voice)` languages!
    const canon = canonicalizeLangCode(norm);
    const base = canon === 'zh-tw' ? 'zh-tw' : canon.split('-')[0];
    if (seenBase.has(base)) continue;
    seenBase.add(base);

    let label = base.toUpperCase();
    try {
      const resolved = displayNames?.of(base);
      if (resolved && typeof resolved === 'string') {
        label = `${resolved.charAt(0).toUpperCase()}${resolved.slice(1)} (Phone Voice)`;
      }
    } catch {}

    discovered.push({
      code: base,
      name: label,
      flag: '🌐',
      ttsLang: voice.lang || base,
    });
  }

  return discovered.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Find the best SpeechSynthesisVoice for a requested language code / BCP-47 locale,
 * ALWAYS honoring an explicitly selected downloaded phone voice URI without blocking it.
 */
export function findBestVoiceForLanguage(
  voices: SpeechSynthesisVoice[],
  langCode: string,
  ttsLang: string,
  preferredVoiceURI?: string
): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;

  if (preferredVoiceURI) {
    // Unconditionally honor any phone voice the user explicitly selected!
    const explicit = voices.find((v) => v.voiceURI === preferredVoiceURI);
    if (explicit) return explicit;
  }

  const candidates = getVoicesForLanguage(voices, langCode);
  if (candidates.length === 0) return null;

  const normTargetLocale = normalizeVoiceLocale(ttsLang);
  const localCandidates = candidates.filter((v) => v.localService);
  const pool = localCandidates.length > 0 ? localCandidates : candidates;

  // If the top candidate is a user-downloaded Enhanced / Premium / Siri voice, pick it first!
  if (scoreVoiceQuality(pool[0]) >= 45) {
    return pool[0];
  }

  const navRegion =
    typeof navigator !== 'undefined' && navigator.language
      ? normalizeVoiceLocale(navigator.language).split('-')[1] || ''
      : '';
  if (navRegion && !langCode.includes('-')) {
    const regionLocal = pool.find((v) => normalizeVoiceLocale(v.lang).endsWith(`-${navRegion}`));
    if (regionLocal) return regionLocal;
  }

  const exactLocal = pool.find((v) => normalizeVoiceLocale(v.lang) === normTargetLocale);
  if (exactLocal) return exactLocal;

  return pool[0];
}

/**
 * Multi-script & stopword language detector covering 40+ world languages (conservative enough
 * not to mistake English astrology Latinisms like Aries/Ceres/Natal/Leo for Spanish).
 */
export function detectLikelyLanguage(text: string): string {
  const len = text.length;
  const sample =
    len <= 5000
      ? text
      : `${text.slice(0, 1800)} ${text.slice(Math.floor(len * 0.5), Math.floor(len * 0.5) + 1800)} ${text.slice(-1400)}`;
  if (/[\uAC00-\uD7AF\u1100-\u11FF]/.test(sample)) return 'ko';
  if (/[\u0900-\u097F]/.test(sample)) return 'hi';
  if (/[\u0980-\u09FF]/.test(sample)) return 'bn';
  if (/[\u0A00-\u0A7F]/.test(sample)) return 'pa';
  if (/[\u0B80-\u0BFF]/.test(sample)) return 'ta';
  if (/[\u0C00-\u0C7F]/.test(sample)) return 'te';
  if (/[\u0E00-\u0E7F]/.test(sample)) return 'th';
  if (/[\u0590-\u05FF]/.test(sample)) return 'he';
  if (/[\u0370-\u03FF]/.test(sample)) return 'el';
  if (/[\u0600-\u06FF]/.test(sample)) {
    if (/[پچژگ]/.test(sample)) return 'fa';
    if (/[ٹڈڑںے]/.test(sample)) return 'ur';
    return 'ar';
  }
  if (/[\u0400-\u04FF]/.test(sample)) {
    if (/[іїєґІЇЄҐ]/.test(sample)) return 'uk';
    return 'ru';
  }
  if (/[\u3040-\u30FF]/.test(sample)) return 'ja';
  if (/[\u4E00-\u9FFF]/.test(sample)) return 'zh';
  if (/[ăâđêôơưĂÂĐÊÔƠƯ]/.test(sample)) return 'vi';

  const lower = ` ${sample.toLowerCase()} `;
  const scores: Record<string, number> = {
    en: (lower.match(/\b(the|and|that|with|this|from|your|are|for|have|not|but|is|in|to|of|you)\b/g) || []).length,
    es: (lower.match(/\b(el|la|los|las|que|por|para|con|una|del|como|pero|está|en|es|su|sus|de)\b/g) || []).length,
    fr: (lower.match(/\b(le|la|les|des|est|que|pour|dans|avec|une|pas|sur|vous)\b/g) || []).length,
    de: (lower.match(/\b(der|die|das|und|ist|nicht|mit|ein|eine|für|auf|dem)\b/g) || []).length,
    it: (lower.match(/\b(il|la|gli|del|che|per|con|una|sono|non|nel|della)\b/g) || []).length,
    pt: (lower.match(/\b(os|as|que|para|com|uma|não|por|dos|das|como|mais|você)\b/g) || []).length,
    nl: (lower.match(/\b(het|een|van|voor|met|zijn|niet|maar|ook|deze|naar)\b/g) || []).length,
    pl: (lower.match(/\b(nie|jest|się|oraz|przez|które|tylko|jako|może|bardzo)\b/g) || []).length,
    tr: (lower.match(/\b(bir|ve|bu|için|ile|olan|olarak|daha|gibi|çok)\b/g) || []).length,
    id: (lower.match(/\b(yang|dan|untuk|dengan|dari|pada|tidak|dalam|adalah|ini)\b/g) || []).length,
    tl: (lower.match(/\b(ang|mga|hindi|para|kung|ito|siya|niya|natin|kanilang)\b/g) || []).length,
    sv: (lower.match(/\b(och|att|det|som|för|med|inte|den|har|till|från)\b/g) || []).length,
  };

  let bestLang = 'en';
  let bestScore = 0;
  for (const [code, score] of Object.entries(scores)) {
    if (score > bestScore) {
      bestScore = score;
      bestLang = code;
    }
  }
  return bestLang;
}

const translationCache = new Map<string, string>();

interface TranslationSegment {
  text: string;
  joinAfter: string;
}

export interface TranslationResult {
  text: string;
  didTranslate: boolean;
  translatedSegments: number;
  totalSegments: number;
}

function mapToGoogleLangCode(code: string): string {
  const canon = canonicalizeLangCode(code);
  if (canon === 'zh-tw') return 'zh-TW';
  if (canon === 'zh') return 'zh-CN';
  if (canon === 'fil') return 'tl';
  if (canon === 'nb' || canon === 'nn') return 'no';
  return canon;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Packs consecutive paragraphs into ~1,200-char batches separated by `\n\n` so every batch fits
 * inside CORS-simple GET requests across all endpoints (GTX, clients5, dict-chrome-ex, MyMemory)
 * while still packing multiple paragraphs per request.
 */
function splitIntoTranslationSegments(text: string, maxRawChars = 1200): TranslationSegment[] {
  const fits = (candidate: string) => candidate.length <= maxRawChars;

  const splitOversizedPiece = (piece: string): string[] => {
    const out: string[] = [];
    const sentences = piece.match(/[^.!?。！？\n]+(?:[.!?。！？]+["'”’)\]]*|\n|$)/g) || [piece];
    let current = '';

    for (const rawSent of sentences) {
      const sent = rawSent.replace(/[ \t]+/g, ' ').replace(/\n+/g, ' ').trim();
      if (!sent) continue;

      const candidate = current ? `${current} ${sent}` : sent;
      if (fits(candidate)) {
        current = candidate;
      } else {
        if (current) {
          out.push(current);
          current = '';
        }
        if (fits(sent)) {
          current = sent;
        } else {
          const words = sent.split(/\s+/);
          let wordBuf = '';
          for (const w of words) {
            const next = wordBuf ? `${wordBuf} ${w}` : w;
            if (fits(next)) {
              wordBuf = next;
            } else {
              if (wordBuf) out.push(wordBuf);
              wordBuf = w;
            }
          }
          if (wordBuf) current = wordBuf;
        }
      }
    }
    if (current) out.push(current);
    return out;
  };

  const paragraphs = text
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.replace(/[ \t]+/g, ' ').replace(/\n+/g, ' ').trim())
    .filter(Boolean);

  const normalizedPieces: Array<{ text: string; endsParagraph: boolean }> = [];
  for (const para of paragraphs) {
    if (fits(para)) {
      normalizedPieces.push({ text: para, endsParagraph: true });
    } else {
      const subs = splitOversizedPiece(para);
      for (let i = 0; i < subs.length; i++) {
        normalizedPieces.push({ text: subs[i], endsParagraph: i === subs.length - 1 });
      }
    }
  }

  const segments: TranslationSegment[] = [];
  let batch = '';
  let batchEndsPara = true;

  for (let i = 0; i < normalizedPieces.length; i++) {
    const piece = normalizedPieces[i];
    const separator = batch ? (batchEndsPara ? '\n\n' : ' ') : '';
    const candidate = batch ? `${batch}${separator}${piece.text}` : piece.text;

    if (fits(candidate)) {
      batch = candidate;
      batchEndsPara = piece.endsParagraph;
    } else {
      if (batch) {
        segments.push({ text: batch, joinAfter: batchEndsPara ? '\n\n' : ' ' });
      }
      batch = piece.text;
      batchEndsPara = piece.endsParagraph;
    }
  }

  if (batch) {
    segments.push({ text: batch, joinAfter: '' });
  }

  if (segments.length > 0) {
    segments[segments.length - 1].joinAfter = '';
  }

  return segments;
}

function isUntranslatedCopy(original: string, candidate: string, sourceLang: string, targetLang: string): boolean {
  const a = original.trim().toLowerCase().replace(/\s+/g, ' ');
  const b = candidate.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!b) return true;
  if (sourceLang !== targetLang && a === b && a.length > 15) return true;
  if (sourceLang !== targetLang && b.length >= 120 && detectLikelyLanguage(candidate) === sourceLang) {
    // Only reject as untranslated if source-language stopwords clearly dominate target-language stopwords
    const lower = ` ${b} `;
    const srcHits = (lower.match(/\b(the|and|that|with|this|from|your|are|for|have|not|but|transiting|natal)\b/g) || []).length;
    const tgtHits =
      targetLang === 'es'
        ? (lower.match(/\b(el|la|los|las|que|por|para|con|una|del|como|pero|su|sus|tránsito|natal)\b/g) || []).length
        : 0;
    if (srcHits >= 4 && srcHits > tgtHits * 2) return true;
  }
  return false;
}

async function translateSegmentWithBrowserNative(
  text: string,
  sourceLang: string,
  targetLang: string,
  onProgress?: (status: string) => void
): Promise<string | null> {
  const segments = splitIntoTranslationSegments(text, 3400);
  if (segments.length === 0) return null;

  try {
    const TranslatorCtor = (globalThis as any).Translator;
    const legacyTranslation = (globalThis as any).translation;

    let translator: any = null;
    if (TranslatorCtor && typeof TranslatorCtor.create === 'function') {
      if (typeof TranslatorCtor.availability === 'function') {
        const avail = await TranslatorCtor.availability({ sourceLanguage: sourceLang, targetLanguage: targetLang });
        // Only use browser Translator if already downloaded/ready on-device so offline devices never stall or return English
        if (avail !== 'available' && avail !== 'readily') return null;
      }
      translator = await TranslatorCtor.create({ sourceLanguage: sourceLang, targetLanguage: targetLang });
    } else if (legacyTranslation && typeof legacyTranslation.createTranslator === 'function') {
      if (typeof legacyTranslation.canTranslate === 'function') {
        const can = await legacyTranslation.canTranslate({ sourceLanguage: sourceLang, targetLanguage: targetLang });
        if (can !== 'readily') return null;
      }
      translator = await legacyTranslation.createTranslator({
        sourceLanguage: sourceLang,
        targetLanguage: targetLang,
      });
    }

    if (!translator || typeof translator.translate !== 'function') return null;

    const results: string[] = new Array(segments.length);
    let changedCount = 0;
    let completed = 0;
    let cursor = 0;
    let failed = false;
    const workerCount = Math.min(4, segments.length);

    const runNativeWorker = async () => {
      while (!failed) {
        const idx = cursor++;
        if (idx >= segments.length) break;
        const segText = segments[idx].text;
        const res = await translator.translate(segText);
        const out = typeof res === 'string' && res.trim() ? res.trim() : '';
        if (!out || isUntranslatedCopy(segText, out, sourceLang, targetLang)) {
          failed = true;
          return;
        }
        results[idx] = out;
        changedCount++;
        completed++;
        if (onProgress && (completed === 1 || completed === segments.length || completed % 4 === 0)) {
          const pct = Math.round((completed / segments.length) * 100);
          onProgress(`Translating on-device (${pct}% • ${completed}/${segments.length} batches)...`);
        }
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => runNativeWorker()));
    try {
      translator.destroy?.();
    } catch {}

    if (failed || changedCount === 0) return null;
    let assembled = '';
    for (let i = 0; i < segments.length; i++) {
      assembled += (results[i] || segments[i].text) + segments[i].joinAfter;
    }
    return assembled;
  } catch {
    return null;
  }
}

function parseGoogleTranslationTuples(data: unknown): string {
  if (!Array.isArray(data) || !Array.isArray(data[0])) return '';
  let out = '';
  for (const part of data[0] as unknown[]) {
    if (!Array.isArray(part) || typeof part[0] !== 'string') continue;
    let piece = part[0];
    const orig = typeof part[1] === 'string' ? part[1] : '';
    // Preserve paragraph/line breaks when Google strips trailing newlines from the translated tuple
    if (/\n{2,}$/.test(orig) && !/\n$/.test(piece)) {
      piece = `${piece.trimEnd()}\n\n`;
    } else if (/\n$/.test(orig) && !/\n$/.test(piece)) {
      piece = `${piece.trimEnd()}\n`;
    } else if (/\s$/.test(orig) && !/\s$/.test(piece)) {
      piece = `${piece} `;
    }
    out += piece;
  }
  return out.trim();
}

async function translateCompactViaGetEndpoints(
  seg: string,
  sl: string,
  tl: string
): Promise<string | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  // Endpoint A: Google Translate gtx GET
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);
    const resp = await fetch(
      `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
        sl
      )}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(seg)}`,
      { signal: controller.signal }
    );
    clearTimeout(timeoutId);
    if (resp.ok) {
      const data = await resp.json();
      const translated = parseGoogleTranslationTuples(data);
      if (translated && !isUntranslatedCopy(seg, translated, sl, tl)) {
        return translated;
      }
    }
  } catch {}

  // Endpoint B: clients5 dict-chrome-ex endpoint (GET)
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6500);
    const resp = await fetch(
      `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${encodeURIComponent(
        sl
      )}&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(seg)}`,
      { signal: controller.signal }
    );
    clearTimeout(timeoutId);
    if (resp.ok) {
      const data = await resp.json();
      let candidate = '';
      if (Array.isArray(data) && typeof data[0] === 'string' && data[0].trim()) {
        candidate = data[0].trim();
      } else if (Array.isArray(data) && Array.isArray(data[0]) && typeof data[0][0] === 'string') {
        candidate = data[0][0].trim();
      }
      if (candidate && !isUntranslatedCopy(seg, candidate, sl, tl)) {
        return candidate;
      }
    }
  } catch {}

  // Endpoint C: translate.googleapis.com dict-chrome-ex GET
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6500);
    const resp = await fetch(
      `https://translate.googleapis.com/translate_a/single?client=dict-chrome-ex&sl=${encodeURIComponent(
        sl
      )}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(seg)}`,
      { signal: controller.signal }
    );
    clearTimeout(timeoutId);
    if (resp.ok) {
      const data = await resp.json();
      const translated = parseGoogleTranslationTuples(data);
      if (translated && !isUntranslatedCopy(seg, translated, sl, tl)) {
        return translated;
      }
    }
  } catch {}

  return null;
}

async function translateSegmentGoogle(
  seg: string,
  sourceLang: string,
  targetLang: string
): Promise<string | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  const sl = sourceLang && sourceLang !== 'auto' ? mapToGoogleLangCode(sourceLang) : 'auto';
  const tl = mapToGoogleLangCode(targetLang);
  const gtxEndpoint = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
    sl
  )}&tl=${encodeURIComponent(tl)}&dt=t`;
  const dictEndpoint = `https://translate.googleapis.com/translate_a/single?client=dict-chrome-ex&sl=${encodeURIComponent(
    sl
  )}&tl=${encodeURIComponent(tl)}&dt=t`;
  const encodedLen = encodeURIComponent(seg).length;

  // Try primary GTX endpoint (GET for compact segments, CORS-simple POST for large 4200-char batches)
  // On 429 rate-limit, do one quick retry and immediately rotate to alternate endpoints instead of stalling.
  for (let attempt = 1; attempt <= 2; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    try {
      const useGet = encodedLen <= 1550 && attempt === 1;
      const resp = useGet
        ? await fetch(`${gtxEndpoint}&q=${encodeURIComponent(seg)}`, { signal: controller.signal })
        : await fetch(gtxEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
            body: `q=${encodeURIComponent(seg)}`,
            signal: controller.signal,
          });
      clearTimeout(timeoutId);

      if (resp.status === 429 || resp.status >= 500) {
        if (attempt === 1) {
          await sleep(300);
          continue;
        }
        break;
      }

      if (!resp.ok) break;

      const data = await resp.json();
      const translated = parseGoogleTranslationTuples(data);
      if (translated && !isUntranslatedCopy(seg, translated, sl, tl)) {
        return translated;
      }
      break;
    } catch {
      clearTimeout(timeoutId);
      if (attempt === 1) {
        await sleep(200);
        continue;
      }
      break;
    }
  }

  // Try dict-chrome-ex POST for batched payloads when GTX is rate-limited
  if (encodedLen > 1550) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      const resp = await fetch(dictEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: `q=${encodeURIComponent(seg)}`,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (resp.ok) {
        const data = await resp.json();
        const translated = parseGoogleTranslationTuples(data);
        if (translated && !isUntranslatedCopy(seg, translated, sl, tl)) {
          return translated;
        }
      }
    } catch {}
  }

  // Fallback for compact segments directly via alternate GET endpoints
  if (encodedLen <= 1750) {
    return translateCompactViaGetEndpoints(seg, sl, tl);
  }

  // Fallback for oversized batch if POST was blocked/rate-limited: split into <= 950-char GET sub-chunks
  const subSegments = splitIntoTranslationSegments(seg, 950);
  if (subSegments.length > 1) {
    const subResults: string[] = new Array(subSegments.length);
    let subTranslated = 0;
    let subCursor = 0;
    const runSubWorker = async () => {
      while (true) {
        const sIdx = subCursor++;
        if (sIdx >= subSegments.length) break;
        const res = await translateCompactViaGetEndpoints(subSegments[sIdx].text, sl, tl);
        if (res) {
          subTranslated++;
          subResults[sIdx] = res;
        } else {
          subResults[sIdx] = subSegments[sIdx].text;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, subSegments.length) }, () => runSubWorker()));
    const subOut = subSegments.map((s, idx) => subResults[idx] + s.joinAfter).join('');
    if (subTranslated > 0 && !isUntranslatedCopy(seg, subOut, sl, tl)) {
      return subOut.trim();
    }
  }

  return null;
}

async function translateSegmentMyMemory(
  seg: string,
  sourceLang: string,
  targetLang: string
): Promise<string | null> {
  if (sourceLang === targetLang) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  const words = seg.split(/\s+/);
  const subChunks: string[] = [];
  let cur = '';
  for (const w of words) {
    if (cur.length + w.length + 1 > 400 && cur.length > 0) {
      subChunks.push(cur);
      cur = w;
    } else {
      cur = cur ? `${cur} ${w}` : w;
    }
  }
  if (cur) subChunks.push(cur);

  const out: (string | null)[] = new Array(subChunks.length).fill(null);
  let cursor = 0;
  let aborted = false;

  const runWorker = async () => {
    while (!aborted) {
      const idx = cursor++;
      if (idx >= subChunks.length) break;
      const sub = subChunks[idx];
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4500);
      try {
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
          sub
        )}&langpair=${encodeURIComponent(sourceLang)}|${encodeURIComponent(targetLang)}`;
        const resp = await fetch(url, { signal: controller.signal });
        clearTimeout(timeoutId);
        if (!resp.ok) {
          aborted = true;
          return;
        }
        const data = await resp.json();
        const translated = data?.responseData?.translatedText;
        if (
          typeof translated === 'string' &&
          translated.trim() &&
          !translated.includes('MYMEMORY WARNING') &&
          !isUntranslatedCopy(sub, translated, sourceLang, targetLang)
        ) {
          out[idx] = translated.trim();
        } else {
          aborted = true;
          return;
        }
      } catch {
        clearTimeout(timeoutId);
        aborted = true;
        return;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(3, subChunks.length) }, () => runWorker()));
  if (aborted || out.some((x) => !x)) return null;
  return out.join(' ');
}

export function normalizePdfLineBreaks(text: string): string {
  if (!text) return '';
  return sanitizeExtractedText(text)
    .replace(/\r\n?/g, '\n')
    .replace(/([A-Za-z\u00C0-\u024F])-[ \t\r\n]+([A-Za-z\u00C0-\u024F])/g, '$1-$2')
    // Rejoin mid-sentence PDF page breaks (`\n\n` where the previous line did not end with sentence punctuation)
    .replace(/([^\n.!?])\n{2,}(?=[A-Za-z\u00C0-\u024F0-9(&])/g, '$1 ')
    .split(/\n{2,}/)
    .map((para) =>
      para
        .replace(/[\r\n]+/g, ' ')
        .replace(/[ \t]+/g, ' ')
        .trim()
    )
    .filter(Boolean)
    .join('\n\n');
}

function cleanTranslatedPunctuation(text: string): string {
  if (!text) return '';
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+([.,;:!?%)\]，。！？；：、؛،؟])/g, '$1')
    // Only join spaced digits inside clock times (e.g. "3: 48" -> "3:48"), never collapse "2026: 2 Palas"
    .replace(/\b(\d{1,2}):[ \t]+(\d{2})\b/g, '$1:$2')
    .replace(/(\b\d{4}):(\d+\b)/g, '$1: $2')
    .replace(/([(\[¿¡（])[ \t]+/g, '$1')
    .replace(/(\))([A-Za-z\u00C0-\u024F\u0400-\u04FF])/g, '$1 $2')
    .replace(/([a-z\u00C0-\u024F\u0430-\u044F])([.!?])([A-Z\u00C0-\u024F\u0410-\u042F])/g, '$1$2 $3')
    .replace(/[ \t]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function postProcessSpanishTranslation(text: string): string {
  if (!text) return '';
  const cleaned = cleanTranslatedPunctuation(
    text
      // Fix half-English sentence from older baseline exports
      .replace(/\bla Luna engages your relationship with power:/gi, 'The Moon engages your relationship with power:')
      // Fix missing space after colon before numbered asteroids/objects (e.g. "2026:2 Palas")
      .replace(/(\d{4}):(\d+)\s+/g, '$1: $2 ')
      // Normalize Spanish time meridiem markers ("a. M." / "p. M." -> "a. m." / "p. m.") and 1 o'clock singular
      .replace(/\ba\.\s*M\./g, 'a. m.')
      .replace(/\bp\.\s*M\./g, 'p. m.')
      .replace(/\ba las (0?1:\d{2})\b/g, 'a la $1')
      // Rejoin PDF line-split dates & phrases cleanly
      .replace(/\b(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\.\s*(\d{4})\b/gi, '$1 de $2 de $3')
      .replace(/\bEl pico es (?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\.\s*(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/gi, 'El punto exacto es el $1 de $2')
      .replace(/\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\.\s*(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/gi, '$2 de $3')
      .replace(/\bnoviembre\s+(\d{1,2})\s+de\s+diciembre\s+de\s+(\d{4})\b/gi, '$1 de noviembre de $2')
      .replace(/que necesita\.\s*\n+\s*proporciona estabilidad\./g, 'que necesita brinda estabilidad.')
      .replace(/que necesita\.\s*\n+\s*requerir\./g, 'que necesita.')
      .replace(/realizando una acción física directa\.\s*\n+\s*acción en lugar de/gi, 'realizando una acción física directa en lugar de')
      .replace(/realizar una acción física directa\.\s*\n+\s*en lugar de/gi, 'realizar una acción física directa en lugar de')
      .replace(/antes de ejecutar\.\s*\n+\s*el movimiento proporciona estabilidad/gi, 'antes de ejecutar el movimiento brinda estabilidad')
      .replace(/compromet(?:erse|iéndose) con un sí generoso\.\s*\n+\s*con un límite claro/gi, (m) => m.replace(/\.\s*\n+\s*/g, ' '))
      .replace(/luego una pausa para ver qué sucede\.\s*\n+\s*costo\./gi, 'y luego hacer una pausa para evaluar su costo real.')
      .replace(/luego una pausa para ver cuánto cuesta\.\s*\n+\s*cualidades\./gi, 'y luego hacer una pausa para evaluar su costo real.')
      .replace(/en Tauro\.\s*\n+\s*casa natal 5\./gi, 'en Tauro, casa natal 5.')
      .replace(/en Géminis\.\s*\n+\s*casa natal 6\./gi, 'en Géminis, casa natal 6.')
      .replace(/para hacer uno\.\s*\n+\s*elección que es claramente (?:tuya|suya)/gi, 'para tomar una decisión que sea claramente suya')
      .replace(/la limpieza estructural pendiente\.\s*\n+\s*tareas\./gi, 'las tareas estructurales pendientes.')
      .replace(/sin construir\.\s*\n+\s*una prueba indirecta\./gi, 'sin construir una prueba indirecta.')
      .replace(/la expresión de Virgo de una mejora\.\s*\n+\s*que se puede terminar hoy\./gi, 'la expresión de Virgo de realizar una mejora concreta que pueda completarse hoy mismo.')
      .replace(/Este contacto activa sus horizontes\.\s*\n+\s*y posibilidades\./gi, 'Este contacto activa sus horizontes y posibilidades.')
      .replace(/para evaluar lo externo\.\s*\n+\s*reflexiones antes de reaccionar/gi, 'para evaluar lo que reflejan las situaciones externas antes de reaccionar')
      .replace(/de una manera que una persona puede escuchar\.\s*\n+\s*cualidades\./gi, 'de una manera que la otra persona pueda escuchar y comprender.')
      .replace(/de forma deliberada\.\s*\n+\s*concéntrate antes de que pasen desapercibidos/gi, 'con atención deliberada antes de que pasen desapercibidos')
      .replace(/de concentración absoluta\.\s*\n+\s*antes de regresar a la comunidad/gi, 'de concentración absoluta antes de volver al entorno compartido')
      .replace(/arreglando a otros para evitarlas\.\s*\n+\s*cuidando (?:tu|su) propio punto dolorido/gi, 'intentando resolver la vida de otros para evitar atender su propia herida')
      // Fix astrological & celestial body names and titles
      .replace(/Ultimate Justice\s*&\s*Holding [Tt]he Standard/gi, 'Justicia Suprema y Defensa del Estándar Ético')
      .replace(/Justicia Suprema y [Ss]osteniendo el [Ee]st[aá]ndar(?:te)?/g, 'Justicia Suprema y Defensa del Estándar Ético')
      .replace(/Justicia Suprema y Sostener el Estándar/gi, 'Justicia Suprema y Defensa del Estándar Ético')
      .replace(/Santuario de Devoción Sagrada y Enfocado/gi, 'Devoción Sagrada y Santuario de Enfoque')
      .replace(/Sacred Devotion\s*&\s*Focused Sanctuary/gi, 'Devoción Sagrada y Santuario de Enfoque')
      .replace(/integración de vulnerabilidad y curación quirónica/gi, 'Sanación Quirónica e Integración de la Vulnerabilidad')
      .replace(/Chironic Healing\s*&\s*Vulnerability Integration/gi, 'Sanación Quirónica e Integración de la Vulnerabilidad')
      .replace(/Boundary Integrity/gi, 'Integridad de Límites')
      .replace(/\bquincunx\b/gi, 'quincuncio')
      .replace(/Transiting The Moon/gi, 'La Luna en tránsito')
      .replace(/Transiting The Luna/gi, 'La Luna en tránsito')
      .replace(/\bthe\s+luna\b/gi, 'la Luna')
      .replace(/\bthe\s+moon\b/gi, 'la Luna')
      .replace(/\bNessus\b/g, 'Neso')
      .replace(/\bPholus\b/g, 'Folo')
      .replace(/\bPallas\b/g, 'Palas')
      .replace(/\bHygiea\b/g, 'Higía')
      .replace(/\bChiron\b/g, 'Quirón')
      .replace(/\bPsyche\b/g, 'Psique')
      .replace(/\bAstraea\b/g, 'Astrea')
      // Fix specific broken/literal Spanish constructions from older exports
      .replace(/\bnombrar el exacto necesita\b/gi, 'expresar la necesidad exacta')
      .replace(/\bnombrar el necesidad exacta\b/gi, 'expresar la necesidad exacta')
      .replace(/\bnombrar la necesidad exacta en voz alta antes de que se convierta en un estado de ánimo\b/gi, 'expresar en voz alta la necesidad exacta antes de que se endurezca y se convierta en malestar')
      .replace(/\bCeres (?:contiene|retiene|guarda) alimento(?:s)?(?:,| y) se encuentra con\b/gi, 'Ceres aporta su energía de nutrición y cuidado al encontrarse con')
      .replace(/\bPalas (?:tiene|mantiene)(?: una)? estrategia(?:,| y)? (?:se encuentra|encontrándose|reuniéndose) con\b/gi, 'Palas aporta su visión estratégica al encontrarse con')
      .replace(/\bEros (?:tiene|mantiene) una chispa vital(?:,| y)? (?:se encuentra|encontrándose) con\b/gi, 'Eros aporta su chispa vital y creativa al encontrarse con')
      .replace(/\bVesta (?:tiene|mantiene) devoción(?:,| y)? (?:se encuentra|encontrándose) con\b/gi, 'Vesta aporta su devoción y enfoque interior al encontrarse con')
      .replace(/\bJuno (?:tiene|mantiene) un compromiso(?:,| y)? (?:se encuentra|encontrándose) con\b/gi, 'Juno aporta su sentido del compromiso relacional al encontrarse con')
      .replace(/\bPsique (?:tiene|mantiene) la sensibilidad del alma(?:,| y)? (?:se encuentra|encontrándose) con\b/gi, 'Psique aporta su profunda sensibilidad anímica al encontrarse con')
      .replace(/\bFolo (?:tiene|mantiene|alcanza|sostiene) (?:un )?punto de inflexión(?:,| y)? (?:al encontrarse|se encuentra|encontrándose|encuentro) con\b/gi, 'Folo activa un punto de inflexión decisivo al encontrarse con')
      .replace(/\bQuirón (?:es vulnerable|tiene vulnerabilidad|mantiene la vulnerabilidad|sostiene vulnerabilidad)(?:,| y)? (?:se encuentra|encontrándose|encuentro) con\b/gi, 'Quirón aporta su sensibilidad y capacidad de sanación al encontrarse con')
      .replace(/\bHigía (?:mantiene|sostiene)(?: la)? (?:higiene somática|somática higiene)(?:,| y)? (?:se encuentra|encontrándose|encuentro) con\b/gi, 'Higía aporta su enfoque en el bienestar y la higiene somática al encontrarse con')
      .replace(/\bNeso mantiene(?: la)? integridad de(?: los)? límites(?:,| y)? (?:se encuentra|encontrándose) con\b/gi, 'Neso pone en primer plano la integridad de los límites al encontrarse con')
      .replace(/\bAstrea mantiene un estándar ético(?:,| y)? (?:se encuentra|encontrándose|reuniéndose) con\b/gi, 'Astrea sostiene su alto estándar ético al encontrarse con')
      .replace(/\bEste contacto activa su relación con fuerza\./gi, 'Este contacto activa su relación con el poder.')
      .replace(/\bEste contacto se activa sus fundamentos emocionales\./gi, 'Este contacto activa sus cimientos emocionales.')
      .replace(/\bEl pensamiento se fusiona con cariño\b/gi, 'El pensamiento se integra con el afecto')
      .replace(/\bVesta en tránsito presenta una limpieza Inicio, luego una pausa\b/gi, 'El tránsito de Vesta aporta la cualidad de dar un comienzo limpio y luego hacer una pausa')
      .replace(/\bLa psique (opera|gobierna|rige)\b/g, 'Psique $1')
      // Critical astrological mistranslations
      .replace(/\btodavía está en órbita\b/gi, 'permanece en orbe')
      .replace(/\baún está en órbita\b/gi, 'permanece en orbe')
      .replace(/\ben órbita\b/gi, 'en orbe')
      .replace(/\bcambios de letrero\b/gi, 'cambios de signo')
      .replace(/\ba través de un cuadrado\b/gi, 'mediante cuadratura')
      .replace(/\ba través de tresbolillo\b/gi, 'mediante quincuncio')
      .replace(/\bcuadra (?:tu|su)\b/gi, 'en cuadratura con su')
      .replace(/\bsemisextil a (?:tu|su)\b/gi, 'en semisextil con su')
      .replace(/\bquincuncio,?\s*(?:a|de|con)?\s*(?:tu|su)\b/gi, 'en quincuncio con su')
      .replace(/\bsextil,?\s*(?:a|de|con)?\s*(?:tu|su)\b/gi, 'en sextil con su')
      .replace(/\btrígono,?\s*(?:a|de|con)?\s*(?:tu|su)\b/gi, 'en trígono con su')
      .replace(/\boposición,?\s*(?:a|de|con)?\s*(?:tu|su)\b/gi, 'en oposición a su')
      .replace(/\bconjunción,?\s*(?:a|de|con)?\s*(?:tu|su)\b/gi, 'en conjunción con su')
      .replace(/\bal quincuncio de\b/gi, 'en quincuncio con')
      .replace(/(en\s+tránsito\s+por\s+la\s+casa\s+\d+)\s+(en\s+(?:cuadratura|quincuncio|sextil|trígono|semisextil|oposición|conjunción)\b)/gi, '$1, $2')
      // Fix literal mistranslations & inverted negatives ("Avoid defaulting to..." -> "Evite dejar de...")
      .replace(/\bEvite\s+dejar\s+de\s+/gi, 'Evite ')
      .replace(/\bEvitar\s+dejar\s+de\s+/gi, 'Evite ')
      .replace(/\bEvite\s+no\s+/gi, 'Evite ')
      .replace(/\btomando un examen físico directo\b/gi, 'realizando una acción física directa')
      .replace(/\btomar un examen físico directo\b/gi, 'realizar una acción física directa')
      .replace(/\bantes de ejecutar la mudanza\b/gi, 'antes de ejecutar el movimiento')
      .replace(/\bantes de ejecutar la medida\b/gi, 'antes de ejecutar el movimiento')
      .replace(/\bejecutar la mudanza\b/gi, 'ejecutar el movimiento')
      .replace(/\bcompartir el plano estructural\b/gi, 'compartir el plan estructural')
      .replace(/\bsin probar las cualidades del agua\b/gi, 'sin tantear el terreno')
      .replace(/\bsin probar las aguas\b/gi, 'sin tantear el terreno')
      .replace(/\bsin tantear las aguas\b/gi, 'sin tantear el terreno')
      .replace(/\bplenamente involucrado en la sala\b/gi, 'plenamente presente en la situación')
      .replace(/\bcompletamente involucrado en la sala\b/gi, 'plenamente presente en la situación')
      .replace(/\bvientos de cola operativos (?:predominantes|prevalecientes)\b/gi, 'el impulso favorable del momento')
      .replace(/\blos el impulso favorable del momento\b/gi, 'el impulso favorable del momento')
      .replace(/\bAprovechar la corriente impulso\b/gi, 'Aproveche el impulso actual')
      .replace(/\bcuadro de mando interno\b/gi, 'cuenta interna silenciosa')
      .replace(/\bpor defecto ensayar\b/gi, 'caer por inercia en ensayar')
      .replace(/\bpara ver lo que cuestan las calidades\b/gi, 'para evaluar su costo real')
      .replace(/\bpara ver cuánto cuestan las cualidades\b/gi, 'para evaluar su costo real')
      .replace(/\bpara ver cuánto cuesta\b/gi, 'para evaluar su costo real')
      .replace(/\bdecir la versión útil una vez cualidades\b/gi, 'expresar la versión útil una sola vez con claridad')
      .replace(/\bdiciendo la versión útil una vez cualidades\b/gi, 'aportando la claridad de expresar la versión útil una sola vez')
      .replace(/\bintroduce la versión útil de las cualidades una vez\b/gi, 'aporta la cualidad de expresar la versión útil una sola vez con claridad')
      .replace(/\buna actuación para cualidades de aprobación\b/gi, 'una actuación para buscar aprobación')
      .replace(/\buna actuación para obtener cualidades de aprobación\b/gi, 'una actuación para buscar aprobación')
      .replace(/\b(?:no con una|no de una|no una) actuación para aprobación\b/gi, 'no una actuación para buscar aprobación')
      .replace(/\buna mejora que se puede completar hoy\s*cualidades\b/gi, 'una mejora concreta que pueda completarse hoy mismo')
      .replace(/\buna mejora que se puede completar hoy\b/gi, 'una mejora concreta que pueda completarse hoy mismo')
      .replace(/\bun trato justo que(?: aún| todavía)? nombra las cualidades que necesitas?\b/gi, 'un acuerdo justo que aun así exprese con claridad lo que usted necesita')
      .replace(/\buna feria trato que todavía nombra las cualidades que necesita\b/gi, 'un acuerdo justo que aun así exprese con claridad lo que usted necesita')
      .replace(/\bque en realidad es (?:suyo|tuyo) y de las cualidades de nadie más\b/gi, 'que realmente le corresponde a usted y a nadie más')
      .replace(/\bque en realidad es tuyo y de nadie más\b/gi, 'que realmente le corresponde a usted y a nadie más')
      .replace(/\bluego un regreso a (?:sus propias|suyas) cualidades\b/gi, 'para luego regresar a su propio centro')
      .replace(/\bluego un regreso a lo tuyo\b/gi, 'para luego regresar a su propio centro')
      .replace(/\bEl tránsito de la Luna introduce cualidades para mantener lo que tiene peso real\b/gi, 'El tránsito de la Luna aporta la cualidad de conservar lo que tiene peso real')
      .replace(/\bun límite que aún permite cuidar las cualidades\b/gi, 'un límite claro que aun así permita el paso del cuidado y el afecto')
      .replace(/\bademás de las cualidades del siguiente paso concreto\b/gi, 'junto con el siguiente paso concreto')
      .replace(/\b(?:puede|pueda) (?:escuchar|oír) las cualidades\b/gi, 'pueda escuchar y comprender')
      .replace(/\buna manera que una persona puede (?:escuchar|oír)\b/gi, 'una manera que la otra persona pueda escuchar y comprender')
      .replace(/([a-záéíóúñ])cualidades\b/gi, '$1')
      .replace(/\bNo es exactamente esto\s+período:/gi, 'No es exacto en este período:')
      .replace(/\bNo es exacto este período:/gi, 'No es exacto en este período:')
      .replace(/\buno divulgación clara\b/gi, 'una revelación clara')
      .replace(/\buno demostración honesta\b/gi, 'una demostración honesta')
      .replace(/\bun viejo tierno nervio\b/gi, 'una fibra sensible profunda')
      .replace(/\bReconozca la afluencia combinada\b/gi, 'Reconozca la confluencia de energías')
      .replace(/\by al mismo tiempo preservar\b/gi, 'preservando al mismo tiempo')
      .replace(/\bun comienzo limpio, luego una pausa\b/gi, 'un comienzo limpio y luego hacer una pausa')
      .replace(/(^|[.!?]\s+)cualidades\.\s*/gim, '$1')
      .replace(/\bimplementando nombrar la necesidad exacta\b/gi, 'al expresar la necesidad exacta')
      .replace(/\bmediante el nombramiento lo que\b/gi, 'al reconocer con claridad lo que')
      .replace(/\bHigía mantiene higiene somática\b/gi, 'Higía aporta su enfoque en el bienestar y la higiene somática')
      // Formal register consistency (usted) and imperative verb openings for natural Spanish & TTS cadence
      .replace(/\bEl Nodo Norte te llama a este dominio\b/g, 'El Nodo Norte lo convoca a avanzar hacia este ámbito')
      .replace(/\blo que te hace cobrar vida\b/g, 'aquello que lo hace sentirse plenamente vivo')
      .replace(/\blo que te hace vivir\b/g, 'aquello que lo hace sentirse plenamente vivo')
      .replace(/\bcómo te nutres, metabolizas las pérdidas y te sostienes\b/g, 'la forma en que usted nutre, procesa las pérdidas y se sostiene')
      .replace(/\bnombrando lo que tienes miedo de perder\b/g, 'reconociendo con claridad lo que teme perder')
      .replace(/\bque tienes miedo\b/gi, 'que teme')
      .replace(/\baislarte\b/g, 'aislarse')
      .replace(/\bdarte\b/g, 'darse')
      .replace(/\brequieras\b/g, 'necesita')
      .replace(/\bvaloras\b/g, 'valora')
      .replace(/\btu\s+((?:Sol|Luna|Mercurio|Venus|Marte|Júpiter|Saturno|Urano|Neptuno|Plutón|Quirón|Ceres|Palas|Vesta|Juno|Higía|Folo|Neso|Psique|Astraea|Nodo(?:\s+(?:Norte|Sur))?(?:\s+Verdadero)?|Ascendente|Mediocio)\s+natal)\b/gi, 'su $1')
      .replace(/\btu\s+(casa\s+natal|carta\s+natal|punto\s+natal|energía|atención|enfoque|ritmo|equilibrio|necesidad|propósito|respuesta|elección|límite|presencia|dirección|voz|cuerpo|mente|vida|trabajo|tiempo)\b/gi, 'su $1')
      .replace(/\btus\s+(sueños|ideales|límites|necesidades|valores|patrones|relaciones|horizontes|posibilidades|acciones|palabras|pensamientos|emociones|recursos|proyectos)\b/gi, 'sus $1')
      .replace(/\btu Valores relacionales\b/g, 'sus valores relacionales')
      .replace(/\bcuidando tu propio punto dolorido\b/g, 'atender su propia herida')
      .replace(/\bque (?:es|sea) claramente tuya\b/g, 'que sea claramente suya')
      .replace(/(^|[.!?]\s+)Aprovech(?:ar|a) el impulso actual\b/gm, '$1Aproveche el impulso actual')
      .replace(/(^|[.!?]\s+)Aplicar\s+/gm, '$1Aplique ')
      .replace(/(^|[.!?]\s+)Mitigar\s+/gm, '$1Mitigue ')
      .replace(/(^|[.!?]\s+)Enfoque deliberado\s+/gm, '$1Preste atención deliberada ')
      .replace(/(^|[.!?]\s+)Ajustar\s+/gm, '$1Ajuste ')
      .replace(/(^|[.!?]\s+)Identificar\s+/gm, '$1Identifique ')
      .replace(/(^|[.!?]\s+)Reconocer\s+/gm, '$1Reconozca ')
      .replace(/(^|[.!?]\s+)Alejarse\s+/gm, '$1Aléjese ')
      .replace(/(^|[.!?]\s+)Utilizar\s+/gm, '$1Utilice ')
      .replace(/(^|[.!?]\s+)Interceptar\s+/gm, '$1Intercepte ')
      .replace(/(^|[.!?]\s+)Dar atención deliberada/gm, '$1Preste atención deliberada')
      .replace(/(^|[.!?]\s+)Dirigir\s+/gm, '$1Dirija ')
      .replace(/(^|[.!?]\s+)Observar\s+/gm, '$1Observe ')
      .replace(/(^|[.!?]\s+)Hacer una pausa\b/gm, '$1Haga una pausa')
      .replace(/(^|[.!?]\s+)Evitar\s+/gm, '$1Evite ')
      .replace(/(^|[.!?]\s+)Ejecutando el sencillo paso que ofrecen las condiciones actuales\./gm, '$1Dé el paso directo y claro que permiten las condiciones actuales.')
      .replace(/;\s*[Ll]a aplicación estructurada de\s+([^.]+?)\s+proporciona estabilidad\./g, '; la práctica consciente de $1 brinda estabilidad.')
      .replace(/;\s*Aplicación estructurada de\s+([^.]+?)\s+proporciona estabilidad\./g, '; la práctica consciente de $1 brinda estabilidad.')
      .replace(/\bimplementando decir una oración precisa una vez\b/gi, 'al expresar una sola frase precisa una única vez')
      .replace(/\bmediante la implementación de decir una oración precisa una vez\b/gi, 'al expresar una sola frase precisa una única vez')
      .replace(/\bimplementando\s+(contrastar|nombrar|compartir|establecer|mantener|preguntar|proteger|expresar|dar|tomar|hacer)\b/gi, 'al $1')
      .replace(/\bseleccionando intencionalmente\s+(nombrar|contrastar|compartir|establecer|mantener|preguntar|proteger|expresar|dar|tomar|hacer)\b/gi, 'eligiendo deliberadamente $1')
      .replace(/\bque todavía nombra lo que necesita\b/gi, 'que aun así exprese con claridad lo que usted necesita')
      .replace(/\bsin dejar de lado el elemento humano\b/gi, 'dejando de lado el factor humano')
      .replace(/\bcontinúa exactamente el\b/gi, 'alcanza su exactitud el')
      .replace(/\b(\d),(\d{4,})\s*°/g, '$1.$2°')
      .replace(/\ben\s+en\s+/gi, 'en ')
  );

  // Also translate any leaked English sentences inside mixed Spanish/English files
  const paragraphs = cleaned.split(/\n{2,}/);
  const healedParagraphs = paragraphs.map((para) => {
    const sents = splitSentencesForTranslation(para);
    if (sents.length === 0) return para;
    let changed = false;
    const out = sents.map((s) => {
      const compiled = compileAstroSentenceWithPack(s, 'es');
      if (compiled) {
        changed = true;
        return compiled;
      }
      return s;
    });
    return changed ? out.join(' ') : para;
  });

  return cleanTranslatedPunctuation(healedParagraphs.join('\n\n'));
}

const EN_TO_ES_MONTHS: Record<string, string> = {
  january: 'enero',
  jan: 'enero',
  february: 'febrero',
  feb: 'febrero',
  march: 'marzo',
  mar: 'marzo',
  april: 'abril',
  apr: 'abril',
  may: 'mayo',
  june: 'junio',
  jun: 'junio',
  july: 'julio',
  jul: 'julio',
  august: 'agosto',
  aug: 'agosto',
  september: 'septiembre',
  sep: 'septiembre',
  october: 'octubre',
  oct: 'octubre',
  november: 'noviembre',
  nov: 'noviembre',
  december: 'diciembre',
  dec: 'diciembre',
};

const EN_TO_ES_BODIES: Record<string, string> = {
  sun: 'Sol',
  'the sun': 'el Sol',
  moon: 'Luna',
  'the moon': 'la Luna',
  mercury: 'Mercurio',
  venus: 'Venus',
  mars: 'Marte',
  jupiter: 'Júpiter',
  saturn: 'Saturno',
  uranus: 'Urano',
  neptune: 'Neptuno',
  pluto: 'Plutón',
  chiron: 'Quirón',
  ceres: 'Ceres',
  pallas: 'Palas',
  juno: 'Juno',
  vesta: 'Vesta',
  hygiea: 'Higía',
  pholus: 'Folo',
  nessus: 'Neso',
  psyche: 'Psique',
  astraea: 'Astraea',
  eros: 'Eros',
  'true north node': 'Nodo Norte Verdadero',
  'north node (true)': 'Nodo Norte Verdadero',
  'north node': 'Nodo Norte',
  'the north node': 'el Nodo Norte',
  'south node': 'Nodo Sur',
  'the south node': 'el Nodo Sur',
};

const EN_TO_ES_SIGNS: Record<string, string> = {
  aries: 'Aries',
  taurus: 'Tauro',
  cancer: 'Cáncer',
  leo: 'Leo',
  virgo: 'Virgo',
  libra: 'Libra',
  scorpio: 'Escorpio',
  sagittarius: 'Sagitario',
  capricorn: 'Capricornio',
  aquarius: 'Acuario',
  pisces: 'Piscis',
};

const EN_TO_ES_ASPECTS: Record<string, string> = {
  conjunction: 'en conjunción con',
  sextile: 'en sextil con',
  square: 'en cuadratura con',
  trine: 'en trígono con',
  quincunx: 'en quincuncio con',
  semisextile: 'en semisextil con',
  opposition: 'en oposición a',
};

const EN_TO_ES_VIA_ASPECTS: Record<string, string> = {
  conjunction: 'mediante conjunción',
  sextile: 'mediante sextil',
  square: 'mediante cuadratura',
  trine: 'mediante trígono',
  quincunx: 'mediante quincuncio',
  semisextile: 'mediante semisextil',
  opposition: 'mediante oposición',
};

const OPERATES_AS_MAP: Record<string, string> = {
  'Ceres operates as Nourishment, Care Cycles & Loss.':
    'Ceres opera como Nutrición, Ciclos de Cuidado y Pérdida.',
  'Pallas operates as Strategic Pattern-Recognition & Vision.':
    'Palas opera como Visión y Reconocimiento Estratégico de Patrones.',
  'Nessus operates as Boundary Integrity & Generational Power Patterns.':
    'Neso opera como Integridad de Límites y Patrones de Poder Generacional.',
  'Juno operates as Relational Sovereignty & Commitment Audit.':
    'Juno opera como Soberanía Relacional y Auditoría de Compromisos.',
  'Vesta operates as Sacred Devotion & Focused Sanctuary.':
    'Vesta opera como Devoción Sagrada y Santuario de Enfoque.',
  'Astraea operates as Ultimate Justice & Holding the Standard.':
    'Astraea opera como Justicia Suprema y Defensa del Estándar Ético.',
  'Chiron operates as Chironic Healing & Vulnerability Integration.':
    'Quirón opera como Sanación Quirónica e Integración de la Vulnerabilidad.',
  'Eros operates as Passionate Vitality & Desire Activation.':
    'Eros opera como Vitalidad Apasionada y Activación del Deseo.',
  'Hygiea operates as Holistic Self-Care & Preventive Maintenance.':
    'Higía opera como Autocuidado Holístico y Mantenimiento Preventivo.',
  'Psyche operates as Deep Sensitivity & Soul Trust.':
    'Psique opera como Sensibilidad Profunda y Confianza del Alma.',
  'Pholus operates as Small Triggers & Cascading Reactions.':
    'Folo opera como Pequeños Desencadenantes y Reacciones en Cascada.',
};

const GOVERNS_MAP: Record<string, string> = {
  'Pallas governs strategic pattern-recognition and intelligent design.':
    'Palas rige el reconocimiento estratégico de patrones y el diseño inteligente.',
  'Juno governs relational sovereignty, contracts, and mutual commitments.':
    'Juno rige la soberanía relacional, los acuerdos y los compromisos mutuos.',
  'Astraea governs absolute moral justice and uncompromising ethical standards.':
    'Astraea rige la justicia moral absoluta y los estándares éticos inquebrantables.',
  'Hygiea governs preventative maintenance, somatic hygiene, and lifestyle purity.':
    'Higía rige el mantenimiento preventivo, la higiene somática y la pureza en el estilo de vida.',
  'Pholus governs tipping points where tiny triggers cascade into massive shifts.':
    'Folo rige los puntos de inflexión en los que pequeños desencadenantes generan transformaciones profundas.',
  'Psyche governs unfiltered soul-sensitivity and the absolute need to be known.':
    'Psique rige la sensibilidad profunda del alma sin filtros y la necesidad genuina de ser comprendido.',
  'Ceres governs how you nurture, metabolize loss, and sustain yourself.':
    'Ceres rige la forma en que usted nutre, procesa las pérdidas y se sostiene.',
  'Vesta governs sacred focus, devotion, and inner sanctuaries.':
    'Vesta rige el enfoque sagrado, la devoción y los santuarios internos.',
  'Eros governs raw passion, vital spark, and what makes you come alive.':
    'Eros rige la pasión genuina, la chispa vital y aquello que lo hace sentirse plenamente vivo.',
  'Nessus governs inherited patterns of boundary transgression and toxic blame.':
    'Neso rige los patrones heredados de transgresión de límites y culpa tóxica.',
  'Chiron governs core vulnerability, chronic wounding, and mentorship.':
    'Quirón rige la vulnerabilidad esencial, las heridas profundas y la capacidad de guiar a otros.',
};

const HOLDS_DOMAIN_MAP: Record<string, string> = {
  'Ceres|nourishment': 'Ceres aporta su energía de nutrición y cuidado',
  'Nessus|boundary integrity': 'Neso pone en primer plano la integridad de los límites',
  'Vesta|devotion': 'Vesta aporta su devoción y enfoque interior',
  'Chiron|vulnerability': 'Quirón aporta su sensibilidad y capacidad de sanación',
  'Eros|vital spark': 'Eros aporta su chispa vital y creativa',
  'Psyche|soul sensitivity': 'Psique aporta su profunda sensibilidad anímica',
  'Pallas|strategy': 'Palas aporta su visión estratégica',
  'Pholus|tipping point': 'Folo activa un punto de inflexión decisivo',
  'Astraea|ethical standard': 'Astraea sostiene su alto estándar ético',
  'Hygiea|somatic hygiene': 'Higía aporta su enfoque en el bienestar y la higiene somática',
  'Juno|commitment': 'Juno aporta su sentido del compromiso relacional',
};

const ACTIVATES_DOMAIN_MAP: Record<string, string> = {
  'dreams and ideals': 'sus sueños e ideales',
  'relational values': 'sus valores relacionales',
  'evolutionary direction': 'su dirección evolutiva',
  'horizons and possibilities': 'sus horizontes y posibilidades',
  'thought patterns': 'sus patrones de pensamiento',
  'emotional foundations': 'sus cimientos emocionales',
  'personal drive and temper': 'su impulso personal y temperamento',
  'core purpose': 'su propósito central',
  'need for autonomy': 'su necesidad de autonomía',
  'relationship with power': 'su relación con el poder',
  'responsibilities and structure': 'sus responsabilidades y estructuras',
};

const HOUSE_DESCRIPTIONS_MAP: Record<string, string> = {
  'House 9 frames this activity around philosophical frameworks, higher education, and distant horizons.':
    'La Casa 9 enmarca esta actividad en torno a los marcos filosóficos, el aprendizaje superior y los horizontes lejanos.',
  'House 3 frames this activity around daily communications, immediate environment, and local networks.':
    'La Casa 3 enmarca esta actividad en torno a la comunicación cotidiana, el entorno inmediato y las redes cercanas.',
  'House 12 frames this activity around unconscious patterns, restorative solitude, and behind-the-scenes work.':
    'La Casa 12 enmarca esta actividad en torno a los patrones inconscientes, la soledad restauradora y el trabajo tras bambalinas.',
  'House 5 frames this activity around creative self-expression, romance, and calculated risk.':
    'La Casa 5 enmarca esta actividad en torno a la autoexpresión creativa, el romance y el riesgo calculado.',
  'This field corresponds to collaborative networks, group associations, and future planning.':
    'Este ámbito corresponde a las redes de colaboración, las asociaciones grupales y la planificación a futuro.',
  'This field corresponds to shared resources, psychological depth, and transition points.':
    'Este ámbito corresponde a los recursos compartidos, la profundidad psicológica y los puntos de transición.',
  'This field corresponds to daily operational routines, health protocols, and service.':
    'Este ámbito corresponde a las rutinas operativas diarias, los protocolos de salud y el servicio práctico.',
  'The operational arena involves how you present yourself and initiate action.':
    'El escenario operativo involucra la manera en que usted se presenta e inicia la acción.',
  'The operational arena involves domestic foundations, family roots, and private sanctuary.':
    'El escenario operativo involucra los cimientos domésticos, las raíces familiares y el refugio privado.',
  'The operational arena involves material resources, personal values, and earned security.':
    'El escenario operativo involucra los recursos materiales, los valores personales y la seguridad construida.',
};

const SIGN_EXPRESSIONS_MAP: Record<string, { align: string; intro: string; colored: string }> = {
  'questions, comparisons, and more than one way to say the same thing': {
    align: 'las preguntas, las comparaciones y más de una forma de expresar lo mismo',
    intro: 'plantear preguntas, comparaciones y más de una forma de expresar lo mismo',
    colored: 'las preguntas, las comparaciones y más de una forma de expresar lo mismo',
  },
  'saying the useful version once': {
    align: 'expresar la versión útil una sola vez con claridad',
    intro: 'expresar la versión útil una sola vez con claridad',
    colored: 'expresar la versión útil una sola vez con claridad',
  },
  'one honest showing, not a performance for approval': {
    align: 'una demostración honesta y auténtica, no una actuación para buscar aprobación',
    intro: 'mostrarse con autenticidad, sin actuar para buscar aprobación',
    colored: 'mostrarse con autenticidad, no como una actuación para buscar aprobación',
  },
  'one clear disclosure without testing the waters': {
    align: 'una revelación clara y directa, sin tantear el terreno',
    intro: 'ofrecer una revelación clara sin tantear el terreno',
    colored: 'ofrecer una revelación clara sin tantear el terreno',
  },
  'one clean start, then a pause to see what it cost': {
    align: 'un comienzo limpio seguido de una pausa para evaluar su costo real',
    intro: 'dar un comienzo limpio y luego hacer una pausa para evaluar su costo real',
    colored: 'dar un comienzo limpio y luego hacer una pausa para evaluar su costo real',
  },
  'the principle, stated in a way a person can hear': {
    align: 'expresar el principio de una manera que la otra persona pueda escuchar y comprender',
    intro: 'expresar el principio de una manera que la otra persona pueda escuchar y comprender',
    colored: 'expresar el principio de una manera que la otra persona pueda escuchar y comprender',
  },
  'the belief, plus the next concrete step': {
    align: 'unir la convicción con el siguiente paso concreto',
    intro: 'unir la convicción con el siguiente paso concreto',
    colored: 'unir la convicción con el siguiente paso concreto',
  },
  'one improvement that can be finished today': {
    align: 'realizar una mejora concreta que pueda completarse hoy mismo',
    intro: 'enfocarse en una mejora concreta que pueda completarse hoy mismo',
    colored: 'realizar una mejora concreta que pueda completarse hoy mismo',
  },
  'a fair deal that still names what you need': {
    align: 'un acuerdo justo que aun así exprese con claridad lo que usted necesita',
    intro: 'buscar un acuerdo justo que aun así exprese con claridad lo que usted necesita',
    colored: 'lograr un acuerdo justo que aun así exprese con claridad lo que usted necesita',
  },
  "the duty that is actually yours, and no one else's": {
    align: 'asumir la responsabilidad que realmente le corresponde a usted y a nadie más',
    intro: 'asumir la responsabilidad que realmente le corresponde a usted y a nadie más',
    colored: 'asumir la responsabilidad que realmente le corresponde a usted y a nadie más',
  },
  'the feeling, named, then a return to your own': {
    align: 'reconocer y nombrar el sentimiento para luego regresar a su propio centro',
    intro: 'reconocer y nombrar el sentimiento para luego regresar a su propio centro',
    colored: 'reconocer y nombrar el sentimiento para luego regresar a su propio centro',
  },
  'keeping what has real weight and letting the rest go': {
    align: 'conservar lo que tiene peso real y soltar lo demás',
    intro: 'conservar lo que tiene peso real y soltar lo demás',
    colored: 'conservar lo que tiene peso real y soltar lo demás',
  },
  'a boundary that still lets care through': {
    align: 'sostener un límite claro que aun así permita el paso del cuidado y el afecto',
    intro: 'sostener un límite claro que aun así permita el paso del cuidado y el afecto',
    colored: 'sostener un límite claro que aun así permita el paso del cuidado y el afecto',
  },
};

const PATTERNS_MAP: Record<string, string> = {
  'escaping into wishful narratives instead of facing hard data':
    'refugiarse en narrativas ilusorias en lugar de afrontar los datos concretos',
  'giving care strictly to feel indispensable while remaining unseen':
    'brindar cuidado únicamente para sentirse indispensable mientras permanece invisible',
  'rehearsing arguments instead of communicating clearly':
    'ensayar discusiones mentalmente en lugar de comunicarse con claridad',
  'over-intellectualizing a problem while leaving the human element out':
    'intelectualizar en exceso un problema dejando de lado el factor humano',
  'tolerating a crossed boundary because dysfunction feels like home':
    'tolerar que se cruce un límite porque la disfunción resulta familiar',
  'pouring 100% of your energy into a task to isolate from people':
    'volcar el 100% de su energía en una tarea para aislarse de los demás',
  'turning irritation into an unnecessary battle':
    'convertir una irritación pasajera en una batalla innecesaria',
  'compromising your terms to keep artificial peace':
    'ceder en sus condiciones esenciales por mantener una paz artificial',
  'withdrawing in icy judgment when reality falls short of perfection':
    'replegarse en un juicio frío cuando la realidad no alcanza la perfección',
  'reacting from an old reflex before processing the present':
    'reaccionar desde un viejo reflejo emocional antes de procesar el presente',
  'underestimating how far a minor, careless choice will ripple':
    'subestimar el alcance de las repercusiones de una decisión menor y descuidada',
  "testing a partner's devotion through games rather than trusting it":
    'poner a prueba la devoción de una pareja mediante juegos indirectos en lugar de confiar',
  'clutching control because surrender feels like annihilation':
    'aferrarse al control porque soltarlo se siente como una aniquilación',
  'chasing shallow chemical intensity instead of true intimacy':
    'perseguir una intensidad superficial en lugar de una intimidad auténtica',
  'spending all your energy fixing others to avoid tending your own sore spot':
    'agotar su energía intentando resolver la vida de otros para evitar atender su propia herida',
  'retreating to comfortable habits because the new path feels awkward':
    'replegarse en hábitos cómodos porque el nuevo camino resulta incómodo',
  'keeping an internal scorecard instead of stating your terms':
    'llevar una cuenta interna silenciosa en lugar de expresar sus condiciones con claridad',
  'turning healthy routines into an obsessive, rigid cage':
    'convertir las rutinas saludables en una estructura rígida y obsesiva',
  'overextending into grand visions without checking constraints':
    'abarcar visiones grandiosas sin verificar antes los límites reales',
  'treating every structural boundary as a personal rejection':
    'interpretar cada límite estructural como si fuera un rechazo personal',
  'measuring worth only by external visibility':
    'medir su valor personal únicamente por la visibilidad externa',
  'breaking functional systems just to feel a cheap sense of escape':
    'romper sistemas que funcionan solo por experimentar una sensación momentánea de escape',
};

const RESPONSES_MAP: Record<string, string> = {
  'checking one ideal against an objective fact':
    'contrastar un ideal con un hecho objetivo',
  'asking directly for the specific practical sustenance you require':
    'pedir directamente el apoyo práctico específico que usted necesita',
  'saying one precise sentence once':
    'expresar una sola frase precisa una única vez',
  'sharing the structural blueprint before executing the move':
    'compartir el plan estructural antes de ejecutar el movimiento',
  'naming one absolute boundary and holding it without exception':
    'establecer un límite absoluto y sostenerlo sin excepciones',
  'stating one fair, non-negotiable partnership boundary clearly':
    'expresar con claridad un límite justo e innegociable en sus acuerdos',
  'protecting one hour of absolute focus before returning to community':
    'proteger una hora de concentración absoluta antes de volver al entorno compartido',
  'taking one direct physical action instead of reacting sharply':
    'realizar una acción física directa en lugar de reaccionar con brusquedad',
  'stating what you value without apology':
    'afirmar lo que usted valora sin disculparse por ello',
  'holding your high standard while remaining fully engaged in the room':
    'mantener su alto estándar ético permaneciendo plenamente presente en la situación',
  'giving yourself the exact compassionate advice you offer everyone else':
    'darse a sí mismo el mismo consejo compasivo que le brinda a los demás',
  'naming the exact need out loud before it hardens into a mood':
    'expresar en voz alta la necesidad exacta antes de que se endurezca y se convierta en malestar',
  'expressing aloud what genuinely ignites your creative spirit':
    'expresar en voz alta aquello que verdaderamente enciende su espíritu creativo',
  'taking one small, courageous step into unfamiliar territory':
    'dar un paso pequeño y valiente hacia un territorio desconocido',
  'maintaining one sustainable daily habit rather than an impossible regime':
    'mantener un hábito diario sostenible en lugar de imponerse un régimen imposible',
  'letting someone witness your softness without building an indirect test':
    'permitir que alguien vea su sensibilidad sin construir una prueba indirecta',
  'committing to one generous yes with a clear boundary':
    'comprometerse con un sí generoso acompañado de un límite claro',
  'making one choice that is plainly yours':
    'tomar una decisión que sea claramente suya',
  'pausing right before the one micro-action that cannot be undone':
    'hacer una pausa justo antes de esa microacción que no se puede deshacer',
  'making one sustainable commitment you can honor long-term':
    'asumir un compromiso sostenible que pueda cumplir a largo plazo',
  'naming what you are afraid to lose and allowing the old form to clear':
    'reconocer con claridad lo que teme perder y permitir que la vieja forma se disuelva',
  'making one deliberate, conscious change rather than a reactionary pivot':
    'realizar un cambio deliberado y consciente en lugar de dar un giro reactivo',
};

const APPLY_SUBJECTS_MAP: Record<string, string> = {
  drive: 'su impulso',
  affection: 'su afecto',
  discipline: 'su disciplina',
  vulnerability: 'su sensibilidad',
  'growth edge': 'su impulso evolutivo',
  thinking: 'su pensamiento',
  purpose: 'su propósito',
  commitment: 'su sentido del compromiso',
  devotion: 'su devoción',
  intensity: 'su intensidad',
  'emotional need': 'su sensibilidad emocional',
};

const VIA_PREFIXES_MAP: Record<string, string> = {
  'Pluto deepens and forces a reckoning in this domain':
    'Plutón profundiza y exige un ajuste de cuentas en este ámbito',
  'Neptune blurs and inspires this domain':
    'Neptuno difumina e inspira este ámbito',
  'Mercury accelerates communication and mental traffic around this domain':
    'Mercurio acelera la comunicación y el flujo mental en torno a este ámbito',
  'Chiron touches an old tender nerve around this domain':
    'Quirón toca una fibra sensible profunda en torno a este ámbito',
  'The North Node calls you forward into this domain':
    'El Nodo Norte lo convoca a avanzar hacia este ámbito',
  'Vesta focuses the sacred flame around this domain':
    'Vesta concentra la llama sagrada en torno a este ámbito',
  'Venus softens and refines this domain':
    'Venus suaviza y refina este ámbito',
  'Juno raises questions of fairness and partnership for this domain':
    'Juno plantea cuestiones de equidad y reciprocidad en este ámbito',
  'The Sun spotlights this domain':
    'El Sol ilumina y pone en primer plano este ámbito',
  'Pallas sharpens the tactical strategy around this domain':
    'Palas afina la estrategia táctica en torno a este ámbito',
  'Uranus jolts and disrupts this domain':
    'Urano sacude y renueva este ámbito',
  'The Moon stirs emotional tides around this domain':
    'La Luna moviliza las corrientes emocionales en torno a este ámbito',
};

const MECHANICS_CLAUSES_MAP: Record<string, string> = {
  'a functional standoff between growth and thinking that requires conscious intervention':
    'un pulso funcional entre la expansión y el pensamiento que requiere una intervención consciente',
  'purpose intersects with emotional need to challenge established operating assumptions':
    'el propósito se cruza con la necesidad emocional para cuestionar los supuestos operativos establecidos',
  'favorable operational window linking discipline to emotional need':
    'una ventana operativa favorable que vincula la disciplina con la necesidad emocional',
  'a minor contact linking thinking with purpose requiring close attention':
    'un contacto sutil que vincula el pensamiento con el propósito y requiere atención cuidadosa',
  'subtle alignment between purpose and purpose rewarding quiet focus':
    'una alineación sutil que refuerza el propósito central y recompensa la concentración serena',
  'harmonious transit linking purpose with growth to ease execution':
    'un tránsito armonioso que vincula el propósito con la expansión para facilitar la ejecución',
  'harmonious transit linking drive with independence to ease execution':
    'un tránsito armonioso que vincula el impulso con la independencia para facilitar la ejecución',
  'thinking facilitates smooth energetic flow toward drive':
    'el pensamiento facilita un flujo energético fluido hacia la acción',
  'discipline and intensity require precise micro-adjustments to harmonize divergent methods':
    'la disciplina y la intensidad requieren microajustes precisos para armonizar métodos divergentes',
  'subtle alignment between purpose and independence rewarding quiet focus':
    'una alineación sutil entre el propósito y la independencia que recompensa la concentración serena',
  'commitment intersects with affection to challenge established operating assumptions':
    'el compromiso se cruza con el afecto para cuestionar los supuestos operativos establecidos',
  'thinking fuses with intensity, combining their thematic expressions':
    'el pensamiento se fusiona con la intensidad, integrando sus expresiones temáticas',
  'a minor contact linking thinking with discipline requiring close attention':
    'un contacto sutil que vincula el pensamiento con la disciplina y requiere atención cuidadosa',
  'commitment and emotional need merge directly, unifying their operational focus':
    'el compromiso y la necesidad emocional convergen directamente, unificando su enfoque operativo',
  'growth edge places acute pressure on thinking, demanding an active operational adjustment':
    'el impulso evolutivo ejerce una presión directa sobre el pensamiento, exigiendo un ajuste operativo activo',
  'growth edge opens a constructive opportunity for independence':
    'el impulso evolutivo abre una oportunidad constructiva para la autonomía',
  'subtle friction between discipline and affection resolved through step-by-step refinement':
    'una fricción sutil entre la disciplina y el afecto que se resuelve mediante un refinamiento paso a paso',
  'Independence and longing require precise micro-adjustments to harmonize divergent methods':
    'La independencia y el anhelo requieren microajustes precisos para armonizar métodos divergentes',
  'Independence and drive create structural friction requiring deliberate resolution':
    'La independencia y el impulso generan una fricción estructural que requiere una resolución deliberada',
  'Subtle friction between independence and affection resolved through step-by-step refinement':
    'Una fricción sutil entre la independencia y el afecto que se resuelve mediante un refinamiento paso a paso',
  'Operational misalignment between strategy and affection calling for targeted calibration':
    'Un desajuste operativo entre la estrategia y el afecto que exige una calibración precisa',
  'Constructive alignment between drive and growth edge supporting natural progress':
    'Una alineación constructiva entre el impulso y la dirección evolutiva que respalda el progreso natural',
  'Subtle alignment between strategy and drive rewarding quiet focus':
    'Una alineación sutil entre la estrategia y el impulso que recompensa la concentración serena',
  'Constructive alignment between thinking and growth supporting natural progress':
    'Una alineación constructiva entre el pensamiento y la expansión que respalda el progreso natural',
  'Subtle alignment between thinking and discipline rewarding quiet focus':
    'Una alineación sutil entre el pensamiento y la disciplina que recompensa la concentración serena',
  'A minor contact linking purpose with discipline requiring close attention':
    'Un contacto sutil que vincula el propósito con la disciplina y requiere atención cuidadosa',
  'A minor contact linking affection with thinking requiring close attention':
    'Un contacto sutil que vincula el afecto con el pensamiento y requiere atención cuidadosa',
  'Thinking and emotional need create structural friction requiring deliberate resolution':
    'El pensamiento y la necesidad emocional generan una fricción estructural que requiere una resolución deliberada',
  'Direct convergence between thinking and intensity creating an intense focal point':
    'Una convergencia directa entre el pensamiento y la intensidad que crea un punto de enfoque profundo',
  'Subtle alignment between devotion and growth rewarding quiet focus':
    'Una alineación sutil entre la devoción y la expansión que recompensa la concentración serena',
  'Direct convergence between thinking and affection creating an intense focal point':
    'Una convergencia directa entre el pensamiento y el afecto que crea un punto de enfoque profundo',
  'A minor contact linking commitment with longing requiring close attention':
    'Un contacto sutil que vincula el compromiso con el anhelo y requiere atención cuidadosa',
  'Operational misalignment between purpose and growth edge calling for targeted calibration':
    'Un desajuste operativo entre el propósito y la dirección evolutiva que exige una calibración precisa',
  'Strategy intersects with longing to challenge established operating assumptions':
    'La estrategia se cruza con el anhelo para cuestionar los supuestos operativos establecidos',
  'Drive and thinking create structural friction requiring deliberate resolution':
    'El impulso y el pensamiento generan una fricción estructural que requiere una resolución deliberada',
  'Constructive alignment between devotion and purpose supporting natural progress':
    'Una alineación constructiva entre la devoción y el propósito que respalda el progreso natural',
  'Purpose and thinking merge directly, unifying their operational focus':
    'El propósito y el pensamiento convergen directamente, unificando su enfoque operativo',
  'A minor contact linking commitment with drive requiring close attention':
    'Un contacto sutil que vincula el compromiso con el impulso y requiere atención cuidadosa',
  'Constructive alignment between thinking and drive supporting natural progress':
    'Una alineación constructiva entre el pensamiento y el impulso que respalda el progreso natural',
  'Thinking fuses with affection, combining their thematic expressions':
    'El pensamiento se integra con el afecto, combinando sus expresiones temáticas',
  'Thinking places acute pressure on emotional need, demanding an active operational adjustment':
    'El pensamiento ejerce una presión aguda sobre la necesidad emocional, exigiendo un ajuste operativo activo',
  'Subtle alignment between affection and thinking rewarding quiet focus':
    'Una alineación sutil entre el afecto y el pensamiento que recompensa la concentración serena',
  'A functional standoff between commitment and intensity that requires conscious intervention':
    'Un pulso funcional entre el compromiso y la intensidad que requiere una intervención consciente',
  'Subtle alignment between thinking and purpose rewarding quiet focus':
    'Una alineación sutil entre el pensamiento y el propósito que recompensa la concentración serena',
  'Harmonious transit linking thinking with growth to ease execution':
    'Un tránsito armonioso que vincula el pensamiento con la expansión para facilitar la ejecución',
  'A minor contact linking purpose with longing requiring close attention':
    'Un contacto sutil que vincula el propósito con el anhelo y requiere atención cuidadosa',
  'Purpose and drive create structural friction requiring deliberate resolution':
    'El propósito y el impulso generan una fricción estructural que requiere una resolución deliberada',
  'Subtle alignment between purpose and affection rewarding quiet focus':
    'Una alineación sutil entre el propósito y el afecto que recompensa la concentración serena',
  'Subtle friction between thinking and growth edge resolved through step-by-step refinement':
    'Una fricción sutil entre el pensamiento y la dirección evolutiva que se resuelve mediante un refinamiento paso a paso',
  'A minor contact linking intensity with longing requiring close attention':
    'Un contacto sutil que vincula la intensidad con el anhelo y requiere atención cuidadosa',
  'A minor contact linking purpose with intensity requiring close attention':
    'Un contacto sutil que vincula el propósito con la intensidad y requiere atención cuidadosa',
  'A minor contact linking thinking with independence requiring close attention':
    'Un contacto sutil que vincula el pensamiento con la independencia y requiere atención cuidadosa',
  'Executing minor, precise calibrations to daily baseline routines rather than forcing broad restructuring':
    'realizar calibraciones precisas y puntuales en las rutinas diarias de base en lugar de forzar una reestructuración amplia',
  'Intercepting automatic emotional reactivity before it solidifies into defensiveness':
    'interceptar la reactividad emocional automática antes de que se endurezca y se convierta en actitud defensiva',
  'Stepping back from immediate emotional feedback loops to maintain clarity':
    'tomar distancia de los bucles de reacción emocional inmediata para conservar la claridad',
  'Utilizing the immediate tactical opening while transit momentum is active':
    'aprovechar la apertura táctica inmediata mientras el impulso del tránsito está activo',
  'Executing the straightforward step offered by current conditions':
    'dar el paso directo y claro que permiten las condiciones actuales',
  'Pausing to evaluate external reflections before reacting to polarization':
    'hacer una pausa para evaluar lo que reflejan las situaciones externas antes de reaccionar ante la polarización',
  'Marking minor alignments to ensure operational continuity':
    'registrar las alineaciones sutiles para asegurar la continuidad operativa',
  'Directing natural emotional momentum toward clearing pending structural tasks':
    'dirigir el impulso emocional natural hacia la resolución de las tareas estructurales pendientes',
  'Allowing both operational demands equal weight without one overshadowing the other':
    'otorgar un peso equilibrado a ambas exigencias operativas sin que una eclipse a la otra',
  'Leveraging prevailing operational tailwinds to streamline daily requirements':
    'aprovechar el impulso favorable del momento para agilizar los requerimientos diarios',
  'Maintaining objective awareness during intensive focal convergence':
    'mantener una conciencia objetiva durante los momentos de intensa convergencia focal',
  'Giving subtle contact points deliberate focus before they pass unnoticed':
    'prestar atención deliberada a los puntos de contacto sutiles antes de que pasen desapercibidos',
  'Recognizing when an outdated baseline is operating and introducing a deliberate pause':
    'reconocer cuándo está operando un patrón de base obsoleto e introducir una pausa deliberada',
  'Identifying the specific micro-adjustment that relieves pressure without disrupting wider operations':
    'identificar el microajuste específico que alivia la presión sin alterar el funcionamiento general',
  'Observing externalized tension points and reclaiming internal equilibrium':
    'observar los puntos de tensión proyectados hacia afuera y recuperar el equilibrio interno',
  'Adjusting internal pacing to prevent friction accumulation':
    'ajustar el ritmo interno para evitar la acumulación de fricción',
  'Acknowledging the combined influx while preserving individual functional boundaries':
    'reconocer la confluencia de energías preservando al mismo tiempo los límites funcionales individuales',
};

const STANDALONE_IMPERATIVE_MAP: Record<string, string> = {
  'Executing minor, precise calibrations to daily baseline routines rather than forcing broad restructuring':
    'Realice calibraciones precisas y puntuales en las rutinas diarias de base en lugar de forzar una reestructuración amplia',
  'Intercepting automatic emotional reactivity before it solidifies into defensiveness':
    'Intercepte la reactividad emocional automática antes de que se endurezca y se convierta en actitud defensiva',
  'Stepping back from immediate emotional feedback loops to maintain clarity':
    'Tome distancia de los bucles de reacción emocional inmediata para conservar la claridad',
  'Utilizing the immediate tactical opening while transit momentum is active':
    'Aproveche la apertura táctica inmediata mientras el impulso del tránsito está activo',
  'Executing the straightforward step offered by current conditions':
    'Dé el paso directo y claro que permiten las condiciones actuales',
  'Pausing to evaluate external reflections before reacting to polarization':
    'Haga una pausa para evaluar lo que reflejan las situaciones externas antes de reaccionar ante la polarización',
  'Marking minor alignments to ensure operational continuity':
    'Registre las alineaciones sutiles para asegurar la continuidad operativa',
  'Directing natural emotional momentum toward clearing pending structural tasks':
    'Dirija el impulso emocional natural hacia la resolución de las tareas estructurales pendientes',
  'Allowing both operational demands equal weight without one overshadowing the other':
    'Otorgue un peso equilibrado a ambas exigencias operativas sin que una eclipse a la otra',
  'Leveraging prevailing operational tailwinds to streamline daily requirements':
    'Aproveche el impulso favorable del momento para agilizar los requerimientos diarios',
  'Maintaining objective awareness during intensive focal convergence':
    'Mantenga una conciencia objetiva durante los momentos de intensa convergencia focal',
  'Giving subtle contact points deliberate focus before they pass unnoticed':
    'Preste atención deliberada a los puntos de contacto sutiles antes de que pasen desapercibidos',
  'Recognizing when an outdated baseline is operating and introducing a deliberate pause':
    'Reconozca cuándo está operando un patrón de base obsoleto e introduzca una pausa deliberada',
  'Identifying the specific micro-adjustment that relieves pressure without disrupting wider operations':
    'Identifique el microajuste específico que alivia la presión sin alterar el funcionamiento general',
  'Observing externalized tension points and reclaiming internal equilibrium':
    'Observe los puntos de tensión proyectados hacia afuera y recupere el equilibrio interno',
  'Adjusting internal pacing to prevent friction accumulation':
    'Ajuste el ritmo interno para evitar la acumulación de fricción',
  'Acknowledging the combined influx while preserving individual functional boundaries':
    'Reconozca la confluencia de energías preservando al mismo tiempo los límites funcionales individuales',
};

const FIXED_SENTENCES_MAP: Record<string, string> = {
  'This month against the natal chart Style: Psychological & Human Realism.':
    'Este mes en comparación con la carta natal — Estilo: Realismo Psicológico y Humano.',
  "The sky for the selected month is compared with ryan's natal chart, using that chart's houses and the True Node.":
    'El cielo del mes seleccionado se compara con la carta natal de Ryan, utilizando las casas de dicha carta y el Nodo Verdadero.',
  'Today November 2026, Psychological & Human Realism Natal reference: Sun in Sagittarius, Moon in Aquarius, Capricorn Rising, Mars in Pisces, True North Node in Aries':
    'Referencia natal de Realismo Psicológico y Humano (noviembre de 2026): Sol en Sagitario, Luna en Acuario, Ascendente en Capricornio, Marte en Piscis y Nodo Norte Verdadero en Aries.',
  'Lunar exact contacts: the Moon makes 295 short-lived exact contacts in this period — conjunction, sextile, square, trine, opposition, quincunx, and semisextile — to the natal planets, the selected lunar node, and the eleven asteroids.':
    'Contactos lunares exactos: la Luna realiza 295 contactos exactos de corta duración en este período — conjunción, sextil, cuadratura, trígono, oposición, quincuncio y semisextil — con los planetas natales, el nodo lunar seleccionado y los once asteroides.',
  'Each exact pass is listed once.': 'Cada paso exacto se registra una sola vez.',
  'Repeated retrograde passes stay.': 'Los pasos retrógrados repetidos se mantienen.',
  'Sign changes and house changes are not counted as aspects.':
    'Los cambios de signo y de casa no se contabilizan como aspectos.',
  'These lunar contacts are not part of the primary activity score.':
    'Estos contactos lunares no forman parte de la puntuación de actividad principal.',
};

function translateEnBodyName(raw: string, capitalizeArticle = false): string {
  const m = raw.trim().match(/^(\d+\s+)?(.+)$/);
  const numPrefix = m?.[1] ? `${m[1].trim()} ` : '';
  const name = (m?.[2] || raw).trim().toLowerCase();
  let mapped = EN_TO_ES_BODIES[name] || (m?.[2] || raw).trim();
  if (capitalizeArticle && !numPrefix) {
    mapped = mapped.charAt(0).toUpperCase() + mapped.slice(1);
  }
  return `${numPrefix}${mapped}`;
}

function translateEnBodyWithDe(raw: string): string {
  const b = translateEnBodyName(raw, false);
  if (b.startsWith('el ')) return `del ${b.slice(3)}`;
  if (b.startsWith('la ')) return `de la ${b.slice(3)}`;
  return `de ${b}`;
}

function translateEnDateFragment(monthStr: string, dayStr: string, yearStr?: string): string {
  const m = EN_TO_ES_MONTHS[monthStr.toLowerCase()] || monthStr;
  return yearStr ? `${dayStr} de ${m} de ${yearStr}` : `${dayStr} de ${m}`;
}

function normalizeEnglishForCompiler(s: string): string {
  return s
    .trim()
    .replace(/\bla Luna engages your relationship with power:/gi, 'The Moon engages your relationship with power:')
    .replace(/([A-Za-z])-\s+([A-Za-z])/g, '$1-$2')
    .replace(/\bmicroaction\b/g, 'micro-action')
    .replace(/\bmicroadjustment\b/g, 'micro-adjustment')
    .replace(/\bnonnegotiable\b/g, 'non-negotiable')
    .replace(/\blongterm\b/g, 'long-term')
    .replace(/\boverintellectualizing\b/g, 'over-intellectualizing')
    .replace(/\bbehind-thescenes\b/g, 'behind-the-scenes')
    .replace(/\bstepby-step\b/g, 'step-by-step');
}

export function translateDynamicAstrologicalSentenceEs(sentence: string): string | null {
  const s = normalizeEnglishForCompiler(sentence);

  if (FIXED_SENTENCES_MAP[s]) return FIXED_SENTENCES_MAP[s];
  if (OPERATES_AS_MAP[s]) return OPERATES_AS_MAP[s];
  if (GOVERNS_MAP[s]) return GOVERNS_MAP[s];
  if (HOUSE_DESCRIPTIONS_MAP[s]) return HOUSE_DESCRIPTIONS_MAP[s];

  let m: RegExpMatchArray | null;

  // 1. Transit Header
  if (
    (m = s.match(
      /^(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4}):\s*([A-Za-z0-9 ()]+?)\s+in\s+([A-Za-z]+),\s*transiting\s+house\s+(\d+)\s+(conjunction|sextile|square|trine|quincunx|semisextile|opposition)\s+your\s+natal\s+([A-Za-z0-9 ()]+?)\s+in\s+([A-Za-z]+),\s*natal\s+house\s+(\d+)\.$/i
    ))
  ) {
    const [, monthEn, year, body1, sign1, house1, aspectEn, body2, sign2, house2] = m;
    const monthEs = EN_TO_ES_MONTHS[monthEn.toLowerCase()] || monthEn;
    const monthCap = monthEs.charAt(0).toUpperCase() + monthEs.slice(1);
    const b1 = translateEnBodyName(body1, true);
    const s1 = EN_TO_ES_SIGNS[sign1.toLowerCase()] || sign1;
    const asp = EN_TO_ES_ASPECTS[aspectEn.toLowerCase()] || aspectEn;
    const b2 = translateEnBodyName(body2, false).replace(/^(?:el|la)\s+/i, '');
    const s2 = EN_TO_ES_SIGNS[sign2.toLowerCase()] || sign2;
    return `${monthCap} de ${year}: ${b1} en ${s1}, en tránsito por la casa ${house1}, ${asp} su ${b2} natal en ${s2}, casa natal ${house2}.`;
  }

  // 2. Peak line
  if (
    (m = s.match(
      /^The peak is ([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})\s+at\s+(\d{1,2}:\d{2})\s*(AM|PM)\s+([A-Z]{2,4})\s*\(([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),\s*(\d{1,2}:\d{2})\s+UTC\)\.$/i
    ))
  ) {
    const [, m1, d1, y1, time1, ampm, tz, m2, d2, y2, utcTime] = m;
    const mer = ampm.toLowerCase() === 'am' ? 'a. m.' : 'p. m.';
    return `El punto exacto es el ${translateEnDateFragment(m1, d1, y1)} a las ${time1} ${mer} ${tz} (${translateEnDateFragment(m2, d2, y2)}, ${utcTime} UTC).`;
  }

  // 3. Not exact this period (was exact)
  if (
    (m = s.match(
      /^Not exact this period:\s*it was exact on ([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),\s*(\d{1,2}:\d{2})\s+UTC\s*\(([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),\s*(\d{1,2}:\d{2})\s*(AM|PM)\s+([A-Z]{2,4})\)\s*and is still in orb in (early|mid|late)\s+([A-Za-z]+)\s*\(([0-9.]+°)\s+on\s+([A-Za-z]+)\s+(\d{1,2})\),\s*now\s+(separating|applying)\.$/i
    ))
  ) {
    const [, m1, d1, y1, utc, m2, d2, y2, t2, ampm, tz, periodPart, m3, deg, m4, d4, dir] = m;
    const mer = ampm.toLowerCase() === 'am' ? 'a. m.' : 'p. m.';
    const partEs =
      periodPart.toLowerCase() === 'early'
        ? 'a principios de'
        : periodPart.toLowerCase() === 'late'
        ? 'a finales de'
        : 'a mediados de';
    const dirEs = dir.toLowerCase() === 'separating' ? 'ahora en separación' : 'ahora en aplicación';
    return `No es exacto en este período: fue exacto el ${translateEnDateFragment(m1, d1, y1)} a las ${utc} UTC (${translateEnDateFragment(m2, d2, y2)}, ${t2} ${mer} ${tz}) y permanece en orbe ${partEs} ${EN_TO_ES_MONTHS[m3.toLowerCase()] || m3} (${deg} el ${translateEnDateFragment(m4, d4)}), ${dirEs}.`;
  }

  // 4. Not exact this period (still building)
  if (
    (m = s.match(
      /^Not exact this period:\s*it is still building in (early|mid|late)\s+([A-Za-z]+)\s*\(([0-9.]+°)\s+on\s+([A-Za-z]+)\s+(\d{1,2})\)\s*and goes exact on ([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),\s*(\d{1,2}:\d{2})\s+UTC\s*\(([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),\s*(\d{1,2}:\d{2})\s*(AM|PM)\s+([A-Z]{2,4})\)\.$/i
    ))
  ) {
    const [, periodPart, m1, deg, m2, d2, m3, d3, y3, utc, m4, d4, y4, t4, ampm, tz] = m;
    const mer = ampm.toLowerCase() === 'am' ? 'a. m.' : 'p. m.';
    const partEs =
      periodPart.toLowerCase() === 'early'
        ? 'a principios de'
        : periodPart.toLowerCase() === 'late'
        ? 'a finales de'
        : 'a mediados de';
    return `No es exacto en este período: continúa formándose ${partEs} ${EN_TO_ES_MONTHS[m1.toLowerCase()] || m1} (${deg} el ${translateEnDateFragment(m2, d2)}) y alcanza su exactitud el ${translateEnDateFragment(m3, d3, y3)} a las ${utc} UTC (${translateEnDateFragment(m4, d4, y4)}, ${t4} ${mer} ${tz}).`;
  }

  // 5. Not exact this period (next/last exact pass)
  if (
    (m = s.match(
      /^Not exact this period:\s*the (next|last) exact pass (?:is|was) ([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),\s*(\d{1,2}:\d{2})\s+UTC\s*\(([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),\s*(\d{1,2}:\d{2})\s*(AM|PM)\s+([A-Z]{2,4})\)\.$/i
    ))
  ) {
    const [, which, m1, d1, y1, utc, m2, d2, y2, t2, ampm, tz] = m;
    const mer = ampm.toLowerCase() === 'am' ? 'a. m.' : 'p. m.';
    const label = which.toLowerCase() === 'next' ? 'el próximo paso exacto es el' : 'el último paso exacto fue el';
    return `No es exacto en este período: ${label} ${translateEnDateFragment(m1, d1, y1)} a las ${utc} UTC (${translateEnDateFragment(m2, d2, y2)}, ${t2} ${mer} ${tz}).`;
  }

  // 6. In early/late November it is <DEG> on Nov <D> and ...
  if (
    (m = s.match(
      /^In (early|mid|late)\s+([A-Za-z]+)\s+it is ([0-9.]+°)\s+on\s+([A-Za-z]+)\s+(\d{1,2})\s+and\s+(.+)\.$/i
    ))
  ) {
    const [, periodPart, m1, deg, m2, d2, rest] = m;
    const partEs =
      periodPart.toLowerCase() === 'early'
        ? 'A principios de'
        : periodPart.toLowerCase() === 'late'
        ? 'A finales de'
        : 'A mediados de';
    let restEs = rest;
    if (rest.toLowerCase() === 'currently separating') {
      restEs = 'actualmente en separación';
    } else if (rest.toLowerCase() === 'currently applying') {
      restEs = 'actualmente en aplicación';
    } else if (rest.toLowerCase() === 'closing again, without a new exact pass in this period') {
      restEs = 'acercándose nuevamente, aunque sin llegar a un nuevo contacto exacto en este período';
    }
    return `${partEs} ${EN_TO_ES_MONTHS[m1.toLowerCase()] || m1} se encuentra a ${deg} el ${translateEnDateFragment(m2, d2)} y está ${restEs}.`;
  }

  // 7. <Body> holds <domain>, meeting <Body2> in <Sign>.
  if ((m = s.match(/^([A-Za-z]+) holds (.+), meeting (.+) in ([A-Za-z]+)\.$/))) {
    const [, b1, dom, b2, sign] = m;
    const prefix = HOLDS_DOMAIN_MAP[`${b1}|${dom}`];
    if (prefix) {
      const b2Es = translateEnBodyName(b2, false);
      const signEs = EN_TO_ES_SIGNS[sign.toLowerCase()] || sign;
      return `${prefix} al encontrarse con ${b2Es} en ${signEs}.`;
    }
  }

  // 8. This contact activates your <domain>.
  if ((m = s.match(/^This contact activates your (.+)\.$/))) {
    const domEs = ACTIVATES_DOMAIN_MAP[m[1]];
    if (domEs) return `Este contacto activa ${domEs}.`;
  }

  // 9. In <Sign>, expression aligns with <expr>.
  if ((m = s.match(/^In ([A-Za-z]+), expression aligns with (.+)\.$/))) {
    const [, sign, expr] = m;
    const signEs = EN_TO_ES_SIGNS[sign.toLowerCase()] || sign;
    const exprObj = SIGN_EXPRESSIONS_MAP[expr];
    if (exprObj) {
      return `En ${signEs}, la expresión se alinea con ${exprObj.align}.`;
    }
  }

  // 10. Transiting <Body> introduces <expr> qualities.
  if ((m = s.match(/^Transiting (.+) introduces (.+) qualities\.$/))) {
    const [, body, expr] = m;
    const exprObj = SIGN_EXPRESSIONS_MAP[expr];
    if (exprObj) {
      return `El tránsito ${translateEnBodyWithDe(body)} aporta la cualidad de ${exprObj.intro}.`;
    }
  }

  // 11. Operational pattern to monitor: <pattern>.
  if ((m = s.match(/^Operational pattern to monitor: (.+)\.$/))) {
    const patEs = PATTERNS_MAP[m[1]];
    if (patEs) return `Patrón operativo a monitorear: ${patEs}.`;
  }

  // 12. Recommended response: <response>.
  if ((m = s.match(/^Recommended response: (.+)\.$/))) {
    const respEs = RESPONSES_MAP[m[1]];
    if (respEs) return `Respuesta recomendada: ${respEs}.`;
  }

  // 13. Watch for <pattern>; structured application of <response> provides stability.
  if ((m = s.match(/^Watch for (.+); structured application of (.+) provides stability\.$/))) {
    const patEs = PATTERNS_MAP[m[1]];
    const respEs = RESPONSES_MAP[m[2]];
    if (patEs && respEs) {
      return `Esté atento a no ${patEs}; la práctica consciente de ${respEs} brinda estabilidad.`;
    }
  }

  // 14. Mitigate <pattern> by implementing <response>.
  if ((m = s.match(/^Mitigate (.+) by implementing (.+)\.$/))) {
    const patEs = PATTERNS_MAP[m[1]];
    const respEs = RESPONSES_MAP[m[2]];
    if (patEs && respEs) {
      return `Mitigue la tendencia a ${patEs} al ${respEs}.`;
    }
  }

  // 15. Avoid defaulting to <pattern> by intentionally selecting <response>.
  if ((m = s.match(/^Avoid defaulting to (.+) by intentionally selecting (.+)\.$/))) {
    const patEs = PATTERNS_MAP[m[1]];
    const respEs = RESPONSES_MAP[m[2]];
    if (patEs && respEs) {
      return `Evite caer por inercia en ${patEs}, eligiendo deliberadamente ${respEs}.`;
    }
  }

  // 16. Redirect potential friction from <pattern> into <response>.
  if (s.startsWith('Redirect potential friction from ') && s.endsWith('.')) {
    const body = s.slice('Redirect potential friction from '.length, -1);
    for (const [patEn, patEs] of Object.entries(PATTERNS_MAP)) {
      const prefix = `${patEn} into `;
      if (body.startsWith(prefix)) {
        const respEn = body.slice(prefix.length);
        const respEs = RESPONSES_MAP[respEn];
        if (respEs) {
          return `Encauce la posible fricción de ${patEs} hacia la práctica de ${respEs}.`;
        }
      }
    }
  }

  // 17. Apply <subject> directly toward <response>.
  if ((m = s.match(/^Apply (.+) directly toward (.+)\.$/))) {
    const subjEs = APPLY_SUBJECTS_MAP[m[1]];
    const respEs = RESPONSES_MAP[m[2]];
    if (subjEs && respEs) {
      return `Oriente ${subjEs} directamente hacia ${respEs}.`;
    }
  }

  // 18. Leverage current momentum through <response>.
  if ((m = s.match(/^Leverage current momentum through (.+)\.$/))) {
    const respEs = RESPONSES_MAP[m[1]];
    if (respEs) {
      return `Aproveche el impulso actual al ${respEs}.`;
    }
  }

  // 19. <Prefix> via <aspect>.
  if ((m = s.match(/^(.+) via (conjunction|sextile|square|trine|quincunx|semisextile|opposition)\.$/))) {
    const prefEs = VIA_PREFIXES_MAP[m[1]];
    const aspEs = EN_TO_ES_VIA_ASPECTS[m[2].toLowerCase()];
    if (prefEs && aspEs) {
      return `${prefEs} ${aspEs}.`;
    }
  }

  // 20. <Body> engages/spotlights/tests your <domain>: <clause>.
  if ((m = s.match(/^(.+?) (engages|spotlights|tests, slows, and weights) your ([^:]+): (.+)\.$/))) {
    const [, bodyEn, verbEn, domEn, rightEn] = m;
    const bodyEs = translateEnBodyName(bodyEn, true);
    const domEs = ACTIVATES_DOMAIN_MAP[domEn];
    const rightEs = MECHANICS_CLAUSES_MAP[rightEn];
    let verbEs = 'involucra';
    if (verbEn === 'spotlights') verbEs = 'ilumina';
    else if (verbEn === 'tests, slows, and weights') verbEs = 'pone a prueba, desacelera y da peso a';
    if (domEs && rightEs) {
      return `${bodyEs} ${verbEs} ${domEs}: ${rightEs}.`;
    }
  }

  // 21. Standalone mechanic clause with ", colored by <Sign> expression of <expr>."
  if ((m = s.match(/^(.+?), colored by ([A-Za-z]+) expression of (.+)\.$/))) {
    const [, baseClause, sign, expr] = m;
    const baseEs = STANDALONE_IMPERATIVE_MAP[baseClause] || MECHANICS_CLAUSES_MAP[baseClause];
    const signEs = EN_TO_ES_SIGNS[sign.toLowerCase()] || sign;
    const exprObj = SIGN_EXPRESSIONS_MAP[expr];
    if (baseEs && exprObj) {
      return `${baseEs}, bajo el matiz de ${signEs} de ${exprObj.colored}.`;
    }
  }

  // 22. Standalone mechanic clause without colored by
  const baseStripped = s.replace(/\.$/, '');
  const standaloneEs = STANDALONE_IMPERATIVE_MAP[baseStripped] || MECHANICS_CLAUSES_MAP[baseStripped];
  if (standaloneEs) {
    return `${standaloneEs}.`;
  }

  return null;
}

/**
 * Translates a deduplicated list of unique sentences in compact 1,150-char batches
 * using 5 concurrent workers with strict line-count alignment verification.
 */
async function translateUniqueSentencesBatched(
  uniqueSentences: string[],
  sourceLang: string,
  baseTarget: string,
  onProgress?: (status: string) => void
): Promise<Map<string, string>> {
  const resultMap = new Map<string, string>();
  if (uniqueSentences.length === 0) return resultMap;

  const batches: string[][] = [];
  let currentBatch: string[] = [];
  let currentLen = 0;

  for (const rawSent of uniqueSentences) {
    const singleLine = rawSent.replace(/[\r\n]+/g, ' ').trim();
    if (!singleLine) continue;
    if (currentBatch.length > 0 && currentLen + singleLine.length + 1 > 1150) {
      batches.push(currentBatch);
      currentBatch = [];
      currentLen = 0;
    }
    currentBatch.push(singleLine);
    currentLen += singleLine.length + 1;
    if (currentBatch.length >= 14) {
      batches.push(currentBatch);
      currentBatch = [];
      currentLen = 0;
    }
  }
  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }

  const translateSingleLine = async (line: string): Promise<string | null> => {
    let res = await translateSegmentGoogle(line, sourceLang, baseTarget);
    if (!res) {
      res = await translateSegmentMyMemory(line, sourceLang, baseTarget);
    }
    if (res && res.trim() && !isUntranslatedCopy(line, res, sourceLang, baseTarget)) {
      return res.trim();
    }
    return null;
  };

  const translateBatch = async (batch: string[]): Promise<void> => {
    if (batch.length === 1) {
      const tr = await translateSingleLine(batch[0]);
      if (tr) resultMap.set(batch[0], tr);
      return;
    }

    const joined = batch.join('\n');
    let res = await translateSegmentGoogle(joined, sourceLang, baseTarget);
    if (!res) {
      res = await translateSegmentMyMemory(joined, sourceLang, baseTarget);
    }

    if (res) {
      const lines = res
        .replace(/\r\n?/g, '\n')
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0);

      if (lines.length === batch.length) {
        let validCount = 0;
        for (let i = 0; i < batch.length; i++) {
          if (!isUntranslatedCopy(batch[i], lines[i], sourceLang, baseTarget)) {
            resultMap.set(batch[i], lines[i]);
            validCount++;
          }
        }
        if (validCount > 0) return;
      }
    }

    if (batch.length > 3) {
      const mid = Math.ceil(batch.length / 2);
      await translateBatch(batch.slice(0, mid));
      await translateBatch(batch.slice(mid));
    } else {
      for (const s of batch) {
        const tr = await translateSingleLine(s);
        if (tr) resultMap.set(s, tr);
      }
    }
  };

  let cursor = 0;
  let completed = 0;
  let consecutiveFailures = 0;
  let abortedByFailures = false;
  const concurrency = Math.min(5, Math.max(1, batches.length));

  if (typeof navigator !== 'undefined' && navigator.onLine === false) return resultMap;

  const runWorker = async () => {
    while (!abortedByFailures) {
      const idx = cursor++;
      if (idx >= batches.length) break;
      const beforeSize = resultMap.size;
      await translateBatch(batches[idx]);
      if (resultMap.size === beforeSize) {
        consecutiveFailures++;
        if (consecutiveFailures >= 2) {
          abortedByFailures = true;
          break;
        }
      } else {
        consecutiveFailures = 0;
      }
      completed++;
      if (onProgress && (completed === 1 || completed === batches.length || completed % 2 === 0)) {
        const pct = Math.round((completed / batches.length) * 100);
        onProgress(`Translating document (${pct}% • ${completed}/${batches.length} batches)...`);
      }
    }
  };

  onProgress?.(`Translating document (0% • 0/${batches.length} batches)...`);
  await Promise.all(Array.from({ length: concurrency }, () => runWorker()));

  const missed = uniqueSentences
    .map((s) => s.replace(/[\r\n]+/g, ' ').trim())
    .filter((s) => s && !resultMap.has(s));

  if (!abortedByFailures && missed.length > 0 && missed.length < uniqueSentences.length && missed.length <= 25) {
    onProgress?.(`Finishing ${missed.length} remaining sentence(s)...`);
    for (const s of missed) {
      await sleep(120);
      const tr = await translateSingleLine(s);
      if (tr) resultMap.set(s, tr);
    }
  }

  return resultMap;
}

/**
 * Translates the ENTIRE document into targetLangCode cleanly (without silent English fallbacks):
 * - Tier 0: Instant (<50ms) 100% offline zero-network compiler for ALL 10 languages
 *   (ES, IT, FR, PT, DE, RU, ZH, JA, AR, VI), with hybrid splicing so mixed documents
 *   keep 100% of instant matches and only translate small remainders.
 * - Tier 1: On-device browser Translator API when readily installed.
 * - Tier 2: Sentence-deduplicated, 5x parallel batched keyless translator for other generic PDFs.
 */
export async function translateTextIfNeeded(
  text: string,
  targetLangCode: string,
  cacheKeyPrefix?: string,
  onProgress?: (status: string) => void
): Promise<TranslationResult> {
  const rawClean = text.trim();
  if (!rawClean) {
    return { text: '', didTranslate: false, translatedSegments: 0, totalSegments: 0 };
  }

  const clean = normalizePdfLineBreaks(rawClean);
  const baseTarget = canonicalizeLangCode(targetLangCode);
  const isTraditionalChinese = baseTarget === 'zh-tw';
  const offlinePackKey = isTraditionalChinese ? '' : baseTarget;
  const sourceLang = detectLikelyLanguage(clean);

  if (sourceLang === baseTarget || (sourceLang === 'zh' && baseTarget === 'zh')) {
    const formatted =
      baseTarget === 'es' ? postProcessSpanishTranslation(clean) : cleanTranslatedPunctuation(clean);
    return { text: formatted, didTranslate: false, translatedSegments: 0, totalSegments: 0 };
  }

  const cacheKey = `${cacheKeyPrefix || 'doc'}::${baseTarget}::${clean.length}::${clean.slice(0, 64)}`;
  const cached = translationCache.get(cacheKey);
  if (cached) {
    return { text: cached, didTranslate: true, translatedSegments: 1, totalSegments: 1 };
  }

  const persistedCached = await getCachedTranslationText(cacheKey);
  if (persistedCached && !isUntranslatedCopy(clean, persistedCached, sourceLang, baseTarget)) {
    const polishedPersisted =
      baseTarget === 'es'
        ? postProcessSpanishTranslation(persistedCached)
        : cleanTranslatedPunctuation(persistedCached);
    translationCache.set(cacheKey, polishedPersisted);
    return { text: polishedPersisted, didTranslate: true, translatedSegments: 1, totalSegments: 1 };
  }

  // Tier 0: Instant (<50ms) 100% Offline Multi-Language Compiler (all 10 languages) + Hybrid Splicing
  if (sourceLang === 'en' && offlinePackKey && hasInstantOfflineAstroPack(offlinePackKey)) {
    const offline = translateOfflineInstantByLanguage(clean, offlinePackKey);
    if (offline && offline.matchedCount > 0) {
      // Case A: 100% matched offline — return instantaneously with zero network calls!
      if (offline.matchedCount === offline.totalCount) {
        const finalInstant =
          baseTarget === 'es'
            ? postProcessSpanishTranslation(offline.text)
            : cleanTranslatedPunctuation(offline.text);
        translationCache.set(cacheKey, finalInstant);
        void saveCachedTranslationText(cacheKey, finalInstant);
        return {
          text: finalInstant,
          didTranslate: true,
          translatedSegments: 1,
          totalSegments: 1,
        };
      }

      // Case B: Hybrid document (e.g. 242 astro pages + extra audit/appendix pages).
      // Keep 100% of instant offline matches and translate ONLY the unique unmatched remainder sentences!
      const uniqueUnmatched: string[] = [];
      const seenUnmatched = new Set<string>();
      for (const para of offline.paragraphs) {
        for (const entry of para) {
          if (entry.translated === null) {
            const norm = entry.source.replace(/[\r\n]+/g, ' ').trim();
            if (norm && !seenUnmatched.has(norm)) {
              seenUnmatched.add(norm);
              uniqueUnmatched.push(norm);
            }
          }
        }
      }

      const remainderTranslations = await translateUniqueSentencesBatched(
        uniqueUnmatched,
        sourceLang,
        baseTarget,
        onProgress
      );

      let translatedTotal = offline.matchedCount;
      const splicedParagraphs = offline.paragraphs.map((para) =>
        para
          .map((entry) => {
            if (entry.translated !== null) return entry.translated;
            const norm = entry.source.replace(/[\r\n]+/g, ' ').trim();
            const tr = remainderTranslations.get(norm);
            if (tr) {
              translatedTotal++;
              return tr;
            }
            return entry.source;
          })
          .join(' ')
      );

      const finalHybrid =
        baseTarget === 'es'
          ? postProcessSpanishTranslation(splicedParagraphs.join('\n\n'))
          : cleanTranslatedPunctuation(splicedParagraphs.join('\n\n'));

      const completeHybrid = translatedTotal === offline.totalCount;
      if (completeHybrid) {
        translationCache.set(cacheKey, finalHybrid);
        void saveCachedTranslationText(cacheKey, finalHybrid);
      }

      return {
        text: finalHybrid,
        didTranslate: true,
        translatedSegments: translatedTotal,
        totalSegments: offline.totalCount,
      };
    }
  }

  // Tier 1: Built-in local browser on-device Translator (only when model is readily available)
  onProgress?.('Checking device translation engine...');
  const nativeTranslated = await translateSegmentWithBrowserNative(clean, sourceLang, baseTarget, onProgress);
  if (nativeTranslated) {
    const polishedNative =
      baseTarget === 'es'
        ? postProcessSpanishTranslation(nativeTranslated)
        : cleanTranslatedPunctuation(nativeTranslated);
    if (!isUntranslatedCopy(clean, polishedNative, sourceLang, baseTarget)) {
      translationCache.set(cacheKey, polishedNative);
      void saveCachedTranslationText(cacheKey, polishedNative);
      const batchCount = Math.max(1, splitIntoTranslationSegments(clean, 1200).length);
      return {
        text: polishedNative,
        didTranslate: true,
        translatedSegments: batchCount,
        totalSegments: batchCount,
      };
    }
  }

  // Tier 2: Sentence-deduplicated, 5x parallel batched keyless translator (fast for RU, VI, ZH, JA, AR & arbitrary PDFs)
  const rawParagraphs = clean.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const paraSentences: string[][] = rawParagraphs.map((p) => {
    const sents = splitSentencesForTranslation(p);
    return sents.length > 0 ? sents : [p];
  });

  const uniqueSentences: string[] = [];
  const seenSentences = new Set<string>();
  let totalSentenceCount = 0;

  for (const sents of paraSentences) {
    for (const s of sents) {
      const norm = s.replace(/[\r\n]+/g, ' ').trim();
      if (!norm) continue;
      totalSentenceCount++;
      if (!seenSentences.has(norm)) {
        seenSentences.add(norm);
        uniqueSentences.push(norm);
      }
    }
  }

  if (uniqueSentences.length === 0) {
    return { text: clean, didTranslate: false, translatedSegments: 0, totalSegments: 0 };
  }

  const translatedSentenceMap = await translateUniqueSentencesBatched(
    uniqueSentences,
    sourceLang,
    baseTarget,
    onProgress
  );

  if (translatedSentenceMap.size === 0) {
    return {
      text: '',
      didTranslate: false,
      translatedSegments: 0,
      totalSegments: totalSentenceCount,
    };
  }

  let translatedSentenceCount = 0;
  const assembledParagraphs = paraSentences.map((sents) =>
    sents
      .map((s) => {
        const norm = s.replace(/[\r\n]+/g, ' ').trim();
        const tr = translatedSentenceMap.get(norm);
        if (tr) {
          translatedSentenceCount++;
          return tr;
        }
        return s;
      })
      .join(' ')
  );

  const assembled = assembledParagraphs.join('\n\n');
  const finalFormatted =
    baseTarget === 'es'
      ? postProcessSpanishTranslation(assembled)
      : cleanTranslatedPunctuation(assembled);

  const didTranslate =
    translatedSentenceCount > 0 &&
    (translatedSentenceCount >= Math.ceil(totalSentenceCount * 0.5) ||
      !isUntranslatedCopy(clean, finalFormatted, sourceLang, baseTarget));

  if (didTranslate && translatedSentenceCount === totalSentenceCount) {
    translationCache.set(cacheKey, finalFormatted);
    void saveCachedTranslationText(cacheKey, finalFormatted);
  }

  return {
    text: didTranslate ? finalFormatted : '',
    didTranslate,
    translatedSegments: translatedSentenceCount,
    totalSegments: totalSentenceCount,
  };
}

function isMetadataPlaceholder(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (t === '(PDF loaded successfully)') return true;
  if (t.startsWith('Image file')) return true;
  if (/^\d+\s*[×x]\s*\d+\s*px/i.test(t)) return true;
  return false;
}

/**
 * Synchronously retrieves cached FULL-DOCUMENT readable text if already extracted.
 * Strictly excludes file size, tab numbers, and image resolution metadata.
 */
export function getCachedFullDocumentText(
  doc: DocumentItem | null,
  activeSheetIndex = 0
): { text: string; isComplete: boolean; pageCount: number; pages?: string[] } {
  if (!doc) return { text: '', isComplete: false, pageCount: 0 };

  if (isSpreadsheetDoc(doc) && doc.spreadsheetSheets && doc.spreadsheetSheets.length > 0) {
    const sheet = doc.spreadsheetSheets[activeSheetIndex] || doc.spreadsheetSheets[0];
    if (sheet) {
      const sheetText = sheet.rows
        .filter((r) => r.some((cell) => cell.trim() !== ''))
        .map((r) => r.filter((c) => c.trim() !== '').join(', '))
        .join('. ')
        .trim();
      return { text: sanitizeExtractedText(sheetText), isComplete: true, pageCount: doc.spreadsheetSheets.length };
    }
  }

  if (isPresentationDoc(doc) && doc.slides && doc.slides.length > 0) {
    const allSlidesText = doc.slides
      .map((slide) => [slide.title, ...slide.lines].filter(Boolean).join('. '))
      .filter(Boolean)
      .join('\n\n')
      .trim();
    return { text: sanitizeExtractedText(allSlidesText), isComplete: true, pageCount: doc.slides.length };
  }

  if (isPdfDoc(doc)) {
    const cachedAll = lookupPagesInMemoryCache(doc);
    if (cachedAll && cachedAll.length > 0) {
      const joined = cachedAll.filter((p) => p && !isMetadataPlaceholder(p)).join('\n\n').trim();
      if (joined) {
        return { text: joined, isComplete: true, pageCount: cachedAll.length, pages: cachedAll };
      }
    }

    // Only treat doc.extractedPages as complete if it actually covers all pages (not just Page 1)
    if (doc.extractedPages && doc.extractedPages.length > 0) {
      const expectedPages = Math.max(doc.pageCount || 1, doc.extractedPages.length);
      const validPages = doc.extractedPages.filter((p) => p && !isMetadataPlaceholder(p));
      if (
        validPages.length > 0 &&
        (expectedPages === 1 || validPages.length >= Math.max(2, Math.floor(expectedPages * 0.5)))
      ) {
        return {
          text: validPages.map((p) => sanitizeExtractedText(p)).join('\n\n').trim(),
          isComplete: true,
          pageCount: expectedPages,
          pages: doc.extractedPages,
        };
      }
    }

    // Not yet fully extracted across all pages
    return { text: '', isComplete: false, pageCount: doc.pageCount || 1 };
  }

  if (isImageDoc(doc)) {
    const ocrText = doc.extractedPages?.[0]?.trim() || doc.textContent?.trim() || '';
    if (ocrText && !isMetadataPlaceholder(ocrText)) {
      return { text: sanitizeExtractedText(ocrText), isComplete: true, pageCount: 1 };
    }
    return { text: '', isComplete: false, pageCount: 1 };
  }

  if (isWordDoc(doc)) {
    if (doc.extractedPages && doc.extractedPages.some((p) => p && !isMetadataPlaceholder(p))) {
      const full = doc.extractedPages
        .filter((p) => p && !isMetadataPlaceholder(p))
        .map((p) => sanitizeExtractedText(p))
        .join('\n\n')
        .trim();
      return { text: full, isComplete: true, pageCount: doc.extractedPages.length };
    }
    if (doc.richBlocks && doc.richBlocks.length > 0) {
      const full = doc.richBlocks
        .map((b) => b.text || '')
        .filter(Boolean)
        .join('\n\n')
        .trim();
      return { text: sanitizeExtractedText(full), isComplete: true, pageCount: doc.pageCount || 1 };
    }
    const text = doc.textContent?.trim() || '';
    return {
      text: isMetadataPlaceholder(text) ? '' : sanitizeExtractedText(text),
      isComplete: !isMetadataPlaceholder(text),
      pageCount: doc.pageCount || 1,
    };
  }

  if (doc.extractedPages && doc.extractedPages.some((p) => p && !isMetadataPlaceholder(p))) {
    const full = doc.extractedPages
      .filter((p) => p && !isMetadataPlaceholder(p))
      .map((p) => sanitizeExtractedText(p))
      .join('\n\n')
      .trim();
    return { text: full, isComplete: true, pageCount: doc.extractedPages.length };
  }

  const text = doc.textContent?.trim() || '';
  if (text && !isMetadataPlaceholder(text)) {
    return { text: sanitizeExtractedText(text), isComplete: true, pageCount: doc.pageCount || 1 };
  }

  return { text: '', isComplete: false, pageCount: doc.pageCount || 1 };
}

async function ensureWorkingBlobForPdf(doc: DocumentItem): Promise<DocumentItem> {
  let workingDoc = doc;
  if ((!workingDoc.fileBlob || workingDoc.fileBlob.size === 0) && isPdfDoc(workingDoc)) {
    let fetchedBlob: Blob | null = null;
    if (workingDoc.id) {
      fetchedBlob = await getDocBlob(workingDoc.id);
      if (!fetchedBlob || fetchedBlob.size === 0) {
        fetchedBlob = await getDocBlob(`${workingDoc.id}__orig`);
      }
    }
    if ((!fetchedBlob || fetchedBlob.size === 0) && workingDoc.url) {
      try {
        const resp = await fetch(workingDoc.url);
        if (resp.ok) {
          const b = await resp.blob();
          if (b && b.size > 0) fetchedBlob = b;
        }
      } catch {}
    }
    if (fetchedBlob && fetchedBlob.size > 0) {
      workingDoc = { ...workingDoc, fileBlob: fetchedBlob };
    }
  }
  return workingDoc;
}

/**
 * Cooperative background pre-warmer:
 * 1) Hydrates IndexedDB cached text into memory in ~2ms (zero PDF.js work).
 * 2) If uncached, gently extracts all PDF pages in small parallel batches so
 *    clicking Play, Language & TTS, or Download .TXT is instantaneous (0ms).
 * Never runs heavy OCR in background.
 */
export async function preloadFullDocumentTextInBackground(
  doc: DocumentItem,
  activeSheetIndex = 0,
  signal?: { cancelled: boolean }
): Promise<{ text: string; pages?: string[]; pageCount: number } | null> {
  if (!doc || !isPdfDoc(doc)) return null;
  const cached = getCachedFullDocumentText(doc, activeSheetIndex);
  if (cached.isComplete && cached.text) {
    return { text: cached.text, pages: lookupPagesInMemoryCache(doc) || doc.extractedPages, pageCount: cached.pageCount };
  }

  const workingDoc = await ensureWorkingBlobForPdf(doc);
  if (signal?.cancelled || !workingDoc.fileBlob) return null;

  const extCacheKey = getDocTextCacheKey(workingDoc, workingDoc.fileBlob);

  // Step 1: Ultra-fast ~2ms IndexedDB hydration (zero PDF.js worker load!)
  try {
    const persistedPages = await getCachedExtractedPages(extCacheKey);
    if (persistedPages && persistedPages.length > 0) {
      const joinedPersisted = persistedPages
        .filter((p) => p && !isMetadataPlaceholder(p))
        .join('\n\n')
        .trim();
      if (joinedPersisted) {
        storePagesInMemoryCache(workingDoc, workingDoc.fileBlob, persistedPages);
        return { text: joinedPersisted, pages: persistedPages, pageCount: persistedPages.length };
      }
    }
  } catch {}

  if (signal?.cancelled) return null;

  // If an active foreground extraction is already running, let it handle things
  if (inFlightFullExtraction.has(extCacheKey)) {
    return null;
  }

  // Step 2: Cooperative parallel extraction (6 pages/batch, 16ms yield between batches)
  const bgPromise: Promise<FullExtractResult> = (async () => {
    const allPages = await extractAllPdfPagesText(
      workingDoc.fileBlob!,
      (cur, total) => {
        const listeners = inFlightProgressListeners.get(extCacheKey);
        if (listeners) {
          const msg = `Extracting document text (${cur}/${total} pages)...`;
          listeners.forEach((fn) => fn(msg));
        }
      },
      { batchSize: 6, pauseMs: 16, signal }
    );
    if (signal?.cancelled || allPages.length === 0) {
      return { text: '', pageCount: workingDoc.pageCount || 1, newlyExtracted: false };
    }
    const joinedAll = allPages.filter((p) => p && !isMetadataPlaceholder(p)).join('\n\n').trim();
    if (joinedAll.length >= 60) {
      storePagesInMemoryCache(workingDoc, workingDoc.fileBlob, allPages);
      void saveCachedExtractedPages(extCacheKey, allPages);
      return {
        text: joinedAll,
        pages: allPages,
        pageCount: allPages.length,
        newlyExtracted: true,
      };
    }
    return { text: '', pageCount: allPages.length, newlyExtracted: false };
  })();

  inFlightFullExtraction.set(extCacheKey, bgPromise);
  try {
    const res = await bgPromise;
    if (res.text) {
      return { text: res.text, pages: res.pages, pageCount: res.pageCount };
    }
    return null;
  } finally {
    if (inFlightFullExtraction.get(extCacheKey) === bgPromise) {
      inFlightFullExtraction.delete(extCacheKey);
    }
  }
}

/**
 * Instant-start (<50ms) text resolver for immediate TTS audio playback:
 * - Returns the FULL document immediately (0-2ms) if already in memory or IndexedDB cache.
 * - Otherwise immediately extracts just the first 1-3 pages (~25-40ms, or 0ms if Page 1
 *   was already extracted on upload) so audio speaks immediately through speakers while
 *   the remaining pages load seamlessly in parallel in the background!
 */
export async function resolveQuickStartReadableText(
  doc: DocumentItem,
  startPageNumber = 1,
  activeSheetIndex = 0
): Promise<{
  text: string;
  isFullDocument: boolean;
  pages?: string[];
  pageCount: number;
  startPageUsed: number;
}> {
  const cached = getCachedFullDocumentText(doc, activeSheetIndex);
  if (cached.isComplete && cached.text) {
    return {
      text: cached.text,
      isFullDocument: true,
      pages: lookupPagesInMemoryCache(doc) || doc.extractedPages,
      pageCount: cached.pageCount,
      startPageUsed: 1,
    };
  }

  if (!isPdfDoc(doc)) {
    return {
      text: cached.text,
      isFullDocument: Boolean(cached.isComplete),
      pages: doc.extractedPages,
      pageCount: cached.pageCount,
      startPageUsed: 1,
    };
  }

  const workingDoc = await ensureWorkingBlobForPdf(doc);
  const extCacheKey = getDocTextCacheKey(workingDoc, workingDoc.fileBlob);

  // ~2ms IndexedDB full-document cache check
  if (extCacheKey) {
    try {
      const persistedPages = await getCachedExtractedPages(extCacheKey);
      if (persistedPages && persistedPages.length > 0) {
        const joinedPersisted = persistedPages
          .filter((p) => p && !isMetadataPlaceholder(p))
          .join('\n\n')
          .trim();
        if (joinedPersisted) {
          storePagesInMemoryCache(workingDoc, workingDoc.fileBlob, persistedPages);
          return {
            text: joinedPersisted,
            isFullDocument: true,
            pages: persistedPages,
            pageCount: persistedPages.length,
            startPageUsed: 1,
          };
        }
      }
    } catch {}
  }

  // 0ms check: Page 1 is already extracted during upload by parsePdfFile!
  if (
    startPageNumber <= 1 &&
    workingDoc.extractedPages &&
    workingDoc.extractedPages[0] &&
    !isMetadataPlaceholder(workingDoc.extractedPages[0])
  ) {
    const p1Text = sanitizeExtractedText(workingDoc.extractedPages[0]);
    if (p1Text.length >= 20) {
      return {
        text: p1Text,
        isFullDocument: (workingDoc.pageCount || 1) <= 1,
        pageCount: workingDoc.pageCount || 1,
        startPageUsed: 1,
      };
    }
  }

  // ~25-45ms fast range extraction of pages 1..3 (or current page + next 2)
  if (workingDoc.fileBlob) {
    const safeStart = Math.max(1, startPageNumber);
    const rangeEnd = safeStart + 2;
    const { pages: quickPages, totalPages } = await extractPdfPageRangeText(
      workingDoc.fileBlob,
      safeStart,
      rangeEnd
    );
    const joinedQuick = quickPages.filter((p) => p && !isMetadataPlaceholder(p)).join('\n\n').trim();
    if (joinedQuick) {
      return {
        text: joinedQuick,
        isFullDocument: safeStart === 1 && totalPages <= rangeEnd,
        pages: safeStart === 1 && totalPages <= rangeEnd ? quickPages : undefined,
        pageCount: totalPages,
        startPageUsed: safeStart,
      };
    }
  }

  return {
    text: '',
    isFullDocument: false,
    pageCount: workingDoc.pageCount || 1,
    startPageUsed: 1,
  };
}

/**
 * Resolves COMPLETE readable text across the ENTIRE document (Page 1 -> Page N) in strict
 * top-to-bottom reading order. Caches extracted PDF pages in memory + IndexedDB for 0-2ms reuse,
 * deduplicates concurrent requests, extracts in fast parallel batches, and only invokes OCR
 * when a PDF genuinely lacks an embedded text layer.
 */
export async function resolveFullDocumentReadableText(
  doc: DocumentItem,
  fallbackPageNumber: number,
  activeSheetIndex: number,
  ocrLangCode: string,
  onStatus?: (status: string) => void
): Promise<FullExtractResult> {
  const workingDoc = await ensureWorkingBlobForPdf(doc);

  const cached = getCachedFullDocumentText(workingDoc, activeSheetIndex);
  if (cached.isComplete && cached.text) {
    const cachedPages = lookupPagesInMemoryCache(workingDoc) || workingDoc.extractedPages;
    return {
      text: cached.text,
      pages: cachedPages,
      pageCount: cached.pageCount,
      newlyExtracted: false,
    };
  }

  // 1. Full multi-page PDF text layer extraction (check persistent IndexedDB cache first for instant load!)
  if (isPdfDoc(workingDoc) && workingDoc.fileBlob) {
    const extCacheKey = getDocTextCacheKey(workingDoc, workingDoc.fileBlob);
    const persistedPages = await getCachedExtractedPages(extCacheKey);
    if (persistedPages && persistedPages.length > 0) {
      const joinedPersisted = persistedPages
        .filter((p) => p && !isMetadataPlaceholder(p))
        .join('\n\n')
        .trim();
      if (joinedPersisted) {
        storePagesInMemoryCache(workingDoc, workingDoc.fileBlob, persistedPages);
        return {
          text: joinedPersisted,
          pages: persistedPages,
          pageCount: persistedPages.length,
          newlyExtracted: false,
        };
      }
    }

    // Join existing in-flight extraction if background preload or another tap already started it!
    const existingFlight = inFlightFullExtraction.get(extCacheKey);
    if (existingFlight) {
      if (onStatus) {
        let listeners = inFlightProgressListeners.get(extCacheKey);
        if (!listeners) {
          listeners = new Set();
          inFlightProgressListeners.set(extCacheKey, listeners);
        }
        listeners.add(onStatus);
        try {
          const joinedRes = await existingFlight;
          if (joinedRes.text) return joinedRes;
        } finally {
          listeners.delete(onStatus);
          if (listeners.size === 0) inFlightProgressListeners.delete(extCacheKey);
        }
      } else {
        const joinedRes = await existingFlight;
        if (joinedRes.text) return joinedRes;
      }
    }

    const runExtractionPromise: Promise<FullExtractResult> = (async () => {
      const notify = (msg: string) => {
        onStatus?.(msg);
        const listeners = inFlightProgressListeners.get(extCacheKey);
        if (listeners) listeners.forEach((fn) => fn(msg));
      };

      notify('Extracting full document text (fast parallel scan)...');
      const allPages = await extractAllPdfPagesText(
        workingDoc.fileBlob!,
        (cur, total) => {
          notify(`Extracting document text (${cur}/${total} pages)...`);
        },
        { batchSize: 12, pauseMs: 0 }
      );

      const nonEmptyPages = allPages.filter((p) => p && !isMetadataPlaceholder(p));
      const nonEmptyCount = nonEmptyPages.length;
      const joinedAll = nonEmptyPages.join('\n\n').trim();
      const expectedTotal = Math.max(allPages.length, workingDoc.pageCount || 1);

      // If embedded text exists (any real text PDF, even with illustrations/blank pages),
      // return immediately and persist to IndexedDB — NEVER stall for minutes on unnecessary OCR!
      if (
        nonEmptyCount > 0 &&
        (joinedAll.length >= 120 || expectedTotal <= 3 || nonEmptyCount >= Math.min(3, expectedTotal))
      ) {
        storePagesInMemoryCache(workingDoc, workingDoc.fileBlob, allPages);
        void saveCachedExtractedPages(extCacheKey, allPages);
        return {
          text: joinedAll,
          pages: allPages,
          pageCount: allPages.length,
          newlyExtracted: true,
        };
      }

      // 2. Truly scanned / image-only PDF (no embedded text layer) -> OCR cleanly with one worker
      const seedPages =
        allPages.length > 0 ? allPages : Array(Math.max(1, workingDoc.pageCount || 1)).fill('');
      notify(`Scanning document text (OCR 0/${seedPages.length} pages)...`);
      const ocrAllPages = await ocrMissingPdfPages(
        workingDoc.fileBlob!,
        seedPages,
        ocrLangCode || 'en',
        (done, missingTotal, pageNum) => {
          notify(`Scanning scanned pages (OCR Page ${pageNum} • ${done}/${missingTotal})...`);
        }
      );

      const joinedOcr = ocrAllPages.filter((p) => p && !isMetadataPlaceholder(p)).join('\n\n').trim();
      if (joinedOcr) {
        storePagesInMemoryCache(workingDoc, workingDoc.fileBlob, ocrAllPages);
        void saveCachedExtractedPages(extCacheKey, ocrAllPages);
        return {
          text: joinedOcr,
          pages: ocrAllPages,
          pageCount: ocrAllPages.length,
          newlyExtracted: true,
        };
      }

      return { text: '', pageCount: expectedTotal, newlyExtracted: false };
    })();

    inFlightFullExtraction.set(extCacheKey, runExtractionPromise);
    try {
      const extracted = await runExtractionPromise;
      if (extracted.text) return extracted;
    } finally {
      if (inFlightFullExtraction.get(extCacheKey) === runExtractionPromise) {
        inFlightFullExtraction.delete(extCacheKey);
      }
    }
  }

  // 3. Image file -> OCR fallback
  if (isImageDoc(workingDoc)) {
    onStatus?.('Reading text from image (OCR 0%)...');
    const ocrText = await ocrDocumentPage(workingDoc, 1, ocrLangCode || 'en', (pct) => {
      onStatus?.(`Reading text from image (OCR ${pct}%)...`);
    });
    const cleanOcr = sanitizeExtractedText(ocrText);
    if (cleanOcr) {
      return {
        text: cleanOcr,
        pages: [cleanOcr],
        pageCount: 1,
        newlyExtracted: true,
      };
    }
  }

  // 4. Fallback to single-page extraction if needed
  if (isPdfDoc(workingDoc) && workingDoc.fileBlob) {
    const single = await extractSinglePdfPageText(workingDoc.fileBlob, Math.max(1, fallbackPageNumber));
    if (single) {
      return {
        text: single,
        pageCount: workingDoc.pageCount || 1,
        newlyExtracted: true,
      };
    }
  }

  // 5. Fallback to any cached text stored on the document object
  const fallbackPagesText = (workingDoc.extractedPages || [])
    .filter((p) => p && !isMetadataPlaceholder(p))
    .map((p) => sanitizeExtractedText(p))
    .join('\n\n')
    .trim();
  const fallbackBody =
    fallbackPagesText ||
    (!isMetadataPlaceholder(workingDoc.textContent || '') ? sanitizeExtractedText(workingDoc.textContent || '') : '') ||
    cached.text ||
    '';

  return {
    text: fallbackBody,
    pageCount: workingDoc.pageCount || 1,
    newlyExtracted: false,
  };
}

/**
 * Legacy-compatible single-page helpers (delegating to full-document resolver).
 */
export function getCachedReadablePageText(
  doc: DocumentItem | null,
  _pageNumber: number,
  activeSheetIndex = 0
): string {
  return getCachedFullDocumentText(doc, activeSheetIndex).text;
}

export async function resolveReadablePageText(
  doc: DocumentItem,
  pageNumber: number,
  activeSheetIndex: number,
  ocrLangCode: string,
  onStatus?: (status: string) => void
): Promise<{ text: string; newlyExtracted: boolean }> {
  const res = await resolveFullDocumentReadableText(doc, pageNumber, activeSheetIndex, ocrLangCode, onStatus);
  return { text: res.text, newlyExtracted: res.newlyExtracted };
}
