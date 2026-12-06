// src/components/PdfPageThumbnailsDrawer.tsx
// Fast visual PDF page thumbnails drawer with instant page jump & quick page management trigger.

import React, { useEffect, useRef, useState } from 'react';
import { X, LayoutGrid, Sliders } from 'lucide-react';
import type * as pdfjsLib from 'pdfjs-dist';

interface PdfPageThumbnailsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  pdfDoc: pdfjsLib.PDFDocumentProxy | null;
  numPages: number;
  currentPage: number;
  onJumpToPage: (page: number) => void;
  onOpenPageManager?: () => void;
}

const SinglePageThumb: React.FC<{
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  isCurrent: boolean;
  onClick: () => void;
}> = ({ pdfDoc, pageNumber, isCurrent, onClick }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let renderTask: any = null;
    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const baseVp = page.getViewport({ scale: 1 });
        const thumbWidth = 110;
        const scale = thumbWidth / Math.max(1, baseVp.width);
        const vp = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        canvas.width = Math.max(1, Math.round(vp.width));
        canvas.height = Math.max(1, Math.round(vp.height));
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        renderTask = page.render({ canvasContext: ctx, viewport: vp, canvas });
        await renderTask.promise;
        if (!cancelled) setRendered(true);
      } catch {}
    })();
    return () => {
      cancelled = true;
      try {
        renderTask?.cancel?.();
      } catch {}
    };
  }, [pdfDoc, pageNumber]);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex flex-col items-center p-2 rounded-xl border transition-all cursor-pointer ${
        isCurrent
          ? 'bg-blue-50 border-blue-500 ring-2 ring-blue-200'
          : 'bg-white border-slate-200 hover:border-blue-300 hover:bg-slate-50'
      }`}
    >
      <div className="w-[96px] min-h-[124px] bg-slate-100 rounded-md overflow-hidden border border-slate-200 flex items-center justify-center shadow-2xs">
        <canvas
          ref={canvasRef}
          className={`max-w-full h-auto block ${rendered ? 'opacity-100' : 'opacity-0'}`}
        />
      </div>
      <span
        className={`mt-1.5 text-[11px] font-bold tabular-nums ${
          isCurrent ? 'text-blue-700' : 'text-slate-600'
        }`}
      >
        Page {pageNumber}
      </span>
    </button>
  );
};

export const PdfPageThumbnailsDrawer: React.FC<PdfPageThumbnailsDrawerProps> = ({
  isOpen,
  onClose,
  pdfDoc,
  numPages,
  currentPage,
  onJumpToPage,
  onOpenPageManager,
}) => {
  if (!isOpen || !pdfDoc) return null;

  const limit = Math.min(numPages, 60);

  return (
    <div className="w-full max-w-5xl bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
          <LayoutGrid className="w-4 h-4 text-blue-600" />
          <span>Page Thumbnails ({numPages} {numPages === 1 ? 'page' : 'pages'})</span>
        </div>
        <div className="flex items-center gap-2">
          {onOpenPageManager && (
            <button
              type="button"
              onClick={onOpenPageManager}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Reorder / Rotate / Delete / Extract</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 cursor-pointer"
            aria-label="Close thumbnails"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="p-3 flex items-start gap-2.5 overflow-x-auto">
        {Array.from({ length: limit }, (_, idx) => {
          const pNum = idx + 1;
          return (
            <div key={pNum} className="shrink-0">
              <SinglePageThumb
                pdfDoc={pdfDoc}
                pageNumber={pNum}
                isCurrent={currentPage === pNum}
                onClick={() => onJumpToPage(pNum)}
              />
            </div>
          );
        })}
        {numPages > limit && (
          <div className="shrink-0 px-3 py-8 text-xs text-slate-500 font-medium">
            +{numPages - limit} more pages (use Page Manager for full grid)
          </div>
        )}
      </div>
    </div>
  );
};
