/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { X, CheckSquare, CircleDot, FileText, Sparkles } from 'lucide-react';
import { BASIC_FONT_COLORS, CURSIVE_FONT_OPTIONS, loadSavedPrintedName, savePrintedName } from '../utils/pdfProExtras';

export interface FormFillerLaunchOptions {
  autoCheckboxes: boolean;
  autoBubbles: boolean;
  defaultMarkStyle: 'check' | 'bubble';
  fontFamily: string;
  fontColor?: string;
  printedNamePreset: string;
  autoFillDate: boolean;
}

interface FormFillerModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentName: string;
  onApplyFormFill: (options: FormFillerLaunchOptions) => void;
}

export function FormFillerModal({ isOpen, onClose, documentName, onApplyFormFill }: FormFillerModalProps) {
  const [autoCheckboxes, setAutoCheckboxes] = useState(false);
  const [autoBubbles, setAutoBubbles] = useState(false);
  const [defaultMarkStyle, setDefaultMarkStyle] = useState<'check' | 'bubble'>('check');
  const [selectedFont, setSelectedFont] = useState<string>('font-cursive-dancing');
  const [selectedColor, setSelectedColor] = useState<string>('#0F172A');
  const [printedNamePreset, setPrintedNamePreset] = useState(() => loadSavedPrintedName());
  const [autoFillDate, setAutoFillDate] = useState(true);

  if (!isOpen) return null;

  const handleApply = () => {
    if (printedNamePreset.trim()) {
      savePrintedName(printedNamePreset.trim());
    }
    onApplyFormFill({
      autoCheckboxes,
      autoBubbles,
      defaultMarkStyle,
      fontFamily: selectedFont,
      fontColor: selectedColor,
      printedNamePreset: printedNamePreset.trim(),
      autoFillDate,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-3xl p-5 sm:p-7 max-w-lg w-full shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto sm:hidden" />

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">Easy Form Filler</h3>
              <p className="text-xs text-slate-500">Auto-detect blank lines, checkboxes, bubbles &amp; signature lines</p>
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

        <div className="p-3.5 bg-indigo-50/70 border border-indigo-100 rounded-2xl flex items-start space-x-3">
          <FileText className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
          <div className="text-xs text-indigo-950 min-w-0">
            <p className="font-bold truncate">Active Document: {documentName}</p>
            <p className="text-indigo-800 mt-0.5 leading-relaxed">
              Detects blank fill lines, square checkboxes, circular bubbles, and signature lines offline. Step from field to field with Tab / Next and bake everything directly into your PDF.
            </p>
          </div>
        </div>

        {/* Auto-Mark Style & Quick Actions */}
        <div className="space-y-2.5">
          <label className="block text-xs font-bold text-slate-700">Checkmark vs. Bubble Preference</label>
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setDefaultMarkStyle('check')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                defaultMarkStyle === 'check' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              <CheckSquare className="w-4 h-4" />
              <span>Auto-Checkmark (✓)</span>
            </button>
            <button
              type="button"
              onClick={() => setDefaultMarkStyle('bubble')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                defaultMarkStyle === 'bubble' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              <CircleDot className="w-4 h-4" />
              <span>Auto-Bubble (●)</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <span className="text-xs font-semibold text-slate-800">Pre-check Checkboxes (✓)</span>
              <input
                type="checkbox"
                checked={autoCheckboxes}
                onChange={(e) => setAutoCheckboxes(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600 cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <span className="text-xs font-semibold text-slate-800">Pre-fill Bubbles (●)</span>
              <input
                type="checkbox"
                checked={autoBubbles}
                onChange={(e) => setAutoBubbles(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600 cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* Font Style Selection (Standard Print + 4 Cursive Fonts) */}
        <div className="space-y-2">
          <label className="block text-xs font-bold text-slate-700">Field Typing Font (Print or Cursive)</label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {CURSIVE_FONT_OPTIONS.map((f) => (
              <button
                type="button"
                key={f.id}
                onClick={() => setSelectedFont(f.id)}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  selectedFont === f.id
                    ? 'border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-100'
                    : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                }`}
              >
                <p className="text-[10px] font-bold text-slate-500">{f.label}</p>
                <p
                  className={`text-sm truncate mt-0.5 ${f.id !== 'sans' ? f.id : ''}`}
                  style={{ color: selectedColor === '#FFFFFF' ? '#475569' : selectedColor }}
                >
                  Sample Text
                </p>
              </button>
            ))}
          </div>
        </div>

        {/* Font Color Selection (All Basic Colors + Custom) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-bold text-slate-700">Field Font Color</label>
            <span className="text-[11px] font-semibold text-slate-500">
              {BASIC_FONT_COLORS.find((c) => c.hex.toUpperCase() === selectedColor.toUpperCase())?.label || selectedColor}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {BASIC_FONT_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                onClick={() => setSelectedColor(c.hex)}
                title={c.label}
                aria-label={`Font color ${c.label}`}
                className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                  selectedColor.toUpperCase() === c.hex.toUpperCase()
                    ? 'scale-115 border-indigo-600 ring-2 ring-indigo-200'
                    : 'border-slate-300 hover:scale-105'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
            <label
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer hover:bg-slate-100"
              title="Pick custom font color"
            >
              <span>Custom</span>
              <input
                type="color"
                value={selectedColor}
                onChange={(e) => setSelectedColor(e.target.value)}
                className="w-4 h-4 border-0 bg-transparent cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* Auto-Saved Printed Name + Auto-Date */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-bold text-slate-700">Saved Name (Auto-fills Name fields)</label>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={autoFillDate}
                onChange={(e) => setAutoFillDate(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-indigo-600"
              />
              <span>Auto-fill Date fields</span>
            </label>
          </div>
          <input
            type="text"
            value={printedNamePreset}
            onChange={(e) => setPrintedNamePreset(e.target.value)}
            placeholder="Your full name (saved automatically for future forms)..."
            className={`w-full min-h-[42px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-indigo-600 ${
              selectedFont !== 'sans' ? selectedFont : ''
            }`}
            style={{ color: selectedColor === '#FFFFFF' ? '#475569' : selectedColor }}
          />
        </div>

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
            onClick={handleApply}
            className="min-h-[42px] px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md transition-all cursor-pointer flex items-center space-x-2"
          >
            <Sparkles className="w-4 h-4" />
            <span>Detect &amp; Fill Fields Now</span>
          </button>
        </div>
      </div>
    </div>
  );
}
