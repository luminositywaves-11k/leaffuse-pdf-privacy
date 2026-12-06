/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { PDFDocument, StandardFonts, rgb, PDFFont } from 'pdf-lib';
import JSZip from 'jszip';

export type ComposerFormat = 'pdf' | 'docx' | 'rtf' | 'txt';
export type ComposerFontFamily =
  | 'sf'
  | 'helvetica'
  | 'arial'
  | 'newyork'
  | 'times'
  | 'georgia'
  | 'playfair'
  | 'oswald'
  | 'courier'
  | 'caveat'
  | 'dancing'
  | 'vibes'
  | 'satisfy';
export type ComposerTextAlign = 'left' | 'center' | 'right' | 'justify';
export type ComposerPageSize = 'letter' | 'a4' | 'legal';
export type ComposerMarginPreset = 'narrow' | 'normal' | 'wide';

export type ComposerFormShapeType = 'square' | 'rectangle' | 'circle' | 'oval';

export interface ComposerFormShape {
  id: string;
  type: ComposerFormShapeType;
  /** Position from top-left of page in PDF points (72pt = 1 inch) */
  xPt: number;
  yPt: number;
  /** Size in PDF points */
  widthPt: number;
  heightPt: number;
  strokeColor: string;
  strokeWidthPt: number;
  fillTransparent: boolean;
  fillColor?: string;
  fillOpacity?: number;
}

export interface ComposerDocumentDraft {
  docId?: string;
  title: string;
  author: string;
  showHeader: boolean;
  format: ComposerFormat;
  folder: string;
  fontFamily: ComposerFontFamily;
  fontSize: number;
  textAlign: ComposerTextAlign;
  lineSpacing: number;
  paragraphSpacing: number;
  marginPreset: ComposerMarginPreset;
  pageSize: ComposerPageSize;
  htmlContent: string;
  plainText: string;
  formShapes?: ComposerFormShape[];
  formTextLeftOffsetPt?: number;
  paginatePages?: boolean;
  updatedAt?: string;
}

export interface ComposerFontOption {
  id: ComposerFontFamily;
  label: string;
  shortLabel: string;
  category: string;
  cssFamily: string;
  docxName: string;
  rtfName: string;
  pdfGroup: 'helvetica' | 'times' | 'courier' | 'script';
  visualScale: number;
}

export const COMPOSER_FONT_OPTIONS: ComposerFontOption[] = [
  {
    id: 'helvetica',
    label: 'Clean Sans (Inter)',
    shortLabel: 'Clean Sans',
    category: 'iOS & Android',
    cssFamily: '"Inter", "Helvetica Neue", Helvetica, Arial, sans-serif',
    docxName: 'Inter',
    rtfName: 'Helvetica',
    pdfGroup: 'helvetica',
    visualScale: 1.0,
  },
  {
    id: 'sf',
    label: 'San Francisco (iOS System)',
    shortLabel: 'San Francisco',
    category: 'iOS Native',
    cssFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", "Inter", sans-serif',
    docxName: 'Helvetica Neue',
    rtfName: 'Helvetica',
    pdfGroup: 'helvetica',
    visualScale: 1.0,
  },
  {
    id: 'arial',
    label: 'Soft Rounded (Nunito)',
    shortLabel: 'Soft Rounded',
    category: 'iOS & Android',
    cssFamily: '"Nunito", "SF Pro Rounded", Arial, sans-serif',
    docxName: 'Nunito',
    rtfName: 'Nunito',
    pdfGroup: 'helvetica',
    visualScale: 1.05,
  },
  {
    id: 'newyork',
    label: 'New York (iOS Book Serif)',
    shortLabel: 'New York Serif',
    category: 'iOS Native',
    cssFamily: '"New York", ui-serif, "Iowan Old Style", "Lora", Georgia, serif',
    docxName: 'Georgia',
    rtfName: 'Georgia',
    pdfGroup: 'times',
    visualScale: 1.03,
  },
  {
    id: 'times',
    label: 'Classic Serif (Lora / Times)',
    shortLabel: 'Classic Serif',
    category: 'iOS & Android',
    cssFamily: '"Lora", "Times New Roman", Times, serif',
    docxName: 'Times New Roman',
    rtfName: 'Times New Roman',
    pdfGroup: 'times',
    visualScale: 1.02,
  },
  {
    id: 'georgia',
    label: 'Georgia (iOS Classic)',
    shortLabel: 'Georgia',
    category: 'iOS & Desktop',
    cssFamily: 'Georgia, "Playfair Display", "Times New Roman", serif',
    docxName: 'Georgia',
    rtfName: 'Georgia',
    pdfGroup: 'times',
    visualScale: 1.04,
  },
  {
    id: 'playfair',
    label: 'Editorial Serif (Playfair)',
    shortLabel: 'Editorial Serif',
    category: 'iOS & Android',
    cssFamily: '"Playfair Display", Georgia, serif',
    docxName: 'Playfair Display',
    rtfName: 'Playfair Display',
    pdfGroup: 'times',
    visualScale: 1.08,
  },
  {
    id: 'oswald',
    label: 'Tall Condensed (Oswald)',
    shortLabel: 'Tall Condensed',
    category: 'iOS & Android',
    cssFamily: '"Oswald", "Helvetica Neue Condensed Bold", Impact, sans-serif',
    docxName: 'Oswald',
    rtfName: 'Oswald',
    pdfGroup: 'helvetica',
    visualScale: 1.1,
  },
  {
    id: 'courier',
    label: 'Typewriter (Courier / Mono)',
    shortLabel: 'Typewriter',
    category: 'iOS & Android',
    cssFamily: '"JetBrains Mono", "Courier New", Courier, monospace',
    docxName: 'Courier New',
    rtfName: 'Courier New',
    pdfGroup: 'courier',
    visualScale: 0.96,
  },
  {
    id: 'caveat',
    label: 'Handwriting (Caveat)',
    shortLabel: 'Handwriting',
    category: 'iOS & Android',
    cssFamily: '"Caveat", "Bradley Hand", cursive',
    docxName: 'Caveat',
    rtfName: 'Caveat',
    pdfGroup: 'script',
    visualScale: 1.36,
  },
  {
    id: 'dancing',
    label: 'Cursive Script (Dancing)',
    shortLabel: 'Cursive Script',
    category: 'iOS & Android',
    cssFamily: '"Dancing Script", "Snell Roundhand", cursive',
    docxName: 'Dancing Script',
    rtfName: 'Dancing Script',
    pdfGroup: 'script',
    visualScale: 1.28,
  },
  {
    id: 'vibes',
    label: 'Calligraphy (Great Vibes)',
    shortLabel: 'Calligraphy Vibes',
    category: 'iOS & Android',
    cssFamily: '"Great Vibes", cursive',
    docxName: 'Great Vibes',
    rtfName: 'Great Vibes',
    pdfGroup: 'script',
    visualScale: 1.34,
  },
  {
    id: 'satisfy',
    label: 'Smooth Cursive (Satisfy)',
    shortLabel: 'Satisfy Script',
    category: 'iOS & Android',
    cssFamily: '"Satisfy", cursive',
    docxName: 'Satisfy',
    rtfName: 'Satisfy',
    pdfGroup: 'script',
    visualScale: 1.3,
  },
];

export function resolveComposerFontByCss(rawFont?: string | null): ComposerFontFamily | undefined {
  if (!rawFont) return undefined;
  const lower = rawFont.toLowerCase();
  if (lower.includes('vibes') || lower.includes('great vibes')) return 'vibes';
  if (lower.includes('satisfy')) return 'satisfy';
  if (lower.includes('caveat') || lower.includes('bradley')) return 'caveat';
  if (lower.includes('dancing') || lower.includes('snell')) return 'dancing';
  if (lower.includes('oswald')) return 'oswald';
  if (lower.includes('playfair')) return 'playfair';
  if (lower.includes('new york') || lower.includes('iowan')) return 'newyork';
  if (lower.includes('georgia')) return 'georgia';
  if (lower.includes('lora') || lower.includes('times')) return 'times';
  if (lower.includes('jetbrains') || lower.includes('courier') || lower.includes('mono')) return 'courier';
  if (lower.includes('nunito') || lower.includes('arial')) return 'arial';
  if (lower.includes('sf pro') || lower.includes('-apple-system')) return 'sf';
  if (lower.includes('inter') || lower.includes('helvetica')) return 'helvetica';
  return undefined;
}

export const COMPOSER_PAGE_DIMENSIONS: Record<
  ComposerPageSize,
  { widthPt: number; heightPt: number; label: string; widthTwips: number; heightTwips: number }
> = {
  letter: { widthPt: 612, heightPt: 792, label: 'US Letter (8.5 × 11")', widthTwips: 12240, heightTwips: 15840 },
  a4: { widthPt: 595.28, heightPt: 841.89, label: 'A4 (210 × 297 mm)', widthTwips: 11906, heightTwips: 16838 },
  legal: { widthPt: 612, heightPt: 1008, label: 'US Legal (8.5 × 14")', widthTwips: 12240, heightTwips: 20160 },
};

export const COMPOSER_MARGINS: Record<
  ComposerMarginPreset,
  { pt: number; px: number; twips: number; label: string }
> = {
  narrow: { pt: 36, px: 28, twips: 720, label: 'Narrow (0.5")' },
  normal: { pt: 72, px: 56, twips: 1440, label: 'Normal (1.0")' },
  wide: { pt: 90, px: 76, twips: 1800, label: 'Wide (1.25")' },
};

export interface ParsedTextRun {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: [number, number, number];
  sizeOverride?: number;
  fontId?: ComposerFontFamily;
}

export interface ParsedComposerBlock {
  type: 'paragraph' | 'heading1' | 'heading2' | 'bullet' | 'numbered' | 'page-break';
  align: ComposerTextAlign;
  listIndex?: number;
  indentLevel: number;
  runs: ParsedTextRun[];
}

const NAMED_BASIC_COLORS: Record<string, [number, number, number]> = {
  black: [0.06, 0.09, 0.16],
  white: [1, 1, 1],
  gray: [0.39, 0.45, 0.55],
  grey: [0.39, 0.45, 0.55],
  red: [0.86, 0.15, 0.15],
  orange: [0.92, 0.35, 0.05],
  yellow: [0.79, 0.54, 0.02],
  green: [0.09, 0.64, 0.29],
  teal: [0.03, 0.57, 0.7],
  cyan: [0.03, 0.57, 0.7],
  blue: [0.15, 0.39, 0.92],
  navy: [0.12, 0.23, 0.54],
  purple: [0.49, 0.23, 0.93],
  pink: [0.86, 0.15, 0.47],
  magenta: [0.86, 0.15, 0.47],
  brown: [0.57, 0.25, 0.05],
};

function parseCssColorToRgb(colorStr: string | null | undefined): [number, number, number] {
  if (!colorStr) return [0.09, 0.11, 0.16];
  const s = colorStr.trim().toLowerCase();
  if (NAMED_BASIC_COLORS[s]) return NAMED_BASIC_COLORS[s];
  const hexMatch = s.match(/^#([0-9a-f]{6})$/i);
  if (hexMatch) {
    const n = parseInt(hexMatch[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const hex3Match = s.match(/^#([0-9a-f]{3})$/i);
  if (hex3Match) {
    const h = hex3Match[1];
    return [
      parseInt(h[0] + h[0], 16) / 255,
      parseInt(h[1] + h[1], 16) / 255,
      parseInt(h[2] + h[2], 16) / 255,
    ];
  }
  const rgbMatch = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    return [
      Math.min(255, Number(rgbMatch[1])) / 255,
      Math.min(255, Number(rgbMatch[2])) / 255,
      Math.min(255, Number(rgbMatch[3])) / 255,
    ];
  }
  return [0.09, 0.11, 0.16];
}

function rgbTupleToHex(c: [number, number, number]): string {
  const toHex = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, '0');
  return `${toHex(c[0])}${toHex(c[1])}${toHex(c[2])}`.toUpperCase();
}

function sanitizePdfText(str: string): string {
  return str
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/\t/g, '    ')
    .replace(/[^\x20-\x7e\xa0-\xff]/g, ' ');
}

function extractAlign(el: HTMLElement, fallback: ComposerTextAlign): ComposerTextAlign {
  const inlineAlign = (el.style?.textAlign || el.getAttribute('align') || '').toLowerCase();
  if (inlineAlign === 'center' || inlineAlign === 'right' || inlineAlign === 'justify' || inlineAlign === 'left') {
    return inlineAlign;
  }
  return fallback;
}

/**
 * Safely parses editor HTML into structured blocks & styled inline runs for PDF/DOCX/RTF export.
 */
export function parseComposerHtmlToBlocks(
  htmlContent: string,
  plainTextFallback: string,
  defaultAlign: ComposerTextAlign
): ParsedComposerBlock[] {
  const blocks: ParsedComposerBlock[] = [];

  if (typeof DOMParser === 'undefined' || !htmlContent || !htmlContent.trim()) {
    const lines = (plainTextFallback || '').split('\n');
    for (const line of lines) {
      if (line.trim() === '---PAGE BREAK---') {
        blocks.push({ type: 'page-break', align: defaultAlign, indentLevel: 0, runs: [] });
      } else {
        blocks.push({
          type: 'paragraph',
          align: defaultAlign,
          indentLevel: 0,
          runs: [{ text: line, bold: false, italic: false, underline: false, color: [0.09, 0.11, 0.16] }],
        });
      }
    }
    return blocks;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${htmlContent}</div>`, 'text/html');
  const root = doc.body.firstElementChild as HTMLElement | null;
  if (!root) return blocks;

  const collectRuns = (
    node: Node,
    style: {
      bold: boolean;
      italic: boolean;
      underline: boolean;
      color: [number, number, number];
      sizeOverride?: number;
      fontId?: ComposerFontFamily;
    }
  ): ParsedTextRun[] => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.textContent || '';
      if (!txt) return [];
      return [{ text: txt, ...style }];
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return [];
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === 'br') {
      return [{ text: '\n', ...style }];
    }
    const nextStyle = { ...style };
    if (tag === 'b' || tag === 'strong' || el.style?.fontWeight === 'bold' || Number(el.style?.fontWeight) >= 600) {
      nextStyle.bold = true;
    }
    if (tag === 'i' || tag === 'em' || el.style?.fontStyle === 'italic') {
      nextStyle.italic = true;
    }
    if (tag === 'u' || (el.style?.textDecoration || '').includes('underline')) {
      nextStyle.underline = true;
    }
    if (el.style?.color) {
      nextStyle.color = parseCssColorToRgb(el.style.color);
    } else if (tag === 'font' && el.getAttribute('color')) {
      nextStyle.color = parseCssColorToRgb(el.getAttribute('color'));
    }
    const dataFontId = el.getAttribute('data-font-id') as ComposerFontFamily | null;
    if (dataFontId && COMPOSER_FONT_OPTIONS.some((f) => f.id === dataFontId)) {
      nextStyle.fontId = dataFontId;
    } else if (el.style?.fontFamily) {
      const matched = resolveComposerFontByCss(el.style.fontFamily);
      if (matched) nextStyle.fontId = matched;
    } else if (tag === 'font' && el.getAttribute('face')) {
      const matched = resolveComposerFontByCss(el.getAttribute('face'));
      if (matched) nextStyle.fontId = matched;
    }
    const out: ParsedTextRun[] = [];
    el.childNodes.forEach((child) => {
      out.push(...collectRuns(child, nextStyle));
    });
    return out;
  };

  const pushRunsAsParagraphs = (
    runs: ParsedTextRun[],
    type: ParsedComposerBlock['type'],
    align: ComposerTextAlign,
    indentLevel: number,
    listIndex?: number
  ) => {
    // Split any embedded '\n' from <br> into separate blocks while preserving formatting
    let currentRuns: ParsedTextRun[] = [];
    for (const run of runs) {
      if (!run.text.includes('\n')) {
        currentRuns.push(run);
      } else {
        const parts = run.text.split('\n');
        parts.forEach((part, idx) => {
          if (part.length > 0) {
            currentRuns.push({ ...run, text: part });
          }
          if (idx < parts.length - 1) {
            blocks.push({ type, align, indentLevel, listIndex, runs: currentRuns });
            currentRuns = [];
          }
        });
      }
    }
    blocks.push({ type, align, indentLevel, listIndex, runs: currentRuns });
  };

  const defaultRunStyle = {
    bold: false,
    italic: false,
    underline: false,
    color: [0.09, 0.11, 0.16] as [number, number, number],
  };

  const walkBlockChildren = (container: HTMLElement, inheritedAlign: ComposerTextAlign, indentLevel: number) => {
    let inlineBuffer: ParsedTextRun[] = [];
    const flushInline = () => {
      if (inlineBuffer.length > 0) {
        pushRunsAsParagraphs(inlineBuffer, 'paragraph', inheritedAlign, indentLevel);
        inlineBuffer = [];
      }
    };

    container.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const txt = child.textContent || '';
        if (txt.length > 0) {
          inlineBuffer.push({ text: txt, ...defaultRunStyle });
        }
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return;
      const el = child as HTMLElement;
      const tag = el.tagName.toLowerCase();

      if (tag === 'hr' || el.getAttribute('data-page-break') === 'true') {
        flushInline();
        blocks.push({ type: 'page-break', align: inheritedAlign, indentLevel: 0, runs: [] });
        return;
      }

      if (tag === 'ul' || tag === 'ol') {
        flushInline();
        let idx = 1;
        el.childNodes.forEach((liNode) => {
          if (liNode.nodeType !== Node.ELEMENT_NODE) return;
          const liEl = liNode as HTMLElement;
          if (liEl.tagName.toLowerCase() === 'li') {
            const align = extractAlign(liEl, inheritedAlign);
            const runs = collectRuns(liEl, defaultRunStyle);
            pushRunsAsParagraphs(
              runs,
              tag === 'ol' ? 'numbered' : 'bullet',
              align,
              indentLevel + 1,
              tag === 'ol' ? idx++ : undefined
            );
          }
        });
        return;
      }

      if (tag === 'blockquote') {
        flushInline();
        walkBlockChildren(el, extractAlign(el, inheritedAlign), indentLevel + 1);
        return;
      }

      if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'p' || tag === 'div') {
        flushInline();
        const blockAlign = extractAlign(el, inheritedAlign);
        // Check if this div wraps nested block elements
        const hasBlockChildren = Array.from(el.children).some((c) =>
          ['div', 'p', 'h1', 'h2', 'h3', 'ul', 'ol', 'hr', 'blockquote'].includes(c.tagName.toLowerCase())
        );
        if (tag === 'div' && hasBlockChildren) {
          walkBlockChildren(el, blockAlign, indentLevel);
          return;
        }
        const blockType: ParsedComposerBlock['type'] =
          tag === 'h1' ? 'heading1' : tag === 'h2' || tag === 'h3' ? 'heading2' : 'paragraph';
        const baseStyle =
          blockType === 'heading1' || blockType === 'heading2'
            ? { ...defaultRunStyle, bold: true }
            : defaultRunStyle;
        const runs = collectRuns(el, baseStyle);
        pushRunsAsParagraphs(runs, blockType, blockAlign, indentLevel);
        return;
      }

      if (tag === 'br') {
        inlineBuffer.push({ text: '\n', ...defaultRunStyle });
        return;
      }

      // Inline formatting element (b, i, u, span, strong, em, font)
      inlineBuffer.push(...collectRuns(el, defaultRunStyle));
    });

    flushInline();
  };

  walkBlockChildren(root, defaultAlign, 0);
  return blocks;
}

/**
 * Generates a real, high-fidelity formatted PDF, DOCX, RTF, or TXT from the live Blank White Page Composer.
 */
export async function buildComposedDocumentFile(draft: ComposerDocumentDraft): Promise<{
  blob: Blob;
  filename: string;
  mimeType: string;
  pageCount: number;
  plainText: string;
  pageTexts: string[];
}> {
  const cleanTitle = (draft.title.trim() || `Untitled_Document_${new Date().toISOString().slice(0, 10)}`).replace(
    /[/\\?%*:|"<>]/g,
    '_'
  );
  const ext = draft.format;
  const filename = cleanTitle.toLowerCase().endsWith(`.${ext}`) ? cleanTitle : `${cleanTitle}.${ext}`;
  const blocks = parseComposerHtmlToBlocks(draft.htmlContent, draft.plainText, draft.textAlign);
  const plainText = draft.plainText || blocks.map((b) => b.runs.map((r) => r.text).join('')).join('\n');

  if (ext === 'txt') {
    const header =
      draft.showHeader && draft.title.trim()
        ? `${draft.title.trim()}${draft.author.trim() ? `\n${draft.author.trim()}` : ''}\n${'─'.repeat(40)}\n\n`
        : '';
    const fullTxt = `${header}${plainText}`;
    const pageTexts: string[] = [];
    if (!fullTxt) {
      pageTexts.push('');
    } else {
      for (let i = 0; i < fullTxt.length; i += 2600) {
        pageTexts.push(fullTxt.slice(i, i + 2600));
      }
    }
    const blob = new Blob([fullTxt], { type: 'text/plain;charset=utf-8' });
    return {
      blob,
      filename,
      mimeType: 'text/plain',
      pageCount: Math.max(1, pageTexts.length),
      plainText,
      pageTexts,
    };
  }

  if (ext === 'rtf') {
    const fontInfo = COMPOSER_FONT_OPTIONS.find((f) => f.id === draft.fontFamily) || COMPOSER_FONT_OPTIONS[0];
    const marginInfo = COMPOSER_MARGINS[draft.marginPreset] || COMPOSER_MARGINS.normal;
    const pageInfo = COMPOSER_PAGE_DIMENSIONS[draft.pageSize] || COMPOSER_PAGE_DIMENSIONS.letter;
    const rtfEscape = (s: string) =>
      s
        .replace(/\\/g, '\\\\')
        .replace(/\{/g, '\\{')
        .replace(/\}/g, '\\}')
        .replace(/[^\x20-\x7e]/g, (ch) => `\\u${ch.charCodeAt(0)}?`);
    const alignCode = (a: ComposerTextAlign) =>
      a === 'center' ? '\\qc' : a === 'right' ? '\\qr' : a === 'justify' ? '\\qj' : '\\ql';
    const slTwips = Math.round(draft.lineSpacing * 240);
    const saTwips = Math.round(draft.paragraphSpacing * 20);
    const bodyParts: string[] = [];

    if (draft.showHeader && draft.title.trim()) {
      bodyParts.push(`{\\pard\\sa160\\b\\fs${Math.round((draft.fontSize + 8) * 2)} ${rtfEscape(draft.title.trim())}\\par}`);
      if (draft.author.trim()) {
        bodyParts.push(`{\\pard\\sa200\\i\\fs${Math.round(draft.fontSize * 2)} ${rtfEscape(draft.author.trim())}\\par}`);
      }
    }

    // Build RTF color table so every colored font run exports faithfully to .rtf
    const rtfColorEntries: string[] = [];
    const rtfColorIndexMap = new Map<string, number>();
    const getRtfColorIdx = (tuple: [number, number, number]): number => {
      const r = Math.max(0, Math.min(255, Math.round(tuple[0] * 255)));
      const g = Math.max(0, Math.min(255, Math.round(tuple[1] * 255)));
      const b = Math.max(0, Math.min(255, Math.round(tuple[2] * 255)));
      const key = `${r},${g},${b}`;
      const existingIdx = rtfColorIndexMap.get(key);
      if (existingIdx !== undefined) return existingIdx;
      const nextIdx = rtfColorEntries.length + 1; // 1-based because colortbl starts with auto ';'
      rtfColorEntries.push(`\\red${r}\\green${g}\\blue${b};`);
      rtfColorIndexMap.set(key, nextIdx);
      return nextIdx;
    };

    for (const block of blocks) {
      if (block.type === 'page-break') {
        bodyParts.push('\\page ');
        continue;
      }
      const fsHalfPts =
        block.type === 'heading1'
          ? Math.round((draft.fontSize + 6) * 2)
          : block.type === 'heading2'
          ? Math.round((draft.fontSize + 3) * 2)
          : Math.round(draft.fontSize * 2);
      const prefix =
        block.type === 'bullet' ? '\\bullet  ' : block.type === 'numbered' ? `${block.listIndex || 1}. ` : '';
      const liTwips = block.indentLevel * 360 + Math.round((draft.formTextLeftOffsetPt || 0) * 20);
      const runStr = block.runs
        .map((r) => {
          const cfIdx = getRtfColorIdx(r.color);
          const open = `\\cf${cfIdx}${r.bold ? '\\b' : ''}${r.italic ? '\\i' : ''}${r.underline ? '\\ul' : ''}`;
          const close = `${r.underline ? '\\ulnone' : ''}${r.italic ? '\\i0' : ''}${r.bold ? '\\b0' : ''}`;
          return `${open} ${rtfEscape(r.text)}${close}`;
        })
        .join('');
      bodyParts.push(
        `{\\pard${alignCode(block.align)}\\li${liTwips}\\sl${slTwips}\\slmult1\\sa${saTwips}\\fs${fsHalfPts} ${prefix}${runStr}\\par}`
      );
    }

    const colorTbl = `{\\colortbl;${rtfColorEntries.join('')}}`;
    const rtf = `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 ${fontInfo.rtfName};}}${colorTbl}\\paperw${pageInfo.widthTwips}\\paperh${pageInfo.heightTwips}\\margl${marginInfo.twips}\\margr${marginInfo.twips}\\margt${marginInfo.twips}\\margb${marginInfo.twips}\n${bodyParts.join('\n')}\n}`;
    const blob = new Blob([rtf], { type: 'application/rtf' });
    const rtfPages: string[] = [''];
    for (const block of blocks) {
      if (block.type === 'page-break') {
        rtfPages.push('');
      } else {
        const line = block.runs.map((r) => r.text).join('');
        rtfPages[rtfPages.length - 1] = rtfPages[rtfPages.length - 1]
          ? `${rtfPages[rtfPages.length - 1]}\n${line}`
          : line;
      }
    }
    return {
      blob,
      filename,
      mimeType: 'application/rtf',
      pageCount: Math.max(1, rtfPages.length),
      plainText,
      pageTexts: rtfPages,
    };
  }

  if (ext === 'docx') {
    const fontInfo = COMPOSER_FONT_OPTIONS.find((f) => f.id === draft.fontFamily) || COMPOSER_FONT_OPTIONS[0];
    const marginInfo = COMPOSER_MARGINS[draft.marginPreset] || COMPOSER_MARGINS.normal;
    const pageInfo = COMPOSER_PAGE_DIMENSIONS[draft.pageSize] || COMPOSER_PAGE_DIMENSIONS.letter;
    const xmlEsc = (s: string) =>
      s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
    const docxAlign = (a: ComposerTextAlign) => (a === 'justify' ? 'both' : a);
    const lineVal = Math.round(draft.lineSpacing * 240);
    const afterVal = Math.round(draft.paragraphSpacing * 20);
    const paragraphsXml: string[] = [];

    if (draft.showHeader && draft.title.trim()) {
      paragraphsXml.push(
        `<w:p><w:pPr><w:spacing w:after="160" w:line="${lineVal}" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="${fontInfo.docxName}" w:hAnsi="${fontInfo.docxName}"/><w:b/><w:sz w:val="${Math.round((draft.fontSize + 8) * 2)}"/></w:rPr><w:t xml:space="preserve">${xmlEsc(draft.title.trim())}</w:t></w:r></w:p>`
      );
      if (draft.author.trim()) {
        paragraphsXml.push(
          `<w:p><w:pPr><w:spacing w:after="240" w:line="${lineVal}" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="${fontInfo.docxName}" w:hAnsi="${fontInfo.docxName}"/><w:i/><w:color w:val="64748B"/><w:sz w:val="${Math.round(draft.fontSize * 2)}"/></w:rPr><w:t xml:space="preserve">${xmlEsc(draft.author.trim())}</w:t></w:r></w:p>`
        );
      }
    }

    for (const block of blocks) {
      if (block.type === 'page-break') {
        paragraphsXml.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
        continue;
      }
      const szHalfPts =
        block.type === 'heading1'
          ? Math.round((draft.fontSize + 6) * 2)
          : block.type === 'heading2'
          ? Math.round((draft.fontSize + 3) * 2)
          : Math.round(draft.fontSize * 2);
      const totalLeftTwips = block.indentLevel * 360 + Math.round((draft.formTextLeftOffsetPt || 0) * 20);
      const indentAttr = totalLeftTwips > 0 ? `<w:ind w:left="${totalLeftTwips}"/>` : '';
      const prefix =
        block.type === 'bullet' ? '• ' : block.type === 'numbered' ? `${block.listIndex || 1}. ` : '';
      const runs = block.runs.length > 0 ? block.runs : [{ text: '', bold: false, italic: false, underline: false, color: [0.09, 0.11, 0.16] as [number, number, number] }];
      const runsXml = runs
        .map((r, rIdx) => {
          const textVal = (rIdx === 0 ? prefix : '') + r.text;
          const colorHex = rgbTupleToHex(r.color);
          const runFontInfo =
            (r.fontId ? COMPOSER_FONT_OPTIONS.find((f) => f.id === r.fontId) : null) || fontInfo;
          return `<w:r><w:rPr><w:rFonts w:ascii="${runFontInfo.docxName}" w:hAnsi="${runFontInfo.docxName}"/>${r.bold ? '<w:b/>' : ''}${r.italic ? '<w:i/>' : ''}${r.underline ? '<w:u w:val="single"/>' : ''}<w:color w:val="${colorHex}"/><w:sz w:val="${szHalfPts}"/></w:rPr><w:t xml:space="preserve">${xmlEsc(textVal)}</w:t></w:r>`;
        })
        .join('');
      paragraphsXml.push(
        `<w:p><w:pPr><w:jc w:val="${docxAlign(block.align)}"/>${indentAttr}<w:spacing w:after="${afterVal}" w:line="${lineVal}" w:lineRule="auto"/></w:pPr>${runsXml}</w:p>`
      );
    }

    const zip = new JSZip();
    zip.file(
      '[Content_Types].xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
    );
    zip.file(
      '_rels/.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
    );
    zip.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphsXml.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="${pageInfo.widthTwips}" w:h="${pageInfo.heightTwips}"/>
      <w:pgMar w:top="${marginInfo.twips}" w:right="${marginInfo.twips}" w:bottom="${marginInfo.twips}" w:left="${marginInfo.twips}"/>
    </w:sectPr>
  </w:body>
</w:document>`
    );

    const docxBytes = await zip.generateAsync({ type: 'uint8array' });
    const mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const blob = new Blob([docxBytes.buffer as ArrayBuffer], { type: mimeType });
    const docxPages: string[] = [''];
    for (const block of blocks) {
      if (block.type === 'page-break') {
        docxPages.push('');
      } else {
        const line = block.runs.map((r) => r.text).join('');
        docxPages[docxPages.length - 1] = docxPages[docxPages.length - 1]
          ? `${docxPages[docxPages.length - 1]}\n${line}`
          : line;
      }
    }
    return {
      blob,
      filename,
      mimeType,
      pageCount: Math.max(1, docxPages.length),
      plainText,
      pageTexts: docxPages,
    };
  }

  // HIGH-FIDELITY VECTOR PDF EXPORT (pdf-lib)
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(draft.title.trim() || filename);
  if (draft.author.trim()) {
    pdfDoc.setAuthor(draft.author.trim());
  }

  const fontInfo = COMPOSER_FONT_OPTIONS.find((f) => f.id === draft.fontFamily) || COMPOSER_FONT_OPTIONS[0];
  const pdfFontCache: Partial<Record<'helvetica' | 'times' | 'courier' | 'script', { regular: PDFFont; bold: PDFFont; italic: PDFFont; boldItalic: PDFFont }>> = {};

  const getPdfFontFamilySet = async (group: 'helvetica' | 'times' | 'courier' | 'script') => {
    const cached = pdfFontCache[group];
    if (cached) return cached;
    let set: { regular: PDFFont; bold: PDFFont; italic: PDFFont; boldItalic: PDFFont };
    if (group === 'times') {
      set = {
        regular: await pdfDoc.embedFont(StandardFonts.TimesRoman),
        bold: await pdfDoc.embedFont(StandardFonts.TimesRomanBold),
        italic: await pdfDoc.embedFont(StandardFonts.TimesRomanItalic),
        boldItalic: await pdfDoc.embedFont(StandardFonts.TimesRomanBoldItalic),
      };
    } else if (group === 'script') {
      // Flowing slanted serif representation for handwriting/cursive in standard PDF fonts
      const italic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);
      const boldItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanBoldItalic);
      set = {
        regular: italic,
        bold: boldItalic,
        italic,
        boldItalic,
      };
    } else if (group === 'courier') {
      set = {
        regular: await pdfDoc.embedFont(StandardFonts.Courier),
        bold: await pdfDoc.embedFont(StandardFonts.CourierBold),
        italic: await pdfDoc.embedFont(StandardFonts.CourierOblique),
        boldItalic: await pdfDoc.embedFont(StandardFonts.CourierBoldOblique),
      };
    } else {
      set = {
        regular: await pdfDoc.embedFont(StandardFonts.Helvetica),
        bold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
        italic: await pdfDoc.embedFont(StandardFonts.HelveticaOblique),
        boldItalic: await pdfDoc.embedFont(StandardFonts.HelveticaBoldOblique),
      };
    }
    pdfFontCache[group] = set;
    return set;
  };

  const defaultFontSet = await getPdfFontFamilySet(fontInfo.pdfGroup);
  const regularFont = defaultFontSet.regular;
  const boldFont = defaultFontSet.bold;
  const italicFont = defaultFontSet.italic;

  // Preload any inline font groups used in runs
  const inlineGroupsNeeded = new Set<'helvetica' | 'times' | 'courier' | 'script'>();
  for (const b of blocks) {
    for (const r of b.runs) {
      if (r.fontId) {
        const opt = COMPOSER_FONT_OPTIONS.find((f) => f.id === r.fontId);
        if (opt) inlineGroupsNeeded.add(opt.pdfGroup);
      }
    }
  }
  for (const grp of inlineGroupsNeeded) {
    await getPdfFontFamilySet(grp);
  }

  const pickFont = (bold: boolean, italic: boolean, runFontId?: ComposerFontFamily): PDFFont => {
    const runOpt = runFontId ? COMPOSER_FONT_OPTIONS.find((f) => f.id === runFontId) : undefined;
    const set = (runOpt && pdfFontCache[runOpt.pdfGroup]) || defaultFontSet;
    if (bold && italic) return set.boldItalic;
    if (bold) return set.bold;
    if (italic) return set.italic;
    return set.regular;
  };

  const pageDim = COMPOSER_PAGE_DIMENSIONS[draft.pageSize] || COMPOSER_PAGE_DIMENSIONS.letter;
  const marginPt = (COMPOSER_MARGINS[draft.marginPreset] || COMPOSER_MARGINS.normal).pt;
  const formOffsetPt = Math.max(0, Number(draft.formTextLeftOffsetPt) || 0);
  const usableWidth = pageDim.widthPt - marginPt * 2;

  let page = pdfDoc.addPage([pageDim.widthPt, pageDim.heightPt]);
  let cursorY = pageDim.heightPt - marginPt;
  const pdfPageLines: string[][] = [[]];

  const appendPageLineText = (txt: string) => {
    const clean = txt.trim();
    if (!clean) return;
    pdfPageLines[pdfPageLines.length - 1].push(clean);
  };

  const startNewPage = () => {
    page = pdfDoc.addPage([pageDim.widthPt, pageDim.heightPt]);
    cursorY = pageDim.heightPt - marginPt;
    pdfPageLines.push([]);
  };

  // Optional header block (only drawn if user enabled Show Header) with full word-wrapping
  const wrapHeaderText = (raw: string, font: PDFFont, size: number, maxW: number): string[] => {
    const clean = sanitizePdfText(raw).trim();
    if (!clean) return [];
    const words = clean.split(/\s+/);
    const outLines: string[] = [];
    let cur = '';
    for (const word of words) {
      const candidate = cur ? `${cur} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxW) {
        cur = candidate;
      } else {
        if (cur) outLines.push(cur);
        if (font.widthOfTextAtSize(word, size) <= maxW) {
          cur = word;
        } else {
          let part = '';
          for (const ch of word) {
            if (font.widthOfTextAtSize(part + ch, size) > maxW && part) {
              outLines.push(part);
              part = ch;
            } else {
              part += ch;
            }
          }
          cur = part;
        }
      }
    }
    if (cur) outLines.push(cur);
    return outLines;
  };

  if (draft.showHeader && draft.title.trim()) {
    const titleSize = Math.min(26, draft.fontSize + 7);
    const titleLines = wrapHeaderText(draft.title.trim(), boldFont, titleSize, usableWidth);
    for (const tLine of titleLines) {
      if (cursorY - titleSize - 4 < marginPt) startNewPage();
      cursorY -= titleSize + 3;
      page.drawText(tLine, {
        x: marginPt,
        y: cursorY,
        size: titleSize,
        font: boldFont,
        color: rgb(0.06, 0.09, 0.16),
      });
      appendPageLineText(tLine);
    }
    if (draft.author.trim()) {
      const authSize = Math.max(10, draft.fontSize - 1);
      const authLines = wrapHeaderText(draft.author.trim(), italicFont, authSize, usableWidth);
      cursorY -= 4;
      for (const aLine of authLines) {
        if (cursorY - authSize - 4 < marginPt) startNewPage();
        cursorY -= authSize + 3;
        page.drawText(aLine, {
          x: marginPt,
          y: cursorY,
          size: authSize,
          font: italicFont,
          color: rgb(0.38, 0.44, 0.54),
        });
        appendPageLineText(aLine);
      }
    }
    cursorY -= 10;
    page.drawLine({
      start: { x: marginPt, y: cursorY },
      end: { x: pageDim.widthPt - marginPt, y: cursorY },
      thickness: 0.75,
      color: rgb(0.82, 0.85, 0.9),
    });
    cursorY -= 16;
  }

  interface WordToken {
    text: string;
    isSpace: boolean;
    font: PDFFont;
    size: number;
    underline: boolean;
    color: [number, number, number];
    width: number;
  }

  for (const block of blocks) {
    if (block.type === 'page-break') {
      startNewPage();
      continue;
    }

    const baseSize =
      block.type === 'heading1'
        ? Math.min(32, draft.fontSize + 6)
        : block.type === 'heading2'
        ? Math.min(26, draft.fontSize + 3)
        : draft.fontSize;
    const lineHeight = baseSize * Math.max(1.0, draft.lineSpacing);
    const indentPx = block.indentLevel * 18;
    const blockX = marginPt + formOffsetPt + indentPx;
    const maxLineWidth = Math.max(120, usableWidth - formOffsetPt - indentPx);

    // Empty line / spacer paragraph
    const combinedRaw = block.runs.map((r) => r.text).join('');
    if (!combinedRaw.trim()) {
      cursorY -= lineHeight;
      if (cursorY < marginPt) {
        startNewPage();
      }
      continue;
    }

    const tokens: WordToken[] = [];
    if (block.type === 'bullet' || block.type === 'numbered') {
      const marker = block.type === 'bullet' ? '• ' : `${block.listIndex || 1}. `;
      const safeMarker = sanitizePdfText(marker);
      tokens.push({
        text: safeMarker,
        isSpace: false,
        font: boldFont,
        size: baseSize,
        underline: false,
        color: [0.09, 0.11, 0.16],
        width: boldFont.widthOfTextAtSize(safeMarker, baseSize),
      });
    }

    for (const run of block.runs) {
      const safe = sanitizePdfText(run.text);
      const font = pickFont(
        run.bold || block.type === 'heading1' || block.type === 'heading2',
        run.italic,
        run.fontId
      );
      const parts = safe.split(/(\s+)/).filter((p) => p.length > 0);
      for (const part of parts) {
        const isSpace = /^\s+$/.test(part);
        const w = font.widthOfTextAtSize(part, baseSize);
        if (!isSpace && w > maxLineWidth) {
          // Break very long unspaced words cleanly
          let chunk = '';
          for (const ch of part) {
            const test = chunk + ch;
            if (font.widthOfTextAtSize(test, baseSize) > maxLineWidth && chunk.length > 0) {
              tokens.push({
                text: chunk,
                isSpace: false,
                font,
                size: baseSize,
                underline: run.underline,
                color: run.color,
                width: font.widthOfTextAtSize(chunk, baseSize),
              });
              chunk = ch;
            } else {
              chunk = test;
            }
          }
          if (chunk) {
            tokens.push({
              text: chunk,
              isSpace: false,
              font,
              size: baseSize,
              underline: run.underline,
              color: run.color,
              width: font.widthOfTextAtSize(chunk, baseSize),
            });
          }
        } else {
          tokens.push({
            text: part,
            isSpace,
            font,
            size: baseSize,
            underline: run.underline,
            color: run.color,
            width: w,
          });
        }
      }
    }

    // Wrap tokens into lines
    const wrappedLines: WordToken[][] = [];
    let currentLine: WordToken[] = [];
    let currentLineWidth = 0;

    for (const tok of tokens) {
      if (currentLine.length === 0 && tok.isSpace) continue;
      if (currentLine.length > 0 && currentLineWidth + tok.width > maxLineWidth) {
        while (currentLine.length > 0 && currentLine[currentLine.length - 1].isSpace) {
          currentLine.pop();
        }
        wrappedLines.push(currentLine);
        currentLine = tok.isSpace ? [] : [tok];
        currentLineWidth = tok.isSpace ? 0 : tok.width;
      } else {
        currentLine.push(tok);
        currentLineWidth += tok.width;
      }
    }
    if (currentLine.length > 0) {
      while (currentLine.length > 0 && currentLine[currentLine.length - 1].isSpace) {
        currentLine.pop();
      }
      if (currentLine.length > 0) wrappedLines.push(currentLine);
    }

    // Draw each wrapped line with exact alignment
    wrappedLines.forEach((lineTokens, lineIdx) => {
      if (cursorY - lineHeight < marginPt) {
        startNewPage();
      }
      cursorY -= baseSize;

      const totalWidth = lineTokens.reduce((sum, t) => sum + t.width, 0);
      const isLastLine = lineIdx === wrappedLines.length - 1;
      const spaceTokensCount = lineTokens.filter((t) => t.isSpace).length;

      let x = blockX;
      let extraSpacePerGap = 0;

      if (block.align === 'center') {
        x = blockX + Math.max(0, (maxLineWidth - totalWidth) / 2);
      } else if (block.align === 'right') {
        x = blockX + Math.max(0, maxLineWidth - totalWidth);
      } else if (block.align === 'justify' && !isLastLine && spaceTokensCount > 0) {
        extraSpacePerGap = Math.max(0, (maxLineWidth - totalWidth) / spaceTokensCount);
      }

      const drawnParts: string[] = [];
      for (const tok of lineTokens) {
        if (tok.isSpace) {
          x += tok.width + extraSpacePerGap;
          drawnParts.push(' ');
          continue;
        }
        page.drawText(tok.text, {
          x,
          y: cursorY,
          size: tok.size,
          font: tok.font,
          color: rgb(tok.color[0], tok.color[1], tok.color[2]),
        });
        drawnParts.push(tok.text);
        if (tok.underline) {
          page.drawLine({
            start: { x, y: cursorY - 1.5 },
            end: { x: x + tok.width, y: cursorY - 1.5 },
            thickness: Math.max(0.6, tok.size * 0.055),
            color: rgb(tok.color[0], tok.color[1], tok.color[2]),
          });
        }
        x += tok.width;
      }
      appendPageLineText(drawnParts.join(''));

      cursorY -= lineHeight - baseSize;
    });

    cursorY -= Math.max(0, draft.paragraphSpacing);
  }

  // Draw placed vector Form Shapes (Squares, Rectangles, Circles, Ovals) at exact point coordinates
  if (Array.isArray(draft.formShapes) && draft.formShapes.length > 0) {
    for (const shape of draft.formShapes) {
      const targetPageIndex = Math.max(0, Math.floor(Math.max(0, shape.yPt) / pageDim.heightPt));
      while (pdfDoc.getPageCount() <= targetPageIndex) {
        pdfDoc.addPage([pageDim.widthPt, pageDim.heightPt]);
      }
      const targetPage = pdfDoc.getPage(targetPageIndex);
      const localTopY = Math.max(0, shape.yPt - targetPageIndex * pageDim.heightPt);
      const wPt = Math.max(8, shape.widthPt);
      const hPt = Math.max(8, shape.heightPt);
      const xPt = Math.max(0, Math.min(pageDim.widthPt - wPt, shape.xPt));
      const pdfBottomY = Math.max(0, pageDim.heightPt - localTopY - hPt);
      const strokeRgb = parseCssColorToRgb(shape.strokeColor || '#0F172A');
      const borderColor = rgb(strokeRgb[0], strokeRgb[1], strokeRgb[2]);
      const borderWidth = Math.max(0.75, Math.min(6, shape.strokeWidthPt || 1.5));
      const fillRgb = shape.fillTransparent
        ? null
        : parseCssColorToRgb(shape.fillColor || shape.strokeColor || '#0F172A');
      const fillOpacityVal = shape.fillTransparent
        ? undefined
        : Math.max(0.05, Math.min(1, shape.fillOpacity ?? 0.22));
      const fillColor = fillRgb ? rgb(fillRgb[0], fillRgb[1], fillRgb[2]) : undefined;

      if (shape.type === 'circle' || shape.type === 'oval') {
        targetPage.drawEllipse({
          x: xPt + wPt / 2,
          y: pdfBottomY + hPt / 2,
          xScale: wPt / 2,
          yScale: hPt / 2,
          borderColor,
          borderWidth,
          color: fillColor,
          opacity: fillOpacityVal,
        });
      } else {
        targetPage.drawRectangle({
          x: xPt,
          y: pdfBottomY,
          width: wPt,
          height: hPt,
          borderColor,
          borderWidth,
          color: fillColor,
          opacity: fillOpacityVal,
        });
      }
    }
  }

  while (pdfPageLines.length < pdfDoc.getPageCount()) {
    pdfPageLines.push([]);
  }
  const pageTexts = pdfPageLines.map((lines) => lines.join('\n'));

  // Embed LeafFuse Composer origin metadata so the app can automatically identify PDFs created in Composer
  // even after saving to the user's phone/Files and re-importing later.
  try {
    pdfDoc.setTitle(draft.title.trim() || filename);
    if (draft.author.trim()) {
      pdfDoc.setAuthor(draft.author.trim());
    }
    pdfDoc.setCreator('LeafFuse PDF Pro Composer');
    pdfDoc.setProducer('LeafFuse PDF Pro');
    pdfDoc.setKeywords(['leaffuse-composer-v1']);
    const compactPayload = JSON.stringify({
      title: draft.title,
      author: draft.author,
      showHeader: draft.showHeader,
      paginatePages: draft.paginatePages ?? true,
      format: draft.format,
      folder: draft.folder,
      fontFamily: draft.fontFamily,
      fontSize: draft.fontSize,
      textAlign: draft.textAlign,
      lineSpacing: draft.lineSpacing,
      paragraphSpacing: draft.paragraphSpacing,
      marginPreset: draft.marginPreset,
      pageSize: draft.pageSize,
      htmlContent: draft.htmlContent,
      plainText,
      formShapes: draft.formShapes,
      formTextLeftOffsetPt: draft.formTextLeftOffsetPt,
    });
    if (compactPayload.length <= 120_000) {
      const utf8Bytes = new TextEncoder().encode(compactPayload);
      let bin = '';
      for (let i = 0; i < utf8Bytes.length; i++) {
        bin += String.fromCharCode(utf8Bytes[i]);
      }
      pdfDoc.setSubject(`LEAFFUSE_COMPOSER_DRAFT:${btoa(bin)}`);
    } else {
      pdfDoc.setSubject('LEAFFUSE_COMPOSER_PDF');
    }
  } catch {}

  const pdfBytes = await pdfDoc.save();
  const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  return {
    blob,
    filename,
    mimeType: 'application/pdf',
    pageCount: pdfDoc.getPageCount(),
    plainText,
    pageTexts,
  };
}

/**
 * Inspects a PDF Blob to detect whether it was created in LeafFuse Composer.
 * Returns the embedded editable ComposerDocumentDraft if present (or a lightweight
 * Composer marker draft when created in Composer without an inline payload), or null
 * for standard non-Composer PDFs.
 */
export async function extractComposerDraftFromPdfBlob(
  blob: Blob | null | undefined,
  fallbackTitle = 'Untitled_Document',
  fallbackFolder = 'Main Library'
): Promise<{ isComposerPdf: boolean; draft: ComposerDocumentDraft | null }> {
  if (!blob || blob.size < 64) return { isComposerPdf: false, draft: null };
  try {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const creator = (pdfDoc.getCreator() || '').trim();
    const subject = (pdfDoc.getSubject() || '').trim();
    const keywords = (pdfDoc.getKeywords() || '').trim();
    const isComposerPdf =
      creator === 'LeafFuse PDF Pro Composer' ||
      subject.startsWith('LEAFFUSE_COMPOSER_DRAFT:') ||
      subject === 'LEAFFUSE_COMPOSER_PDF' ||
      keywords.includes('leaffuse-composer-v1');

    if (!isComposerPdf) {
      return { isComposerPdf: false, draft: null };
    }

    if (subject.startsWith('LEAFFUSE_COMPOSER_DRAFT:')) {
      try {
        const b64 = subject.slice('LEAFFUSE_COMPOSER_DRAFT:'.length);
        const bin = atob(b64);
        const raw = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
          raw[i] = bin.charCodeAt(i);
        }
        const parsed = JSON.parse(new TextDecoder().decode(raw)) as Partial<ComposerDocumentDraft>;
        if (parsed && typeof parsed === 'object') {
          return {
            isComposerPdf: true,
            draft: {
              title: parsed.title || fallbackTitle,
              author: parsed.author || '',
              showHeader: Boolean(parsed.showHeader),
              paginatePages: parsed.paginatePages ?? true,
              format: parsed.format || 'pdf',
              folder: parsed.folder || fallbackFolder,
              fontFamily: parsed.fontFamily || 'helvetica',
              fontSize: parsed.fontSize || 12,
              textAlign: parsed.textAlign || 'left',
              lineSpacing: parsed.lineSpacing || 1.5,
              paragraphSpacing: parsed.paragraphSpacing ?? 10,
              marginPreset: parsed.marginPreset || 'normal',
              pageSize: parsed.pageSize || 'letter',
              htmlContent: parsed.htmlContent || '',
              plainText: parsed.plainText || '',
              formShapes: Array.isArray(parsed.formShapes) ? parsed.formShapes : [],
              formTextLeftOffsetPt: parsed.formTextLeftOffsetPt || 0,
            },
          };
        }
      } catch {}
    }

    return { isComposerPdf: true, draft: null };
  } catch {
    return { isComposerPdf: false, draft: null };
  }
}

/**
 * Creates a ready-to-edit & exportable Daily Shelf Stocking & Aisle Inventory Checklist Form
 * built exclusively with the app's native vector Square, Circle, and Edged Rectangle form shapes
 * (zero keyboard brackets or parentheses).
 */
export function createSampleShelfInventoryFormDraft(
  options: {
    docId?: string;
    folder?: string;
    squareSizePt?: number;
    circleSizePt?: number;
  } = {}
): ComposerDocumentDraft {
  const sq = Math.max(14, Math.min(32, options.squareSizePt || 18));
  const cir = Math.max(14, Math.min(32, options.circleSizePt || 18));
  const marginPt = COMPOSER_MARGINS.normal.pt; // 72pt
  const textOffsetPt = Math.max(sq, cir) + 12; // 30pt

  const sampleQuestions = [
    '1. Rotated aisle shelf stock (FIFO) and verified front-facing labels.',
    '2. Confirmed shelf price tags match current item barcodes and strips.',
    '3. Pulled down top-stock riser cases to fill empty shelf gaps.',
    '4. Removed damaged or expired items to the backroom claims bin.',
    '5. Cleared cardboard boxes, plastic wrap, and carts from aisle floor.',
    '6. Shift Status: Assigned aisle restocking 100% complete for shift.',
    '7. Audit Status: Cooler and display shelf temperatures verified safe.',
    '8. Number of Shelves Stocked This Shift (enter count in box):',
    'Associate Signature: ______________________   Aisle #: _______   Date: ____________',
  ];

  const sampleHtml = sampleQuestions
    .map(
      (line) =>
        `<div style="text-align: left; margin-left: 0px; padding-left: 0px; text-indent: 0px;">${line}</div>`
    )
    .join('');
  const samplePlainText = sampleQuestions.join('\n');

  // Exact PDF & preview point coordinates matching header (66pt) + top margin (72pt) = 138pt start, 34pt row step
  const rowStartYPt = 138;
  const rowStepPt = 34;
  const now = Date.now();

  const sampleShapes: ComposerFormShape[] = [
    {
      id: `shape-shelf-q1-${now}`,
      type: 'square',
      xPt: marginPt,
      yPt: rowStartYPt,
      widthPt: sq,
      heightPt: sq,
      strokeColor: '#171c29',
      strokeWidthPt: 1.5,
      fillTransparent: true,
    },
    {
      id: `shape-shelf-q2-${now + 1}`,
      type: 'square',
      xPt: marginPt,
      yPt: rowStartYPt + rowStepPt,
      widthPt: sq,
      heightPt: sq,
      strokeColor: '#171c29',
      strokeWidthPt: 1.5,
      fillTransparent: true,
    },
    {
      id: `shape-shelf-q3-${now + 2}`,
      type: 'square',
      xPt: marginPt,
      yPt: rowStartYPt + rowStepPt * 2,
      widthPt: sq,
      heightPt: sq,
      strokeColor: '#171c29',
      strokeWidthPt: 1.5,
      fillTransparent: true,
    },
    {
      id: `shape-shelf-q4-${now + 3}`,
      type: 'square',
      xPt: marginPt,
      yPt: rowStartYPt + rowStepPt * 3,
      widthPt: sq,
      heightPt: sq,
      strokeColor: '#171c29',
      strokeWidthPt: 1.5,
      fillTransparent: true,
    },
    {
      id: `shape-shelf-q5-${now + 4}`,
      type: 'square',
      xPt: marginPt,
      yPt: rowStartYPt + rowStepPt * 4,
      widthPt: sq,
      heightPt: sq,
      strokeColor: '#171c29',
      strokeWidthPt: 1.5,
      fillTransparent: true,
    },
    {
      id: `shape-shelf-q6-${now + 5}`,
      type: 'circle',
      xPt: marginPt,
      yPt: rowStartYPt + rowStepPt * 5,
      widthPt: cir,
      heightPt: cir,
      strokeColor: '#1d4ed8',
      strokeWidthPt: 1.5,
      fillTransparent: true,
    },
    {
      id: `shape-shelf-q7-${now + 6}`,
      type: 'circle',
      xPt: marginPt,
      yPt: rowStartYPt + rowStepPt * 6,
      widthPt: cir,
      heightPt: cir,
      strokeColor: '#1d4ed8',
      strokeWidthPt: 1.5,
      fillTransparent: true,
    },
    {
      id: `shape-shelf-q8-box-${now + 7}`,
      type: 'square',
      xPt: marginPt,
      yPt: rowStartYPt + rowStepPt * 7,
      widthPt: sq,
      heightPt: sq,
      strokeColor: '#171c29',
      strokeWidthPt: 1.5,
      fillTransparent: true,
    },
    {
      id: `shape-shelf-q8-count-field-${now + 8}`,
      type: 'rectangle',
      xPt: 446,
      yPt: rowStartYPt + rowStepPt * 7 - 2,
      widthPt: 86,
      heightPt: 22,
      strokeColor: '#171c29',
      strokeWidthPt: 1.5,
      fillTransparent: false,
    },
  ];

  return {
    docId: options.docId,
    title: 'Daily Shelf Stocking & Aisle Inventory Checklist',
    author: 'Store Inventory & Shelf Stocking Log • Uniform Aligned Form (Unlocked)',
    showHeader: true,
    format: 'pdf',
    folder: options.folder || 'Main Library',
    fontFamily: 'helvetica',
    fontSize: 12,
    textAlign: 'left',
    lineSpacing: 1.5,
    paragraphSpacing: 16,
    marginPreset: 'normal',
    pageSize: 'letter',
    htmlContent: sampleHtml,
    plainText: samplePlainText,
    formShapes: sampleShapes,
    formTextLeftOffsetPt: textOffsetPt,
    updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

