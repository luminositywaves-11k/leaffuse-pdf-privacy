// src/utils/pdfFormDetector.ts
// 100% offline PDF form field detector: detects blank fill lines, label-adjacent fill areas,
// checkboxes (squares / [ ] / ☐), option bubbles (circles / ( ) / ○), and signature lines.

export type DetectedFieldKind = 'text' | 'checkbox' | 'bubble' | 'signature';

export interface DetectedFormField {
  id: string;
  pageNumber: number;
  kind: DetectedFieldKind;
  label: string;
  x: number; // PDF points from left
  y: number; // PDF points from top
  width: number; // PDF points
  height: number; // PDF points
  value: string;
  checked: boolean;
  markStyle: 'check' | 'bubble';
  fontFamily: string;
  color?: string;
  signatureDataUrl?: string;
}

export interface SimpleTextLine {
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  fontSize?: number;
}

const SIGNATURE_LABEL_RE = /\b(signature|sign here|signed by|applicant sign|authorized|initials?)\b/i;
const FORM_PROMPT_RE =
  /\b(name|first name|last name|full name|date|dob|birth|email|e-mail|phone|tel|mobile|address|street|city|state|zip|postal|country|company|title|ssn|id|account|number|no\.|amount|total|signature|initials|age|gender|occupation|employer|emergency|contact|notes|comments)\s*[:.]?\s*$/i;

function rectsOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
  pad = 4
): boolean {
  return !(
    a.x + a.width + pad < b.x ||
    b.x + b.width + pad < a.x ||
    a.y + a.height + pad < b.y ||
    b.y + b.height + pad < a.y
  );
}

function findNearestLabel(
  x: number,
  y: number,
  height: number,
  lines: SimpleTextLine[]
): string {
  let best = '';
  let bestDist = Infinity;
  const cy = y + height / 2;

  for (const line of lines) {
    const t = line.text.replace(/[_\[\](){}☐☑✓○●]+/g, '').trim();
    if (!t || t.length < 2) continue;
    const lcy = line.y + line.height / 2;
    const dy = Math.abs(lcy - cy);
    const lRight = line.x + line.width;

    // Prefer label immediately to the left on the same row
    if (dy <= Math.max(14, height * 1.1) && lRight <= x + 12 && x - lRight < 180) {
      const dist = Math.max(0, x - lRight) + dy * 2;
      if (dist < bestDist) {
        bestDist = dist;
        best = t;
      }
    }
    // Or label directly above (within 24pt)
    else if (line.y < y && y - (line.y + line.height) < 24 && Math.abs(line.x - x) < 70) {
      const dist = (y - line.y) * 2.5 + Math.abs(line.x - x);
      if (dist < bestDist) {
        bestDist = dist;
        best = t;
      }
    }
  }

  return best.replace(/[:.\s]+$/, '').slice(0, 40);
}

/**
 * Runs 100% offline form detection using both extracted PDF text layout AND
 * rendered canvas pixel geometry (horizontal blank lines, square checkboxes, circular bubbles).
 */
export function detectFormFieldsOnPage(options: {
  pageNumber: number;
  pdfWidth: number;
  pdfHeight: number;
  textLines: SimpleTextLine[];
  canvas?: HTMLCanvasElement | null;
  defaultFontFamily?: string;
  defaultColor?: string;
}): DetectedFormField[] {
  const {
    pageNumber,
    pdfWidth,
    pdfHeight,
    textLines,
    canvas,
    defaultFontFamily = 'sans',
    defaultColor = '#0F172A',
  } = options;

  const detected: DetectedFormField[] = [];
  let seq = 1;

  const pushUnique = (field: Omit<DetectedFormField, 'id'>) => {
    const clampedX = Math.max(4, Math.min(pdfWidth - 14, field.x));
    const clampedY = Math.max(4, Math.min(pdfHeight - 12, field.y));
    const clampedW = Math.max(10, Math.min(pdfWidth - clampedX - 4, field.width));
    const clampedH = Math.max(10, Math.min(pdfHeight - clampedY - 4, field.height));
    const candidate = {
      ...field,
      color: field.color || defaultColor,
      x: clampedX,
      y: clampedY,
      width: clampedW,
      height: clampedH,
    };
    if (detected.some((existing) => rectsOverlap(existing, candidate, 2))) return;
    detected.push({
      ...candidate,
      id: `ff-p${pageNumber}-${seq++}-${Math.random().toString(36).slice(2, 5)}`,
    });
  };

  // PASS 1: Text-based form cues (underscores `____`, `[ ]`, `☐`, `( )`, `○`, and `Label:` prompts)
  for (const line of textLines) {
    const raw = line.text || '';
    if (!raw.trim()) continue;
    const charW = line.width / Math.max(1, raw.length);
    const lineH = Math.max(14, line.height || (line.fontSize || 11) * 1.3);

    // 1A. Blank underscore runs (3+ underscores like ______)
    const underRe = /_{3,}/g;
    let m: RegExpExecArray | null;
    while ((m = underRe.exec(raw)) !== null) {
      const fx = line.x + m.index * charW;
      const fw = Math.max(48, m[0].length * charW);
      const beforeText = raw.slice(0, m.index).trim();
      const label =
        beforeText.replace(/[:.\s]+$/, '').slice(-36).trim() ||
        findNearestLabel(fx, line.y, lineH, textLines) ||
        `Line ${seq}`;
      const isSig = SIGNATURE_LABEL_RE.test(label);
      pushUnique({
        pageNumber,
        kind: isSig ? 'signature' : 'text',
        label,
        x: fx,
        y: Math.max(2, line.y - 3),
        width: fw,
        height: isSig ? Math.max(24, lineH * 1.5) : Math.max(16, lineH + 2),
        value: '',
        checked: false,
        markStyle: 'check',
        fontFamily: defaultFontFamily,
      });
    }

    // 1B. Textual Checkboxes: ☐, □, [ ], [  ]
    const cbRe = /(?:☐|□|\[\s{0,3}\])/g;
    while ((m = cbRe.exec(raw)) !== null) {
      const fx = line.x + m.index * charW;
      const afterText = raw.slice(m.index + m[0].length, m.index + m[0].length + 28).trim();
      pushUnique({
        pageNumber,
        kind: 'checkbox',
        label: afterText || findNearestLabel(fx, line.y, lineH, textLines) || `Checkbox ${seq}`,
        x: fx,
        y: line.y,
        width: Math.max(13, Math.min(20, lineH)),
        height: Math.max(13, Math.min(20, lineH)),
        value: '',
        checked: false,
        markStyle: 'check',
        fontFamily: defaultFontFamily,
      });
    }

    // 1C. Textual Option Bubbles: ○, ◯, ( )
    const bubRe = /(?:○|◯|〇|\(\s{1,3}\))/g;
    while ((m = bubRe.exec(raw)) !== null) {
      const fx = line.x + m.index * charW;
      const afterText = raw.slice(m.index + m[0].length, m.index + m[0].length + 28).trim();
      pushUnique({
        pageNumber,
        kind: 'bubble',
        label: afterText || findNearestLabel(fx, line.y, lineH, textLines) || `Option ${seq}`,
        x: fx,
        y: line.y,
        width: Math.max(13, Math.min(20, lineH)),
        height: Math.max(13, Math.min(20, lineH)),
        value: '',
        checked: false,
        markStyle: 'bubble',
        fontFamily: defaultFontFamily,
      });
    }

    // 1D. Prompt labels ending with colon (`Name:`, `Date:`, `Email:`) that have blank space to the right
    if (raw.trim().endsWith(':') || FORM_PROMPT_RE.test(raw.trim())) {
      const startX = line.x + line.width + 6;
      const remainingW = pdfWidth - startX - 28;
      // Check if another text line sits right next to it on the same baseline
      const nextOnRow = textLines
        .filter(
          (other) =>
            other !== line &&
            Math.abs(other.y - line.y) < Math.max(10, lineH * 0.7) &&
            other.x > startX
        )
        .sort((a, b) => a.x - b.x)[0];
      const availableW = nextOnRow ? nextOnRow.x - startX - 8 : Math.min(220, remainingW);

      if (availableW >= 54 && !raw.includes('___')) {
        const cleanLabel = raw.replace(/[:.\s]+$/, '').trim().slice(0, 36);
        const isSig = SIGNATURE_LABEL_RE.test(cleanLabel);
        pushUnique({
          pageNumber,
          kind: isSig ? 'signature' : 'text',
          label: cleanLabel || `Field ${seq}`,
          x: startX,
          y: Math.max(2, line.y - 2),
          width: Math.min(260, availableW),
          height: isSig ? Math.max(24, lineH * 1.5) : Math.max(16, lineH + 2),
          value: '',
          checked: false,
          markStyle: 'check',
          fontFamily: defaultFontFamily,
        });
      }
    }
  }

  // PASS 2: Canvas pixel geometry detection (catches scanned/vector blank lines, boxes & circles!)
  if (canvas && canvas.width > 40 && canvas.height > 40) {
    try {
      const targetW = Math.min(540, canvas.width);
      const scale = targetW / canvas.width;
      const sw = Math.max(40, Math.round(canvas.width * scale));
      const sh = Math.max(40, Math.round(canvas.height * scale));
      const scratch = document.createElement('canvas');
      scratch.width = sw;
      scratch.height = sh;
      const ctx = scratch.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(canvas, 0, 0, sw, sh);
        const data = ctx.getImageData(0, 0, sw, sh).data;
        const dark = new Uint8Array(sw * sh);
        for (let i = 0, p = 0; i < data.length; i += 4, p++) {
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          dark[p] = lum < 165 ? 1 : 0;
        }

        const toPdfX = (px: number) => (px / sw) * pdfWidth;
        const toPdfY = (py: number) => (py / sh) * pdfHeight;

        // 2A. Horizontal blank fill lines (thin dark horizontal runs with mostly empty white space immediately above)
        const minRunPx = Math.max(28, Math.round((52 / Math.max(1, pdfWidth)) * sw));
        const maxLineThickness = Math.max(3, Math.round(sw * 0.008));
        const usedLineRows = new Int32Array(sh);

        for (let y = Math.round(sh * 0.04); y < Math.round(sh * 0.96); y++) {
          if (usedLineRows[y]) continue;
          const rowOff = y * sw;
          let runStart = -1;
          for (let x = Math.round(sw * 0.03); x < Math.round(sw * 0.97); x++) {
            if (dark[rowOff + x]) {
              if (runStart === -1) runStart = x;
            } else {
              if (runStart !== -1) {
                const runLen = x - runStart;
                if (runLen >= minRunPx && runLen <= sw * 0.88) {
                  // Verify thin line (not a solid black header bar) and mostly blank above it (ready to type on!)
                  const checkAboveH = Math.max(6, Math.round((13 / Math.max(1, pdfHeight)) * sh));
                  const aboveTop = Math.max(0, y - checkAboveH - 2);
                  const aboveBot = Math.max(0, y - 2);
                  let darkAbove = 0;
                  let totalAbove = 0;
                  for (let ay = aboveTop; ay < aboveBot; ay++) {
                    for (let ax = runStart + 2; ax < x - 2; ax += 2) {
                      darkAbove += dark[ay * sw + ax];
                      totalAbove++;
                    }
                  }
                  const aboveInkRatio = totalAbove > 0 ? darkAbove / totalAbove : 1;

                  // Also verify thickness isn't a thick filled banner
                  let belowDark = 0;
                  const belowY = Math.min(sh - 1, y + maxLineThickness + 2);
                  for (let bx = runStart + 2; bx < x - 2; bx += 3) {
                    belowDark += dark[belowY * sw + bx];
                  }
                  const belowRatio = belowDark / Math.max(1, (x - runStart) / 3);

                  if (aboveInkRatio < 0.06 && belowRatio < 0.35) {
                    const pdfX = toPdfX(runStart);
                    const pdfW = toPdfX(runLen);
                    const fieldH = 18;
                    const pdfY = Math.max(4, toPdfY(y) - fieldH + 2);
                    const label = findNearestLabel(pdfX, pdfY, fieldH, textLines) || `Blank Line ${seq}`;
                    const isSig = SIGNATURE_LABEL_RE.test(label);
                    pushUnique({
                      pageNumber,
                      kind: isSig ? 'signature' : 'text',
                      label,
                      x: pdfX,
                      y: isSig ? Math.max(4, pdfY - 6) : pdfY,
                      width: pdfW,
                      height: isSig ? 26 : fieldH,
                      value: '',
                      checked: false,
                      markStyle: 'check',
                      fontFamily: defaultFontFamily,
                    });
                    for (let dy = 0; dy <= 3 && y + dy < sh; dy++) {
                      usedLineRows[y + dy] = 1;
                    }
                  }
                }
                runStart = -1;
              }
            }
          }
        }

        // 2B. Small empty square checkboxes & circular bubbles via connected dark component scan
        const visited = new Uint8Array(sw * sh);
        const minBoxPx = Math.max(6, Math.round((8 / Math.max(1, pdfWidth)) * sw));
        const maxBoxPx = Math.max(16, Math.round((24 / Math.max(1, pdfWidth)) * sw));
        const stackX = new Int32Array(sw * sh);
        const stackY = new Int32Array(sw * sh);

        for (let y = 4; y < sh - 4; y += 2) {
          for (let x = 4; x < sw - 4; x += 2) {
            const idx = y * sw + x;
            if (!dark[idx] || visited[idx]) continue;

            // Flood-fill 4-connected component
            let sp = 0;
            stackX[sp] = x;
            stackY[sp] = y;
            sp++;
            visited[idx] = 1;
            let minX = x, maxX = x, minY = y, maxY = y;
            let pixelCount = 0;

            while (sp > 0) {
              sp--;
              const cx = stackX[sp];
              const cy = stackY[sp];
              pixelCount++;
              if (cx < minX) minX = cx;
              if (cx > maxX) maxX = cx;
              if (cy < minY) minY = cy;
              if (cy > maxY) maxY = cy;
              if (pixelCount > maxBoxPx * maxBoxPx) break;

              const neighbors = [
                [cx + 1, cy],
                [cx - 1, cy],
                [cx, cy + 1],
                [cx, cy - 1],
              ];
              for (let k = 0; k < 4; k++) {
                const nx = neighbors[k][0];
                const ny = neighbors[k][1];
                if (nx >= 0 && nx < sw && ny >= 0 && ny < sh) {
                  const nIdx = ny * sw + nx;
                  if (dark[nIdx] && !visited[nIdx]) {
                    visited[nIdx] = 1;
                    stackX[sp] = nx;
                    stackY[sp] = ny;
                    sp++;
                  }
                }
              }
            }

            const bw = maxX - minX + 1;
            const bh = maxY - minY + 1;
            if (bw < minBoxPx || bw > maxBoxPx || bh < minBoxPx || bh > maxBoxPx) continue;
            const aspect = bw / Math.max(1, bh);
            if (aspect < 0.78 || aspect > 1.28) continue;

            // Verify hollow interior (empty checkbox or empty bubble)
            const inX0 = minX + Math.max(2, Math.floor(bw * 0.28));
            const inX1 = maxX - Math.max(2, Math.floor(bw * 0.28));
            const inY0 = minY + Math.max(2, Math.floor(bh * 0.28));
            const inY1 = maxY - Math.max(2, Math.floor(bh * 0.28));
            if (inX1 <= inX0 || inY1 <= inY0) continue;

            let interiorDark = 0;
            let interiorTotal = 0;
            for (let iy = inY0; iy <= inY1; iy++) {
              for (let ix = inX0; ix <= inX1; ix++) {
                interiorDark += dark[iy * sw + ix];
                interiorTotal++;
              }
            }
            if (interiorTotal === 0 || interiorDark / interiorTotal > 0.14) continue;

            // Distinguish square checkbox (dark corners) vs circular bubble (white corners)
            const cornerDark =
              dark[minY * sw + minX] +
              dark[minY * sw + maxX] +
              dark[maxY * sw + minX] +
              dark[maxY * sw + maxX] +
              dark[(minY + 1) * sw + (minX + 1)] +
              dark[(minY + 1) * sw + (maxX - 1)] +
              dark[(maxY - 1) * sw + (minX + 1)] +
              dark[(maxY - 1) * sw + (maxX - 1)];

            const isCircle = cornerDark <= 2;
            const pdfX = toPdfX(minX);
            const pdfY = toPdfY(minY);
            const pdfW = Math.max(12, toPdfX(bw));
            const pdfH = Math.max(12, toPdfY(bh));

            // Make sure it's not just the letter 'O' or '0' inside a normal text word
            const insideWord = textLines.some(
              (l) =>
                pdfX >= l.x + 2 &&
                pdfX + pdfW <= l.x + l.width - 2 &&
                pdfY >= l.y - 2 &&
                pdfY + pdfH <= l.y + l.height + 2 &&
                /[A-Za-z0-9]{3,}/.test(l.text)
            );
            if (insideWord) continue;

            const label =
              findNearestLabel(pdfX, pdfY, pdfH, textLines) ||
              (isCircle ? `Bubble ${seq}` : `Checkbox ${seq}`);
            pushUnique({
              pageNumber,
              kind: isCircle ? 'bubble' : 'checkbox',
              label,
              x: pdfX,
              y: pdfY,
              width: pdfW,
              height: pdfH,
              value: '',
              checked: false,
              markStyle: isCircle ? 'bubble' : 'check',
              fontFamily: defaultFontFamily,
            });
          }
        }
      }
    } catch (err) {
      console.warn('Canvas form detection fallback:', err);
    }
  }

  // Sort detected fields cleanly in natural top-to-bottom, left-to-right reading order
  detected.sort((a, b) => {
    if (Math.abs(a.y - b.y) > 12) return a.y - b.y;
    return a.x - b.x;
  });

  return detected;
}
