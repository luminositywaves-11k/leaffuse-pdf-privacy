// src/utils/bookPagination.ts
// Pure deterministic block pagination for turning chapters into clean screen-sized book pages
// without splitting images or words awkwardly across page turns.

import type { ParsedBookChapter, BookContentBlock } from './bookFormatsEngine';

export interface BookPaginationOptions {
  containerWidth: number;
  containerHeight: number;
  fontSize: number;
  lineSpacing: number;
  chromeInsetHeight?: number;
}

export interface BookRenderedPage {
  pageIndex: number;
  blocks: BookContentBlock[];
}

function splitParagraphAtWords(
  text: string,
  maxCharsBudget: number,
  charsPerLine: number
): [string, string] {
  const clean = text.trim();
  if (clean.length <= maxCharsBudget) return [clean, ''];

  // Estimate index corresponding to maxCharsBudget accounting for hard newlines
  const targetChars = Math.max(40, Math.min(clean.length - 1, maxCharsBudget));
  // Walk lines to estimate how many characters fit before exceeding line budget
  const targetLines = Math.max(2, Math.floor(targetChars / Math.max(18, charsPerLine)));
  let linesUsed = 0;
  let charCursor = 0;
  const paragraphs = clean.split('\n');

  for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
    const seg = paragraphs[pIdx];
    const segLines = Math.max(1, Math.ceil(seg.length / Math.max(18, charsPerLine)));
    if (linesUsed + segLines <= targetLines) {
      linesUsed += segLines;
      charCursor += seg.length + (pIdx < paragraphs.length - 1 ? 1 : 0);
    } else {
      const remainingLines = Math.max(1, targetLines - linesUsed);
      charCursor += remainingLines * Math.max(18, charsPerLine);
      break;
    }
  }

  let cut = Math.min(clean.length - 1, Math.max(30, charCursor));
  // Prefer snapping back to a sentence end if close, else nearest whitespace
  const searchStart = Math.max(20, Math.floor(cut * 0.65));
  let spaceCut = clean.lastIndexOf(' ', cut);
  if (spaceCut < searchStart) {
    const nlCut = clean.lastIndexOf('\n', cut);
    spaceCut = nlCut >= searchStart ? nlCut : cut;
  }

  const head = clean.slice(0, spaceCut).trimEnd();
  const tail = clean.slice(spaceCut).trimStart();
  if (!head) {
    return [clean.slice(0, cut).trimEnd(), clean.slice(cut).trimStart()];
  }
  return [head, tail];
}

function estimateTextBlockHeight(
  text: string,
  charsPerLine: number,
  lineHeightPx: number,
  extraPaddingPx: number
): number {
  const segments = text.split('\n');
  let totalLines = 0;
  for (const seg of segments) {
    totalLines += Math.max(1, Math.ceil(seg.trim().length / Math.max(16, charsPerLine)));
  }
  return totalLines * lineHeightPx + extraPaddingPx;
}

export function normalizeChapterBlocks(chapter: ParsedBookChapter): BookContentBlock[] {
  if (chapter.blocks && chapter.blocks.length > 0) {
    return chapter.blocks;
  }
  const text = (chapter.content || '').trim();
  if (!text) return [];
  return text
    .split(/\n\s*\n/)
    .map((chunk: string) => chunk.trim())
    .filter(Boolean)
    .map((chunk: string) => ({ type: 'paragraph', text: chunk }));
}

export function paginateChapterBlocks(
  chapter: ParsedBookChapter | null | undefined,
  options: BookPaginationOptions
): BookRenderedPage[] {
  if (!chapter) return [];
  const sourceBlocks = normalizeChapterBlocks(chapter);
  if (sourceBlocks.length === 0) {
    return [{ pageIndex: 0, blocks: [] }];
  }

  const usableWidth = Math.max(220, Math.min(680, options.containerWidth - 52));
  const usableHeight = Math.max(250, options.containerHeight - (options.chromeInsetHeight ?? 132));
  const linePx = Math.max(18, options.fontSize * options.lineSpacing);
  const charsPerLine = Math.max(22, Math.floor(usableWidth / (options.fontSize * 0.51)));
  const maxImageHeight = Math.max(180, Math.min(380, Math.round(usableHeight * 0.7)));

  const pages: BookRenderedPage[] = [];
  let currentBlocks: BookContentBlock[] = [];
  let usedHeight = 0;

  const commitPage = () => {
    if (currentBlocks.length > 0) {
      pages.push({ pageIndex: pages.length, blocks: currentBlocks });
      currentBlocks = [];
      usedHeight = 0;
    }
  };

  // Use a work queue so oversized paragraphs, lists, or tables split seamlessly
  const queue: BookContentBlock[] = [...sourceBlocks];

  while (queue.length > 0) {
    const block = queue.shift()!;

    if (block.type === 'image') {
      const imgHeight = maxImageHeight + (block.caption ? 30 : 12);
      if (currentBlocks.length > 0 && usedHeight + imgHeight > usableHeight) {
        commitPage();
      }
      currentBlocks.push(block);
      usedHeight += imgHeight;
      continue;
    }

    if (block.type === 'hr') {
      const h = 30;
      if (currentBlocks.length > 0 && usedHeight + h > usableHeight) {
        commitPage();
      }
      currentBlocks.push(block);
      usedHeight += h;
      continue;
    }

    if (block.type === 'heading') {
      const scale = block.level === 1 ? 1.45 : block.level === 2 ? 1.25 : 1.1;
      const h = estimateTextBlockHeight(
        block.text,
        Math.max(16, Math.floor(charsPerLine / scale)),
        options.fontSize * scale * 1.35,
        24
      );
      // Avoid stranding a heading alone at the very bottom of a page
      if (currentBlocks.length > 0 && usedHeight + h + linePx * 2 > usableHeight) {
        commitPage();
      }
      currentBlocks.push(block);
      usedHeight += h;
      continue;
    }

    if (block.type === 'paragraph' || block.type === 'blockquote') {
      const effChars = block.type === 'blockquote' ? Math.floor(charsPerLine * 0.88) : charsPerLine;
      const extraPad = block.type === 'blockquote' ? 22 : 14;
      const estH = estimateTextBlockHeight(block.text, effChars, linePx, extraPad);

      if (usedHeight + estH <= usableHeight) {
        currentBlocks.push(block);
        usedHeight += estH;
        continue;
      }

      const remaining = usableHeight - usedHeight;
      const minRoomForSplit = linePx * 2.5 + extraPad;

      if (currentBlocks.length > 0 && remaining < minRoomForSplit) {
        commitPage();
        queue.unshift(block);
        continue;
      }

      const budgetHeight = Math.max(linePx * 3, (currentBlocks.length > 0 ? remaining : usableHeight) - extraPad);
      const budgetLines = Math.max(2, Math.floor(budgetHeight / linePx));
      const approxCharsBudget = budgetLines * effChars;
      const [head, tail] = splitParagraphAtWords(block.text, approxCharsBudget, effChars);

      if (head) {
        currentBlocks.push({ ...block, text: head });
        commitPage();
      }
      if (tail) {
        queue.unshift({ ...block, text: tail });
      }
      continue;
    }

    if (block.type === 'list') {
      const itemGap = 6;
      const fitting: string[] = [];
      let listH = 16;

      for (let i = 0; i < block.items.length; i++) {
        const itemH = estimateTextBlockHeight(block.items[i], Math.floor(charsPerLine * 0.9), linePx, itemGap);
        if (usedHeight + listH + itemH > usableHeight && (fitting.length > 0 || currentBlocks.length > 0)) {
          if (fitting.length > 0) {
            currentBlocks.push({ ...block, items: fitting });
          }
          commitPage();
          queue.unshift({ ...block, items: block.items.slice(i) });
          listH = -1;
          break;
        }
        fitting.push(block.items[i]);
        listH += itemH;
      }

      if (listH >= 0 && fitting.length > 0) {
        currentBlocks.push({ ...block, items: fitting });
        usedHeight += listH;
      }
      continue;
    }

    if (block.type === 'code') {
      const lines = block.text.split('\n');
      const codeLineH = 18;
      const totalH = lines.length * codeLineH + 28;
      if (currentBlocks.length > 0 && usedHeight + Math.min(totalH, 120) > usableHeight) {
        commitPage();
      }
      const maxLinesPerPage = Math.max(4, Math.floor((usableHeight - usedHeight - 28) / codeLineH));
      if (lines.length <= maxLinesPerPage) {
        currentBlocks.push(block);
        usedHeight += totalH;
      } else {
        currentBlocks.push({ type: 'code', text: lines.slice(0, maxLinesPerPage).join('\n') });
        commitPage();
        queue.unshift({ type: 'code', text: lines.slice(maxLinesPerPage).join('\n') });
      }
      continue;
    }

    if (block.type === 'table') {
      const rowH = 34;
      const maxRowsFit = Math.max(2, Math.floor((usableHeight - usedHeight - 24) / rowH));
      if (currentBlocks.length > 0 && block.rows.length > maxRowsFit && maxRowsFit < 3) {
        commitPage();
        queue.unshift(block);
        continue;
      }
      if (block.rows.length <= maxRowsFit) {
        currentBlocks.push(block);
        usedHeight += block.rows.length * rowH + 24;
      } else {
        currentBlocks.push({ type: 'table', rows: block.rows.slice(0, maxRowsFit) });
        commitPage();
        queue.unshift({ type: 'table', rows: block.rows.slice(maxRowsFit) });
      }
    }
  }

  commitPage();
  return pages.length > 0 ? pages : [{ pageIndex: 0, blocks: [] }];
}
