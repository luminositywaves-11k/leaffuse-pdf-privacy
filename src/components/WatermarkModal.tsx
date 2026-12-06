import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Grid,
  Image as ImageIcon,
  RotateCw,
  Stamp,
  Type,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_WATERMARK_OPTIONS,
  WATERMARK_COLOR_SWATCHES,
  WATERMARK_TEXT_PRESETS,
  WatermarkFontFamily,
  WatermarkOptions,
  WatermarkPageScope,
  WatermarkPosition,
  applyWatermarkToImageBlob,
  applyWatermarkToPdfBlob,
  prepareWatermarkImagePayload,
  resolveWatermarkPageIndices,
} from '../utils/watermarkEngine';

interface WatermarkModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentName: string;
  fileBlob: Blob;
  isPdf: boolean;
  isImage: boolean;
  pageCount: number;
  currentPage: number;
  onApplyInPlace: (newBlob: Blob, summaryLabel: string) => void;
  onSaveAsCopy: (newBlob: Blob, suggestedFilename: string) => void;
  onNotify?: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const POSITION_GRID: Array<{ id: Exclude<WatermarkPosition, 'tiled'>; label: string }> = [
  { id: 'top-left', label: 'TL' },
  { id: 'top-center', label: 'TC' },
  { id: 'top-right', label: 'TR' },
  { id: 'center-left', label: 'CL' },
  { id: 'center', label: 'Center' },
  { id: 'center-right', label: 'CR' },
  { id: 'bottom-left', label: 'BL' },
  { id: 'bottom-center', label: 'BC' },
  { id: 'bottom-right', label: 'BR' },
];

function buildWatermarkedFilename(originalName: string, isPdf: boolean, outMime?: string): string {
  const dotIdx = originalName.lastIndexOf('.');
  const base = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName;
  if (isPdf) return `${base}_watermarked.pdf`;
  const ext = outMime === 'image/jpeg' ? 'jpg' : 'png';
  return `${base}_watermarked.${ext}`;
}

export const WatermarkModal: React.FC<WatermarkModalProps> = ({
  isOpen,
  onClose,
  documentName,
  fileBlob,
  isPdf,
  isImage,
  pageCount,
  currentPage,
  onApplyInPlace,
  onSaveAsCopy,
  onNotify,
}) => {
  const [options, setOptions] = useState<WatermarkOptions>({
    ...DEFAULT_WATERMARK_OPTIONS,
    currentPage: Math.max(1, currentPage || 1),
  });
  const [logoFileName, setLogoFileName] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const safeTotalPages = Math.max(1, pageCount || 1);

  const matchedPages = useMemo(
    () =>
      isPdf
        ? resolveWatermarkPageIndices(
            safeTotalPages,
            options.pageScope,
            currentPage || 1,
            options.customPageRange
          )
        : [0],
    [isPdf, safeTotalPages, options.pageScope, currentPage, options.customPageRange]
  );

  if (!isOpen) return null;

  const update = <K extends keyof WatermarkOptions>(key: K, value: WatermarkOptions[K]) => {
    setErrorMsg(null);
    setOptions((prev) => ({ ...prev, [key]: value }));
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const prepared = await prepareWatermarkImagePayload(file);
      setLogoFileName(file.name);
      setOptions((prev) => ({
        ...prev,
        type: 'image',
        imageBytes: prepared.bytes,
        imageMimeType: prepared.mimeType,
        imageDataUrl: prepared.dataUrl,
      }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load watermark image.');
    } finally {
      e.target.value = '';
    }
  };

  const runWatermark = async (mode: 'apply' | 'copy') => {
    setErrorMsg(null);
    if (options.type === 'text' && !options.text.trim()) {
      setErrorMsg('Enter watermark text first.');
      return;
    }
    if (options.type === 'image' && !options.imageBytes) {
      setErrorMsg('Upload a logo or image first.');
      return;
    }
    if (isPdf && matchedPages.length === 0) {
      setErrorMsg('Enter a valid page range (for example: 1-3, 5).');
      return;
    }

    setIsProcessing(true);
    try {
      const effectiveOptions: WatermarkOptions = {
        ...options,
        currentPage: Math.max(1, currentPage || 1),
      };

      if (isPdf) {
        const result = await applyWatermarkToPdfBlob(fileBlob, effectiveOptions);
        const label =
          options.type === 'text'
            ? `Text watermark "${options.text.trim()}" on ${result.pagesWatermarked}/${result.totalPages} page${result.totalPages === 1 ? '' : 's'}`
            : `Image watermark (${logoFileName || 'logo'}) on ${result.pagesWatermarked}/${result.totalPages} page${result.totalPages === 1 ? '' : 's'}`;

        if (mode === 'apply') {
          onApplyInPlace(result.blob, label);
          onClose();
        } else {
          onSaveAsCopy(result.blob, buildWatermarkedFilename(documentName, true));
          onClose();
        }
      } else if (isImage) {
        const result = await applyWatermarkToImageBlob(fileBlob, effectiveOptions);
        const label =
          options.type === 'text'
            ? `Text watermark "${options.text.trim()}" applied to image`
            : `Logo watermark (${logoFileName || 'image'}) applied to image`;
        if (mode === 'apply') {
          onApplyInPlace(result.blob, label);
          onClose();
        } else {
          onSaveAsCopy(result.blob, buildWatermarkedFilename(documentName, false, result.mimeType));
          onClose();
        }
      } else {
        onNotify?.('Open a PDF or Image document to apply a watermark.', 'info');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to apply watermark.';
      setErrorMsg(msg);
      onNotify?.(msg, 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  // Preview alignment classes for single-anchor placement
  const getPreviewAlignmentClasses = (): string => {
    switch (options.position) {
      case 'top-left':
        return 'items-start justify-start p-4';
      case 'top-center':
        return 'items-start justify-center p-4';
      case 'top-right':
        return 'items-start justify-end p-4';
      case 'center-left':
        return 'items-center justify-start p-4';
      case 'center-right':
        return 'items-center justify-end p-4';
      case 'bottom-left':
        return 'items-end justify-start p-4';
      case 'bottom-center':
        return 'items-end justify-center p-4';
      case 'bottom-right':
        return 'items-end justify-end p-4';
      default:
        return 'items-center justify-center p-4';
    }
  };

  const previewFontClass =
    options.fontFamily === 'times'
      ? 'font-serif'
      : options.fontFamily === 'courier'
      ? 'font-mono'
      : 'font-sans';

  const previewFontPx = Math.max(9, Math.round(options.fontSize * 0.36));

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Add Watermark"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Stamp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-900 text-base leading-tight">Add Watermark</h3>
              <p className="text-xs text-slate-500 truncate">
                {documentName} {isPdf ? `• ${safeTotalPages} page${safeTotalPages === 1 ? '' : 's'} • Vector Offline` : '• Full-Resolution Offline'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 transition-colors cursor-pointer"
            aria-label="Close Watermark Studio"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Controls */}
          <div className="lg:col-span-7 space-y-4">
            {/* Watermark Type Switcher */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => update('type', 'text')}
                className={`flex items-center justify-center space-x-2 py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  options.type === 'text'
                    ? 'bg-white text-blue-700 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Type className="w-4 h-4" />
                <span>Text Watermark</span>
              </button>
              <button
                type="button"
                onClick={() => update('type', 'image')}
                className={`flex items-center justify-center space-x-2 py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  options.type === 'image'
                    ? 'bg-white text-blue-700 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ImageIcon className="w-4 h-4" />
                <span>Image / Logo</span>
              </button>
            </div>

            {options.type === 'text' ? (
              <div className="space-y-3 bg-slate-50/70 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Watermark Text
                  </label>
                  <input
                    type="text"
                    value={options.text}
                    onChange={(e) => update('text', e.target.value)}
                    placeholder="e.g. CONFIDENTIAL, DRAFT, © 2026 Your Brand"
                    maxLength={80}
                    className="w-full px-3 py-2 text-sm font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Quick Presets */}
                <div className="flex flex-wrap gap-1.5">
                  {WATERMARK_TEXT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => update('text', preset)}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                        options.text === preset
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50 hover:border-blue-300'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                {/* Font Family & Size */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Font Style</label>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'helvetica', label: 'Sans' },
                          { id: 'times', label: 'Serif' },
                          { id: 'courier', label: 'Mono' },
                        ] as { id: WatermarkFontFamily; label: string }[]
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => update('fontFamily', f.id)}
                          className={`py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                            options.fontFamily === f.id
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
                      <span>Font Size</span>
                      <span className="text-blue-700">{options.fontSize} pt</span>
                    </div>
                    <input
                      type="range"
                      min={14}
                      max={120}
                      step={2}
                      value={options.fontSize}
                      onChange={(e) => update('fontSize', Number(e.target.value))}
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Color Swatches */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Color</label>
                  <div className="flex flex-wrap items-center gap-2">
                    {WATERMARK_COLOR_SWATCHES.map((swatch) => (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() => update('color', swatch.hex)}
                        title={swatch.name}
                        className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                          options.color.toUpperCase() === swatch.hex
                            ? 'border-blue-600 scale-110 ring-2 ring-blue-200'
                            : 'border-slate-300 hover:scale-105'
                        }`}
                        style={{ backgroundColor: swatch.hex }}
                      />
                    ))}
                    <label
                      className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[11px] font-semibold text-slate-700 cursor-pointer hover:bg-slate-100"
                      title="Pick custom color"
                    >
                      <span>Custom</span>
                      <input
                        type="color"
                        value={options.color}
                        onChange={(e) => update('color', e.target.value)}
                        className="w-5 h-5 border-0 bg-transparent cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3 bg-slate-50/70 p-3.5 rounded-xl border border-slate-200">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif,image/bmp,.png,.jpg,.jpeg,.webp,.svg,.gif,.bmp"
                  onChange={(e) => void handleLogoUpload(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="w-full py-4 px-4 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/50 hover:bg-blue-50 text-blue-800 flex flex-col items-center justify-center space-y-1.5 transition-colors cursor-pointer"
                >
                  <Upload className="w-5 h-5 text-blue-600" />
                  <span className="text-xs font-bold">
                    {logoFileName ? `Selected: ${logoFileName} (Tap to replace)` : 'Upload Logo or Stamp Image (PNG, JPG, WebP, SVG)'}
                  </span>
                  <span className="text-[11px] text-blue-600/80">
                    Transparent PNG logos work best for crisp professional stamps
                  </span>
                </button>

                <div>
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Logo Size (% of Page Width)</span>
                    <span className="text-blue-700">{options.imageScalePercent}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={90}
                    step={2}
                    value={options.imageScalePercent}
                    onChange={(e) => update('imageScalePercent', Number(e.target.value))}
                    className="w-full accent-blue-600 cursor-pointer"
                  />
                </div>
              </div>
            )}

            {/* Placement, Opacity & Rotation */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50/70 p-3.5 rounded-xl border border-slate-200">
              {/* Position Grid + Tiled Toggle */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700">Position & Layout</label>
                  <button
                    type="button"
                    onClick={() =>
                      update('position', options.position === 'tiled' ? 'center' : 'tiled')
                    }
                    className={`inline-flex items-center space-x-1 px-2 py-1 rounded-md text-[11px] font-bold border cursor-pointer transition-colors ${
                      options.position === 'tiled'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-indigo-50'
                    }`}
                  >
                    <Grid className="w-3 h-3" />
                    <span>Tile Full Page</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {POSITION_GRID.map((cell) => (
                    <button
                      key={cell.id}
                      type="button"
                      onClick={() => update('position', cell.id)}
                      className={`py-2 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                        options.position === cell.id
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50'
                      }`}
                    >
                      {cell.label}
                    </button>
                  ))}
                </div>

                {options.position === 'tiled' && (
                  <div className="pt-1">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 mb-0.5">
                      <span>Tile Spacing</span>
                      <span className="text-indigo-700">{options.tileSpacing.toFixed(1)}×</span>
                    </div>
                    <input
                      type="range"
                      min={1.0}
                      max={2.4}
                      step={0.1}
                      value={options.tileSpacing}
                      onChange={(e) => update('tileSpacing', Number(e.target.value))}
                      className="w-full accent-indigo-600 cursor-pointer"
                    />
                  </div>
                )}
              </div>

              {/* Opacity & Rotation */}
              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
                    <span>Opacity</span>
                    <span className="text-blue-700">{Math.round(options.opacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={100}
                    step={1}
                    value={Math.round(options.opacity * 100)}
                    onChange={(e) => update('opacity', Number(e.target.value) / 100)}
                    className="w-full accent-blue-600 cursor-pointer"
                  />
                  <div className="flex items-center gap-1.5 mt-1">
                    {[
                      { label: 'Subtle 15%', val: 0.15 },
                      { label: 'Classic 28%', val: 0.28 },
                      { label: 'Bold 60%', val: 0.6 },
                      { label: 'Solid 100%', val: 1.0 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => update('opacity', preset.val)}
                        className="px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:bg-slate-100 text-[10px] font-semibold text-slate-600 cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
                    <span className="inline-flex items-center space-x-1">
                      <RotateCw className="w-3.5 h-3.5 text-slate-500" />
                      <span>Rotation</span>
                    </span>
                    <span className="text-blue-700">{options.rotation}°</span>
                  </div>
                  <input
                    type="range"
                    min={-90}
                    max={90}
                    step={5}
                    value={options.rotation}
                    onChange={(e) => update('rotation', Number(e.target.value))}
                    className="w-full accent-blue-600 cursor-pointer"
                  />
                  <div className="flex items-center gap-1.5 mt-1">
                    {[-45, 0, 45, 90].map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() => update('rotation', deg)}
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                          options.rotation === deg
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Page Range Selector (PDF only) */}
            {isPdf && (
              <div className="bg-slate-50/70 p-3.5 rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700">Apply to Pages</label>
                  <span className="text-[11px] font-semibold text-blue-700">
                    {matchedPages.length} of {safeTotalPages} page{safeTotalPages === 1 ? '' : 's'} selected
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'all', label: `All (${safeTotalPages})` },
                      { id: 'current', label: `Current (Pg ${Math.max(1, currentPage || 1)})` },
                      { id: 'first', label: 'First Page' },
                      { id: 'odd', label: 'Odd Pages' },
                      { id: 'even', label: 'Even Pages' },
                      { id: 'custom', label: 'Custom Range' },
                    ] as { id: WatermarkPageScope; label: string }[]
                  ).map((scope) => (
                    <button
                      key={scope.id}
                      type="button"
                      onClick={() => update('pageScope', scope.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                        options.pageScope === scope.id
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {scope.label}
                    </button>
                  ))}
                </div>
                {options.pageScope === 'custom' && (
                  <input
                    type="text"
                    value={options.customPageRange}
                    onChange={(e) => update('customPageRange', e.target.value)}
                    placeholder={`e.g. 1-3, 5${safeTotalPages > 5 ? `, ${safeTotalPages}` : ''}`}
                    className="w-full px-3 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                )}
              </div>
            )}

            {errorMsg && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                {errorMsg}
              </div>
            )}
          </div>

          {/* Right Column: Real-Time Live Document Preview */}
          <div className="lg:col-span-5 flex flex-col">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Live Page Preview
              </span>
              <span className="text-[11px] font-semibold text-slate-500">
                {options.position === 'tiled' ? 'Tiled Grid' : options.position} • {options.rotation}°
              </span>
            </div>

            <div className="flex-1 bg-slate-200/80 rounded-2xl p-4 flex items-center justify-center border border-slate-300/70 min-h-[300px]">
              {/* Simulated 8.5x11 Document Sheet */}
              <div className="relative w-full max-w-[260px] aspect-[8.5/11] bg-white rounded-md shadow-lg border border-slate-300 overflow-hidden select-none">
                {/* Subtle mock document body lines for realistic contrast preview */}
                <div className="absolute inset-0 p-5 space-y-2.5 pointer-events-none opacity-45">
                  <div className="h-3 w-2/3 bg-slate-300 rounded-xs" />
                  <div className="h-2 w-1/3 bg-slate-200 rounded-xs mb-3" />
                  <div className="space-y-1.5">
                    <div className="h-1.5 w-full bg-slate-200 rounded-xs" />
                    <div className="h-1.5 w-11/12 bg-slate-200 rounded-xs" />
                    <div className="h-1.5 w-full bg-slate-200 rounded-xs" />
                    <div className="h-1.5 w-4/5 bg-slate-200 rounded-xs" />
                  </div>
                  <div className="h-16 w-full bg-slate-100 rounded border border-slate-200 my-2" />
                  <div className="space-y-1.5">
                    <div className="h-1.5 w-full bg-slate-200 rounded-xs" />
                    <div className="h-1.5 w-10/12 bg-slate-200 rounded-xs" />
                    <div className="h-1.5 w-full bg-slate-200 rounded-xs" />
                    <div className="h-1.5 w-3/4 bg-slate-200 rounded-xs" />
                  </div>
                  <div className="space-y-1.5 pt-2">
                    <div className="h-1.5 w-full bg-slate-200 rounded-xs" />
                    <div className="h-1.5 w-5/6 bg-slate-200 rounded-xs" />
                    <div className="h-1.5 w-11/12 bg-slate-200 rounded-xs" />
                  </div>
                </div>

                {/* Live Watermark Overlay */}
                {options.position === 'tiled' ? (
                  <div
                    className="absolute -inset-8 grid grid-cols-3 gap-4 items-center justify-items-center pointer-events-none"
                    style={{
                      opacity: options.opacity,
                      gap: `${Math.round(options.tileSpacing * 14)}px`,
                    }}
                  >
                    {Array.from({ length: 12 }).map((_, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-center whitespace-nowrap"
                        style={{ transform: `rotate(${-options.rotation}deg)` }}
                      >
                        {options.type === 'text' ? (
                          <span
                            className={`font-bold tracking-wide leading-none ${previewFontClass}`}
                            style={{
                              color: options.color,
                              fontSize: `${Math.max(8, Math.round(previewFontPx * 0.65))}px`,
                            }}
                          >
                            {options.text.trim() || 'WATERMARK'}
                          </span>
                        ) : options.imageDataUrl ? (
                          <img
                            src={options.imageDataUrl}
                            alt="Watermark logo tile"
                            className="object-contain"
                            style={{
                              width: `${Math.min(72, Math.max(24, Math.round(options.imageScalePercent * 1.1)))}px`,
                            }}
                          />
                        ) : (
                          <span className="text-[10px] font-bold text-slate-400">LOGO</span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    className={`absolute inset-0 flex pointer-events-none ${getPreviewAlignmentClasses()}`}
                  >
                    <div
                      className="flex items-center justify-center max-w-full"
                      style={{
                        opacity: options.opacity,
                        transform: `rotate(${-options.rotation}deg)`,
                      }}
                    >
                      {options.type === 'text' ? (
                        <span
                          className={`font-bold tracking-wide leading-none whitespace-nowrap ${previewFontClass}`}
                          style={{
                            color: options.color,
                            fontSize: `${previewFontPx}px`,
                          }}
                        >
                          {options.text.trim() || 'WATERMARK'}
                        </span>
                      ) : options.imageDataUrl ? (
                        <img
                          src={options.imageDataUrl}
                          alt="Watermark logo preview"
                          className="object-contain"
                          style={{
                            width: `${Math.round((240 * options.imageScalePercent) / 100)}px`,
                            maxHeight: '260px',
                          }}
                        />
                      ) : (
                        <div className="px-3 py-2 rounded-lg border border-dashed border-slate-400 text-[11px] font-bold text-slate-400">
                          Upload Logo to Preview
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <p className="text-[11px] text-slate-500 mt-2 text-center">
              {isPdf
                ? 'Embedded as true crisp PDF vectors/images — existing text stays 100% searchable.'
                : 'Rendered at full native image resolution with zero quality loss.'}
            </p>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
          >
            Cancel
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void runWatermark('copy')}
              disabled={isProcessing}
              className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-xs font-bold text-indigo-800 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{isProcessing ? 'Working…' : 'Save as New Copy'}</span>
            </button>

            <button
              type="button"
              onClick={() => void runWatermark('apply')}
              disabled={isProcessing}
              className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              <span>{isProcessing ? 'Applying…' : 'Apply Watermark to Document'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
