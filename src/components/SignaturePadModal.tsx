/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { X, PenTool, Type, Trash2, Save, Check, UserCheck, Stamp } from 'lucide-react';
import {
  BASIC_FONT_COLORS,
  loadSavedPrintedName,
  loadSavedSignatures,
  removeSignatureFromLibrary,
  savePrintedName,
  saveSignatureToLibrary,
  type SavedSignatureItem,
} from '../utils/pdfProExtras';

interface SignaturePadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveSignature: (signatureDataUrl: string, label?: string) => void;
}

export function SignaturePadModal({ isOpen, onClose, onSaveSignature }: SignaturePadModalProps) {
  const [activeTab, setActiveTab] = useState<'draw' | 'cursive' | 'printed'>('draw');
  const [typedName, setTypedName] = useState('');
  const [printedName, setPrintedName] = useState(() => loadSavedPrintedName());
  const [selectedFont, setSelectedFont] = useState<
    'font-cursive-dancing' | 'font-cursive-caveat' | 'font-cursive-vibes' | 'font-cursive-satisfy'
  >('font-cursive-dancing');
  const [inkColor, setInkColor] = useState('#1e3a8a');
  const [savedList, setSavedList] = useState<SavedSignatureItem[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const [hasDrawn, setHasDrawn] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSavedList(loadSavedSignatures());
      const storedPrinted = loadSavedPrintedName();
      if (storedPrinted) {
        setPrintedName(storedPrinted);
        if (!typedName) setTypedName(storedPrinted);
      }
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && activeTab === 'draw') {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cssW = canvas.parentElement ? Math.max(260, canvas.parentElement.clientWidth) : 480;
      const cssH = 190;
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);
      setHasDrawn(false);
    }
  }, [isOpen, activeTab]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    setHasDrawn(true);
    const pt = getCanvasPoint(e);
    lastPtRef.current = pt;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pressure = e.pressure > 0 && e.pressure <= 1 ? e.pressure : 0.55;
    const radius = Math.max(1.2, 1.4 + pressure * 2.6);
    ctx.fillStyle = inkColor;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, radius * 0.5, 0, Math.PI * 2);
    ctx.fill();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    e.preventDefault();

    const pt = getCanvasPoint(e);
    const prev = lastPtRef.current ?? pt;
    const pressure = e.pressure > 0 && e.pressure <= 1 ? e.pressure : 0.55;
    // Apple Pencil / stylus pressure creates expressive natural variable stroke thickness
    const width = Math.max(1.6, 1.5 + pressure * 3.8);

    ctx.strokeStyle = inkColor;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    lastPtRef.current = pt;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isDrawingRef.current = false;
    lastPtRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    setHasDrawn(false);
  };

  const trimTransparentCanvas = (src: HTMLCanvasElement): string => {
    const w = src.width;
    const h = src.height;
    const ctx = src.getContext('2d', { willReadFrequently: true });
    if (!ctx) return src.toDataURL('image/png');
    const data = ctx.getImageData(0, 0, w, h).data;
    let minX = w,
      minY = h,
      maxX = 0,
      maxY = 0;
    let found = false;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 10) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          found = true;
        }
      }
    }
    if (!found) return src.toDataURL('image/png');
    const pad = 12;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const sw = Math.min(w - sx, maxX - minX + pad * 2 + 1);
    const sh = Math.min(h - sy, maxY - minY + pad * 2 + 1);
    const out = document.createElement('canvas');
    out.width = Math.max(32, sw);
    out.height = Math.max(24, sh);
    const octx = out.getContext('2d');
    if (octx) {
      octx.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
    }
    return out.toDataURL('image/png');
  };

  const handleSaveAndPlace = () => {
    if (activeTab === 'draw') {
      const canvas = canvasRef.current;
      if (!canvas || !hasDrawn) return;
      const dataUrl = trimTransparentCanvas(canvas);
      const label = 'Drawn Signature';
      const updated = saveSignatureToLibrary({ label, dataUrl, kind: 'drawn' });
      setSavedList(updated);
      onSaveSignature(dataUrl, label);
      onClose();
      return;
    }

    if (activeTab === 'cursive') {
      const clean = typedName.trim();
      if (!clean) return;
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 240;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = inkColor;

      let fontName = 'Dancing Script';
      if (selectedFont === 'font-cursive-caveat') fontName = 'Caveat';
      else if (selectedFont === 'font-cursive-vibes') fontName = 'Great Vibes';
      else if (selectedFont === 'font-cursive-satisfy') fontName = 'Satisfy';

      ctx.font = `italic 92px "${fontName}", cursive, sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText(clean, canvas.width / 2, canvas.height / 2);

      const dataUrl = trimTransparentCanvas(canvas);
      const updated = saveSignatureToLibrary({ label: clean, dataUrl, kind: 'cursive' });
      setSavedList(updated);
      onSaveSignature(dataUrl, clean);
      onClose();
      return;
    }

    // Printed Name tab — automatically saved & stamped as clean transparent text PNG
    const cleanPrinted = printedName.trim();
    if (!cleanPrinted) return;
    savePrintedName(cleanPrinted);
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 180;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = inkColor;
    ctx.font = `600 58px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(cleanPrinted, canvas.width / 2, canvas.height / 2);

    const dataUrl = trimTransparentCanvas(canvas);
    const label = `${cleanPrinted} (Printed)`;
    const updated = saveSignatureToLibrary({ label, dataUrl, kind: 'printed' });
    setSavedList(updated);
    onSaveSignature(dataUrl, label);
    onClose();
  };

  const handleUseExisting = (sig: SavedSignatureItem) => {
    onSaveSignature(sig.dataUrl, sig.label);
    onClose();
  };

  const handleDeleteExisting = (id: string) => {
    setSavedList(removeSignatureFromLibrary(id));
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-3xl p-5 sm:p-7 max-w-xl w-full shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <PenTool className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">Reusable Signatures &amp; Printed Name</h3>
              <p className="text-xs text-slate-500">Draw once (Apple Pencil / finger), type cursive, or stamp saved signatures</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Reusable Saved Signatures Library */}
        {savedList.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">Saved Signatures — Tap to Place on PDF ({savedList.length})</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-36 overflow-y-auto pr-0.5">
              {savedList.map((sig) => (
                <div
                  key={sig.id}
                  className="group relative border border-slate-200 hover:border-blue-500 rounded-xl bg-slate-50 hover:bg-blue-50/40 p-2 transition-all flex flex-col items-center justify-between"
                >
                  <button
                    type="button"
                    onClick={() => handleUseExisting(sig)}
                    className="w-full flex flex-col items-center cursor-pointer"
                    title={`Tap to place "${sig.label}" on document`}
                  >
                    <img
                      src={sig.dataUrl}
                      alt={sig.label}
                      className="h-10 max-w-full object-contain"
                    />
                    <span className="text-[10px] font-semibold text-slate-600 truncate max-w-full mt-1">
                      {sig.label}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteExisting(sig.id)}
                    className="absolute top-1 right-1 p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    title="Delete saved signature"
                    aria-label={`Delete ${sig.label}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Creation Mode Tabs */}
        <div className="grid grid-cols-3 bg-slate-100 p-1 rounded-2xl gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('draw')}
            className={`min-h-[40px] py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'draw' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>Draw</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('cursive')}
            className={`min-h-[40px] py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'cursive' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Type className="w-3.5 h-3.5" />
            <span>Cursive</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('printed')}
            className={`min-h-[40px] py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'printed' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Printed Name</span>
          </button>
        </div>

        {/* Ink & Font Color Picker (All Basic Colors + Custom) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
            <span>Ink / Font Color:</span>
            <span className="text-[11px] text-slate-500">
              {BASIC_FONT_COLORS.find((c) => c.hex.toUpperCase() === inkColor.toUpperCase())?.label || inkColor}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {BASIC_FONT_COLORS.map((col) => (
              <button
                type="button"
                key={col.hex}
                onClick={() => setInkColor(col.hex)}
                title={col.label}
                aria-label={`Ink color ${col.label}`}
                className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                  inkColor.toUpperCase() === col.hex.toUpperCase()
                    ? 'scale-115 border-blue-600 ring-2 ring-blue-200'
                    : 'border-slate-300 shadow-xs hover:scale-105'
                }`}
                style={{ backgroundColor: col.hex }}
              />
            ))}
            <label
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer hover:bg-slate-100"
              title="Pick custom ink color"
            >
              <span>Custom</span>
              <input
                type="color"
                value={inkColor}
                onChange={(e) => setInkColor(e.target.value)}
                className="w-4 h-4 border-0 bg-transparent cursor-pointer"
              />
            </label>
          </div>
        </div>

        {activeTab === 'draw' && (
          <div className="space-y-2">
            <div className="border-2 border-dashed border-slate-300 rounded-2xl bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:14px_14px] bg-white relative overflow-hidden">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="w-full h-[190px] cursor-crosshair touch-none block"
              />
              {!hasDrawn && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-slate-400 text-xs font-medium px-4 text-center">
                  Sign here with your finger, Apple Pencil, or mouse (transparent background)
                </div>
              )}
              <div className="pointer-events-none absolute inset-x-8 bottom-8 border-b border-slate-300/80" />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Apple Pencil &amp; pressure sensitivity supported</span>
              <button
                type="button"
                onClick={clearCanvas}
                className="flex items-center space-x-1 text-xs text-rose-600 hover:text-rose-700 font-bold px-3 py-1.5 rounded-lg hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            </div>
          </div>
        )}

        {activeTab === 'cursive' && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Full Name for Cursive Signature</label>
              <input
                type="text"
                value={typedName}
                onChange={(e) => setTypedName(e.target.value)}
                placeholder="e.g. Jordan A. Rivera"
                className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600 font-medium"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">Choose Cursive Style</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'font-cursive-dancing', name: 'Dancing Script' },
                  { id: 'font-cursive-caveat', name: 'Caveat Hand' },
                  { id: 'font-cursive-vibes', name: 'Great Vibes' },
                  { id: 'font-cursive-satisfy', name: 'Satisfy Script' },
                ].map((f) => (
                  <button
                    type="button"
                    key={f.id}
                    onClick={() => setSelectedFont(f.id as any)}
                    className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                      selectedFont === f.id
                        ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-100'
                        : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                    }`}
                  >
                    <p className="text-[10px] font-bold text-slate-500">{f.name}</p>
                    <p className={`text-xl truncate mt-1 ${f.id}`} style={{ color: inkColor }}>
                      {typedName.trim() || 'Your Signature'}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'printed' && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Auto-Saved Printed Name (Reused across forms)
              </label>
              <input
                type="text"
                value={printedName}
                onChange={(e) => {
                  setPrintedName(e.target.value);
                  savePrintedName(e.target.value);
                }}
                placeholder="e.g. JORDAN A. RIVERA"
                className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600 font-semibold"
              />
            </div>
            <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50 text-center">
              <p className="text-[11px] text-slate-500 mb-1">Printed Name Preview</p>
              <p className="text-xl font-semibold tracking-wide" style={{ color: inkColor }}>
                {printedName.trim() || 'Your Printed Name'}
              </p>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end space-x-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSaveAndPlace}
            disabled={
              activeTab === 'draw'
                ? !hasDrawn
                : activeTab === 'cursive'
                ? !typedName.trim()
                : !printedName.trim()
            }
            className="min-h-[42px] px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md transition-all disabled:opacity-50 cursor-pointer flex items-center space-x-2"
          >
            <Stamp className="w-4 h-4" />
            <span>Save &amp; Place on PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
}
