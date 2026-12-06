// src/components/PdfLiquidReflowView.tsx
// Mobile-friendly Text Reflow / Liquid Mode reader for PDFs (100% offline).

import React, { useEffect, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import { Minus, Plus, Eye, Loader2, ScanText, Copy } from 'lucide-react';
import { buildReflowSectionsFromPages, type ReflowPageSection } from '../utils/pdfProExtras';
import type { ReadingPageStyle } from '../utils/pdfStudioEngine';

interface PdfLiquidReflowViewProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy | null;
  numPages: number;
  extractedPages?: string[];
  readingStyle: ReadingPageStyle;
  onJumpToOriginalPage: (pageNumber: number) => void;
  onRunOfflineOcr?: () => void;
  isRunningOcr?: boolean;
  onCopyText?: (text: string) => void;
}

const THEME_CLASSES: Record<ReadingPageStyle, { bg: string; card: string; text: string; muted: string; border: string }> = {
  modern: {
    bg: 'bg-white',
    card: 'bg-white',
    text: 'text-slate-900',
    muted: 'text-slate-500',
    border: 'border-slate-200',
  },
  vintage: {
    bg: 'bg-[#F8F3E6]',
    card: 'bg-[#FCF9F1]',
    text: 'text-[#2D2418]',
    muted: 'text-[#73624D]',
    border: 'border-[#E2D6BE]',
  },
  sepia: {
    bg: 'bg-[#F3E7D3]',
    card: 'bg-[#F7EFE0]',
    text: 'text-[#36281A]',
    muted: 'text-[#7A644B]',
    border: 'border-[#DFCBAF]',
  },
  night: {
    bg: 'bg-[#0F172A]',
    card: 'bg-[#1E293B]',
    text: 'text-slate-100',
    muted: 'text-slate-400',
    border: 'border-slate-700',
  },
};

export const PdfLiquidReflowView: React.FC<PdfLiquidReflowViewProps> = ({
  pdfDoc,
  numPages,
  extractedPages,
  readingStyle,
  onJumpToOriginalPage,
  onRunOfflineOcr,
  isRunningOcr,
  onCopyText,
}) => {
  const [sections, setSections] = useState<ReflowPageSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [fontSize, setFontSize] = useState(17);
  const [lineHeight, setLineHeight] = useState(1.7);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const pageTexts: string[] = [];
        const maxPages = Math.min(numPages || 0, 80);
        for (let p = 1; p <= maxPages; p++) {
          if (cancelled) return;
          const cached = extractedPages?.[p - 1];
          if (cached && cached.trim().length > 10) {
            pageTexts.push(cached);
            continue;
          }
          if (!pdfDoc) {
            pageTexts.push('');
            continue;
          }
          try {
            const page = await pdfDoc.getPage(p);
            const content = await page.getTextContent();
            const items = (content.items as any[]) || [];
            let lastY: number | null = null;
            const lines: string[] = [];
            let cur = '';
            for (const item of items) {
              const str = typeof item.str === 'string' ? item.str : '';
              if (!str) continue;
              const y = Array.isArray(item.transform) ? item.transform[5] : 0;
              if (lastY !== null && Math.abs(y - lastY) > 14) {
                if (cur.trim()) lines.push(cur.trim());
                lines.push('');
                cur = str;
              } else if (lastY !== null && Math.abs(y - lastY) > 4) {
                if (cur.trim()) lines.push(cur.trim());
                cur = str;
              } else {
                cur += (cur && !cur.endsWith(' ') && !str.startsWith(' ') ? ' ' : '') + str;
              }
              lastY = y;
            }
            if (cur.trim()) lines.push(cur.trim());
            pageTexts.push(lines.join('\n'));
          } catch {
            pageTexts.push('');
          }
        }
        if (!cancelled) {
          setSections(buildReflowSectionsFromPages(pageTexts));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, numPages, extractedPages]);

  const theme = THEME_CLASSES[readingStyle] || THEME_CLASSES.modern;
  const fullText = sections
    .map((s) => `--- Page ${s.pageNumber} ---\n` + s.blocks.map((b) => b.text).join('\n\n'))
    .join('\n\n');

  return (
    <div className={`w-full max-w-3xl rounded-2xl border ${theme.border} ${theme.bg} shadow-sm overflow-hidden`}>
      {/* Reflow Controls Header */}
      <div className={`px-4 py-3 border-b ${theme.border} flex flex-wrap items-center justify-between gap-2`}>
        <div>
          <h3 className={`text-sm font-bold ${theme.text}`}>Liquid Mode — Mobile Text Reflow</h3>
          <p className={`text-xs ${theme.muted}`}>
            Text reflows automatically to fit iPhone, iPad, and Android screens with zero horizontal scrolling.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className={`flex items-center rounded-xl border ${theme.border} p-0.5`}>
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.max(13, s - 1))}
              className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg ${theme.text} hover:bg-black/5 cursor-pointer`}
              title="Decrease text size"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className={`px-2 text-xs font-bold tabular-nums ${theme.text}`}>{fontSize}px</span>
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.min(26, s + 1))}
              className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg ${theme.text} hover:bg-black/5 cursor-pointer`}
              title="Increase text size"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setLineHeight((lh) => (lh > 1.8 ? 1.45 : lh + 0.25))}
            className={`min-h-[36px] px-2.5 py-1 rounded-xl border ${theme.border} text-xs font-semibold ${theme.text} cursor-pointer`}
            title="Cycle line spacing"
          >
            Spacing {lineHeight.toFixed(1)}×
          </button>

          {onCopyText && (
            <button
              type="button"
              onClick={() => onCopyText(fullText)}
              className={`min-h-[36px] px-2.5 py-1 rounded-xl border ${theme.border} text-xs font-semibold ${theme.text} flex items-center gap-1 cursor-pointer`}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy All</span>
            </button>
          )}

          {onRunOfflineOcr && (
            <button
              type="button"
              onClick={onRunOfflineOcr}
              disabled={isRunningOcr}
              className="min-h-[36px] px-3 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {isRunningOcr ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanText className="w-3.5 h-3.5" />}
              <span>{isRunningOcr ? 'Running OCR...' : 'Offline OCR'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Reflowed Reading Body */}
      <div className="p-5 sm:p-8 space-y-8">
        {loading ? (
          <div className={`py-14 flex flex-col items-center gap-3 ${theme.muted}`}>
            <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
            <span className="text-xs font-semibold">Reflowing PDF text for mobile reading...</span>
          </div>
        ) : (
          sections.map((section) => (
            <article key={section.pageNumber} className={`pb-6 border-b last:border-b-0 ${theme.border} space-y-3`}>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-bold uppercase tracking-wider ${theme.muted}`}>
                  Page {section.pageNumber} of {numPages}
                </span>
                <button
                  type="button"
                  onClick={() => onJumpToOriginalPage(section.pageNumber)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>View Original Page</span>
                </button>
              </div>

              <div className="space-y-3" style={{ fontSize: `${fontSize}px`, lineHeight }}>
                {section.blocks.map((block, bIdx) =>
                  block.kind === 'heading' ? (
                    <h4
                      key={bIdx}
                      className={`font-bold tracking-tight pt-1 ${theme.text}`}
                      style={{ fontSize: `${Math.round(fontSize * 1.22)}px` }}
                    >
                      {block.text}
                    </h4>
                  ) : block.kind === 'list' ? (
                    <p key={bIdx} className={`pl-4 ${theme.text}`}>
                      {block.text}
                    </p>
                  ) : (
                    <p key={bIdx} className={theme.text}>
                      {block.text}
                    </p>
                  )
                )}
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
};
