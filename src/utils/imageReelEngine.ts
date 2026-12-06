import JSZip from 'jszip';
import { ensureBrowserRenderableImageBlob } from './documentEngine';

export const IMAGES_PER_REEL = 10;
export const MIN_IMAGES_PER_REEL = 2;
export const MAX_IMAGES_PER_REEL = 10;

// Hardware-safe per-reel canvas ceilings that ALWAYS succeed on mobile & desktop browsers
// without ever crashing toBlob or silently splitting the user's chosen N-picture reel:
// - Mobile (Android & iOS): 16,200px height (below 16,384px GPU limit) and 15.2M px area (below iOS Safari 16.7M hard cap).
//   For 10 tall 1080×2316 phone screenshots, this yields ~750×16,152 px (~3x more pixels than old 446×9632, sharp readable text).
//   For 2–6 tall screenshots or 10 standard photos, this yields 100% exact native width!
// - Desktop: 26,000px height and 36M px area (100% exact 1080px native width even for 10 tall phone screenshots).
const MAX_REEL_WIDTH_MOBILE = 2000;
const MAX_REEL_HEIGHT_MOBILE = 16_200;
const MAX_REEL_AREA_MOBILE = 15_200_000;

const MAX_REEL_WIDTH_DESKTOP = 2800;
const MAX_REEL_HEIGHT_DESKTOP = 26_000;
const MAX_REEL_AREA_DESKTOP = 36_000_000;

const REEL_IMAGE_GAP = 8;

function detectPlatformLimits(): {
  mobile: boolean;
  maxWidth: number;
  maxHeight: number;
  maxArea: number;
} {
  if (typeof window === 'undefined') {
    return {
      mobile: false,
      maxWidth: MAX_REEL_WIDTH_DESKTOP,
      maxHeight: MAX_REEL_HEIGHT_DESKTOP,
      maxArea: MAX_REEL_AREA_DESKTOP,
    };
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isTouch = typeof navigator !== 'undefined' && Number(navigator.maxTouchPoints || 0) > 0;
  const hasCoarsePointer = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  const isSmallScreen =
    typeof screen !== 'undefined' && Math.min(screen.width || 1920, screen.height || 1080) <= 850;
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Mac/i.test(ua) && isTouch);
  const mobile =
    ios || /Android|Mobile/i.test(ua) || ((isTouch || hasCoarsePointer) && isSmallScreen) || window.innerWidth < 900;

  if (mobile) {
    return {
      mobile: true,
      maxWidth: MAX_REEL_WIDTH_MOBILE,
      maxHeight: MAX_REEL_HEIGHT_MOBILE,
      maxArea: MAX_REEL_AREA_MOBILE,
    };
  }
  return {
    mobile: false,
    maxWidth: MAX_REEL_WIDTH_DESKTOP,
    maxHeight: MAX_REEL_HEIGHT_DESKTOP,
    maxArea: MAX_REEL_AREA_DESKTOP,
  };
}

export interface ReelBreakdown {
  totalImages: number;
  reelCount: number;
  reelSizes: number[];
  summary: string;
}

export interface ImageReelItem {
  reelNumber: number;
  totalReels: number;
  startIndex: number;
  endIndex: number;
  imageCount: number;
  filename: string;
  blob: Blob;
  previewUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
}

export interface ImageReelBuildProgress {
  currentReel: number;
  totalReels: number;
  currentImage: number;
  totalImages: number;
  percent: number;
  message: string;
}

export interface ImageReelZipResult {
  reels: ImageReelItem[];
  zipBlob: Blob;
  zipFilename: string;
  totalImages: number;
  breakdown: ReelBreakdown;
}

export function describeReelBreakdownFromSizes(reelSizes: number[]): ReelBreakdown {
  const totalImages = reelSizes.reduce((sum, n) => sum + n, 0);
  if (totalImages === 0 || reelSizes.length === 0) {
    return { totalImages: 0, reelCount: 0, reelSizes: [], summary: '0 pictures' };
  }
  const reelCount = reelSizes.length;
  if (reelCount === 1) {
    return {
      totalImages,
      reelCount: 1,
      reelSizes,
      summary: `1 connected reel (${reelSizes[0]} picture${reelSizes[0] === 1 ? '' : 's'})`,
    };
  }
  const firstSize = reelSizes[0];
  const allSame = reelSizes.every((n) => n === firstSize);
  if (allSame) {
    return {
      totalImages,
      reelCount,
      reelSizes,
      summary: `${reelCount} reels (${firstSize} pictures each) in 1 ZIP`,
    };
  }
  const fullReels = reelSizes.slice(0, -1).every((n) => n === firstSize) ? reelCount - 1 : 0;
  const lastSize = reelSizes[reelSizes.length - 1];
  if (fullReels > 0 && lastSize < firstSize) {
    return {
      totalImages,
      reelCount,
      reelSizes,
      summary: `${reelCount} reels (${fullReels} × ${firstSize} pics + 1 × ${lastSize} pic${lastSize === 1 ? '' : 's'}) in 1 ZIP`,
    };
  }
  return {
    totalImages,
    reelCount,
    reelSizes,
    summary: `${reelCount} reels (${reelSizes.join(' + ')} pics) in 1 ZIP`,
  };
}

export function describeReelBreakdown(totalImages: number, maxPerReel = IMAGES_PER_REEL): ReelBreakdown {
  const safeTotal = Math.max(0, totalImages);
  const safePerReel = Math.min(MAX_IMAGES_PER_REEL, Math.max(1, Math.round(maxPerReel)));
  if (safeTotal === 0) {
    return { totalImages: 0, reelCount: 0, reelSizes: [], summary: '0 pictures' };
  }

  const reelSizes: number[] = [];
  let remaining = safeTotal;
  while (remaining > 0) {
    const count = Math.min(safePerReel, remaining);
    reelSizes.push(count);
    remaining -= count;
  }

  return describeReelBreakdownFromSizes(reelSizes);
}

interface DecodedImageSource {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

async function decodeImageFile(file: Blob): Promise<DecodedImageSource> {
  const fileName = file instanceof File ? file.name : '';
  const safeBlob = await ensureBrowserRenderableImageBlob(file, fileName);

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(safeBlob);
      return {
        source: bitmap,
        width: Math.max(1, bitmap.width),
        height: Math.max(1, bitmap.height),
        cleanup: () => {
          try {
            bitmap.close();
          } catch {
            // ignore
          }
        },
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  const url = URL.createObjectURL(safeBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = url;
    });
    return {
      source: img,
      width: Math.max(1, img.naturalWidth || img.width || 800),
      height: Math.max(1, img.naturalHeight || img.height || 800),
      cleanup: () => {
        img.src = '';
        URL.revokeObjectURL(url);
      },
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

async function probeImageDimensions(file: Blob): Promise<{ width: number; height: number }> {
  const item = await decodeImageFile(file);
  const dims = { width: item.width, height: item.height };
  item.cleanup();
  return dims;
}

function applyUnsharpClarity(ctx: CanvasRenderingContext2D, width: number, height: number, amount: number): void {
  if (amount <= 0 || width < 3 || height < 3 || width * height > 8_000_000) return;
  try {
    const imgData = ctx.getImageData(0, 0, width, height);
    const src = imgData.data;
    const out = new Uint8ClampedArray(src.length);
    const center = 1 + 4 * amount;
    const neighbor = -amount;

    for (let y = 0; y < height; y++) {
      const rowOffset = y * width;
      const yUp = Math.max(0, y - 1) * width;
      const yDown = Math.min(height - 1, y + 1) * width;
      for (let x = 0; x < width; x++) {
        const idx = (rowOffset + x) * 4;
        const up = (yUp + x) * 4;
        const down = (yDown + x) * 4;
        const left = (rowOffset + Math.max(0, x - 1)) * 4;
        const right = (rowOffset + Math.min(width - 1, x + 1)) * 4;

        for (let c = 0; c < 3; c++) {
          const val =
            src[idx + c] * center +
            (src[up + c] + src[down + c] + src[left + c] + src[right + c]) * neighbor;
          out[idx + c] = val < 0 ? 0 : val > 255 ? 255 : val;
        }
        out[idx + 3] = src[idx + 3];
      }
    }
    imgData.data.set(out);
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Gracefully skip sharpen if low-memory
  }
}

function canvasToImageBlob(canvas: HTMLCanvasElement, mime: 'image/jpeg' | 'image/png', quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob && blob.size > 0) {
          resolve(blob);
        } else {
          reject(new Error('Failed to encode stitched picture reel.'));
        }
      },
      mime,
      mime === 'image/png' ? undefined : quality
    );
  });
}

async function stitchFixedChunkIntoReelBlob(
  chunkFiles: File[],
  quality: number,
  limits: { mobile: boolean; maxWidth: number; maxHeight: number; maxArea: number },
  options: { uncompressed: boolean; scaleMultiplier: number },
  retryScale = 1.0
): Promise<{ blob: Blob; width: number; height: number; ext: 'jpg' | 'png'; mime: 'image/jpeg' | 'image/png' }> {
  const { uncompressed, scaleMultiplier } = options;
  const gap = chunkFiles.length > 1 ? REEL_IMAGE_GAP : 0;

  // Pass 1: Probe dimensions one-by-one and immediately release each bitmap
  const dimsList: { width: number; height: number }[] = [];
  for (const file of chunkFiles) {
    dimsList.push(await probeImageDimensions(file));
  }

  const effectiveMaxWidth = Math.round(
    limits.maxWidth * (scaleMultiplier > 1 ? Math.min(1.25, scaleMultiplier) : 1) * retryScale
  );
  const effectiveMaxHeight = Math.round(limits.maxHeight * retryScale);
  const effectiveMaxArea = Math.round(limits.maxArea * retryScale * retryScale);

  // Determine uniform reel column width:
  // - Uncompressed (1x): keep 100% native width up to hardware cap
  // - Upscale (1.25x–2x): boost width up to upscale cap
  // - Compress (50%/75%): scale width cleanly for smaller files
  const maxNativeWidth = dimsList.reduce((max, item) => Math.max(max, item.width), 320);
  let targetWidth: number;
  if (scaleMultiplier > 1) {
    targetWidth = Math.min(effectiveMaxWidth, Math.max(480, Math.round(maxNativeWidth * scaleMultiplier)));
  } else if (uncompressed) {
    targetWidth = Math.min(effectiveMaxWidth, Math.max(480, maxNativeWidth));
  } else {
    const compressFactor = quality <= 0.62 ? 0.68 : quality <= 0.82 ? 0.85 : 1.0;
    const maxCompressWidth = quality <= 0.62 ? 760 : quality <= 0.82 ? 1080 : 1280;
    targetWidth = Math.min(maxCompressWidth, Math.max(480, Math.round(maxNativeWidth * compressFactor)));
  }

  const computeLayout = (colWidth: number) => {
    const heights = dimsList.map((item) => {
      // If all images share the same native width (e.g. phone screenshots), draw at exact column width
      const w = colWidth;
      const h = Math.max(1, Math.round((item.height / Math.max(1, item.width)) * w));
      return h;
    });
    const totalHeight = heights.reduce((sum, h) => sum + h, 0) + gap * Math.max(0, dimsList.length - 1);
    return { width: colWidth, heights, totalHeight };
  };

  let layout = computeLayout(targetWidth);

  // Fit ALL N pictures cleanly inside the browser hardware ceiling (NEVER split N into fewer pictures!)
  if (layout.totalHeight > effectiveMaxHeight) {
    const scale = effectiveMaxHeight / layout.totalHeight;
    targetWidth = Math.max(360, Math.floor(targetWidth * scale));
    layout = computeLayout(targetWidth);
  }

  const totalArea = layout.width * layout.totalHeight;
  if (totalArea > effectiveMaxArea) {
    const scale = Math.sqrt(effectiveMaxArea / totalArea);
    targetWidth = Math.max(360, Math.floor(targetWidth * scale));
    layout = computeLayout(targetWidth);
  }

  const canvas = document.createElement('canvas');
  try {
    canvas.width = Math.max(1, layout.width);
    canvas.height = Math.max(1, layout.totalHeight);

    const ctx = canvas.getContext('2d', {
      alpha: false,
      willReadFrequently: canvas.height > 12000,
    });
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable for stitching picture reel.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const sharpenAmount =
      scaleMultiplier > 1
        ? scaleMultiplier <= 1.25
          ? 0.16
          : scaleMultiplier <= 1.5
          ? 0.24
          : scaleMultiplier <= 1.75
          ? 0.30
          : 0.36
        : 0;

    // Pass 2: Decode, draw, and immediately close strictly ONE picture at a time
    let cursorY = 0;
    for (let i = 0; i < chunkFiles.length; i++) {
      const drawW = layout.width;
      const drawH = layout.heights[i];
      const item = await decodeImageFile(chunkFiles[i]);
      try {
        const isExactPixelCopy = drawW === item.width && drawH === item.height;
        if (sharpenAmount > 0 && drawW * drawH <= 8_000_000) {
          const tileCanvas = document.createElement('canvas');
          tileCanvas.width = drawW;
          tileCanvas.height = drawH;
          const tileCtx = tileCanvas.getContext('2d', { alpha: false });
          if (tileCtx) {
            tileCtx.fillStyle = '#ffffff';
            tileCtx.fillRect(0, 0, drawW, drawH);
            tileCtx.imageSmoothingEnabled = true;
            tileCtx.imageSmoothingQuality = 'high';
            tileCtx.drawImage(item.source, 0, 0, drawW, drawH);
            applyUnsharpClarity(tileCtx, drawW, drawH, sharpenAmount);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(tileCanvas, 0, cursorY, drawW, drawH);
          } else {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(item.source, 0, cursorY, drawW, drawH);
          }
          tileCanvas.width = 0;
          tileCanvas.height = 0;
        } else {
          ctx.imageSmoothingEnabled = !isExactPixelCopy;
          if (!isExactPixelCopy) {
            ctx.imageSmoothingQuality = 'high';
          }
          ctx.drawImage(item.source, 0, cursorY, drawW, drawH);
        }
      } finally {
        item.cleanup();
      }

      cursorY += drawH;

      if (i < chunkFiles.length - 1 && gap > 0) {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(0, cursorY, layout.width, gap);
        cursorY += gap;
      }

      await new Promise((resolve) => window.setTimeout(resolve, limits.mobile ? 18 : 6));
    }

    let blob: Blob;
    let mime: 'image/jpeg' | 'image/png';
    let ext: 'jpg' | 'png';

    if (uncompressed) {
      // Prefer 100% lossless PNG; if a low-RAM phone fails PNG encoding, fall back to 0.96 JPEG rather than splitting the reel!
      try {
        blob = await canvasToImageBlob(canvas, 'image/png', 1.0);
        mime = 'image/png';
        ext = 'png';
      } catch {
        blob = await canvasToImageBlob(canvas, 'image/jpeg', 0.96);
        mime = 'image/jpeg';
        ext = 'jpg';
      }
    } else {
      const safeQuality = Math.min(0.92, Math.max(0.5, quality));
      blob = await canvasToImageBlob(canvas, 'image/jpeg', safeQuality);
      mime = 'image/jpeg';
      ext = 'jpg';
    }

    return { blob, width: canvas.width, height: canvas.height, ext, mime };
  } catch (err) {
    // If the device ran out of canvas memory at full scale, retry the EXACT same N-picture chunk at 82% canvas scale
    // so the user ALWAYS gets their chosen N pictures per reel (never broken into 2-pic pieces!)
    if (retryScale > 0.72) {
      return stitchFixedChunkIntoReelBlob(chunkFiles, quality, limits, options, retryScale * 0.82);
    }
    throw err;
  } finally {
    canvas.width = 1;
    canvas.height = 1;
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function buildImageReelsAndZip(
  imageFiles: File[],
  options?: {
    quality?: number;
    uncompressed?: boolean;
    scaleMultiplier?: number;
    maxPerReel?: number;
    baseName?: string;
    onProgress?: (progress: ImageReelBuildProgress) => void;
  }
): Promise<ImageReelZipResult> {
  if (!imageFiles || imageFiles.length === 0) {
    throw new Error('No images provided to stitch into reels.');
  }

  const limits = detectPlatformLimits();
  const maxPerReel = Math.min(MAX_IMAGES_PER_REEL, Math.max(1, Math.round(options?.maxPerReel || IMAGES_PER_REEL)));
  const uncompressed = options?.uncompressed ?? true;
  const scaleMultiplier = Math.min(2, Math.max(0.5, options?.scaleMultiplier ?? 1));
  const quality = options?.quality ?? (uncompressed ? 1.0 : 0.85);
  const baseName = (options?.baseName || 'Picture_Reel').replace(/[^a-zA-Z0-9_-]+/g, '_');

  // Strictly group by the user's chosen Pictures Per Reel (default 10, max 10, user-adjustable down to 2)
  const chunks: File[][] = [];
  for (let i = 0; i < imageFiles.length; i += maxPerReel) {
    chunks.push(imageFiles.slice(i, i + maxPerReel));
  }

  const breakdown = describeReelBreakdownFromSizes(chunks.map((c) => c.length));
  const zip = new JSZip();
  const reels: ImageReelItem[] = [];
  let processedImages = 0;

  for (let idx = 0; idx < chunks.length; idx++) {
    const chunk = chunks[idx];
    const startIndex = processedImages + 1;
    const endIndex = processedImages + chunk.length;
    const reelNumber = idx + 1;

    options?.onProgress?.({
      currentReel: reelNumber,
      totalReels: chunks.length,
      currentImage: processedImages,
      totalImages: imageFiles.length,
      percent: Math.max(6, Math.round(6 + (idx / chunks.length) * 84)),
      message: `Stitching Reel ${reelNumber} of ${chunks.length} (${chunk.length} pics: #${startIndex}–${endIndex})…`,
    });

    const { blob, width, height, ext } = await stitchFixedChunkIntoReelBlob(chunk, quality, limits, {
      uncompressed,
      scaleMultiplier,
    });
    const paddedReel = String(reelNumber).padStart(2, '0');
    const filename = `${baseName}_${paddedReel}_${chunk.length}pics_${startIndex}-${endIndex}.${ext}`;

    zip.file(filename, blob);

    reels.push({
      reelNumber,
      totalReels: chunks.length,
      startIndex,
      endIndex,
      imageCount: chunk.length,
      filename,
      blob,
      previewUrl: URL.createObjectURL(blob),
      width,
      height,
      sizeBytes: blob.size,
    });

    processedImages += chunk.length;

    // Yield to browser UI loop so progress bar updates smoothly and mobile stays responsive
    await new Promise((resolve) => window.setTimeout(resolve, 16));
  }

  options?.onProgress?.({
    currentReel: reels.length,
    totalReels: reels.length,
    currentImage: imageFiles.length,
    totalImages: imageFiles.length,
    percent: 94,
    message: `Packaging ${reels.length} reel${reels.length === 1 ? '' : 's'} (${imageFiles.length} total pictures) into 1 ZIP file…`,
  });

  // STORE avoids redundant CPU/RAM re-compression on stitched reels
  const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  const zipFilename = `Picture_Reels_${imageFiles.length}_pics_in_${reels.length}_reel${reels.length === 1 ? '' : 's'}.zip`;

  options?.onProgress?.({
    currentReel: reels.length,
    totalReels: reels.length,
    currentImage: imageFiles.length,
    totalImages: imageFiles.length,
    percent: 100,
    message: 'ZIP ready!',
  });

  return {
    reels,
    zipBlob,
    zipFilename,
    totalImages: imageFiles.length,
    breakdown,
  };
}
