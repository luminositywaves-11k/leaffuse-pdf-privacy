import React, { useMemo } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  Square,
  Globe,
  RefreshCw,
  Download,
  Highlighter,
  ArrowDownCircle,
  BookOpen,
} from 'lucide-react';
import {
  TTS_SPEED_OPTIONS,
  TtsFollowAlongMode,
  TtsLanguageOption,
  TtsSpeed,
  findBestVoiceForLanguage,
  getFollowAlongState,
  getVoicesForLanguage,
} from '../utils/ttsEngine';

interface TtsActivityBarProps {
  pageNumber: number;
  totalPages: number;
  isSpeaking: boolean;
  isPaused: boolean;
  isLoadingText: boolean;
  statusMessage: string;
  currentWordIndex: number;
  totalWords: number;
  progressPercent: number;
  currentSnippet: string;
  speechRate: TtsSpeed;
  ttsLangCode: string;
  supportedLanguages: TtsLanguageOption[];
  availableVoices?: SpeechSynthesisVoice[];
  selectedVoiceURI?: string;
  isFinished: boolean;
  followAlongMode?: TtsFollowAlongMode;
  onFollowAlongModeChange?: (mode: TtsFollowAlongMode) => void;
  autoScrollEnabled?: boolean;
  onAutoScrollChange?: (enabled: boolean) => void;
  autoPageTurnEnabled?: boolean;
  onAutoPageTurnChange?: (enabled: boolean) => void;
  ttsWords?: string[];
  onPlayPause: () => void;
  onStop: () => void;
  onRewind: () => void;
  onFastForward: () => void;
  onSeekWord: (wordIndex: number) => void;
  onSpeedChange: (speed: TtsSpeed) => void;
  onLanguageChange: (langCode: string) => void;
  onVoiceChange?: (voiceURI: string) => void;
  onRefreshVoices?: () => void;
  onDownloadText?: () => void;
}

const FOLLOW_ALONG_OPTIONS: Array<{ id: TtsFollowAlongMode; label: string; title: string }> = [
  { id: 'off', label: 'Off', title: 'Turn Follow Along highlighting and auto-scroll off' },
  { id: 'word', label: 'Word', title: 'Highlight each word live as it is spoken (tap again to turn Off)' },
  { id: 'sentence', label: 'Sentence', title: 'Highlight the current sentence as it is spoken (tap again to turn Off)' },
];

export const TtsActivityBar: React.FC<TtsActivityBarProps> = ({
  pageNumber,
  totalPages,
  isSpeaking,
  isPaused,
  isLoadingText,
  statusMessage,
  currentWordIndex,
  totalWords,
  progressPercent,
  currentSnippet,
  speechRate,
  ttsLangCode,
  supportedLanguages,
  availableVoices = [],
  selectedVoiceURI = '',
  isFinished,
  followAlongMode = 'word',
  onFollowAlongModeChange,
  autoScrollEnabled = true,
  onAutoScrollChange,
  autoPageTurnEnabled = true,
  onAutoPageTurnChange,
  ttsWords = [],
  onPlayPause,
  onStop,
  onRewind,
  onFastForward,
  onSeekWord,
  onSpeedChange,
  onLanguageChange,
  onVoiceChange,
  onRefreshVoices,
  onDownloadText,
}) => {
  const clampedPercent = Math.max(0, Math.min(100, progressPercent));
  const maxWordIdx = Math.max(0, totalWords - 1);
  const displayWord = totalWords > 0 ? Math.min(totalWords, currentWordIndex + 1) : 0;

  const langObj = supportedLanguages.find((l) => l.code === ttsLangCode) || supportedLanguages[0];
  const matchingVoices = getVoicesForLanguage(availableVoices, ttsLangCode);
  const activeVoice = findBestVoiceForLanguage(
    availableVoices,
    ttsLangCode,
    langObj?.ttsLang || ttsLangCode,
    selectedVoiceURI || undefined
  );

  const followAlongState = useMemo(() => {
    if (followAlongMode === 'off' || (!isSpeaking && !isPaused) || ttsWords.length === 0) {
      return null;
    }
    return getFollowAlongState(ttsWords, currentWordIndex, followAlongMode);
  }, [followAlongMode, isSpeaking, isPaused, ttsWords, currentWordIndex]);

  return (
    <div
      className="w-full max-w-5xl min-w-0 mx-auto bg-white border border-slate-200 rounded-2xl shadow-sm px-3 sm:px-5 py-2.5 sm:py-3 space-y-2.5 overflow-hidden"
      role="region"
      aria-label="Text-to-Speech Audio Reader"
    >
      {/* Top Row: Play/Pause, Rewind, Fast Forward, Follow Along, Language Picker & Speed Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onPlayPause}
            disabled={isLoadingText}
            className={`flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-60 ${
              isSpeaking
                ? 'bg-blue-600 hover:bg-blue-700 text-white'
                : 'bg-slate-900 hover:bg-slate-800 text-white'
            }`}
            title={isSpeaking ? 'Pause Reading' : 'Play Full Document Aloud'}
          >
            {isLoadingText ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : isSpeaking ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span>
              {isLoadingText
                ? 'Preparing...'
                : isSpeaking
                ? 'Pause'
                : isPaused && currentWordIndex > 0 && !isFinished
                ? 'Resume'
                : 'Play'}
            </span>
          </button>

          <button
            type="button"
            onClick={onRewind}
            disabled={isLoadingText || totalWords === 0}
            className="flex items-center space-x-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-semibold disabled:opacity-40 transition-all cursor-pointer"
            title="Rewind 15 words"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">Rewind</span>
          </button>

          <button
            type="button"
            onClick={onFastForward}
            disabled={isLoadingText || totalWords === 0}
            className="flex items-center space-x-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-semibold disabled:opacity-40 transition-all cursor-pointer"
            title="Fast Forward 15 words"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">Forward</span>
          </button>

          {(isSpeaking || isPaused || currentWordIndex > 0) && (
            <button
              type="button"
              onClick={onStop}
              className="p-1.5 rounded-xl bg-slate-100 hover:bg-red-50 text-slate-600 hover:text-red-600 border border-slate-200 transition-all cursor-pointer"
              title="Stop and reset to start of document"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          )}
        </div>

        {/* Follow Along Highlight (Off / Word / Sentence), Auto-Sync Scroll (On / Off), Speed Selector, Language Picker & Installed Phone Voice */}
        <div className="flex flex-wrap items-center gap-2">
          {onFollowAlongModeChange && (
            <div
              className="flex items-center bg-amber-50 border border-amber-200 rounded-xl p-0.5 pl-2 gap-1"
              role="group"
              aria-label="Follow Along Highlighting"
            >
              <Highlighter className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="text-[11px] font-bold text-amber-900 pr-0.5 whitespace-nowrap">
                Highlight
              </span>
              {FOLLOW_ALONG_OPTIONS.map((opt) => {
                const active = followAlongMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onFollowAlongModeChange(
                        active && opt.id !== 'off' ? 'off' : opt.id
                      )
                    }
                    title={opt.title}
                    aria-pressed={active}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                      active
                        ? opt.id === 'off'
                          ? 'bg-slate-700 text-white shadow-xs'
                          : 'bg-amber-500 text-slate-950 shadow-xs'
                        : 'text-amber-900/75 hover:text-amber-950 hover:bg-amber-100/70'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          {onAutoScrollChange && (
            <div
              className="flex items-center bg-sky-50 border border-sky-200 rounded-xl p-0.5 pl-2 gap-1"
              role="group"
              aria-label="Auto-Synchronisation Scrolling"
            >
              <ArrowDownCircle className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span className="text-[11px] font-bold text-sky-900 pr-0.5 whitespace-nowrap">
                Auto-Scroll
              </span>
              <button
                type="button"
                onClick={() => onAutoScrollChange(true)}
                aria-pressed={autoScrollEnabled}
                title="Automatically scroll page downwards in sync as TTS reads aloud"
                className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                  autoScrollEnabled
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-sky-900/75 hover:text-sky-950 hover:bg-sky-100/70'
                }`}
              >
                On
              </button>
              <button
                type="button"
                onClick={() => onAutoScrollChange(false)}
                aria-pressed={!autoScrollEnabled}
                title="Turn off automatic page scrolling so you can scroll freely anywhere"
                className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                  !autoScrollEnabled
                    ? 'bg-slate-700 text-white shadow-xs'
                    : 'text-sky-900/75 hover:text-sky-950 hover:bg-sky-100/70'
                }`}
              >
                Off
              </button>
            </div>
          )}

          {onAutoPageTurnChange && (
            <div
              className="flex items-center bg-indigo-50 border border-indigo-200 rounded-xl p-0.5 pl-2 gap-1"
              role="group"
              aria-label="Automatic Page Turn"
            >
              <BookOpen className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span className="text-[11px] font-bold text-indigo-950 pr-0.5 whitespace-nowrap">
                Auto Page Turn
              </span>
              <button
                type="button"
                onClick={() => onAutoPageTurnChange(true)}
                aria-pressed={autoPageTurnEnabled}
                title="Automatically turn to the next page when Follow Along finishes speaking the current page"
                className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                  autoPageTurnEnabled
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-indigo-900/75 hover:text-indigo-950 hover:bg-indigo-100/70'
                }`}
              >
                On
              </button>
              <button
                type="button"
                onClick={() => onAutoPageTurnChange(false)}
                aria-pressed={!autoPageTurnEnabled}
                title="Turn automatic page turning off so you stay on the current page"
                className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                  !autoPageTurnEnabled
                    ? 'bg-slate-700 text-white shadow-xs'
                    : 'text-indigo-900/75 hover:text-indigo-950 hover:bg-indigo-100/70'
                }`}
              >
                Off
              </button>
            </div>
          )}

          <div
            className="flex items-center bg-slate-100 border border-slate-200 rounded-xl p-0.5"
            role="group"
            aria-label="Reading Speed"
          >
            {TTS_SPEED_OPTIONS.map((rate) => {
              const active = speechRate === rate;
              const label = rate === 1 ? '1x' : `${rate}x`;
              const pct = Math.round(rate * 100);
              return (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onSpeedChange(rate)}
                  title={`Read at ${label} (${pct}% speed)`}
                  className={`px-2 sm:px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center bg-slate-100 border border-slate-200 rounded-xl px-2 py-1 space-x-1">
            <Globe className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <select
              value={ttsLangCode}
              onChange={(e) => onLanguageChange(e.target.value)}
              aria-label="Text-to-Speech Language"
              className="bg-transparent text-[11px] font-bold text-slate-800 focus:outline-none cursor-pointer max-w-[130px]"
            >
              {supportedLanguages.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.flag} {lang.name}
                </option>
              ))}
            </select>
          </div>

          {onVoiceChange && (
            <div className="flex items-center bg-emerald-50 border border-emerald-200 rounded-xl px-2 py-1 space-x-1">
              <Volume2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <select
                value={selectedVoiceURI || activeVoice?.voiceURI || ''}
                onChange={(e) => onVoiceChange(e.target.value)}
                aria-label="Phone Voice"
                title={
                  activeVoice
                    ? `Active Voice: ${activeVoice.name} (${activeVoice.lang})`
                    : `Using OS ${langObj?.name || ttsLangCode} Voice`
                }
                className="bg-transparent text-[11px] font-semibold text-emerald-900 focus:outline-none cursor-pointer max-w-[145px]"
              >
                {matchingVoices.length === 0 ? (
                  <option value="">
                    Phone Voice ({langObj?.code === 'es' ? 'es-US / es-ES' : langObj?.ttsLang || ttsLangCode})
                  </option>
                ) : (
                  matchingVoices.map((v) => (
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
                  title="Reload installed voices from your phone"
                  className="text-emerald-700 hover:text-emerald-950 p-0.5 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
          {onDownloadText && (
            <button
              type="button"
              onClick={onDownloadText}
              disabled={isLoadingText}
              className="flex items-center space-x-1 px-2.5 py-1 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-[11px] font-bold transition-all cursor-pointer disabled:opacity-50"
              title="Download full document text (.TXT) in the selected language"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .TXT</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Follow Along Reading Strip (Word or Sentence mode — hidden when Off) */}
      {followAlongState && (
        <div
          className="rounded-xl bg-gradient-to-r from-amber-50/90 via-white to-sky-50/80 border border-amber-200/80 px-3 py-2"
          aria-live="polite"
          aria-label="Follow Along Live Highlight"
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-800">
              <span
                className={`w-2 h-2 rounded-full ${
                  isSpeaking ? 'bg-amber-500 animate-pulse' : 'bg-slate-400'
                }`}
              />
              Follow Along • {followAlongState.mode === 'word' ? 'Word' : 'Sentence'}
            </span>
            <span className="text-[10px] font-medium text-slate-500">
              Tap any word to jump there
            </span>
          </div>
          <p className="text-[13px] sm:text-sm leading-relaxed text-slate-700 flex flex-wrap items-baseline gap-y-1">
            {followAlongState.windowWords.map((item) => {
              const isWordActive = followAlongState.mode === 'word' && item.isCurrentWord;
              const isSentenceActive = item.isInCurrentSentence;
              const tokenClasses = isWordActive
                ? 'bg-amber-300 text-slate-950 font-extrabold px-1.5 py-0.5 rounded-md ring-2 ring-amber-400/90 shadow-xs transition-all duration-100'
                : followAlongState.mode === 'sentence' && isSentenceActive
                ? 'bg-amber-200/85 text-slate-950 font-semibold px-1 py-0.5 rounded transition-colors duration-150'
                : followAlongState.mode === 'word' && isSentenceActive
                ? 'bg-sky-100/75 text-slate-800 px-0.5 py-0.5 rounded transition-colors duration-150'
                : 'text-slate-400 px-0.5 py-0.5';

              return (
                <button
                  key={item.index}
                  type="button"
                  onClick={() => onSeekWord(item.index)}
                  className={`inline text-left cursor-pointer hover:underline focus:outline-none mr-1 ${tokenClasses}`}
                  title={`Jump to "${item.word}"`}
                >
                  {item.word}
                </button>
              );
            })}
          </p>
        </div>
      )}

      {/* Interactive Activity Progress Bar (Start -> End, Scrub to Rewind / Fast Forward) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-slate-600 gap-2">
          <div className="flex items-center space-x-1.5 min-w-0">
            <Volume2
              className={`w-3.5 h-3.5 shrink-0 ${
                isSpeaking ? 'text-blue-600 animate-pulse' : isFinished ? 'text-emerald-600' : 'text-slate-400'
              }`}
            />
            <span className="font-semibold text-slate-800 truncate">
              {statusMessage
                ? statusMessage
                : isFinished
                ? `Finished reading document (${totalPages} ${totalPages === 1 ? 'page' : 'pages'})`
                : currentSnippet
                ? `"${currentSnippet}"`
                : `${totalPages > 1 ? `All ${totalPages} pages` : `Page ${pageNumber}`} • Tap Play to read from 1st word to last`}
            </span>
          </div>
          <span className="font-mono font-bold text-slate-700 shrink-0">
            {totalWords > 0
              ? `${displayWord.toLocaleString()}/${totalWords.toLocaleString()} words (${Math.round(clampedPercent)}%)`
              : `${Math.round(clampedPercent)}%`}
          </span>
        </div>

        {/* Scrubbable Progress Track */}
        <div className="relative flex items-center h-5 select-none">
          <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden shadow-inner">
            <div
              className={`h-full rounded-full transition-[width] duration-150 ease-linear ${
                isFinished
                  ? 'bg-emerald-500'
                  : isSpeaking
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-500'
                  : 'bg-blue-500'
              }`}
              style={{ width: `${clampedPercent}%` }}
            />
          </div>
          <input
            type="range"
            min={0}
            max={maxWordIdx}
            step={1}
            value={Math.min(currentWordIndex, maxWordIdx)}
            disabled={totalWords === 0 || isLoadingText}
            onChange={(e) => onSeekWord(Number(e.target.value))}
            aria-label="Reading progress — drag left to rewind or right to fast forward"
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
          />
          {/* Visual Thumb Indicator */}
          <div
            className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-white border-2 border-blue-600 shadow-md transition-[left] duration-150 ease-linear"
            style={{ left: `${clampedPercent}%` }}
          />
        </div>

        <div className="flex items-center justify-between gap-1 text-[10px] text-slate-400 font-medium">
          <span className="shrink-0">Start</span>
          <span className="truncate text-center">◄ Rewind / Fast Forward ►</span>
          <span className="shrink-0">End</span>
        </div>
      </div>
    </div>
  );
};

