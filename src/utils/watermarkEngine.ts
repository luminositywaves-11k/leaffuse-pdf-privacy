import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

export type WatermarkType = 'text' | 'image';

export type WatermarkPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'center-left'
  | 'center'
  | 'center-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
  | 'tiled';

export type WatermarkFontFamily = 'helvetica' | 'times' | 'courier';

export type WatermarkPageScope = 'all' | 'current' | 'first' | 'odd' | 'even' | 'custom';

export interface WatermarkOptions {
  type: WatermarkType;
  // Text mode options
  text: string;
  fontFamily: WatermarkFontFamily;
  fontSize: number; // 14..120 pt
  color: string; // #RRGGBB
  // Image / Logo mode options
  imageBytes?: Uint8Array | null;
  imageMimeType?: string;
  imageDataUrl?: string | null;
  imageScalePercent: number; // 10..100 (% of page width)
  // Shared layout options
  opacity: number; // 0.05..1.0
  rotation: number; // -90..90 degrees (CCW positive in PDF, converted cleanly for preview/canvas)
  position: WatermarkPosition;
  tileSpacing: number; // 1.0..2.5 multiplier for tiled grid density
  marginPt: number; // edge margin for non-center anchors
  // Page selection (PDF)
  pageScope: WatermarkPageScope;
  currentPage: number; // 1-indexed
  customPageRange: string; // e.g., "1-3, 5, 8-10"
}

export const WATERMARK_TEXT_PRESETS = [
  'CONFIDENTIAL',
  'DRAFT',
  'COPY',
  'APPROVED',
  'DO NOT DISTRIBUTE',
  'SAMPLE',
  'FINAL',
  'INTERNAL USE ONLY',
] as const;

export const WATERMARK_COLOR_SWATCHES = [
  { name: 'Black', hex: '#0F172A' },
  { name: 'Gray', hex: '#64748B' },
  { name: 'Red', hex: '#DC2626' },
  { name: 'Orange', hex: '#EA580C' },
  { name: 'Yellow', hex: '#CA8A04' },
  { name: 'Green', hex: '#16A34A' },
  { name: 'Teal', hex: '#0891B2' },
  { name: 'Blue', hex: '#2563EB' },
  { name: 'Navy', hex: '#1E3A8A' },
  { name: 'Purple', hex: '#7C3AED' },
  { name: 'Pink', hex: '#DB2777' },
  { name: 'Brown', hex: '#92400E' },
  { name: 'White', hex: '#FFFFFF' },
] as const;

export const DEFAULT_WATERMARK_OPTIONS: WatermarkOptions = {
  type: 'text',
  text: 'CONFIDENTIAL',
  fontFamily: 'helvetica',
  fontSize: 54,
  color: '#DC2626',
  imageBytes: null,
  imageMimeType: undefined,
  imageDataUrl: null,
  imageScalePercent: 36,
  opacity: 0.28,
  rotation: 45,
  position: 'center',
  tileSpacing: 1.5,
  marginPt: 42,
  pageScope: 'all',
  currentPage: 1,
  customPageRange: '',
};

export function hexToRgbNormalized(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) / 255,
      parseInt(clean[1] + clean[1], 16) / 255,
      parseInt(clean[2] + clean[2], 16) / 255,
    ];
  }
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16) / 255,
      parseInt(clean.slice(2, 4), 16) / 255,
      parseInt(clean.slice(4, 6), 16) / 255,
    ];
  }
  return [0.28, 0.33, 0.41];
}

/**
 * Resolves 0-indexed page numbers to watermark for a PDF with `totalPages` pages.
 */
export function resolveWatermarkPageIndices(
  totalPages: number,
  scope: WatermarkPageScope,
  currentPage: number,
  customRange: string
): number[] {
  if (totalPages <= 0) return [];
  const all = Array.from({ length: totalPages }, (_, i) => i);

  switch (scope) {
    case 'all':
      return all;
    case 'first':
      return [0];
    case 'current': {
      const idx = Math.max(0, Math.min(totalPages - 1, (currentPage || 1) - 1));
      return [idx];
    }
    case 'odd':
      return all.filter((i) => (i + 1) % 2 === 1);
    case 'even':
      return all.filter((i) => (i + 1) % 2 === 0);
    case 'custom': {
      const set = new Set<number>();
      const parts = customRange.split(/[,;\s]+/).filter(Boolean);
      for (const part of parts) {
        const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
        if (rangeMatch) {
          const start = Math.max(1, parseInt(rangeMatch[1], 10));
          const end = Math.min(totalPages, parseInt(rangeMatch[2], 10));
          const lo = Math.min(start, end);
          const hi = Math.max(start, end);
          for (let p = lo; p <= hi; p++) {
            if (p >= 1 && p <= totalPages) set.add(p - 1);
          }
        } else if (/^\d+$/.test(part)) {
          const p = parseInt(part, 10);
          if (p >= 1 && p <= totalPages) set.add(p - 1);
        }
      }
      return Array.from(set).sort((a, b) => a - b);
    }
    default:
      return all;
  }
}

/**
 * Computes the exact center coordinates (cx, cy) on a PDF page (origin bottom-left)
 * for a given anchor position.
 */
function getPdfAnchorCenter(
  pageW: number,
  pageH: number,
  boxW: number,
  boxH: number,
  position: Exclude<WatermarkPosition, 'tiled'>,
  margin: number
): { cx: number; cy: number } {
  const safeMarginX = Math.min(margin, pageW * 0.15);
  const safeMarginY = Math.min(margin, pageH * 0.15);
  const halfW = Math.min(boxW / 2, pageW * 0.42);
  const halfH = Math.min(boxH / 2, pageH * 0.42);

  let cx = pageW / 2;
  let cy = pageH / 2;

  if (position.endsWith('left')) cx = safeMarginX + halfW;
  else if (position.endsWith('right')) cx = pageW - safeMarginX - halfW;

  if (position.startsWith('top')) cy = pageH - safeMarginY - halfH;
  else if (position.startsWith('bottom')) cy = safeMarginY + halfH;

  return { cx, cy };
}

/**
 * Computes the pdf-lib bottom-left draw origin (x, y) so that an element of size (w, h)
 * rotated counter-clockwise by `angleDeg` around its local origin lands with its visual
 * center precisely at (cx, cy).
 */
function computeRotatedOrigin(
  cx: number,
  cy: number,
  w: number,
  h: number,
  angleDeg: number
): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = w / 2;
  const hh = h / 2;
  // Rotating local center (hw, hh) by angleDeg gives:
  // rx = hw * cos - hh * sin
  // ry = hw * sin + hh * cos
  const rx = hw * cos - hh * sin;
  const ry = hw * sin + hh * cos;
  return { x: cx - rx, y: cy - ry };
}

/**
 * Ensures any browser image Blob/File (PNG, JPG, WebP, SVG, GIF, etc.) is normalized
 * into PNG or JPEG bytes suitable for offline pdf-lib embedding.
 */
export async function prepareWatermarkImagePayload(file: File | Blob): Promise<{
  bytes: Uint8Array;
  mimeType: 'image/png' | 'image/jpeg';
  dataUrl: string;
}> {
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const isPng =
    rawBytes.length >= 8 &&
    rawBytes[0] === 0x89 &&
    rawBytes[1] === 0x50 &&
    rawBytes[2] === 0x4e &&
    rawBytes[3] === 0x47;
  const isJpeg =
    rawBytes.length >= 3 &&
    rawBytes[0] === 0xff &&
    rawBytes[1] === 0xd8 &&
    rawBytes[2] === 0xff;

  if (isPng || isJpeg) {
    const mimeType: 'image/png' | 'image/jpeg' = isPng ? 'image/png' : 'image/jpeg';
    const dataUrl = await blobToDataUrl(new Blob([rawBytes], { type: mimeType }));
    return { bytes: rawBytes, mimeType, dataUrl };
  }

  // Convert WebP / SVG / GIF / BMP cleanly to lossless PNG via offscreen canvas
  const objUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objUrl);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, img.naturalWidth || img.width || 512);
    canvas.height = Math.max(1, img.naturalHeight || img.height || 512);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable for watermark image normalization.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode watermark image to PNG.'))),
        'image/png'
      );
    });
    const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
    const dataUrl = await blobToDataUrl(pngBlob);
    return { bytes: pngBytes, mimeType: 'image/png', dataUrl };
  } finally {
    URL.revokeObjectURL(objUrl);
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image preview.'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load watermark image.'));
    img.src = src;
  });
}

function selectStandardFont(family: WatermarkFontFamily): StandardFonts {
  if (family === 'times') return StandardFonts.TimesRomanBold;
  if (family === 'courier') return StandardFonts.CourierBold;
  return StandardFonts.HelveticaBold;
}

/**
 * Applies a Text or Image/Logo watermark to a PDF Blob 100% offline using pdf-lib,
 * preserving all original vector text, graphics, and resolution.
 */
export async function applyWatermarkToPdfBlob(
  pdfBlob: Blob,
  options: WatermarkOptions
): Promise<{ blob: Blob; pagesWatermarked: number; totalPages: number }> {
  const inputBytes = new Uint8Array(await pdfBlob.arrayBuffer());
  const pdfDoc = await PDFDocument.load(inputBytes, { ignoreEncryption: true });
  const pages = pdfDoc.getPages();
  const totalPages = pages.length;

  const targetIndices = resolveWatermarkPageIndices(
    totalPages,
    options.pageScope,
    options.currentPage,
    options.customPageRange
  );

  if (targetIndices.length === 0) {
    throw new Error('No pages matched the selected page range.');
  }

  const clampedOpacity = Math.max(0.05, Math.min(1, options.opacity));
  const rotation = Math.max(-90, Math.min(90, options.rotation));

  if (options.type === 'text') {
    const cleanText = options.text.trim();
    if (!cleanText) {
      throw new Error('Please enter watermark text before applying.');
    }
    // Strip unsupported non-WinAnsi characters gracefully so StandardFonts never throws
    const safeText = cleanText.replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
    const textToDraw = safeText || cleanText.replace(/[^\x20-\x7E]/g, '?') || 'WATERMARK';

    const font = await pdfDoc.embedFont(selectStandardFont(options.fontFamily));
    const [r, g, b] = hexToRgbNormalized(options.color);
    const pdfColor = rgb(r, g, b);

    for (const pageIdx of targetIndices) {
      const page = pages[pageIdx];
      const { width: pageW, height: pageH } = page.getSize();
      // Scale font slightly if the page is unusually narrow/wide relative to US Letter (612pt)
      const baseScale = Math.max(0.55, Math.min(2.2, pageW / 612));
      const fontSize = Math.max(10, Math.min(180, options.fontSize * baseScale));
      const textWidth = font.widthOfTextAtSize(textToDraw, fontSize);
      const textHeight = font.heightAtSize(fontSize, { descender: false });

      const rad = (rotation * Math.PI) / 180;
      const absCos = Math.abs(Math.cos(rad));
      const absSin = Math.abs(Math.sin(rad));
      const boundW = textWidth * absCos + textHeight * absSin;
      const boundH = textWidth * absSin + textHeight * absCos;

      if (options.position === 'tiled') {
        const spacing = Math.max(1.0, Math.min(2.6, options.tileSpacing || 1.5));
        const stepX = Math.max(textWidth * 1.15 * spacing * 0.72, 130 * baseScale);
        const stepY = Math.max(Math.max(boundH, fontSize * 2.2) * spacing, 110 * baseScale);
        let rowIndex = 0;
        for (let cy = -stepY * 0.25; cy <= pageH + stepY * 0.5; cy += stepY) {
          const offsetX = rowIndex % 2 === 1 ? stepX * 0.5 : 0;
          for (let cx = -stepX * 0.25 + offsetX; cx <= pageW + stepX * 0.5; cx += stepX) {
            const { x, y } = computeRotatedOrigin(cx, cy, textWidth, textHeight, rotation);
            page.drawText(textToDraw, {
              x,
              y,
              size: fontSize,
              font,
              color: pdfColor,
              opacity: clampedOpacity,
              rotate: degrees(rotation),
            });
          }
          rowIndex++;
        }
      } else {
        const { cx, cy } = getPdfAnchorCenter(
          pageW,
          pageH,
          boundW,
          boundH,
          options.position,
          options.marginPt * baseScale
        );
        const { x, y } = computeRotatedOrigin(cx, cy, textWidth, textHeight, rotation);
        page.drawText(textToDraw, {
          x,
          y,
          size: fontSize,
          font,
          color: pdfColor,
          opacity: clampedOpacity,
          rotate: degrees(rotation),
        });
      }
    }
  } else {
    if (!options.imageBytes || options.imageBytes.byteLength === 0) {
      throw new Error('Please choose a logo or image for your watermark.');
    }
    const isJpeg =
      options.imageMimeType === 'image/jpeg' ||
      (options.imageBytes.length >= 3 &&
        options.imageBytes[0] === 0xff &&
        options.imageBytes[1] === 0xd8);
    const embeddedImg = isJpeg
      ? await pdfDoc.embedJpg(options.imageBytes)
      : await pdfDoc.embedPng(options.imageBytes);

    const aspect = embeddedImg.height / Math.max(1, embeddedImg.width);
    const scaleFrac = Math.max(0.08, Math.min(0.95, options.imageScalePercent / 100));

    for (const pageIdx of targetIndices) {
      const page = pages[pageIdx];
      const { width: pageW, height: pageH } = page.getSize();
      const baseScale = Math.max(0.55, Math.min(2.2, pageW / 612));
      let drawW = pageW * scaleFrac;
      let drawH = drawW * aspect;
      if (drawH > pageH * 0.85) {
        drawH = pageH * 0.85;
        drawW = drawH / Math.max(0.01, aspect);
      }

      const rad = (rotation * Math.PI) / 180;
      const absCos = Math.abs(Math.cos(rad));
      const absSin = Math.abs(Math.sin(rad));
      const boundW = drawW * absCos + drawH * absSin;
      const boundH = drawW * absSin + drawH * absCos;

      if (options.position === 'tiled') {
        const spacing = Math.max(1.0, Math.min(2.6, options.tileSpacing || 1.5));
        const tileW = Math.min(drawW, pageW * 0.34);
        const tileH = tileW * aspect;
        const stepX = Math.max(tileW * spacing * 1.15, 120 * baseScale);
        const stepY = Math.max(tileH * spacing * 1.15, 110 * baseScale);
        let rowIndex = 0;
        for (let cy = stepY * 0.3; cy <= pageH + stepY * 0.3; cy += stepY) {
          const offsetX = rowIndex % 2 === 1 ? stepX * 0.5 : 0;
          for (let cx = stepX * 0.3 + offsetX; cx <= pageW + stepX * 0.3; cx += stepX) {
            const { x, y } = computeRotatedOrigin(cx, cy, tileW, tileH, rotation);
            page.drawImage(embeddedImg, {
              x,
              y,
              width: tileW,
              height: tileH,
              opacity: clampedOpacity,
              rotate: degrees(rotation),
            });
          }
          rowIndex++;
        }
      } else {
        const { cx, cy } = getPdfAnchorCenter(
          pageW,
          pageH,
          boundW,
          boundH,
          options.position,
          options.marginPt * baseScale
        );
        const { x, y } = computeRotatedOrigin(cx, cy, drawW, drawH, rotation);
        page.drawImage(embeddedImg, {
          x,
          y,
          width: drawW,
          height: drawH,
          opacity: clampedOpacity,
          rotate: degrees(rotation),
        });
      }
    }
  }

  const savedBytes = await pdfDoc.save();
  return {
    blob: new Blob([new Uint8Array(savedBytes)], { type: 'application/pdf' }),
    pagesWatermarked: targetIndices.length,
    totalPages,
  };
}

/**
 * Applies a Text or Image/Logo watermark directly to an Image Blob at full native
 * pixel resolution (lossless PNG output by default, or high-quality JPEG if source was JPEG).
 */
export async function applyWatermarkToImageBlob(
  imageBlob: Blob,
  options: WatermarkOptions
): Promise<{ blob: Blob; mimeType: string }> {
  const srcUrl = URL.createObjectURL(imageBlob);
  try {
    const baseImg = await loadImageElement(srcUrl);
    const w = Math.max(1, baseImg.naturalWidth || baseImg.width);
    const h = Math.max(1, baseImg.naturalHeight || baseImg.height);

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable for image watermarking.');

    ctx.drawImage(baseImg, 0, 0, w, h);

    const clampedOpacity = Math.max(0.05, Math.min(1, options.opacity));
    // Canvas Y grows downward, so positive CCW PDF rotation maps to -rotation in Canvas
    const canvasAngleRad = (-options.rotation * Math.PI) / 180;
    const scaleFactor = w / 612;
    const marginPx = Math.min(options.marginPt * scaleFactor, w * 0.14);

    ctx.save();
    ctx.globalAlpha = clampedOpacity;

    if (options.type === 'text') {
      const cleanText = options.text.trim();
      if (!cleanText) throw new Error('Please enter watermark text before applying.');
      const fontCss =
        options.fontFamily === 'times'
          ? 'Georgia, "Times New Roman", serif'
          : options.fontFamily === 'courier'
          ? '"Courier New", monospace'
          : 'Inter, -apple-system, BlinkMacSystemFont, Helvetica, Arial, sans-serif';
      const fontSizePx = Math.max(14, Math.round(options.fontSize * scaleFactor));
      ctx.font = `700 ${fontSizePx}px ${fontCss}`;
      ctx.fillStyle = options.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const metrics = ctx.measureText(cleanText);
      const textW = metrics.width;
      const textH = fontSizePx;
      const absCos = Math.abs(Math.cos(canvasAngleRad));
      const absSin = Math.abs(Math.sin(canvasAngleRad));
      const boundW = textW * absCos + textH * absSin;
      const boundH = textW * absSin + textH * absCos;

      const drawAt = (cx: number, cy: number) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(canvasAngleRad);
        ctx.fillText(cleanText, 0, 0);
        ctx.restore();
      };

      if (options.position === 'tiled') {
        const spacing = Math.max(1.0, Math.min(2.6, options.tileSpacing || 1.5));
        const stepX = Math.max(textW * 1.15 * spacing * 0.72, 130 * scaleFactor);
        const stepY = Math.max(Math.max(boundH, fontSizePx * 2.2) * spacing, 110 * scaleFactor);
        let rowIdx = 0;
        for (let cy = -stepY * 0.2; cy <= h + stepY * 0.4; cy += stepY) {
          const offsetX = rowIdx % 2 === 1 ? stepX * 0.5 : 0;
          for (let cx = -stepX * 0.2 + offsetX; cx <= w + stepX * 0.4; cx += stepX) {
            drawAt(cx, cy);
          }
          rowIdx++;
        }
      } else {
        const { cx, cy } = getCanvasAnchorCenter(w, h, boundW, boundH, options.position, marginPx);
        drawAt(cx, cy);
      }
    } else {
      if (!options.imageDataUrl) {
        throw new Error('Please choose a logo or image for your watermark.');
      }
      const wmImg = await loadImageElement(options.imageDataUrl);
      const aspect = (wmImg.naturalHeight || 1) / Math.max(1, wmImg.naturalWidth || 1);
      const scaleFrac = Math.max(0.08, Math.min(0.95, options.imageScalePercent / 100));
      let drawW = w * scaleFrac;
      let drawH = drawW * aspect;
      if (drawH > h * 0.85) {
        drawH = h * 0.85;
        drawW = drawH / Math.max(0.01, aspect);
      }

      const drawAt = (cx: number, cy: number, dw: number, dh: number) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(canvasAngleRad);
        ctx.drawImage(wmImg, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();
      };

      if (options.position === 'tiled') {
        const spacing = Math.max(1.0, Math.min(2.6, options.tileSpacing || 1.5));
        const tileW = Math.min(drawW, w * 0.34);
        const tileH = tileW * aspect;
        const stepX = Math.max(tileW * spacing * 1.15, 120 * scaleFactor);
        const stepY = Math.max(tileH * spacing * 1.15, 110 * scaleFactor);
        let rowIdx = 0;
        for (let cy = stepY * 0.3; cy <= h + stepY * 0.3; cy += stepY) {
          const offsetX = rowIdx % 2 === 1 ? stepX * 0.5 : 0;
          for (let cx = stepX * 0.3 + offsetX; cx <= w + stepX * 0.3; cx += stepX) {
            drawAt(cx, cy, tileW, tileH);
          }
          rowIdx++;
        }
      } else {
        const absCos = Math.abs(Math.cos(canvasAngleRad));
        const absSin = Math.abs(Math.sin(canvasAngleRad));
        const boundW = drawW * absCos + drawH * absSin;
        const boundH = drawW * absSin + drawH * absCos;
        const { cx, cy } = getCanvasAnchorCenter(w, h, boundW, boundH, options.position, marginPx);
        drawAt(cx, cy, drawW, drawH);
      }
    }

    ctx.restore();

    const outMime = imageBlob.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
    const outBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode watermarked image.'))),
        outMime,
        outMime === 'image/jpeg' ? 0.98 : undefined
      );
    });
    return { blob: outBlob, mimeType: outMime };
  } finally {
    URL.revokeObjectURL(srcUrl);
  }
}

function getCanvasAnchorCenter(
  w: number,
  h: number,
  boxW: number,
  boxH: number,
  position: Exclude<WatermarkPosition, 'tiled'>,
  margin: number
): { cx: number; cy: number } {
  const halfW = Math.min(boxW / 2, w * 0.42);
  const halfH = Math.min(boxH / 2, h * 0.42);

  let cx = w / 2;
  let cy = h / 2;

  if (position.endsWith('left')) cx = margin + halfW;
  else if (position.endsWith('right')) cx = w - margin - halfW;

  if (position.startsWith('top')) cy = margin + halfH;
  else if (position.startsWith('bottom')) cy = h - margin - halfH;

  return { cx, cy };
}
