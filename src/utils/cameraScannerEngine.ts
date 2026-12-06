// src/utils/cameraScannerEngine.ts
// 100% offline client-side smart camera scanning: auto edge detection, perspective warp,
// shadow & glare removal, upright stabilization, book curve flattening, ID/Passport mode,
// Business Card OCR -> vCard, and PDF / Searchable OCR PDF / PNG / JPEG export engine.

import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export type ScanFilterMode = 'original' | 'document' | 'color-enhanced' | 'grayscale' | 'bw';
export type ScanSaveFormat = 'pdf' | 'ocr-pdf' | 'png' | 'jpeg';
export type ScanCombineMode = 'single-strip' | 'separate';
export type ScanCaptureMode = 'document' | 'book' | 'id-card' | 'business-card';

export interface NormalizedCropRect {
  x: number; // 0..1 left edge
  y: number; // 0..1 top edge
  width: number; // 0.05..1
  height: number; // 0.05..1
}

export const FULL_CROP_RECT: NormalizedCropRect = {
  x: 0,
  y: 0,
  width: 1,
  height: 1,
};

export function isCroppedRect(rect?: NormalizedCropRect | null): boolean {
  if (!rect) return false;
  return (
    rect.x > 0.004 ||
    rect.y > 0.004 ||
    rect.width < 0.992 ||
    rect.height < 0.992
  );
}

export interface ScannedPageItem {
  id: string;
  name: string;
  originalBlob: Blob;
  originalUrl: string;
  rawUncroppedBlob?: Blob;
  rawUncroppedUrl?: string;
  detectedQuad?: NormalizedQuad;
  cropRect?: NormalizedCropRect;
  width: number;
  height: number;
  rotationDeg: number; // 0, 90, 180, 270
  fineAngleDeg: number; // -15 to +15 fine deskew angle
  flipHorizontal: boolean;
  flipVertical: boolean;
  stabilized: boolean;
  smartEnhanced?: boolean; // Per-page smart cleanup toggle
  removeShadowsGlare?: boolean; // Adaptive illumination & glare removal
  bookDewarp?: boolean; // Curved open-book page flattening
  filterMode: ScanFilterMode;
  detectedSkewDeg: number;
  createdAt: number;
}

export interface StabilizeResult {
  rotationDeg: number;
  fineAngleDeg: number;
  detectedSkewDeg: number;
  snappedUpright: boolean;
}

export interface ExportScanResult {
  files: File[];
  primaryFile: File;
  mimeType: string;
}

export function loadImageElementFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode scanned image.'));
    };
    img.src = url;
  });
}

export function normalizeQuarterRotation(deg: number): number {
  const mod = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
  return mod;
}

/**
 * Estimates the fine document tilt angle (-10 deg to +10 deg) using horizontal
 * projection profile variance of vertical gradients, and checks if a sideways
 * landscape capture should be snapped upright (portrait / up-and-down).
 */
export async function analyzeAndStabilizePage(page: ScannedPageItem): Promise<StabilizeResult> {
  const img = await loadImageElementFromBlob(page.originalBlob);

  // Determine current oriented dimensions
  let nextRotation = normalizeQuarterRotation(page.rotationDeg);
  const swapInitial = nextRotation === 90 || nextRotation === 270;
  const orientedW = swapInitial ? img.naturalHeight : img.naturalWidth;
  const orientedH = swapInitial ? img.naturalWidth : img.naturalHeight;

  // If the scanned page is lying sideways (clearly wider than tall), rotate 90° so it stands upright (up & down)
  let snappedUpright = false;
  if (orientedW > orientedH * 1.12) {
    nextRotation = normalizeQuarterRotation(nextRotation + 90);
    snappedUpright = true;
  }

  // Render an upright low-res grayscale sample for fast (<20ms) deskew angle estimation
  const sampleMax = 240;
  const swapFinal = nextRotation === 90 || nextRotation === 270;
  const effW = swapFinal ? img.naturalHeight : img.naturalWidth;
  const effH = swapFinal ? img.naturalWidth : img.naturalHeight;
  const scale = Math.min(1, sampleMax / Math.max(effW, effH));
  const sw = Math.max(32, Math.round(effW * scale));
  const sh = Math.max(32, Math.round(effH * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = sw;
  workCanvas.height = sh;
  const wctx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!wctx) {
    return {
      rotationDeg: nextRotation,
      fineAngleDeg: 0,
      detectedSkewDeg: 0,
      snappedUpright,
    };
  }

  wctx.fillStyle = '#ffffff';
  wctx.fillRect(0, 0, sw, sh);
  wctx.save();
  wctx.translate(sw / 2, sh / 2);
  wctx.rotate((nextRotation * Math.PI) / 180);
  if (page.flipHorizontal || page.flipVertical) {
    wctx.scale(page.flipHorizontal ? -1 : 1, page.flipVertical ? -1 : 1);
  }
  const drawW = swapFinal ? sh : sw;
  const drawH = swapFinal ? sw : sh;
  wctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  wctx.restore();

  const imgData = wctx.getImageData(0, 0, sw, sh).data;
  const roundedAngle = estimateDeskewAngleFromImageData(imgData, sw, sh);

  return {
    rotationDeg: nextRotation,
    fineAngleDeg: roundedAngle,
    detectedSkewDeg: roundedAngle,
    snappedUpright,
  };
}

/**
 * Estimates the fine document tilt correction angle (-15° to +15°, 0.5° steps)
 * from RGBA image data using horizontal edge projection variance.
 */
export function estimateDeskewAngleFromImageData(
  imgData: Uint8ClampedArray,
  sw: number,
  sh: number
): number {
  if (sw < 24 || sh < 24) return 0;

  const lum = new Float32Array(sw * sh);
  for (let i = 0, p = 0; i < imgData.length; i += 4, p++) {
    lum[p] = 0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2];
  }

  // Compute edge energy map (emphasizes text lines and paper borders)
  const edges = new Float32Array(sw * sh);
  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      const idx = y * sw + x;
      const gy = Math.abs(lum[idx + sw] - lum[idx - sw]);
      const gx = Math.abs(lum[idx + 1] - lum[idx - 1]);
      const mag = gy * 1.4 + gx * 0.4;
      edges[idx] = mag > 16 ? mag : 0;
    }
  }

  // Test candidate deskew angles from -15° to +15° in 0.5° steps
  const cx = sw / 2;
  const marginX = Math.floor(sw * 0.1);
  const marginY = Math.floor(sh * 0.08);
  let bestAngle = 0;
  let bestScore = -1;
  let zeroScore = -1;

  const rowSums = new Float64Array(sh);

  for (let angleDeg = -15; angleDeg <= 15.001; angleDeg += 0.5) {
    const rad = (angleDeg * Math.PI) / 180;
    const tanA = Math.tan(rad);
    rowSums.fill(0);

    for (let y = marginY; y < sh - marginY; y++) {
      const rowOff = y * sw;
      for (let x = marginX; x < sw - marginX; x += 2) {
        const val = edges[rowOff + x];
        if (val <= 0) continue;
        const projY = Math.round(y + (x - cx) * tanA);
        if (projY >= 0 && projY < sh) {
          rowSums[projY] += val;
        }
      }
    }

    // Score = sum of squared row projection differences (sharp peaks when lines are perfectly level)
    let score = 0;
    for (let y = 1; y < sh; y++) {
      const diff = rowSums[y] - rowSums[y - 1];
      score += diff * diff;
    }

    if (Math.abs(angleDeg) < 0.01) {
      zeroScore = score;
    }
    if (score > bestScore) {
      bestScore = score;
      bestAngle = angleDeg;
    }
  }

  // Only apply non-zero deskew if the projection peak is meaningfully stronger than 0°
  return zeroScore > 0 && bestScore > zeroScore * 1.04
    ? Math.round(bestAngle * 2) / 2
    : 0;
}

/**
 * Estimates local background illumination via a fast downsampled separable blur,
 * then divides out cast shadows and uneven phone lighting while clamping specular glare.
 */
function applyShadowGlareNormalization(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  strength: number
): void {
  if (width < 16 || height < 16 || strength <= 0) return;
  // Downsample luminance field to ~48px max dimension for ultra-fast smooth illumination map
  const scale = Math.min(1, 48 / Math.max(width, height));
  const bw = Math.max(8, Math.round(width * scale));
  const bh = Math.max(8, Math.round(height * scale));

  const bgR = new Float32Array(bw * bh);
  const bgG = new Float32Array(bw * bh);
  const bgB = new Float32Array(bw * bh);

  // Sample bright local envelope (85th percentile approx via max-weighted block sampling) so dark text doesn't pull background down
  const stepX = width / bw;
  const stepY = height / bh;
  for (let by = 0; by < bh; by++) {
    const yStart = Math.floor(by * stepY);
    const yEnd = Math.min(height, Math.max(yStart + 1, Math.floor((by + 1) * stepY)));
    for (let bx = 0; bx < bw; bx++) {
      const xStart = Math.floor(bx * stepX);
      const xEnd = Math.min(width, Math.max(xStart + 1, Math.floor((bx + 1) * stepX)));
      let bestR = 160;
      let bestG = 160;
      let bestB = 160;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let cnt = 0;
      let maxLum = -1;
      const sx = Math.max(1, Math.floor((xEnd - xStart) / 4));
      const sy = Math.max(1, Math.floor((yEnd - yStart) / 4));
      for (let y = yStart; y < yEnd; y += sy) {
        const row = y * width;
        for (let x = xStart; x < xEnd; x += sx) {
          const idx = (row + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const l = 0.299 * r + 0.587 * g + 0.114 * b;
          sumR += r;
          sumG += g;
          sumB += b;
          cnt++;
          if (l > maxLum) {
            maxLum = l;
            bestR = r;
            bestG = g;
            bestB = b;
          }
        }
      }
      const meanR = cnt > 0 ? sumR / cnt : 200;
      const meanG = cnt > 0 ? sumG / cnt : 200;
      const meanB = cnt > 0 ? sumB / cnt : 200;
      // Blend local peak paper brightness with mean to avoid glare spikes while ignoring dark text
      const idxB = by * bw + bx;
      bgR[idxB] = Math.max(75, bestR * 0.65 + meanR * 0.35);
      bgG[idxB] = Math.max(75, bestG * 0.65 + meanG * 0.35);
      bgB[idxB] = Math.max(75, bestB * 0.65 + meanB * 0.35);
    }
  }

  // Two passes of 3x3 smoothing on the low-res illumination field
  const smoothField = (src: Float32Array) => {
    const tmp = new Float32Array(src.length);
    for (let pass = 0; pass < 2; pass++) {
      const input = pass === 0 ? src : tmp;
      const output = pass === 0 ? tmp : src;
      for (let y = 0; y < bh; y++) {
        for (let x = 0; x < bw; x++) {
          let acc = 0;
          let c = 0;
          for (let dy = -1; dy <= 1; dy++) {
            const ny = Math.min(bh - 1, Math.max(0, y + dy));
            for (let dx = -1; dx <= 1; dx++) {
              const nx = Math.min(bw - 1, Math.max(0, x + dx));
              acc += input[ny * bw + nx];
              c++;
            }
          }
          output[y * bw + x] = acc / c;
        }
      }
    }
  };
  smoothField(bgR);
  smoothField(bgG);
  smoothField(bgB);

  const targetWhite = 250;
  for (let y = 0; y < height; y++) {
    const fy = (y / Math.max(1, height - 1)) * (bh - 1);
    const y0 = Math.floor(fy);
    const y1 = Math.min(bh - 1, y0 + 1);
    const wy = fy - y0;
    const rowOff = y * width;

    for (let x = 0; x < width; x++) {
      const fx = (x / Math.max(1, width - 1)) * (bw - 1);
      const x0 = Math.floor(fx);
      const x1 = Math.min(bw - 1, x0 + 1);
      const wx = fx - x0;

      const i00 = y0 * bw + x0;
      const i10 = y0 * bw + x1;
      const i01 = y1 * bw + x0;
      const i11 = y1 * bw + x1;
      const w00 = (1 - wx) * (1 - wy);
      const w10 = wx * (1 - wy);
      const w01 = (1 - wx) * wy;
      const w11 = wx * wy;

      const estR = bgR[i00] * w00 + bgR[i10] * w10 + bgR[i01] * w01 + bgR[i11] * w11;
      const estG = bgG[i00] * w00 + bgG[i10] * w10 + bgG[i01] * w01 + bgG[i11] * w11;
      const estB = bgB[i00] * w00 + bgB[i10] * w10 + bgB[i01] * w01 + bgB[i11] * w11;

      const idx = (rowOff + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const nr = Math.min(255, (r / Math.max(60, estR)) * targetWhite);
      const ng = Math.min(255, (g / Math.max(60, estG)) * targetWhite);
      const nb = Math.min(255, (b / Math.max(60, estB)) * targetWhite);

      // Gentle glare highlight roll-off so blown-out reflections don't wash nearby ink
      data[idx] = Math.min(255, Math.max(0, r * (1 - strength) + nr * strength));
      data[idx + 1] = Math.min(255, Math.max(0, g * (1 - strength) + ng * strength));
      data[idx + 2] = Math.min(255, Math.max(0, b * (1 - strength) + nb * strength));
    }
  }
}

/**
 * Flattens curved open-book pages using a cylindrical arc vertical & horizontal dewarp
 * and lifts the center spine shadow.
 */
export function applyBookCurveDewarp(srcCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  if (w < 32 || h < 32) return srcCanvas;

  const sctx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!sctx) return srcCanvas;
  const srcData = sctx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const octx = outCanvas.getContext('2d');
  if (!octx) return srcCanvas;

  const outImg = octx.createImageData(w, h);
  const out = outImg.data;

  // Cylindrical book curve compensation: pages curve gently down near top/bottom edges toward the spine
  const curveAmpY = h * 0.028;
  const isSpread = w > h * 1.15;

  for (let y = 0; y < h; y++) {
    const ny = (y / Math.max(1, h - 1)) * 2 - 1; // -1..1
    const rowOut = y * w * 4;
    for (let x = 0; x < w; x++) {
      const nx = x / Math.max(1, w - 1); // 0..1
      // Spine factor peaks near center (spread) or left edge (single book page)
      const spineProx = isSpread
        ? Math.exp(-Math.pow((nx - 0.5) / 0.16, 2))
        : Math.exp(-Math.pow(nx / 0.22, 2));

      // Un-bend vertical bow near spine + gently stretch compressed horizontal foreshortening near spine
      const sy = Math.min(h - 1, Math.max(0, y - spineProx * curveAmpY * (1 - ny * ny * 0.35)));
      const sxOffset = isSpread
        ? (nx < 0.5 ? -1 : 1) * spineProx * w * 0.014
        : -spineProx * w * 0.014;
      const sx = Math.min(w - 1, Math.max(0, x + sxOffset));

      const x0 = Math.min(w - 2, Math.max(0, sx | 0));
      const y0 = Math.min(h - 2, Math.max(0, sy | 0));
      const fx = sx - x0;
      const fy = sy - y0;

      const i00 = (y0 * w + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + w * 4;
      const i11 = i01 + 4;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      // Lift center gutter shadow subtly
      const shadowLift = 1 + spineProx * 0.16;
      const dstIdx = rowOut + x * 4;
      out[dstIdx] = Math.min(
        255,
        (srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11) * shadowLift
      );
      out[dstIdx + 1] = Math.min(
        255,
        (srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11) * shadowLift
      );
      out[dstIdx + 2] = Math.min(
        255,
        (srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11) * shadowLift
      );
      out[dstIdx + 3] = 255;
    }
  }

  octx.putImageData(outImg, 0, 0);
  return outCanvas;
}

/**
 * Splits a flattened 2-page open book spread into clean Left & Right page Blobs.
 */
export async function splitBookSpreadCanvas(
  canvas: HTMLCanvasElement
): Promise<{ leftBlob: Blob; rightBlob: Blob }> {
  const halfW = Math.max(32, Math.floor(canvas.width / 2));
  const h = canvas.height;

  const makeHalf = (sx: number, sw: number) => {
    const c = document.createElement('canvas');
    c.width = sw;
    c.height = h;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, sw, h);
      ctx.drawImage(canvas, sx, 0, sw, h, 0, 0, sw, h);
    }
    return canvasToBlob(c, 'image/png', 0.95);
  };

  const [leftBlob, rightBlob] = await Promise.all([
    makeHalf(0, halfW),
    makeHalf(halfW, canvas.width - halfW),
  ]);
  return { leftBlob, rightBlob };
}

/**
 * Composes Front and Back captures of an ID card / Passport neatly onto one Letter-proportioned page.
 */
export async function composeIdCardFrontBack(
  frontBlob: Blob,
  backBlob: Blob,
  layout: 'side-by-side' | 'stacked' = 'stacked'
): Promise<Blob> {
  const [frontImg, backImg] = await Promise.all([
    loadImageElementFromBlob(frontBlob),
    loadImageElementFromBlob(backBlob),
  ]);

  const pageW = layout === 'side-by-side' ? 1800 : 1275;
  const pageH = layout === 'side-by-side' ? 1275 : 1650;
  const canvas = document.createElement('canvas');
  canvas.width = pageW;
  canvas.height = pageH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable for ID composer.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, pageW, pageH);

  const drawCard = (img: HTMLImageElement, label: string, boxX: number, boxY: number, boxW: number, boxH: number) => {
    ctx.fillStyle = '#64748b';
    ctx.font = '600 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(label, boxX, boxY - 14);

    const scale = Math.min(boxW / Math.max(1, img.naturalWidth), boxH / Math.max(1, img.naturalHeight));
    const dw = Math.round(img.naturalWidth * scale);
    const dh = Math.round(img.naturalHeight * scale);
    const dx = boxX + Math.round((boxW - dw) / 2);
    const dy = boxY + Math.round((boxH - dh) / 2);

    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.12)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(dx, dy, dw, dh);
    ctx.restore();

    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(dx, dy, dw, dh);
  };

  if (layout === 'side-by-side') {
    const pad = 90;
    const gap = 70;
    const cardW = Math.floor((pageW - pad * 2 - gap) / 2);
    const cardH = Math.floor(pageH - pad * 2 - 60);
    drawCard(frontImg, 'FRONT SIDE', pad, pad + 36, cardW, cardH);
    drawCard(backImg, 'BACK SIDE', pad + cardW + gap, pad + 36, cardW, cardH);
  } else {
    const padX = 140;
    const padY = 120;
    const gap = 110;
    const cardW = pageW - padX * 2;
    const cardH = Math.floor((pageH - padY * 2 - gap - 60) / 2);
    drawCard(frontImg, 'FRONT SIDE', padX, padY + 24, cardW, cardH);
    drawCard(backImg, 'BACK SIDE', padX, padY + cardH + gap + 24, cardW, cardH);
  }

  return canvasToBlob(canvas, 'image/png', 0.95);
}

export interface BusinessCardContact {
  fullName: string;
  organization: string;
  title: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  rawText: string;
}

/**
 * Runs 100% offline Tesseract OCR on a captured business card and extracts structured contact fields.
 */
export async function extractBusinessCardContact(
  source: HTMLCanvasElement | Blob
): Promise<BusinessCardContact> {
  const Tesseract = await import('tesseract.js');
  const res = await Tesseract.recognize(source, 'eng');
  const rawText = (res?.data?.text || '').replace(/\r\n?/g, '\n').trim();
  const lines = rawText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 1);

  const emailMatch = rawText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const phoneMatch = rawText.match(/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}/);
  const webMatch = rawText.match(/(?:https?:\/\/|www\.)[^\s,;]+|\b[a-z0-9-]+\.(?:com|org|net|io|co|ai|edu|gov|biz)\b/i);

  const email = emailMatch ? emailMatch[0] : '';
  const phone = phoneMatch ? phoneMatch[0].trim() : '';
  const website = webMatch && !webMatch[0].includes('@') ? webMatch[0] : '';

  const nonContactLines = lines.filter((l) => {
    if (email && l.includes(email)) return false;
    if (phone && l.includes(phone)) return false;
    if (website && l.toLowerCase().includes(website.toLowerCase())) return false;
    return true;
  });

  const titleKeywords = /\b(ceo|cto|cfo|coo|vp|president|director|manager|engineer|developer|designer|founder|owner|partner|consultant|agent|broker|attorney|doctor|dr\.|specialist|lead|head|sales|marketing)\b/i;
  const orgKeywords = /\b(inc|llc|ltd|corp|company|co\.|group|studio|labs|solutions|partners|associates|agency|bank|realty|law|clinic|technologies|systems)\b/i;

  let fullName = '';
  let title = '';
  let organization = '';
  const addressParts: string[] = [];

  for (const line of nonContactLines) {
    if (!title && titleKeywords.test(line)) {
      title = line;
    } else if (!organization && orgKeywords.test(line)) {
      organization = line;
    } else if (!fullName && /^[A-Za-z][A-Za-z .'-]{2,36}$/.test(line) && line.split(/\s+/).length <= 4) {
      fullName = line;
    } else if (/\d/.test(line) && (/\b(st|ave|blvd|rd|dr|ln|suite|ste|floor|fl|box|\d{5})\b/i.test(line) || addressParts.length > 0)) {
      addressParts.push(line);
    } else if (!organization) {
      organization = line;
    }
  }

  if (!fullName && nonContactLines.length > 0) {
    fullName = nonContactLines[0];
  }

  return {
    fullName,
    organization,
    title,
    phone,
    email,
    website,
    address: addressParts.join(', '),
    rawText,
  };
}

export function buildVCardString(contact: BusinessCardContact): string {
  const esc = (v: string) => v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const parts = contact.fullName.trim().split(/\s+/);
  const firstName = parts[0] || '';
  const lastName = parts.length > 1 ? parts.slice(1).join(' ') : '';
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${esc(contact.fullName || contact.organization || 'Scanned Contact')}`,
    `N:${esc(lastName)};${esc(firstName)};;;`,
  ];
  if (contact.organization) lines.push(`ORG:${esc(contact.organization)}`);
  if (contact.title) lines.push(`TITLE:${esc(contact.title)}`);
  if (contact.phone) lines.push(`TEL;TYPE=WORK,VOICE:${contact.phone.replace(/[^\d+]/g, '') || contact.phone}`);
  if (contact.email) lines.push(`EMAIL;TYPE=PREF,INTERNET:${contact.email}`);
  if (contact.website) {
    const url = /^https?:\/\//i.test(contact.website) ? contact.website : `https://${contact.website}`;
    lines.push(`URL:${url}`);
  }
  if (contact.address) lines.push(`ADR;TYPE=WORK:;;${esc(contact.address)};;;;`);
  lines.push('NOTE:Scanned offline with LeafFuse PDF Pro');
  lines.push('END:VCARD');
  return lines.join('\r\n');
}

function applyPixelEnhancement(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  filterMode: ScanFilterMode,
  stabilized: boolean,
  removeShadowsGlare = false
): void {
  if (filterMode === 'original' && !stabilized && !removeShadowsGlare) return;

  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  // Run adaptive local illumination shadow & glare removal before tone curve
  if (removeShadowsGlare || filterMode === 'document' || filterMode === 'bw') {
    const strength =
      filterMode === 'document' || filterMode === 'bw'
        ? removeShadowsGlare
          ? 0.85
          : 0.55
        : filterMode === 'color-enhanced'
        ? 0.65
        : 0.55;
    applyShadowGlareNormalization(data, width, height, strength);
  }

  // Quick histogram stretch bounds (sampled every 4th pixel for speed on high-res mobile photos)
  let minLum = 255;
  let maxLum = 0;
  const hist = new Uint32Array(256);
  let sampleCount = 0;

  for (let i = 0; i < data.length; i += 16) {
    const l = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    hist[l]++;
    sampleCount++;
  }

  // Find 2nd and 95th percentile luminance to normalize uneven phone lighting without clipping ink
  let acc = 0;
  const lowTarget = sampleCount * 0.02;
  const highTarget = sampleCount * 0.94;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (minLum === 255 && acc >= lowTarget) minLum = v;
    if (acc >= highTarget) {
      maxLum = v;
      break;
    }
  }
  if (maxLum - minLum < 30) {
    minLum = 0;
    maxLum = 255;
  }
  const rangeInv = 255 / Math.max(1, maxLum - minLum);

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    if (filterMode === 'original') {
      if (stabilized) {
        const blend = 0.25;
        const nr = Math.min(255, Math.max(0, (r - minLum) * rangeInv));
        const ng = Math.min(255, Math.max(0, (g - minLum) * rangeInv));
        const nb = Math.min(255, Math.max(0, (b - minLum) * rangeInv));
        r = r * (1 - blend) + nr * blend;
        g = g * (1 - blend) + ng * blend;
        b = b * (1 - blend) + nb * blend;
      }
    } else if (filterMode === 'color-enhanced') {
      // Enhanced Color: crisp white paper + rich vivid ink/photos
      r = Math.min(255, Math.max(0, (r - minLum) * rangeInv * 1.04));
      g = Math.min(255, Math.max(0, (g - minLum) * rangeInv * 1.04));
      b = Math.min(255, Math.max(0, (b - minLum) * rangeInv * 1.04));
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // Saturation boost (+22%) on non-paper regions
      if (lum < 225) {
        const sat = 1.22;
        r = Math.min(255, Math.max(0, lum + (r - lum) * sat));
        g = Math.min(255, Math.max(0, lum + (g - lum) * sat));
        b = Math.min(255, Math.max(0, lum + (b - lum) * sat));
      } else {
        const lift = ((lum - 225) / 30) * 24;
        r = Math.min(255, r + lift);
        g = Math.min(255, g + lift);
        b = Math.min(255, b + lift);
      }
    } else if (filterMode === 'document') {
      // Magic Document: pure crisp white background + sharp dark readable text
      r = Math.min(255, Math.max(0, (r - minLum) * rangeInv * 1.08));
      g = Math.min(255, Math.max(0, (g - minLum) * rangeInv * 1.08));
      b = Math.min(255, Math.max(0, (b - minLum) * rangeInv * 1.08));
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum > 180) {
        const lift = ((lum - 180) / 75) * 65;
        r = Math.min(255, r + lift);
        g = Math.min(255, g + lift);
        b = Math.min(255, b + lift);
      } else if (lum < 135) {
        r *= 0.80;
        g *= 0.80;
        b *= 0.80;
      }
    } else if (filterMode === 'grayscale') {
      const gray = Math.min(255, Math.max(0, (0.299 * r + 0.587 * g + 0.114 * b - minLum) * rangeInv));
      r = g = b = gray;
    } else if (filterMode === 'bw') {
      const gray = (0.299 * r + 0.587 * g + 0.114 * b - minLum) * rangeInv;
      const bw = gray > 152 ? 255 : gray < 105 ? 12 : Math.round(((gray - 105) / 47) * 243 + 12);
      r = g = b = Math.min(255, Math.max(0, bw));
    }

    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }

  ctx.putImageData(imageData, 0, 0);
}

/**
 * Renders a scanned page with all active transforms (rotation, deskew/stabilize,
 * book curve flattening, horizontal/vertical flips, shadow/glare removal, and scan tone enhancement)
 * onto an HTMLCanvasElement.
 */
export async function renderScannedPageToCanvas(
  page: ScannedPageItem,
  maxEdge = 8192,
  options?: { ignoreCrop?: boolean }
): Promise<HTMLCanvasElement> {
  // If user toggled Smart Cleanup OFF for this page and we have the raw uncropped photo, allow showing clean raw photo
  const useRawSource = page.smartEnhanced === false && page.rawUncroppedBlob && !options?.ignoreCrop;
  const img = await loadImageElementFromBlob(useRawSource ? page.rawUncroppedBlob! : page.originalBlob);
  const rot90 = normalizeQuarterRotation(page.rotationDeg);
  const swap = rot90 === 90 || rot90 === 270;

  const baseW = swap ? img.naturalHeight : img.naturalWidth;
  const baseH = swap ? img.naturalWidth : img.naturalHeight;
  const scale = maxEdge > 0 ? Math.min(1, maxEdge / Math.max(1, baseW, baseH)) : 1;

  const outW = Math.max(1, Math.round(baseW * scale));
  const outH = Math.max(1, Math.round(baseH * scale));

  let canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);

  const fineDeg = page.smartEnhanced === false ? 0 : page.fineAngleDeg;
  const fineRad = (fineDeg * Math.PI) / 180;
  const deskewZoom =
    Math.abs(fineDeg) > 0.05
      ? 1 + Math.abs(Math.sin(fineRad)) * Math.max(outW / outH, outH / outW) * 0.55
      : 1;

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.scale(page.flipHorizontal ? -1 : 1, page.flipVertical ? -1 : 1);

  if (deskewZoom !== 1) {
    ctx.scale(deskewZoom, deskewZoom);
  }

  ctx.rotate(((rot90 + fineDeg) * Math.PI) / 180);

  const drawW = swap ? outH : outW;
  const drawH = swap ? outW : outH;
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  if (page.bookDewarp && page.smartEnhanced !== false) {
    canvas = applyBookCurveDewarp(canvas);
  }

  const enhCtx = canvas.getContext('2d', { willReadFrequently: true });
  if (enhCtx && page.smartEnhanced !== false) {
    applyPixelEnhancement(
      enhCtx,
      canvas.width,
      canvas.height,
      page.filterMode,
      page.stabilized,
      Boolean(page.removeShadowsGlare)
    );
  }

  // Apply non-destructive manual crop rectangle if active
  if (!options?.ignoreCrop && page.cropRect && isCroppedRect(page.cropRect)) {
    const cx = Math.max(0, Math.min(0.95, page.cropRect.x));
    const cy = Math.max(0, Math.min(0.95, page.cropRect.y));
    const cw = Math.max(0.05, Math.min(1 - cx, page.cropRect.width));
    const ch = Math.max(0.05, Math.min(1 - cy, page.cropRect.height));

    const sx = Math.round(cx * canvas.width);
    const sy = Math.round(cy * canvas.height);
    const sw = Math.max(16, Math.round(cw * canvas.width));
    const sh = Math.max(16, Math.round(ch * canvas.height));

    const croppedCanvas = document.createElement('canvas');
    croppedCanvas.width = sw;
    croppedCanvas.height = sh;
    const cctx = croppedCanvas.getContext('2d');
    if (cctx) {
      cctx.fillStyle = '#ffffff';
      cctx.fillRect(0, 0, sw, sh);
      cctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
      return croppedCanvas;
    }
  }

  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Failed to encode image as ${mimeType}.`));
      },
      mimeType,
      mimeType === 'image/jpeg' ? quality : undefined
    );
  });
}

function sanitizeFileStem(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/\.(png|jpe?g|webp|pdf)$/i, '')
    .replace(/[/\\?%*:|"<>]+/g, '_')
    .replace(/\s+/g, '_');
  return cleaned || `Camera_Scan_${new Date().toISOString().slice(0, 10)}`;
}

/**
 * Exports one or more scanned pages as a crisp multi-page PDF, Searchable OCR PDF,
 * PNG, or JPEG file(s) at full uncompressed native camera sensor resolution (0% compression).
 */
export async function exportScannedPages(
  pages: ScannedPageItem[],
  format: ScanSaveFormat,
  options: {
    combineMode: ScanCombineMode;
    baseName: string;
    jpegQuality?: number;
    uncompressed?: boolean;
    maxEdge?: number;
    onOcrProgress?: (pageIdx: number, total: number) => void;
  }
): Promise<ExportScanResult> {
  if (pages.length === 0) {
    throw new Error('No scanned pages to save.');
  }

  const isUncompressed = options.uncompressed !== false;
  const quality = isUncompressed ? 1.0 : (options.jpegQuality ?? 1.0);
  const stem = sanitizeFileStem(options.baseName);

  // Render all pages at full native camera sensor megapixel resolution (no downscaling)
  const renderedCanvases: HTMLCanvasElement[] = [];
  const maxEdgePerPage = options.maxEdge ?? 8192;
  for (const page of pages) {
    renderedCanvases.push(await renderScannedPageToCanvas(page, maxEdgePerPage));
  }

  // Multi-page PDF or Searchable OCR PDF export via pdf-lib (+ offline tesseract.js)
  if (format === 'pdf' || format === 'ocr-pdf') {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    let ocrWorker: any = null;
    let TesseractMod: any = null;

    if (format === 'ocr-pdf') {
      try {
        TesseractMod = await import('tesseract.js');
        ocrWorker = await TesseractMod.createWorker('eng');
      } catch (err) {
        console.warn('OCR worker init fallback:', err);
      }
    }

    try {
      for (let i = 0; i < renderedCanvases.length; i++) {
        const canvas = renderedCanvases[i];
        let embeddedImg;
        if (isUncompressed) {
          const pngBlob = await canvasToBlob(canvas, 'image/png', 1.0);
          const pngBytes = await pngBlob.arrayBuffer();
          embeddedImg = await pdfDoc.embedPng(pngBytes);
        } else {
          const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
          const jpgBytes = await jpgBlob.arrayBuffer();
          embeddedImg = await pdfDoc.embedJpg(jpgBytes);
        }

        // Size page proportionally to US Letter width (612pt) or landscape equivalent
        const aspect = canvas.height / Math.max(1, canvas.width);
        const pageW = canvas.width >= canvas.height ? 792 : 612;
        const pageH = Math.max(200, Math.round(pageW * aspect));
        const pdfPage = pdfDoc.addPage([pageW, pageH]);

        // If Searchable OCR PDF, embed invisible selectable text layer matching word bounding boxes
        if (format === 'ocr-pdf') {
          options.onOcrProgress?.(i + 1, renderedCanvases.length);
          try {
            const recognized = ocrWorker
              ? await ocrWorker.recognize(canvas)
              : TesseractMod
              ? await TesseractMod.recognize(canvas, 'eng')
              : null;
            const words: any[] = recognized?.data?.words || [];
            const scaleX = pageW / Math.max(1, canvas.width);
            const scaleY = pageH / Math.max(1, canvas.height);

            if (words.length > 0) {
              for (const w of words) {
                const txt = String(w.text || '').replace(/[^\x20-\x7E]/g, '').trim();
                if (!txt || !w.bbox) continue;
                const x = Math.max(0, w.bbox.x0 * scaleX);
                const boxH = Math.max(6, (w.bbox.y1 - w.bbox.y0) * scaleY);
                const y = Math.max(2, pageH - w.bbox.y1 * scaleY);
                pdfPage.drawText(txt, {
                  x,
                  y,
                  size: Math.min(32, Math.max(6, boxH * 0.85)),
                  font,
                  color: rgb(0, 0, 0),
                  opacity: 0.001,
                });
              }
            } else if (recognized?.data?.text) {
              const cleanLines = String(recognized.data.text)
                .replace(/[^\x20-\x7E\n]/g, '')
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean);
              let cy = pageH - 24;
              for (const line of cleanLines) {
                if (cy < 12) break;
                pdfPage.drawText(line.slice(0, 120), {
                  x: 18,
                  y: cy,
                  size: 10,
                  font,
                  color: rgb(0, 0, 0),
                  opacity: 0.001,
                });
                cy -= 14;
              }
            }
          } catch (ocrErr) {
            console.warn(`OCR page ${i + 1} skipped:`, ocrErr);
          }
        }

        pdfPage.drawImage(embeddedImg, {
          x: 0,
          y: 0,
          width: pageW,
          height: pageH,
        });
      }
    } finally {
      try {
        await ocrWorker?.terminate?.();
      } catch {}
    }

    const pdfBytes = await pdfDoc.save();
    const pdfBlob = new Blob([new Uint8Array(pdfBytes).buffer], { type: 'application/pdf' });
    const suffix = format === 'ocr-pdf' ? '_OCR' : '';
    const fileName = `${stem}${suffix}.pdf`;
    const file = new File([pdfBlob], fileName, { type: 'application/pdf' });
    return { files: [file], primaryFile: file, mimeType: 'application/pdf' };
  }

  const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
  const ext = format === 'png' ? 'png' : 'jpg';

  // Single page OR combined vertical strip
  if (renderedCanvases.length === 1 || options.combineMode === 'single-strip') {
    let finalCanvas: HTMLCanvasElement;

    if (renderedCanvases.length === 1) {
      finalCanvas = renderedCanvases[0];
    } else {
      const targetWidth = Math.min(
        2200,
        Math.max(...renderedCanvases.map((c) => c.width))
      );
      const dividerGap = 24;
      const scaledHeights = renderedCanvases.map((c) =>
        Math.max(1, Math.round((c.height / Math.max(1, c.width)) * targetWidth))
      );
      const totalHeight =
        scaledHeights.reduce((sum, h) => sum + h, 0) +
        dividerGap * (renderedCanvases.length - 1);

      // Respect browser canvas max height safely (~14,000px)
      const safetyScale = totalHeight > 14000 ? 14000 / totalHeight : 1;
      const outW = Math.max(1, Math.round(targetWidth * safetyScale));
      const outH = Math.max(1, Math.round(totalHeight * safetyScale));

      finalCanvas = document.createElement('canvas');
      finalCanvas.width = outW;
      finalCanvas.height = outH;
      const ctx = finalCanvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable for combining pages.');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outW, outH);

      let cursorY = 0;
      for (let i = 0; i < renderedCanvases.length; i++) {
        const drawH = Math.max(1, Math.round(scaledHeights[i] * safetyScale));
        ctx.drawImage(renderedCanvases[i], 0, cursorY, outW, drawH);
        cursorY += drawH;

        if (i < renderedCanvases.length - 1) {
          const gapH = Math.max(4, Math.round(dividerGap * safetyScale));
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(0, cursorY, outW, gapH);
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(0, cursorY + Math.floor(gapH / 2), outW, 1);
          cursorY += gapH;
        }
      }
    }

    const blob = await canvasToBlob(finalCanvas, mimeType, quality);
    const fileName = `${stem}.${ext}`;
    const file = new File([blob], fileName, { type: mimeType });
    return { files: [file], primaryFile: file, mimeType };
  }

  // Separate PNG or JPEG file per scanned page
  const files: File[] = [];
  for (let i = 0; i < renderedCanvases.length; i++) {
    const blob = await canvasToBlob(renderedCanvases[i], mimeType, quality);
    const fileName = `${stem}_Page_${i + 1}.${ext}`;
    files.push(new File([blob], fileName, { type: mimeType }));
  }

  return { files, primaryFile: files[0], mimeType };
}

// ============================================================================
// Real-Time Document Edge Detection & Perspective Crop (100% Offline)
// ============================================================================

export interface NormalizedPoint {
  x: number;
  y: number;
}

export interface NormalizedQuad {
  topLeft: NormalizedPoint;
  topRight: NormalizedPoint;
  bottomRight: NormalizedPoint;
  bottomLeft: NormalizedPoint;
}

export interface EdgeDetectionResult {
  quad: NormalizedQuad;
  confidence: number;
}

interface FittedLine {
  // Parameterized either as y = m * x + b (horizontal) or x = m * y + b (vertical)
  m: number;
  b: number;
  inlierRatio: number;
  meanStrength: number;
}

function fitRobustLine(
  samples: { t: number; v: number; strength: number }[],
  inlierThreshold: number
): FittedLine | null {
  if (samples.length < 5) return null;

  // Compute pairwise slopes from well-spaced sample pairs and take median slope (Theil-Sen estimator)
  const slopes: number[] = [];
  for (let i = 0; i < samples.length; i++) {
    for (let j = i + 2; j < samples.length; j++) {
      const dt = samples[j].t - samples[i].t;
      if (Math.abs(dt) < 8) continue;
      const s = (samples[j].v - samples[i].v) / dt;
      if (Math.abs(s) <= 0.45) {
        slopes.push(s);
      }
    }
  }
  if (slopes.length === 0) return null;
  slopes.sort((a, b) => a - b);
  const medianSlope = slopes[Math.floor(slopes.length / 2)];

  const intercepts = samples.map((s) => s.v - medianSlope * s.t).sort((a, b) => a - b);
  const medianIntercept = intercepts[Math.floor(intercepts.length / 2)];

  // Select inliers close to the median line
  const inliers = samples.filter(
    (s) => Math.abs(s.v - (medianSlope * s.t + medianIntercept)) <= inlierThreshold
  );
  if (inliers.length < Math.max(4, Math.floor(samples.length * 0.45))) return null;

  // Weighted least squares refit over inliers
  let sumW = 0;
  let sumT = 0;
  let sumV = 0;
  let sumTT = 0;
  let sumTV = 0;
  let totalStrength = 0;
  for (const p of inliers) {
    const w = Math.max(1, p.strength);
    sumW += w;
    sumT += w * p.t;
    sumV += w * p.v;
    sumTT += w * p.t * p.t;
    sumTV += w * p.t * p.v;
    totalStrength += p.strength;
  }

  const denom = sumW * sumTT - sumT * sumT;
  const m = Math.abs(denom) > 1e-6 ? (sumW * sumTV - sumT * sumV) / denom : medianSlope;
  const b = (sumV - m * sumT) / sumW;

  if (Math.abs(m) > 0.42) return null;

  return {
    m,
    b,
    inlierRatio: inliers.length / samples.length,
    meanStrength: totalStrength / inliers.length,
  };
}

function intersectHorizontalAndVertical(
  horiz: FittedLine, // y = mh * x + bh
  vert: FittedLine // x = mv * y + bv
): { x: number; y: number } | null {
  const denom = 1 - vert.m * horiz.m;
  if (Math.abs(denom) < 1e-5) return null;
  const x = (vert.m * horiz.b + vert.b) / denom;
  const y = horiz.m * x + horiz.b;
  return { x, y };
}

function polygonArea(pts: { x: number; y: number }[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

function isConvexQuad(pts: { x: number; y: number }[]): boolean {
  if (pts.length !== 4) return false;
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % 4];
    const p2 = pts[(i + 2) % 4];
    const cross = (p1.x - p0.x) * (p2.y - p1.y) - (p1.y - p0.y) * (p2.x - p1.x);
    if (Math.abs(cross) < 1e-4) return false;
    const cur = cross > 0 ? 1 : -1;
    if (sign === 0) sign = cur;
    else if (sign !== cur) return false;
  }
  return true;
}

/**
 * Detects a rectangular paper/document boundary from RGBA pixel data using
 * directional gradient scanning + Theil-Sen robust line fitting + quad validation.
 */
export function detectDocumentQuadFromImageData(
  data: Uint8ClampedArray,
  w: number,
  h: number
): EdgeDetectionResult | null {
  if (w < 48 || h < 48) return null;

  // 1. Grayscale luminance + simple 3x3 box smoothing to suppress paper text/texture noise
  const rawLum = new Float32Array(w * h);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    rawLum[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }

  const lum = new Float32Array(rawLum);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      lum[row + x] =
        (rawLum[row - w + x - 1] +
          rawLum[row - w + x] +
          rawLum[row - w + x + 1] +
          rawLum[row + x - 1] +
          rawLum[row + x] * 2 +
          rawLum[row + x + 1] +
          rawLum[row + w + x - 1] +
          rawLum[row + w + x] +
          rawLum[row + w + x + 1]) /
        10;
    }
  }

  // Estimate center interior luminance vs outer border luminance to reward paper-vs-desk transitions
  let centerSum = 0;
  let centerCnt = 0;
  for (let y = Math.floor(h * 0.35); y < Math.floor(h * 0.65); y += 2) {
    for (let x = Math.floor(w * 0.35); x < Math.floor(w * 0.65); x += 2) {
      centerSum += lum[y * w + x];
      centerCnt++;
    }
  }
  const centerMean = centerCnt > 0 ? centerSum / centerCnt : 180;

  let borderSum = 0;
  let borderCnt = 0;
  for (let x = 2; x < w - 2; x += 3) {
    borderSum += lum[2 * w + x] + lum[(h - 3) * w + x];
    borderCnt += 2;
  }
  for (let y = 2; y < h - 2; y += 3) {
    borderSum += lum[y * w + 2] + lum[y * w + (w - 3)];
    borderCnt += 2;
  }
  const borderMean = borderCnt > 0 ? borderSum / borderCnt : 90;
  const centerBrighter = centerMean - borderMean > 12;

  const numBands = 16;
  const marginPad = 3;
  const minGrad = 12;

  // Scan left & right boundaries along horizontal strips across middle 68% height
  const leftSamples: { t: number; v: number; strength: number }[] = [];
  const rightSamples: { t: number; v: number; strength: number }[] = [];
  const yStart = Math.floor(h * 0.16);
  const yEnd = Math.floor(h * 0.84);
  const maxScanX = Math.floor(w * 0.45);

  for (let i = 0; i < numBands; i++) {
    const y = Math.round(yStart + ((yEnd - yStart) * i) / (numBands - 1));
    const row = y * w;

    // Left edge: scan inward from left edge
    let bestLX = -1;
    let bestLScore = minGrad;
    for (let x = marginPad; x < maxScanX; x++) {
      const diff = lum[row + x + 2] - lum[row + x - 2];
      const absDiff = Math.abs(diff);
      const polarityBonus = centerBrighter && diff > 0 ? 1.35 : 1.0;
      const score = absDiff * polarityBonus;
      if (score > bestLScore) {
        bestLScore = score;
        bestLX = x;
      }
    }
    if (bestLX >= 0) {
      leftSamples.push({ t: y, v: bestLX, strength: bestLScore });
    }

    // Right edge: scan inward from right edge
    let bestRX = -1;
    let bestRScore = minGrad;
    for (let x = w - 1 - marginPad; x > w - maxScanX; x--) {
      const diff = lum[row + x - 2] - lum[row + x + 2];
      const absDiff = Math.abs(diff);
      const polarityBonus = centerBrighter && diff > 0 ? 1.35 : 1.0;
      const score = absDiff * polarityBonus;
      if (score > bestRScore) {
        bestRScore = score;
        bestRX = x;
      }
    }
    if (bestRX >= 0) {
      rightSamples.push({ t: y, v: bestRX, strength: bestRScore });
    }
  }

  // Scan top & bottom boundaries along vertical strips across middle 68% width
  const topSamples: { t: number; v: number; strength: number }[] = [];
  const bottomSamples: { t: number; v: number; strength: number }[] = [];
  const xStart = Math.floor(w * 0.16);
  const xEnd = Math.floor(w * 0.84);
  const maxScanY = Math.floor(h * 0.45);

  for (let i = 0; i < numBands; i++) {
    const x = Math.round(xStart + ((xEnd - xStart) * i) / (numBands - 1));

    // Top edge: scan downward from top
    let bestTY = -1;
    let bestTScore = minGrad;
    for (let y = marginPad; y < maxScanY; y++) {
      const diff = lum[(y + 2) * w + x] - lum[(y - 2) * w + x];
      const absDiff = Math.abs(diff);
      const polarityBonus = centerBrighter && diff > 0 ? 1.35 : 1.0;
      const score = absDiff * polarityBonus;
      if (score > bestTScore) {
        bestTScore = score;
        bestTY = y;
      }
    }
    if (bestTY >= 0) {
      topSamples.push({ t: x, v: bestTY, strength: bestTScore });
    }

    // Bottom edge: scan upward from bottom
    let bestBY = -1;
    let bestBScore = minGrad;
    for (let y = h - 1 - marginPad; y > h - maxScanY; y--) {
      const diff = lum[(y - 2) * w + x] - lum[(y + 2) * w + x];
      const absDiff = Math.abs(diff);
      const polarityBonus = centerBrighter && diff > 0 ? 1.35 : 1.0;
      const score = absDiff * polarityBonus;
      if (score > bestBScore) {
        bestBScore = score;
        bestBY = y;
      }
    }
    if (bestBY >= 0) {
      bottomSamples.push({ t: x, v: bestBY, strength: bestBScore });
    }
  }

  const tolX = Math.max(4, w * 0.045);
  const tolY = Math.max(4, h * 0.045);

  const topLine = fitRobustLine(topSamples, tolY);
  const bottomLine = fitRobustLine(bottomSamples, tolY);
  const leftLine = fitRobustLine(leftSamples, tolX);
  const rightLine = fitRobustLine(rightSamples, tolX);

  if (!topLine || !bottomLine || !leftLine || !rightLine) return null;

  const tl = intersectHorizontalAndVertical(topLine, leftLine);
  const tr = intersectHorizontalAndVertical(topLine, rightLine);
  const br = intersectHorizontalAndVertical(bottomLine, rightLine);
  const bl = intersectHorizontalAndVertical(bottomLine, leftLine);

  if (!tl || !tr || !br || !bl) return null;

  const pts = [tl, tr, br, bl];
  // Ensure all corners sit cleanly inside the camera frame
  for (const pt of pts) {
    if (pt.x < 1 || pt.x > w - 2 || pt.y < 1 || pt.y > h - 2) {
      return null;
    }
  }

  if (!isConvexQuad(pts)) return null;

  const areaRatio = polygonArea(pts) / (w * h);
  if (areaRatio < 0.12 || areaRatio > 0.97) return null;

  const topW = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const botW = Math.hypot(br.x - bl.x, br.y - bl.y);
  const leftH = Math.hypot(bl.x - tl.x, bl.y - tl.y);
  const rightH = Math.hypot(br.x - tr.x, br.y - tr.y);

  const minSide = Math.min(topW, botW, leftH, rightH);
  if (minSide < Math.min(w, h) * 0.22) return null;

  // Reject wildly distorted trapezoids
  if (Math.max(topW, botW) / Math.max(1, Math.min(topW, botW)) > 1.8) return null;
  if (Math.max(leftH, rightH) / Math.max(1, Math.min(leftH, rightH)) > 1.8) return null;

  const avgInlier =
    (topLine.inlierRatio + bottomLine.inlierRatio + leftLine.inlierRatio + rightLine.inlierRatio) / 4;
  const avgStrength =
    (topLine.meanStrength + bottomLine.meanStrength + leftLine.meanStrength + rightLine.meanStrength) / 4;

  if (avgInlier < 0.48 || avgStrength < 13) return null;

  const confidence = Math.min(1, avgInlier * 0.6 + Math.min(1, avgStrength / 55) * 0.4);

  return {
    quad: {
      topLeft: { x: tl.x / w, y: tl.y / h },
      topRight: { x: tr.x / w, y: tr.y / h },
      bottomRight: { x: br.x / w, y: br.y / h },
      bottomLeft: { x: bl.x / w, y: bl.y / h },
    },
    confidence,
  };
}

export function detectDocumentQuadFromVideo(
  video: HTMLVideoElement,
  scratchCanvas?: HTMLCanvasElement
): EdgeDetectionResult | null {
  if (video.readyState < 2 || video.videoWidth < 64 || video.videoHeight < 64) {
    return null;
  }
  const maxDim = 200;
  const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
  const sw = Math.max(48, Math.round(video.videoWidth * scale));
  const sh = Math.max(48, Math.round(video.videoHeight * scale));

  const canvas = scratchCanvas ?? document.createElement('canvas');
  if (canvas.width !== sw) canvas.width = sw;
  if (canvas.height !== sh) canvas.height = sh;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(video, 0, 0, sw, sh);
  const imgData = ctx.getImageData(0, 0, sw, sh);
  return detectDocumentQuadFromImageData(imgData.data, sw, sh);
}

export function smoothNormalizedQuad(
  prev: NormalizedQuad | null,
  next: NormalizedQuad,
  alpha = 0.35
): NormalizedQuad {
  if (!prev) return next;
  const lerp = (a: number, b: number) => a + (b - a) * alpha;
  return {
    topLeft: { x: lerp(prev.topLeft.x, next.topLeft.x), y: lerp(prev.topLeft.y, next.topLeft.y) },
    topRight: { x: lerp(prev.topRight.x, next.topRight.x), y: lerp(prev.topRight.y, next.topRight.y) },
    bottomRight: {
      x: lerp(prev.bottomRight.x, next.bottomRight.x),
      y: lerp(prev.bottomRight.y, next.bottomRight.y),
    },
    bottomLeft: {
      x: lerp(prev.bottomLeft.x, next.bottomLeft.x),
      y: lerp(prev.bottomLeft.y, next.bottomLeft.y),
    },
  };
}

export function computeQuadDrift(a: NormalizedQuad, b: NormalizedQuad): number {
  const d1 = Math.hypot(a.topLeft.x - b.topLeft.x, a.topLeft.y - b.topLeft.y);
  const d2 = Math.hypot(a.topRight.x - b.topRight.x, a.topRight.y - b.topRight.y);
  const d3 = Math.hypot(a.bottomRight.x - b.bottomRight.x, a.bottomRight.y - b.bottomRight.y);
  const d4 = Math.hypot(a.bottomLeft.x - b.bottomLeft.x, a.bottomLeft.y - b.bottomLeft.y);
  return Math.max(d1, d2, d3, d4);
}

/**
 * Solves an 8x8 linear system A * x = b via Gaussian elimination with partial pivoting
 * to compute the 3x3 perspective homography matrix from destination rect to source quad.
 */
function solveHomographyDestToSrc(
  dstW: number,
  dstH: number,
  srcPts: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }]
): number[] | null {
  const dstPts = [
    { x: 0, y: 0 },
    { x: dstW, y: 0 },
    { x: dstW, y: dstH },
    { x: 0, y: dstH },
  ];

  const A: number[][] = [];
  const B: number[] = [];

  for (let i = 0; i < 4; i++) {
    const u = dstPts[i].x;
    const v = dstPts[i].y;
    const x = srcPts[i].x;
    const y = srcPts[i].y;
    A.push([u, v, 1, 0, 0, 0, -x * u, -x * v]);
    B.push(x);
    A.push([0, 0, 0, u, v, 1, -y * u, -y * v]);
    B.push(y);
  }

  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(A[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(A[r][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-10) return null;
    if (pivotRow !== col) {
      [A[col], A[pivotRow]] = [A[pivotRow], A[col]];
      [B[col], B[pivotRow]] = [B[pivotRow], B[col]];
    }
    const diag = A[col][col];
    for (let c = col; c < n; c++) A[col][c] /= diag;
    B[col] /= diag;

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = A[r][col];
      for (let c = col; c < n; c++) A[r][c] -= factor * A[col][c];
      B[r] -= factor * B[col];
    }
  }

  return [B[0], B[1], B[2], B[3], B[4], B[5], B[6], B[7], 1];
}

/**
 * Extracts and perspective-flattens the detected document quadrilateral from a full-resolution
 * camera capture canvas using bilinear interpolation.
 */
export function warpQuadFromSourceCanvas(
  srcCanvas: HTMLCanvasElement,
  quad: NormalizedQuad,
  maxEdge = 8192
): HTMLCanvasElement {
  const sw = srcCanvas.width;
  const sh = srcCanvas.height;

  const tl = { x: quad.topLeft.x * sw, y: quad.topLeft.y * sh };
  const tr = { x: quad.topRight.x * sw, y: quad.topRight.y * sh };
  const br = { x: quad.bottomRight.x * sw, y: quad.bottomRight.y * sh };
  const bl = { x: quad.bottomLeft.x * sw, y: quad.bottomLeft.y * sh };

  const widthTop = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const widthBot = Math.hypot(br.x - bl.x, br.y - bl.y);
  const heightLeft = Math.hypot(bl.x - tl.x, bl.y - tl.y);
  const heightRight = Math.hypot(br.x - tr.x, br.y - tr.y);

  let dstW = Math.max(64, Math.round(Math.max(widthTop, widthBot)));
  let dstH = Math.max(64, Math.round(Math.max(heightLeft, heightRight)));

  const scale = maxEdge > 0 ? Math.min(1, maxEdge / Math.max(dstW, dstH)) : 1;
  dstW = Math.max(64, Math.round(dstW * scale));
  dstH = Math.max(64, Math.round(dstH * scale));

  const H = solveHomographyDestToSrc(dstW, dstH, [tl, tr, br, bl]);
  if (!H) return srcCanvas;

  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) return srcCanvas;
  const srcData = srcCtx.getImageData(0, 0, sw, sh).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = dstW;
  outCanvas.height = dstH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return srcCanvas;

  const outImage = outCtx.createImageData(dstW, dstH);
  const out = outImage.data;

  const h0 = H[0], h1 = H[1], h2 = H[2];
  const h3 = H[3], h4 = H[4], h5 = H[5];
  const h6 = H[6], h7 = H[7], h8 = H[8];
  const maxX = sw - 2;
  const maxY = sh - 2;

  for (let v = 0; v < dstH; v++) {
    const rowOut = v * dstW * 4;
    const baseNumX = h1 * v + h2;
    const baseNumY = h4 * v + h5;
    const baseDen = h7 * v + h8;

    for (let u = 0; u < dstW; u++) {
      const denom = h6 * u + baseDen;
      const sx = (h0 * u + baseNumX) / denom;
      const sy = (h3 * u + baseNumY) / denom;

      const x0 = sx < 0 ? 0 : sx > maxX ? maxX : sx | 0;
      const y0 = sy < 0 ? 0 : sy > maxY ? maxY : sy | 0;
      const fx = Math.max(0, Math.min(1, sx - x0));
      const fy = Math.max(0, Math.min(1, sy - y0));

      const i00 = (y0 * sw + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + sw * 4;
      const i11 = i01 + 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const dstIdx = rowOut + u * 4;
      out[dstIdx] = srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      out[dstIdx + 1] =
        srcData[i00 + 1] * w00 +
        srcData[i10 + 1] * w10 +
        srcData[i01 + 1] * w01 +
        srcData[i11 + 1] * w11;
      out[dstIdx + 2] =
        srcData[i00 + 2] * w00 +
        srcData[i10 + 2] * w10 +
        srcData[i01 + 2] * w01 +
        srcData[i11 + 2] * w11;
      out[dstIdx + 3] = 255;
    }
  }

  outCtx.putImageData(outImage, 0, 0);
  return outCanvas;
}

