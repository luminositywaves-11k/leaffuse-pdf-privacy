import React from 'react';
import { Check, Minimize2, ShieldCheck, SlidersHorizontal, Sparkles } from 'lucide-react';
import type { CompressionMode, QualityRate } from '../utils/documentEngine';

interface QualityModeSelectorProps {
  value: QualityRate;
  onChange: (rate: QualityRate) => void;
  compressionMode?: CompressionMode;
  onCompressionChange?: (mode: CompressionMode) => void;
  title?: string;
  variant?: 'light' | 'dark';
  compact?: boolean;
  footnote?: React.ReactNode;
}

const COMPRESSION_OPTIONS: { mode: CompressionMode; label: string; short: string }[] = [
  { mode: 'uncompressed', label: 'Uncompressed (0%)', short: 'Exact' },
  { mode: 'balanced', label: 'Balanced (75%)', short: '75%' },
  { mode: 'small', label: 'Small (50%)', short: '50%' },
];

const UPSCALE_OPTIONS: { rate: QualityRate; label: string }[] = [
  { rate: 100, label: '1x Orig' },
  { rate: 125, label: '1.25x' },
  { rate: 150, label: '1.5x' },
  { rate: 175, label: '1.75x' },
  { rate: 200, label: '2x Max' },
];

export function deriveCompressionMode(rate: QualityRate = 100, explicit?: CompressionMode): CompressionMode {
  if (explicit) return explicit;
  if (rate <= 50) return 'small';
  if (rate <= 75) return 'balanced';
  return 'uncompressed';
}

export function deriveUpscaleRate(rate: QualityRate = 100): QualityRate {
  return rate > 100 ? rate : 100;
}

export function formatQualityRateBadge(rate: QualityRate = 100, compressionMode?: CompressionMode): string {
  const comp = deriveCompressionMode(rate, compressionMode);
  const upscale = deriveUpscaleRate(rate);
  const mult = upscale > 100 ? `${(upscale / 100).toFixed(upscale % 50 === 0 ? 1 : 2).replace(/\.0$/, '')}x` : '';

  if (comp === 'uncompressed') {
    return mult ? `Uncompressed + ${mult}` : 'Uncompressed';
  }
  const compLabel = comp === 'small' ? 'Compressed 50%' : 'Compressed 75%';
  return mult ? `${compLabel} + ${mult}` : compLabel;
}

export function describeQualitySelection(rate: QualityRate = 100, compressionMode?: CompressionMode): string {
  const comp = deriveCompressionMode(rate, compressionMode);
  const upscale = deriveUpscaleRate(rate);
  const mult = upscale > 100 ? `${(upscale / 100).toFixed(upscale % 50 === 0 ? 1 : 2).replace(/\.0$/, '')}x` : '';

  if (comp === 'uncompressed' && !mult) {
    return 'Exact untouched file as uploaded (0% compression, 100% original resolution).';
  }
  if (comp === 'uncompressed' && mult) {
    return `Keeps 0% compression (lossless) AND enhances resolution to ${mult} with crisp edge sharpening — never shrinks quality.`;
  }
  if (comp === 'balanced' && mult) {
    return `Enhances resolution to ${mult} with sharpening AND applies balanced 75% compression to keep file size reasonable.`;
  }
  if (comp === 'small' && mult) {
    return `Enhances resolution to ${mult} with sharpening AND applies 50% compression for smaller email-friendly files.`;
  }
  if (comp === 'balanced') {
    return 'Balanced 75% compression at original resolution — smaller file with clear readable text.';
  }
  return 'Maximum 50% compression at original resolution — smallest file size for fast sharing.';
}

export const QualityModeSelector: React.FC<QualityModeSelectorProps> = ({
  value,
  onChange,
  compressionMode,
  onCompressionChange,
  title = 'File Quality & Size',
  variant = 'light',
  compact = false,
  footnote,
}) => {
  const isDark = variant === 'dark';
  const activeCompression = deriveCompressionMode(value, compressionMode);
  const activeUpscale = deriveUpscaleRate(value);

  const handleSelectCompression = (mode: CompressionMode) => {
    if (onCompressionChange) {
      onCompressionChange(mode);
      // Keep the current upscale selection untouched!
      if (mode === 'uncompressed' && value < 100) {
        onChange(100);
      } else if (mode !== 'uncompressed' && value < 100) {
        onChange(100);
      }
    } else {
      // Legacy fallback when caller only tracks single QualityRate
      if (mode === 'uncompressed') onChange(activeUpscale);
      else if (mode === 'balanced') onChange(75);
      else onChange(50);
    }
  };

  const handleSelectUpscale = (rate: QualityRate) => {
    if (onCompressionChange) {
      // Keep Compression selection (Uncompressed / Balanced / Small) checked while changing Upscale!
      onChange(rate);
    } else {
      onChange(rate);
    }
  };

  const isUncompressed = activeCompression === 'uncompressed';
  const isUpscaled = activeUpscale > 100;

  return (
    <div
      className={`rounded-2xl border space-y-2.5 text-left ${
        compact ? 'p-2.5' : 'p-3'
      } ${
        isDark
          ? 'bg-slate-950/45 border-white/15'
          : 'bg-slate-50 border-slate-200'
      }`}
    >
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span
          className={`font-bold flex items-center space-x-1.5 ${
            isDark ? 'text-white' : 'text-slate-800'
          }`}
        >
          <SlidersHorizontal
            className={`w-3.5 h-3.5 ${isDark ? 'text-emerald-400' : 'text-blue-600'}`}
          />
          <span>{title}</span>
        </span>
        <span
          className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
            isUncompressed && !isUpscaled
              ? isDark
                ? 'bg-emerald-400/20 text-emerald-300 border border-emerald-400/40'
                : 'bg-emerald-100 text-emerald-800'
              : isUncompressed && isUpscaled
              ? isDark
                ? 'bg-indigo-400/25 text-indigo-200 border border-indigo-400/40'
                : 'bg-indigo-100 text-indigo-800'
              : isDark
              ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
              : 'bg-amber-100 text-amber-800'
          }`}
        >
          {formatQualityRateBadge(activeUpscale, activeCompression)}
        </span>
      </div>

      {/* Independent Control 1: Compression (Stays checked when you upscale!) */}
      <div className="space-y-1">
        <div
          className={`text-[10px] font-bold flex items-center justify-between ${
            isDark ? 'text-slate-200' : 'text-slate-700'
          }`}
        >
          <span className="flex items-center space-x-1">
            {isUncompressed ? (
              <ShieldCheck className={`w-3 h-3 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
            ) : (
              <Minimize2 className={`w-3 h-3 ${isDark ? 'text-amber-300' : 'text-amber-600'}`} />
            )}
            <span>1. Compression</span>
          </span>
          <span className={`font-normal ${isDark ? 'text-slate-400' : 'text-slate-400'}`}>
            Stays selected when upscaling
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {COMPRESSION_OPTIONS.map((opt) => {
            const active = activeCompression === opt.mode;
            const isUncompBtn = opt.mode === 'uncompressed';
            return (
              <button
                key={opt.mode}
                type="button"
                onClick={() => handleSelectCompression(opt.mode)}
                className={`py-1.5 px-2 rounded-xl text-[10px] font-bold transition-all cursor-pointer flex items-center justify-center space-x-1 border ${
                  active
                    ? isUncompBtn
                      ? isDark
                        ? 'bg-emerald-400 text-slate-950 border-emerald-300 shadow-xs'
                        : 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : isDark
                      ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-xs'
                      : 'bg-amber-500 text-white border-amber-500 shadow-xs'
                    : isDark
                    ? 'bg-white/10 hover:bg-white/15 text-slate-200 border-white/15'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {active && <Check className="w-3 h-3 shrink-0" />}
                <span className="truncate">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Independent Control 2: Upscale Resolution & Sharpness */}
      <div className="space-y-1">
        <div
          className={`text-[10px] font-bold flex items-center justify-between ${
            isDark ? 'text-indigo-200' : 'text-indigo-700'
          }`}
        >
          <span className="flex items-center space-x-1">
            <Sparkles className="w-3 h-3" />
            <span>2. Upscale Resolution &amp; Clarity</span>
          </span>
          <span className={`font-normal ${isDark ? 'text-slate-400' : 'text-slate-400'}`}>
            Independent of compression
          </span>
        </div>
        <div className="grid grid-cols-5 gap-1">
          {UPSCALE_OPTIONS.map((opt) => {
            const active = activeUpscale === opt.rate;
            return (
              <button
                key={opt.rate}
                type="button"
                onClick={() => handleSelectUpscale(opt.rate)}
                className={`py-1.5 px-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer border ${
                  active
                    ? opt.rate === 100
                      ? isDark
                        ? 'bg-white text-slate-950 border-white shadow-xs'
                        : 'bg-slate-800 text-white border-slate-800 shadow-xs'
                      : isDark
                      ? 'bg-indigo-400 text-slate-950 border-indigo-300 shadow-xs'
                      : 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : isDark
                    ? 'bg-white/10 text-slate-200 border-white/15 hover:bg-white/20'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-indigo-50'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Plain-English Description */}
      <p
        className={`text-[10px] leading-snug ${
          isDark ? 'text-slate-300' : 'text-slate-500'
        }`}
      >
        {describeQualitySelection(activeUpscale, activeCompression)}
      </p>
      {footnote && (
        <p
          className={`text-[10px] leading-snug ${
            isDark ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          {footnote}
        </p>
      )}
    </div>
  );
};
