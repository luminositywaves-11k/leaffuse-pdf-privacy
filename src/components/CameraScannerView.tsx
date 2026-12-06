// src/components/CameraScannerView.tsx
// Offline Camera Document Scanner for LeafFuse PDF Pro — live viewfinder + device camera capture,
// post-scan prompt (continue on same file vs. start separate scan vs. review & retake),
// explicit manual saving (never auto-saved), upright Stabilize (auto-upright & deskew),
// Flip Page (horizontal/vertical + multi-page flip), multi-page combining, and PNG / JPEG export.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FlipHorizontal2,
  FlipVertical2,
  ImagePlus,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ScanLine,
  SlidersHorizontal,
  SwitchCamera,
  Trash2,
  ArrowUpDown,
  Eye,
  FilePlus2,
  Plus,
  Crop,
  Hand,
  Focus,
  ZoomIn,
  ZoomOut,
  Maximize2,
  X,
  Sparkles,
  BookOpen,
  CreditCard,
  Contact,
  SplitSquareHorizontal,
  Sun,
  FileText,
  ScanText,
  Repeat,
  Compass,
} from 'lucide-react';
import {
  analyzeAndStabilizePage,
  buildVCardString,
  composeIdCardFrontBack,
  computeQuadDrift,
  detectDocumentQuadFromImageData,
  detectDocumentQuadFromVideo,
  exportScannedPages,
  extractBusinessCardContact,
  FULL_CROP_RECT,
  isCroppedRect,
  loadImageElementFromBlob,
  normalizeQuarterRotation,
  renderScannedPageToCanvas,
  smoothNormalizedQuad,
  splitBookSpreadCanvas,
  warpQuadFromSourceCanvas,
  type BusinessCardContact,
  type NormalizedCropRect,
  type NormalizedQuad,
  type ScanCaptureMode,
  type ScanCombineMode,
  type ScanFilterMode,
  type ScannedPageItem,
  type ScanSaveFormat,
} from '../utils/cameraScannerEngine';
import {
  ensureBrowserRenderableImageBlob,
  formatFileSize,
  triggerDownload,
  triggerMultiDownload,
} from '../utils/documentEngine';
import { EXTENDED_IMAGE_ACCEPT } from '../utils/extendedFormatParsers';

interface CameraScannerViewProps {
  isActive: boolean;
  onNotify?: (message: string, type?: 'success' | 'info' | 'error') => void;
  onSaveScannedFiles?: (files: File[], openInViewer: boolean) => Promise<void> | void;
}

interface ScanSessionFile {
  id: string;
  name: string;
  pages: ScannedPageItem[];
  activePageIndex: number;
  saved: boolean;
}

interface PostScanPromptState {
  fileId: string;
  pageId: string;
  previewUrl: string;
  pageNumber: number;
  totalPagesInFile: number;
  source: 'live-camera' | 'device-camera' | 'import';
}

const FILTER_OPTIONS: { id: ScanFilterMode; label: string }[] = [
  { id: 'document', label: 'Magic Doc' },
  { id: 'color-enhanced', label: 'Color+' },
  { id: 'grayscale', label: 'Gray' },
  { id: 'bw', label: 'B&W' },
  { id: 'original', label: 'Raw' },
];

type CropHandle = 'move' | 'nw' | 'ne' | 'se' | 'sw' | 'n' | 's' | 'e' | 'w';
type QuadCornerKey = 'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft';

function revokePageUrls(page: ScannedPageItem): void {
  try {
    URL.revokeObjectURL(page.originalUrl);
  } catch {}
  if (page.rawUncroppedUrl && page.rawUncroppedUrl !== page.originalUrl) {
    try {
      URL.revokeObjectURL(page.rawUncroppedUrl);
    } catch {}
  }
}

function createInitialScanFile(sequenceNumber: number): ScanSessionFile {
  const datePart = new Date().toISOString().slice(0, 10);
  return {
    id: `scanfile-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: sequenceNumber === 1 ? `Camera_Scan_${datePart}` : `Camera_Scan_${datePart}_${sequenceNumber}`,
    pages: [],
    activePageIndex: 0,
    saved: false,
  };
}

export const CameraScannerView: React.FC<CameraScannerViewProps> = ({
  isActive,
  onNotify,
  onSaveScannedFiles,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const viewfinderBoxRef = useRef<HTMLDivElement | null>(null);
  const detectCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const addImagesInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const scanFilesRef = useRef<ScanSessionFile[]>([]);
  const fileCounterRef = useRef(1);
  const smoothedQuadRef = useRef<NormalizedQuad | null>(null);
  const lastStableQuadRef = useRef<NormalizedQuad | null>(null);
  const steadySinceRef = useRef<number | null>(null);
  const missedFramesRef = useRef(0);
  const cameraReadyAtRef = useRef<number>(0);
  const isCapturingRef = useRef(false);

  const [scanFiles, setScanFiles] = useState<ScanSessionFile[]>(() => [createInitialScanFile(1)]);
  const [activeFileId, setActiveFileId] = useState<string>(() => '');
  const [mode, setMode] = useState<'camera' | 'review'>('camera');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'live' | 'error'>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [isStabilizing, setIsStabilizing] = useState(false);
  const [isCroppingEdges, setIsCroppingEdges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Smart Scan master toggle (ON by default — toggle OFF for raw normal camera photo scanning)
  const [smartScanEnabled, setSmartScanEnabled] = useState(true);
  const [scanCaptureMode, setScanCaptureMode] = useState<ScanCaptureMode>('document');
  const [continuousBatchMode, setContinuousBatchMode] = useState(false);

  // ID / Passport 2-step state (Front side stored until Back side is captured)
  const [idFrontBlob, setIdFrontBlob] = useState<Blob | null>(null);
  const [idFrontPreviewUrl, setIdFrontPreviewUrl] = useState<string | null>(null);
  const [idCardLayout, setIdCardLayout] = useState<'stacked' | 'side-by-side'>('stacked');

  // Business Card OCR -> Contact (.vcf) modal state
  const [businessCardContact, setBusinessCardContact] = useState<BusinessCardContact | null>(null);
  const [isExtractingCard, setIsExtractingCard] = useState(false);

  // Edge Detection & Auto Scan vs. Touch to Scan controls
  const [edgeDetectEnabled, setEdgeDetectEnabled] = useState(true);
  const [captureTriggerMode, setCaptureTriggerMode] = useState<'auto' | 'touch'>('auto');
  const [detectedQuad, setDetectedQuad] = useState<NormalizedQuad | null>(null);
  const [autoLockProgress, setAutoLockProgress] = useState(0);
  const [viewfinderMetrics, setViewfinderMetrics] = useState({ cw: 0, ch: 0, vw: 0, vh: 0 });

  // Manual 4-Corner Perspective Adjustment state
  const [isPerspectiveAdjusting, setIsPerspectiveAdjusting] = useState(false);
  const [draftQuad, setDraftQuad] = useState<NormalizedQuad>({
    topLeft: { x: 0.08, y: 0.08 },
    topRight: { x: 0.92, y: 0.08 },
    bottomRight: { x: 0.92, y: 0.92 },
    bottomLeft: { x: 0.08, y: 0.92 },
  });
  const quadDragRef = useRef<{ corner: QuadCornerKey; boxRect: DOMRect } | null>(null);

  // Manual Crop & Zoom state
  const [isManualCropping, setIsManualCropping] = useState(false);
  const [draftCropRect, setDraftCropRect] = useState<NormalizedCropRect>(FULL_CROP_RECT);
  const [stageZoom, setStageZoom] = useState(1);
  const cropFrameRef = useRef<HTMLDivElement | null>(null);
  const cropDragRef = useRef<{
    handle: CropHandle;
    startClientX: number;
    startClientY: number;
    startRect: NormalizedCropRect;
    boxWidth: number;
    boxHeight: number;
  } | null>(null);

  const [postScanPrompt, setPostScanPrompt] = useState<PostScanPromptState | null>(null);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [isRenderingPreview, setIsRenderingPreview] = useState(false);
  const [flipAnimDir, setFlipAnimDir] = useState<'left' | 'right' | null>(null);
  const [ocrExportProgress, setOcrExportProgress] = useState<string | null>(null);

  const [saveFormat, setSaveFormat] = useState<ScanSaveFormat>('pdf');
  const [combineMode, setCombineMode] = useState<ScanCombineMode>('single-strip');

  const activeFile = scanFiles.find((f) => f.id === activeFileId) ?? scanFiles[0];
  const pages = activeFile?.pages ?? [];
  const activeIndex = Math.min(activeFile?.activePageIndex ?? 0, Math.max(0, pages.length - 1));
  const activePage = pages[activeIndex] ?? null;

  useEffect(() => {
    if (!activeFileId && scanFiles[0]) {
      setActiveFileId(scanFiles[0].id);
    }
  }, [activeFileId, scanFiles]);

  useEffect(() => {
    scanFilesRef.current = scanFiles;
  }, [scanFiles]);

  // Native camera sensor megapixel & uncompressed capture state (100% Uncompressed & Exact Camera Megapixels ON by default)
  const [nativeMaxMpMode, setNativeMaxMpMode] = useState(true);
  const [uncompressedScanMode, setUncompressedScanMode] = useState(true);
  const [sensorHardwareSpec, setSensorHardwareSpec] = useState<{
    maxW: number;
    maxH: number;
    activeW: number;
    activeH: number;
    megapixels: string;
  } | null>(null);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraState((prev) => (prev === 'error' ? prev : 'idle'));
  }, []);

  const startCameraStream = useCallback(
    async (
      requestedFacing: 'environment' | 'user' = facingMode,
      useExactSensorMp: boolean = nativeMaxMpMode
    ) => {
      stopCameraStream();
      setCameraError(null);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraState('error');
        setCameraError(
          'Live viewfinder is unavailable in this browser. Use Device Camera or Add Scanned Image below.'
        );
        return;
      }

      setCameraState('starting');
      try {
        let stream: MediaStream;
        const targetIdealW = useExactSensorMp ? 8192 : 1920;
        const targetIdealH = useExactSensorMp ? 6144 : 1080;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: requestedFacing },
              width: { ideal: targetIdealW },
              height: { ideal: targetIdealH },
            },
            audio: false,
          });
        } catch (primaryErr) {
          const errName = primaryErr instanceof Error ? primaryErr.name : '';
          if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError') {
            throw primaryErr;
          }
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        // Query the camera track's exact hardware sensor capabilities & apply its maximum native megapixel resolution
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          let maxCapW = 0;
          let maxCapH = 0;
          try {
            const caps = typeof videoTrack.getCapabilities === 'function'
              ? (videoTrack.getCapabilities() as { width?: { max?: number }; height?: { max?: number } })
              : null;
            maxCapW = caps?.width?.max || 0;
            maxCapH = caps?.height?.max || 0;
            if (useExactSensorMp && maxCapW > 0 && maxCapH > 0 && typeof videoTrack.applyConstraints === 'function') {
              await videoTrack
                .applyConstraints({
                  width: { ideal: maxCapW },
                  height: { ideal: maxCapH },
                })
                .catch(() => {});
            }
          } catch {}

          //Also check ImageCapture photoCapabilities for even higher hardware still-photo megapixels
          let photoMaxW = 0;
          let photoMaxH = 0;
          try {
            const ImageCaptureCtor = (window as unknown as { ImageCapture?: new (track: MediaStreamTrack) => any })
              .ImageCapture;
            if (ImageCaptureCtor) {
              const ic = new ImageCaptureCtor(videoTrack);
              if (typeof ic.getPhotoCapabilities === 'function') {
                const pc = await ic.getPhotoCapabilities();
                photoMaxW = pc?.imageWidth?.max || 0;
                photoMaxH = pc?.imageHeight?.max || 0;
              }
            }
          } catch {}

          const settings = typeof videoTrack.getSettings === 'function' ? videoTrack.getSettings() : {};
          const activeW = settings.width || maxCapW || 1920;
          const activeH = settings.height || maxCapH || 1080;
          const bestW = Math.max(photoMaxW, maxCapW, activeW);
          const bestH = Math.max(photoMaxH, maxCapH, activeH);
          const mp = ((bestW * bestH) / 1_000_000).toFixed(1);
          setSensorHardwareSpec({
            maxW: bestW,
            maxH: bestH,
            activeW,
            activeH,
            megapixels: `${mp} MP`,
          });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraState('live');
      } catch (err) {
        const errName = err instanceof Error ? err.name : '';
        const isEmbeddedFrame = (() => {
          try {
            return window.self !== window.top;
          } catch {
            return true;
          }
        })();
        const isDenied = errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errName === 'SecurityError';
        const message = isDenied
          ? isEmbeddedFrame
            ? 'Your browser blocked the live camera inside this embedded preview frame (even if Camera is enabled in Android App Settings). Tap Open Full Tab for live viewfinder or Take Photo to launch your phone camera directly.'
            : 'Camera site permission is blocked in your browser address bar settings (Lock/Shield icon -> Site Permissions -> Camera -> Allow). Allow it there or tap Take Photo below.'
          : 'No live camera detected. Use Take Photo or Add Scanned Image to scan and stabilize pages.';
        setCameraError(message);
        setCameraState('error');
      }
    },
    [facingMode, nativeMaxMpMode, stopCameraStream]
  );

  // Manage camera stream lifecycle cleanly when switching tabs or modes
  useEffect(() => {
    if (!isActive || mode !== 'camera' || postScanPrompt) {
      stopCameraStream();
      return;
    }
    void startCameraStream(facingMode);
    return () => {
      stopCameraStream();
    };
  }, [isActive, mode, facingMode, postScanPrompt, startCameraStream, stopCameraStream]);

  // Clean up all Object URLs on unmount
  useEffect(() => {
    return () => {
      stopCameraStream();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
      scanFilesRef.current.forEach((file) => {
        file.pages.forEach((p) => revokePageUrls(p));
      });
    };
  }, [stopCameraStream]);

  // Re-render active page preview whenever activePage, its image URL, crop, or transforms change
  useEffect(() => {
    if (!activePage || mode !== 'review') {
      return;
    }
    let cancelled = false;
    setIsRenderingPreview(true);

    void (async () => {
      try {
        const canvas = await renderScannedPageToCanvas(activePage, 1400, {
          ignoreCrop: isManualCropping,
        });
        if (cancelled) return;
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
        );
        if (cancelled || !blob) return;
        const nextUrl = URL.createObjectURL(blob);
        if (previewUrlRef.current) {
          URL.revokeObjectURL(previewUrlRef.current);
        }
        previewUrlRef.current = nextUrl;
        setPreviewSrc(nextUrl);
      } catch (err) {
        console.warn('Scan preview render error:', err);
        if (!cancelled) {
          setPreviewSrc(activePage.originalUrl);
        }
      } finally {
        if (!cancelled) {
          setIsRenderingPreview(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    mode,
    activeFile?.id,
    activePage?.id,
    activePage?.originalUrl,
    activePage?.rotationDeg,
    activePage?.fineAngleDeg,
    activePage?.flipHorizontal,
    activePage?.flipVertical,
    activePage?.stabilized,
    activePage?.smartEnhanced,
    activePage?.removeShadowsGlare,
    activePage?.bookDewarp,
    activePage?.filterMode,
    activePage?.cropRect?.x,
    activePage?.cropRect?.y,
    activePage?.cropRect?.width,
    activePage?.cropRect?.height,
    isManualCropping,
    isPerspectiveAdjusting,
  ]);

  const updateActiveFile = useCallback(
    (updater: (file: ScanSessionFile) => ScanSessionFile) => {
      const targetId = activeFile?.id;
      if (!targetId) return;
      setScanFiles((prev) => prev.map((f) => (f.id === targetId ? updater(f) : f)));
    },
    [activeFile?.id]
  );

  const appendBlobsAsPages = useCallback(
    async (
      items: { blob: Blob; name: string; rawUncroppedBlob?: Blob; detectedQuad?: NormalizedQuad }[],
      source: 'live-camera' | 'device-camera' | 'import'
    ) => {
      if (items.length === 0 || !activeFile) return;

      // Special Workflow 1: ID / Passport Mode (Front -> Back composed onto 1 page)
      if (scanCaptureMode === 'id-card' && items.length === 1) {
        const capturedBlob = await ensureBrowserRenderableImageBlob(items[0].blob, items[0].name);
        if (!idFrontBlob) {
          if (idFrontPreviewUrl) {
            try {
              URL.revokeObjectURL(idFrontPreviewUrl);
            } catch {}
          }
          setIdFrontBlob(capturedBlob);
          setIdFrontPreviewUrl(URL.createObjectURL(capturedBlob));
          onNotify?.('Front side captured! Now flip your ID/Passport and capture the Back side.', 'info');
          return;
        } else {
          // Compose Front + Back onto one crisp ID sheet page
          const composedBlob = await composeIdCardFrontBack(idFrontBlob, capturedBlob, idCardLayout);
          if (idFrontPreviewUrl) {
            try {
              URL.revokeObjectURL(idFrontPreviewUrl);
            } catch {}
          }
          setIdFrontBlob(null);
          setIdFrontPreviewUrl(null);
          items = [
            {
              blob: composedBlob,
              name: `ID_Card_Sheet_${activeFile.pages.length + 1}.png`,
            },
          ];
          onNotify?.('Front & Back sides combined cleanly onto one ID page!', 'success');
        }
      }

      const created: ScannedPageItem[] = [];
      for (const item of items) {
        try {
          const safeBlob = await ensureBrowserRenderableImageBlob(item.blob, item.name);
          const img = await loadImageElementFromBlob(safeBlob);
          const originalUrl = URL.createObjectURL(safeBlob);
          const rawUncroppedBlob = item.rawUncroppedBlob;
          const rawUncroppedUrl = rawUncroppedBlob
            ? URL.createObjectURL(rawUncroppedBlob)
            : undefined;
          const basePage: ScannedPageItem = {
            id: `scan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: item.name,
            originalBlob: safeBlob,
            originalUrl,
            rawUncroppedBlob,
            rawUncroppedUrl,
            detectedQuad: item.detectedQuad,
            width: img.naturalWidth,
            height: img.naturalHeight,
            rotationDeg: 0,
            fineAngleDeg: 0,
            flipHorizontal: false,
            flipVertical: false,
            stabilized: smartScanEnabled,
            smartEnhanced: smartScanEnabled,
            removeShadowsGlare: smartScanEnabled,
            bookDewarp: smartScanEnabled && scanCaptureMode === 'book',
            filterMode: smartScanEnabled
              ? scanCaptureMode === 'id-card' || scanCaptureMode === 'business-card'
                ? 'color-enhanced'
                : 'document'
              : 'original',
            detectedSkewDeg: 0,
            createdAt: Date.now(),
          };

          // Auto-straighten fine tilt when Smart Scan is ON (skip on pre-composed ID sheets)
          if (smartScanEnabled && scanCaptureMode !== 'id-card') {
            try {
              const stab = await analyzeAndStabilizePage(basePage);
              basePage.fineAngleDeg = stab.fineAngleDeg;
              basePage.detectedSkewDeg = stab.detectedSkewDeg;
            } catch {}
          }
          created.push(basePage);
        } catch (err) {
          console.warn('Skipped unreadable image:', item.name, err);
        }
      }

      if (created.length === 0) {
        onNotify?.('Could not read the selected image file.', 'error');
        return;
      }

      const targetFileId = activeFile.id;
      const nextCount = activeFile.pages.length + created.length;
      const lastAdded = created[created.length - 1];

      setScanFiles((prev) =>
        prev.map((file) => {
          if (file.id !== targetFileId) return file;
          const nextPages = [...file.pages, ...created];
          return {
            ...file,
            pages: nextPages,
            activePageIndex: nextPages.length - 1,
            saved: false,
          };
        })
      );

      // Special Workflow 2: Business Card -> Contact OCR Extraction
      if (scanCaptureMode === 'business-card' && lastAdded) {
        setIsManualCropping(false);
        setIsPerspectiveAdjusting(false);
        setStageZoom(1);
        setMode('review');
        setIsExtractingCard(true);
        onNotify?.('Reading business card offline via OCR...', 'info');
        try {
          const cleanCanvas = await renderScannedPageToCanvas(lastAdded, 1600);
          const contact = await extractBusinessCardContact(cleanCanvas);
          setBusinessCardContact(contact);
          onNotify?.('Business card contact extracted! Review & save as .vcf contact.', 'success');
        } catch (err) {
          onNotify?.('Could not read card text automatically — you can still edit or export the scan.', 'info');
        } finally {
          setIsExtractingCard(false);
        }
        return;
      }

      // Special Workflow 3: Continuous Multi-Page Batch Mode (stay in camera without interrupting)
      if (continuousBatchMode && source === 'live-camera') {
        onNotify?.(`Page ${nextCount} captured! Point at next page or tap Done (${nextCount}).`, 'success');
        return;
      }

      setIsManualCropping(false);
      setIsPerspectiveAdjusting(false);
      setStageZoom(1);
      setMode('review');

      // Show post-scan choice dialog right after capturing a page (or importing an image)
      setPostScanPrompt({
        fileId: targetFileId,
        pageId: lastAdded.id,
        previewUrl: lastAdded.originalUrl,
        pageNumber: nextCount,
        totalPagesInFile: nextCount,
        source,
      });
    },
    [
      activeFile,
      continuousBatchMode,
      idCardLayout,
      idFrontBlob,
      idFrontPreviewUrl,
      onNotify,
      scanCaptureMode,
      smartScanEnabled,
    ]
  );

  const handleCaptureFromLiveCamera = useCallback(
    async (explicitQuad?: NormalizedQuad | null) => {
      if (isCapturingRef.current) return;
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
        onNotify?.('Camera feed is still warming up. Please wait a moment.', 'info');
        return;
      }

      isCapturingRef.current = true;
      setIsCapturing(true);
      setShutterFlash(true);
      window.setTimeout(() => setShutterFlash(false), 160);
      steadySinceRef.current = null;
      setAutoLockProgress(0);

      try {
        // 1. When Native Max Megapixels is ON, attempt hardware ImageCapture.takePhoto() at the sensor's exact max photo resolution first
        let hardwarePhotoBlob: Blob | null = null;
        if (nativeMaxMpMode && streamRef.current) {
          const track = streamRef.current.getVideoTracks()[0];
          const ImageCaptureCtor = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => any })
            .ImageCapture;
          if (track && ImageCaptureCtor) {
            try {
              const ic = new ImageCaptureCtor(track);
              if (typeof ic.takePhoto === 'function') {
                const pc = typeof ic.getPhotoCapabilities === 'function' ? await ic.getPhotoCapabilities().catch(() => null) : null;
                const photoOpts =
                  pc?.imageWidth?.max && pc?.imageHeight?.max
                    ? { imageWidth: pc.imageWidth.max, imageHeight: pc.imageHeight.max }
                    : undefined;
                hardwarePhotoBlob = await ic.takePhoto(photoOpts);
              }
            } catch {
              hardwarePhotoBlob = null;
            }
          }
        }

        const rawCanvas = document.createElement('canvas');
        if (hardwarePhotoBlob) {
          const hwImg = await loadImageElementFromBlob(hardwarePhotoBlob);
          rawCanvas.width = Math.max(1, hwImg.naturalWidth);
          rawCanvas.height = Math.max(1, hwImg.naturalHeight);
          const ctx = rawCanvas.getContext('2d');
          if (!ctx) throw new Error('Canvas unavailable.');
          ctx.drawImage(hwImg, 0, 0, rawCanvas.width, rawCanvas.height);
          const mp = ((rawCanvas.width * rawCanvas.height) / 1_000_000).toFixed(1);
          setSensorHardwareSpec((prev) => ({
            maxW: Math.max(prev?.maxW || 0, rawCanvas.width),
            maxH: Math.max(prev?.maxH || 0, rawCanvas.height),
            activeW: rawCanvas.width,
            activeH: rawCanvas.height,
            megapixels: `${mp} MP`,
          }));
        } else {
          // 1:1 exact camera stream resolution (no 2200px downscaling cap when nativeMaxMpMode is ON)
          const maxCaptureEdge = nativeMaxMpMode ? 8192 : 2200;
          const capScale = Math.min(1, maxCaptureEdge / Math.max(1, video.videoWidth, video.videoHeight));
          rawCanvas.width = Math.max(1, Math.round(video.videoWidth * capScale));
          rawCanvas.height = Math.max(1, Math.round(video.videoHeight * capScale));
          const ctx = rawCanvas.getContext('2d');
          if (!ctx) throw new Error('Canvas unavailable.');
          ctx.drawImage(video, 0, 0, rawCanvas.width, rawCanvas.height);
        }

        // If Smart Scan + Edge Detect is enabled and document edges are locked in view, perspective-crop at full native sensor resolution
        const quadToCrop =
          !smartScanEnabled
            ? null
            : explicitQuad !== undefined
            ? explicitQuad
            : edgeDetectEnabled
            ? smoothedQuadRef.current
            : null;
        const warpMaxEdge = nativeMaxMpMode ? Math.max(rawCanvas.width, rawCanvas.height, 8192) : 2200;
        const finalCanvas = quadToCrop
          ? warpQuadFromSourceCanvas(rawCanvas, quadToCrop, warpMaxEdge)
          : rawCanvas;

        const [blob, rawUncroppedBlob] = await Promise.all([
          new Promise<Blob | null>((resolve) =>
            uncompressedScanMode
              ? finalCanvas.toBlob((b) => resolve(b), 'image/png')
              : finalCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.95)
          ),
          hardwarePhotoBlob && !quadToCrop && uncompressedScanMode
            ? Promise.resolve(hardwarePhotoBlob)
            : new Promise<Blob | null>((resolve) =>
                uncompressedScanMode
                  ? rawCanvas.toBlob((b) => resolve(b), 'image/png')
                  : rawCanvas.toBlob((b) => resolve(b), 'image/jpeg', 0.95)
              ),
        ]);
        if (!blob) throw new Error('Failed to capture camera frame.');

        const pageNum = pages.length + 1;
        await appendBlobsAsPages(
          [
            {
              blob,
              name: `Scan_Page_${pageNum}.${uncompressedScanMode ? 'png' : 'jpg'}`,
              rawUncroppedBlob: rawUncroppedBlob ?? undefined,
              detectedQuad: quadToCrop ?? undefined,
            },
          ],
          'live-camera'
        );
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'Capture failed.', 'error');
      } finally {
        isCapturingRef.current = false;
        setIsCapturing(false);
      }
    },
    [appendBlobsAsPages, edgeDetectEnabled, nativeMaxMpMode, onNotify, pages.length, smartScanEnabled, uncompressedScanMode]
  );

  // Track exact viewfinder & video dimensions so SVG edge overlay maps accurately onto object-contain video
  useEffect(() => {
    const box = viewfinderBoxRef.current;
    if (!box || mode !== 'camera') return;

    const updateMetrics = () => {
      const rect = box.getBoundingClientRect();
      const v = videoRef.current;
      setViewfinderMetrics({
        cw: Math.round(rect.width),
        ch: Math.round(rect.height),
        vw: v?.videoWidth || 0,
        vh: v?.videoHeight || 0,
      });
    };

    updateMetrics();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateMetrics) : null;
    ro?.observe(box);
    const v = videoRef.current;
    v?.addEventListener('loadedmetadata', updateMetrics);

    return () => {
      ro?.disconnect();
      v?.removeEventListener('loadedmetadata', updateMetrics);
    };
  }, [mode, cameraState]);

  // Real-time document edge detection loop + Auto Scan lock-and-capture
  useEffect(() => {
    if (!isActive || mode !== 'camera' || cameraState !== 'live' || !edgeDetectEnabled || postScanPrompt) {
      smoothedQuadRef.current = null;
      lastStableQuadRef.current = null;
      steadySinceRef.current = null;
      missedFramesRef.current = 0;
      setDetectedQuad(null);
      setAutoLockProgress(0);
      return;
    }

    cameraReadyAtRef.current = Date.now();
    if (!detectCanvasRef.current) {
      detectCanvasRef.current = document.createElement('canvas');
    }

    const AUTO_HOLD_MS = 1050;
    const INITIAL_SETTLE_MS = 750;

    const timer = window.setInterval(() => {
      if (isCapturingRef.current) return;
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth < 64) return;

      // Sync video dimensions once available
      const box = viewfinderBoxRef.current;
      if (box) {
        const rect = box.getBoundingClientRect();
        setViewfinderMetrics((prev) =>
          prev.vw === video.videoWidth &&
          prev.vh === video.videoHeight &&
          prev.cw === Math.round(rect.width) &&
          prev.ch === Math.round(rect.height)
            ? prev
            : {
                cw: Math.round(rect.width),
                ch: Math.round(rect.height),
                vw: video.videoWidth,
                vh: video.videoHeight,
              }
        );
      }

      const detected = detectDocumentQuadFromVideo(video, detectCanvasRef.current || undefined);

      if (!detected) {
        missedFramesRef.current += 1;
        if (missedFramesRef.current >= 3) {
          smoothedQuadRef.current = null;
          lastStableQuadRef.current = null;
          steadySinceRef.current = null;
          setDetectedQuad(null);
          setAutoLockProgress(0);
        }
        return;
      }

      missedFramesRef.current = 0;
      const smoothed = smoothNormalizedQuad(smoothedQuadRef.current, detected.quad, 0.38);
      smoothedQuadRef.current = smoothed;
      setDetectedQuad(smoothed);

      if (captureTriggerMode !== 'auto') {
        steadySinceRef.current = null;
        setAutoLockProgress(0);
        return;
      }

      const now = Date.now();
      if (now - cameraReadyAtRef.current < INITIAL_SETTLE_MS) {
        steadySinceRef.current = null;
        setAutoLockProgress(0);
        return;
      }

      const prevAnchor = lastStableQuadRef.current;
      if (!prevAnchor || computeQuadDrift(prevAnchor, smoothed) > 0.028) {
        lastStableQuadRef.current = smoothed;
        steadySinceRef.current = now;
        setAutoLockProgress(0.08);
      } else {
        const elapsed = now - (steadySinceRef.current ?? now);
        const progress = Math.min(1, elapsed / AUTO_HOLD_MS);
        setAutoLockProgress(progress);

        if (progress >= 1 && detected.confidence >= 0.5) {
          steadySinceRef.current = null;
          lastStableQuadRef.current = null;
          setAutoLockProgress(0);
          void handleCaptureFromLiveCamera(smoothed);
        }
      }
    }, 140);

    return () => {
      window.clearInterval(timer);
    };
  }, [
    isActive,
    mode,
    cameraState,
    edgeDetectEnabled,
    captureTriggerMode,
    postScanPrompt,
    handleCaptureFromLiveCamera,
  ]);

  // On-demand Auto-Crop Document Edges for any reviewed/imported page
  const handleAutoCropActiveEdges = async () => {
    if (!activePage || isCroppingEdges) return;
    setIsCroppingEdges(true);
    setIsManualCropping(false);
    setMode('review');
    try {
      const sourceBlob = activePage.originalBlob;
      const img = await loadImageElementFromBlob(sourceBlob);
      const maxDetect = 220;
      const scale = Math.min(1, maxDetect / Math.max(img.naturalWidth, img.naturalHeight));
      const dw = Math.max(48, Math.round(img.naturalWidth * scale));
      const dh = Math.max(48, Math.round(img.naturalHeight * scale));

      const sampleCanvas = document.createElement('canvas');
      sampleCanvas.width = dw;
      sampleCanvas.height = dh;
      const sctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
      if (!sctx) throw new Error('Canvas unavailable.');
      sctx.drawImage(img, 0, 0, dw, dh);
      const sampleData = sctx.getImageData(0, 0, dw, dh);

      const detected = detectDocumentQuadFromImageData(sampleData.data, dw, dh);
      if (!detected) {
        onNotify?.(
          'No outer desk border found — use Manual Crop & Zoom to crop any spot precisely.',
          'info'
        );
        return;
      }

      const fullCanvas = document.createElement('canvas');
      fullCanvas.width = img.naturalWidth;
      fullCanvas.height = img.naturalHeight;
      const fctx = fullCanvas.getContext('2d');
      if (!fctx) throw new Error('Canvas unavailable.');
      fctx.drawImage(img, 0, 0);

      const warpEdge = nativeMaxMpMode ? Math.max(img.naturalWidth, img.naturalHeight, 8192) : 2200;
      const warped = warpQuadFromSourceCanvas(fullCanvas, detected.quad, warpEdge);
      const croppedBlob = await new Promise<Blob | null>((resolve) =>
        warped.toBlob((b) => resolve(b), 'image/png')
      );
      if (!croppedBlob) throw new Error('Failed to crop detected edges.');

      const croppedUrl = URL.createObjectURL(croppedBlob);
      const prevUrl = activePage.originalUrl;
      const savedRawBlob = activePage.rawUncroppedBlob ?? activePage.originalBlob;
      const savedRawUrl = activePage.rawUncroppedUrl ?? activePage.originalUrl;

      updateActivePage((p) => ({
        ...p,
        rawUncroppedBlob: p.rawUncroppedBlob ?? p.originalBlob,
        rawUncroppedUrl: p.rawUncroppedUrl ?? p.originalUrl,
        originalBlob: croppedBlob,
        originalUrl: croppedUrl,
        cropRect: undefined,
        width: warped.width,
        height: warped.height,
        fineAngleDeg: 0,
      }));
      // Only revoke prevUrl if it is not preserved as rawUncroppedUrl
      if (prevUrl !== savedRawUrl && savedRawBlob) {
        try {
          URL.revokeObjectURL(prevUrl);
        } catch {}
      }
      setStageZoom(1);
      onNotify?.('Auto-detected document edges and cropped scan cleanly!', 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Edge crop failed.', 'error');
    } finally {
      setIsCroppingEdges(false);
    }
  };

  const handleDeviceCameraCaptured = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    e.target.value = '';
    await appendBlobsAsPages(
      files.map((f, idx) => ({
        blob: f,
        name: f.name || `Scan_Page_${pages.length + idx + 1}.jpg`,
      })),
      'device-camera'
    );
  };

  const handleImportedImagesAdded = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    e.target.value = '';
    await appendBlobsAsPages(
      files.map((f, idx) => ({
        blob: f,
        name: f.name || `Scan_Page_${pages.length + idx + 1}.jpg`,
      })),
      'import'
    );
  };

  // Post-Scan Prompt Actions
  const handlePromptContinueSameFile = () => {
    const source = postScanPrompt?.source;
    setPostScanPrompt(null);
    if (source === 'device-camera') {
      nativeCameraInputRef.current?.click();
    } else {
      setMode('camera');
    }
    onNotify?.('Ready for the next page on this same scan file.', 'info');
  };

  const handlePromptStartSeparateScan = () => {
    const prompt = postScanPrompt;
    setPostScanPrompt(null);
    fileCounterRef.current += 1;
    const nextFile = createInitialScanFile(fileCounterRef.current);

    if (prompt && prompt.totalPagesInFile > 1) {
      // Move the just-scanned page out of the current file into its own new separate scan file
      setScanFiles((prev) => {
        let movedPage: ScannedPageItem | null = null;
        const updatedPrev = prev.map((file) => {
          if (file.id !== prompt.fileId) return file;
          const idx = file.pages.findIndex((p) => p.id === prompt.pageId);
          if (idx === -1) return file;
          movedPage = file.pages[idx];
          const remaining = file.pages.filter((p) => p.id !== prompt.pageId);
          return {
            ...file,
            pages: remaining,
            activePageIndex: Math.max(0, Math.min(file.activePageIndex, remaining.length - 1)),
          };
        });
        const separateFile: ScanSessionFile = movedPage
          ? { ...nextFile, pages: [movedPage], activePageIndex: 0 }
          : nextFile;
        return [...updatedPrev, separateFile];
      });
      setActiveFileId(nextFile.id);
      setMode('review');
      onNotify?.(`Moved page into separate scan "${nextFile.name}". Review and save when ready.`, 'success');
      return;
    }

    // Current file has 1 page: keep Scan #1 safely in drafts and start a brand-new separate scan file!
    setScanFiles((prev) => [...prev, nextFile]);
    setActiveFileId(nextFile.id);
    setPreviewSrc(null);
    if (prompt?.source === 'device-camera') {
      setMode('camera');
      nativeCameraInputRef.current?.click();
    } else {
      setMode('camera');
    }
    onNotify?.(
      `Kept your first scan safely as an unsaved draft and started separate scan "${nextFile.name}".`,
      'info'
    );
  };

  const handlePromptReviewBeforeSaving = () => {
    setPostScanPrompt(null);
    setMode('review');
  };

  const handlePromptRetakeDiscard = () => {
    const prompt = postScanPrompt;
    setPostScanPrompt(null);
    if (!prompt) return;

    let remainingCount = 0;
    setScanFiles((prev) =>
      prev.map((file) => {
        if (file.id !== prompt.fileId) return file;
        const target = file.pages.find((p) => p.id === prompt.pageId);
        if (target) {
          revokePageUrls(target);
        }
        const nextPages = file.pages.filter((p) => p.id !== prompt.pageId);
        remainingCount = nextPages.length;
        return {
          ...file,
          pages: nextPages,
          activePageIndex: Math.max(0, Math.min(file.activePageIndex, nextPages.length - 1)),
        };
      })
    );

    if (remainingCount === 0) {
      setPreviewSrc(null);
    }
    setIsManualCropping(false);
    setStageZoom(1);
    if (prompt.source === 'device-camera') {
      setMode('camera');
      nativeCameraInputRef.current?.click();
    } else {
      setMode('camera');
    }
    onNotify?.('Discarded scan — ready to retake.', 'info');
  };

  const handleCreateSeparateScanFile = () => {
    fileCounterRef.current += 1;
    const nextFile = createInitialScanFile(fileCounterRef.current);
    setScanFiles((prev) => [...prev, nextFile]);
    setActiveFileId(nextFile.id);
    setPreviewSrc(null);
    setIsManualCropping(false);
    setStageZoom(1);
    setMode('camera');
    onNotify?.(`Started a separate scan file: "${nextFile.name}".`, 'info');
  };

  const handleSelectScanFile = (fileId: string) => {
    const target = scanFiles.find((f) => f.id === fileId);
    if (!target) return;
    setActiveFileId(fileId);
    setIsManualCropping(false);
    setStageZoom(1);
    if (target.pages.length === 0) {
      setPreviewSrc(null);
      setMode('camera');
    } else {
      setMode('review');
    }
  };

  const handleRemoveScanFile = (fileId: string) => {
    const target = scanFiles.find((f) => f.id === fileId);
    if (target) {
      target.pages.forEach((p) => revokePageUrls(p));
    }
    setIsManualCropping(false);
    setStageZoom(1);
    const remaining = scanFiles.filter((f) => f.id !== fileId);
    if (remaining.length === 0) {
      fileCounterRef.current += 1;
      const fresh = createInitialScanFile(fileCounterRef.current);
      setScanFiles([fresh]);
      setActiveFileId(fresh.id);
      setPreviewSrc(null);
      setMode('camera');
    } else {
      setScanFiles(remaining);
      if (activeFile?.id === fileId) {
        const nextActive = remaining[remaining.length - 1];
        setActiveFileId(nextActive.id);
        setMode(nextActive.pages.length > 0 ? 'review' : 'camera');
      }
    }
  };

  const updateActivePage = (updater: (page: ScannedPageItem) => ScannedPageItem) => {
    updateActiveFile((file) => ({
      ...file,
      saved: false,
      pages: file.pages.map((page, idx) => (idx === activeIndex ? updater(page) : page)),
    }));
  };

  const handleStabilizeActivePage = async () => {
    if (!activePage || isStabilizing) return;
    setIsStabilizing(true);
    setIsManualCropping(false);
    setMode('review');
    try {
      const result = await analyzeAndStabilizePage(activePage);
      updateActivePage((p) => ({
        ...p,
        rotationDeg: result.rotationDeg,
        fineAngleDeg: result.fineAngleDeg,
        detectedSkewDeg: result.detectedSkewDeg,
        stabilized: true,
        filterMode: p.filterMode === 'original' ? 'document' : p.filterMode,
      }));
      const details: string[] = [];
      if (result.snappedUpright) details.push('aligned upright (up & down)');
      if (Math.abs(result.detectedSkewDeg) >= 0.5) {
        details.push(
          `straightened ${result.detectedSkewDeg > 0 ? '+' : ''}${result.detectedSkewDeg.toFixed(1)}°`
        );
      }
      onNotify?.(
        details.length > 0
          ? `Page stabilized: ${details.join(' and ')}.`
          : 'Page stabilized upright and scan clarity enhanced.',
        'success'
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Stabilization failed.', 'error');
    } finally {
      setIsStabilizing(false);
    }
  };

  const handleStabilizeAllPages = async () => {
    if (pages.length === 0 || isStabilizing) return;
    setIsStabilizing(true);
    setIsManualCropping(false);
    setMode('review');
    try {
      const updated: ScannedPageItem[] = [];
      for (const page of pages) {
        const res = await analyzeAndStabilizePage(page);
        updated.push({
          ...page,
          rotationDeg: res.rotationDeg,
          fineAngleDeg: res.fineAngleDeg,
          detectedSkewDeg: res.detectedSkewDeg,
          stabilized: true,
          filterMode: page.filterMode === 'original' ? 'document' : page.filterMode,
        });
      }
      updateActiveFile((file) => ({ ...file, pages: updated, saved: false }));
      onNotify?.(`Stabilized all ${updated.length} pages upright.`, 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Failed to stabilize pages.', 'error');
    } finally {
      setIsStabilizing(false);
    }
  };

  const handleResetActiveTransforms = async () => {
    if (!activePage) return;
    let restoredW = activePage.width;
    let restoredH = activePage.height;
    const rawBlob = activePage.rawUncroppedBlob;
    const rawUrl = activePage.rawUncroppedUrl;
    const prevUrl = activePage.originalUrl;

    if (rawBlob && rawUrl) {
      try {
        const img = await loadImageElementFromBlob(rawBlob);
        restoredW = img.naturalWidth;
        restoredH = img.naturalHeight;
      } catch {}
    }

    updateActivePage((p) => ({
      ...p,
      originalBlob: p.rawUncroppedBlob ?? p.originalBlob,
      originalUrl: p.rawUncroppedUrl ?? p.originalUrl,
      rawUncroppedBlob: undefined,
      rawUncroppedUrl: undefined,
      cropRect: undefined,
      width: restoredW,
      height: restoredH,
      rotationDeg: 0,
      fineAngleDeg: 0,
      flipHorizontal: false,
      flipVertical: false,
      stabilized: false,
      filterMode: 'original',
      detectedSkewDeg: 0,
    }));

    if (rawUrl && prevUrl !== rawUrl) {
      try {
        URL.revokeObjectURL(prevUrl);
      } catch {}
    }

    setIsManualCropping(false);
    setStageZoom(1);
    onNotify?.('Reset orientation, crop, and enhancement to original full photo.', 'info');
  };

  // Manual Crop & Zoom controls
  const handleStartManualCrop = () => {
    if (!activePage) return;
    setMode('review');
    const existing = activePage.cropRect;
    setDraftCropRect(
      existing && isCroppedRect(existing)
        ? { ...existing }
        : { x: 0.06, y: 0.06, width: 0.88, height: 0.88 }
    );
    setIsManualCropping(true);
  };

  const handleRestoreFullUncroppedForCrop = async () => {
    if (!activePage?.rawUncroppedBlob || !activePage.rawUncroppedUrl) return;
    const rawBlob = activePage.rawUncroppedBlob;
    const rawUrl = activePage.rawUncroppedUrl;
    const prevUrl = activePage.originalUrl;
    let w = activePage.width;
    let h = activePage.height;
    try {
      const img = await loadImageElementFromBlob(rawBlob);
      w = img.naturalWidth;
      h = img.naturalHeight;
    } catch {}

    updateActivePage((p) => ({
      ...p,
      originalBlob: rawBlob,
      originalUrl: rawUrl,
      rawUncroppedBlob: undefined,
      rawUncroppedUrl: undefined,
      cropRect: undefined,
      width: w,
      height: h,
    }));

    if (prevUrl !== rawUrl) {
      try {
        URL.revokeObjectURL(prevUrl);
      } catch {}
    }

    setDraftCropRect({ x: 0.06, y: 0.06, width: 0.88, height: 0.88 });
    setStageZoom(1);
    onNotify?.('Zoomed out to full uncropped capture — drag handles to crop any way you want.', 'info');
  };

  const handleApplyManualCrop = () => {
    if (!activePage) return;
    const nextCrop = isCroppedRect(draftCropRect) ? { ...draftCropRect } : undefined;
    updateActivePage((p) => ({ ...p, cropRect: nextCrop }));
    setIsManualCropping(false);
    setStageZoom(1);
    onNotify?.(nextCrop ? 'Manual crop applied to page!' : 'Full page selected (no crop).', 'success');
  };

  const handleResetCropOnly = async () => {
    if (!activePage) return;
    if (activePage.rawUncroppedBlob && activePage.rawUncroppedUrl) {
      await handleRestoreFullUncroppedForCrop();
    } else {
      updateActivePage((p) => ({ ...p, cropRect: undefined }));
      setDraftCropRect(FULL_CROP_RECT);
      onNotify?.('Crop reset to full page.', 'info');
    }
    setIsManualCropping(false);
    setStageZoom(1);
  };

  const handleCropPointerDown = (handle: CropHandle) => (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const frame = cropFrameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    cropDragRef.current = {
      handle,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startRect: { ...draftCropRect },
      boxWidth: rect.width,
      boxHeight: rect.height,
    };
  };

  const handleCropPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = cropDragRef.current;
    if (!drag) return;
    e.preventDefault();
    e.stopPropagation();

    const dx = (e.clientX - drag.startClientX) / drag.boxWidth;
    const dy = (e.clientY - drag.startClientY) / drag.boxHeight;
    const s = drag.startRect;
    const MIN_SIZE = 0.08;

    let left = s.x;
    let top = s.y;
    let right = s.x + s.width;
    let bottom = s.y + s.height;

    if (drag.handle === 'move') {
      const clampedDx = Math.max(-left, Math.min(1 - right, dx));
      const clampedDy = Math.max(-top, Math.min(1 - bottom, dy));
      left += clampedDx;
      right += clampedDx;
      top += clampedDy;
      bottom += clampedDy;
    } else {
      if (drag.handle.includes('w')) {
        left = Math.max(0, Math.min(right - MIN_SIZE, s.x + dx));
      }
      if (drag.handle.includes('e')) {
        right = Math.min(1, Math.max(left + MIN_SIZE, s.x + s.width + dx));
      }
      if (drag.handle.includes('n')) {
        top = Math.max(0, Math.min(bottom - MIN_SIZE, s.y + dy));
      }
      if (drag.handle.includes('s')) {
        bottom = Math.min(1, Math.max(top + MIN_SIZE, s.y + s.height + dy));
      }
    }

    setDraftCropRect({
      x: left,
      y: top,
      width: Math.max(MIN_SIZE, right - left),
      height: Math.max(MIN_SIZE, bottom - top),
    });
  };

  const handleCropPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (cropDragRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
      cropDragRef.current = null;
    }
  };

  const handleFlipToPage = (targetIndex: number) => {
    if (targetIndex < 0 || targetIndex >= pages.length || targetIndex === activeIndex) return;
    setIsManualCropping(false);
    setStageZoom(1);
    setFlipAnimDir(targetIndex > activeIndex ? 'right' : 'left');
    updateActiveFile((file) => ({ ...file, activePageIndex: targetIndex }));
    window.setTimeout(() => setFlipAnimDir(null), 180);
  };

  const handleMovePageOrder = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= pages.length) return;
    updateActiveFile((file) => {
      const copy = [...file.pages];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return { ...file, pages: copy, activePageIndex: target, saved: false };
    });
  };

  const handleDeletePage = (index: number) => {
    const removed = pages[index];
    if (removed) {
      revokePageUrls(removed);
    }
    setIsManualCropping(false);
    setStageZoom(1);
    const nextPages = pages.filter((_, idx) => idx !== index);
    updateActiveFile((file) => ({
      ...file,
      pages: nextPages,
      activePageIndex: Math.max(0, Math.min(file.activePageIndex, nextPages.length - 1)),
      saved: false,
    }));
    if (nextPages.length === 0) {
      setPreviewSrc(null);
      setMode('camera');
    }
  };

  const handleToggleSmartScanMaster = () => {
    setSmartScanEnabled((prev) => {
      const next = !prev;
      setEdgeDetectEnabled(next);
      if (!next) {
        setCaptureTriggerMode('touch');
        setDetectedQuad(null);
        setAutoLockProgress(0);
        onNotify?.('Smart Scan turned OFF — scanning in normal raw photo mode.', 'info');
      } else {
        setCaptureTriggerMode('auto');
        onNotify?.('Smart Scan ON — Auto edge detection, perspective straighten & cleanup active.', 'success');
      }
      return next;
    });
  };

  // Manual 4-Corner Perspective Adjustment handlers
  const handleStartPerspectiveAdjust = () => {
    if (!activePage) return;
    setIsManualCropping(false);
    setStageZoom(1);
    setDraftQuad(
      activePage.detectedQuad ?? {
        topLeft: { x: 0.08, y: 0.08 },
        topRight: { x: 0.92, y: 0.08 },
        bottomRight: { x: 0.92, y: 0.92 },
        bottomLeft: { x: 0.08, y: 0.92 },
      }
    );
    setIsPerspectiveAdjusting(true);
  };

  const handleQuadPointerDown = (corner: QuadCornerKey) => (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const box = cropFrameRef.current;
    if (!box) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    quadDragRef.current = { corner, boxRect: box.getBoundingClientRect() };
  };

  const handleQuadPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = quadDragRef.current;
    if (!drag) return;
    e.preventDefault();
    const nx = Math.max(0.01, Math.min(0.99, (e.clientX - drag.boxRect.left) / Math.max(1, drag.boxRect.width)));
    const ny = Math.max(0.01, Math.min(0.99, (e.clientY - drag.boxRect.top) / Math.max(1, drag.boxRect.height)));
    setDraftQuad((prev) => ({ ...prev, [drag.corner]: { x: nx, y: ny } }));
  };

  const handleQuadPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!quadDragRef.current) return;
    quadDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
  };

  const handleApplyPerspectiveWarp = async () => {
    if (!activePage) return;
    setIsCroppingEdges(true);
    try {
      const sourceBlob = activePage.rawUncroppedBlob ?? activePage.originalBlob;
      const img = await loadImageElementFromBlob(sourceBlob);
      const srcCanvas = document.createElement('canvas');
      srcCanvas.width = img.naturalWidth;
      srcCanvas.height = img.naturalHeight;
      const sctx = srcCanvas.getContext('2d');
      if (!sctx) throw new Error('Canvas unavailable.');
      sctx.drawImage(img, 0, 0);

      const warped = warpQuadFromSourceCanvas(srcCanvas, draftQuad, 2000);
      const warpedBlob = await new Promise<Blob | null>((resolve) => warped.toBlob((b) => resolve(b), 'image/png'));
      if (!warpedBlob) throw new Error('Perspective warp failed.');

      const nextUrl = URL.createObjectURL(warpedBlob);
      updateActivePage((p) => ({
        ...p,
        rawUncroppedBlob: p.rawUncroppedBlob ?? p.originalBlob,
        rawUncroppedUrl: p.rawUncroppedUrl ?? p.originalUrl,
        originalBlob: warpedBlob,
        originalUrl: nextUrl,
        detectedQuad: draftQuad,
        cropRect: undefined,
        smartEnhanced: true,
        width: warped.width,
        height: warped.height,
        fineAngleDeg: 0,
      }));
      setIsPerspectiveAdjusting(false);
      onNotify?.('Applied custom 4-corner perspective straighten!', 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Perspective straighten failed.', 'error');
    } finally {
      setIsCroppingEdges(false);
    }
  };

  // Split 2-Page Open Book Spread into Left + Right pages
  const handleSplitBookSpread = async () => {
    if (!activePage || !activeFile) return;
    setIsStabilizing(true);
    try {
      const rendered = await renderScannedPageToCanvas(activePage, 2000);
      const { leftBlob, rightBlob } = await splitBookSpreadCanvas(rendered);
      const [leftImg, rightImg] = await Promise.all([
        loadImageElementFromBlob(leftBlob),
        loadImageElementFromBlob(rightBlob),
      ]);
      const baseName = activePage.name.replace(/\.(png|jpe?g)$/i, '');
      const leftPage: ScannedPageItem = {
        ...activePage,
        id: `scan-${Date.now()}-L`,
        name: `${baseName}_Left.png`,
        originalBlob: leftBlob,
        originalUrl: URL.createObjectURL(leftBlob),
        rawUncroppedBlob: undefined,
        rawUncroppedUrl: undefined,
        cropRect: undefined,
        rotationDeg: 0,
        fineAngleDeg: 0,
        bookDewarp: false,
        width: leftImg.naturalWidth,
        height: leftImg.naturalHeight,
      };
      const rightPage: ScannedPageItem = {
        ...activePage,
        id: `scan-${Date.now()}-R`,
        name: `${baseName}_Right.png`,
        originalBlob: rightBlob,
        originalUrl: URL.createObjectURL(rightBlob),
        rawUncroppedBlob: undefined,
        rawUncroppedUrl: undefined,
        cropRect: undefined,
        rotationDeg: 0,
        fineAngleDeg: 0,
        bookDewarp: false,
        width: rightImg.naturalWidth,
        height: rightImg.naturalHeight,
      };
      updateActiveFile((file) => {
        const nextPages = [...file.pages];
        nextPages.splice(activeIndex, 1, leftPage, rightPage);
        return { ...file, pages: nextPages, activePageIndex: activeIndex, saved: false };
      });
      onNotify?.('Split open book spread into Left & Right flat pages!', 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Failed to split book spread.', 'error');
    } finally {
      setIsStabilizing(false);
    }
  };

  const handleExtractBusinessCardFromActive = async () => {
    if (!activePage || isExtractingCard) return;
    setIsExtractingCard(true);
    onNotify?.('Scanning business card text offline...', 'info');
    try {
      const cleanCanvas = await renderScannedPageToCanvas(activePage, 1600);
      const contact = await extractBusinessCardContact(cleanCanvas);
      setBusinessCardContact(contact);
      onNotify?.('Contact details extracted!', 'success');
    } catch {
      onNotify?.('OCR could not read text from this card.', 'error');
    } finally {
      setIsExtractingCard(false);
    }
  };

  const handleDownloadVCard = () => {
    if (!businessCardContact) return;
    const vcf = buildVCardString(businessCardContact);
    const blob = new Blob([vcf], { type: 'text/vcard;charset=utf-8' });
    const stem = (businessCardContact.fullName || businessCardContact.organization || 'Scanned_Contact')
      .replace(/[^a-zA-Z0-9_-]+/g, '_');
    triggerDownload(blob, `${stem}.vcf`);
    onNotify?.(`Downloaded contact card "${stem}.vcf" — open to save to Contacts!`, 'success');
  };

  const handleSaveExport = async (openInViewer: boolean) => {
    if (!activeFile || pages.length === 0 || isSaving) return;
    setIsSaving(true);
    setOcrExportProgress(saveFormat === 'ocr-pdf' ? 'Initializing offline OCR...' : null);
    try {
      const result = await exportScannedPages(pages, saveFormat, {
        combineMode: pages.length === 1 ? 'single-strip' : combineMode,
        baseName: activeFile.name,
        jpegQuality: 0.92,
        onOcrProgress: (pg, total) => setOcrExportProgress(`OCR Page ${pg} of ${total}...`),
      });

      if (onSaveScannedFiles) {
        await onSaveScannedFiles(result.files, openInViewer);
      }

      if (!openInViewer) {
        if (result.files.length === 1) {
          triggerDownload(result.primaryFile, result.primaryFile.name);
        } else {
          await triggerMultiDownload(
            result.files.map((f, idx) => ({
              blob: f,
              filename: f.name,
              mimeType: result.mimeType,
              previewUrl: '',
              sizeLabel: formatFileSize(f.size),
              pageNumber: idx + 1,
              totalPages: result.files.length,
            }))
          );
        }
      }

      updateActiveFile((file) => ({ ...file, saved: true }));

      const fmtLabel = saveFormat === 'ocr-pdf' ? 'Searchable OCR PDF' : saveFormat.toUpperCase();
      onNotify?.(
        result.files.length === 1
          ? `Saved "${result.primaryFile.name}" (${fmtLabel}) to your Library${openInViewer ? ' and opened in Viewer' : ' & downloaded'}.`
          : `Saved ${result.files.length} ${fmtLabel} pages to your Library${openInViewer ? '' : ' & downloaded'}.`,
        'success'
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Failed to save scan.', 'error');
    } finally {
      setIsSaving(false);
      setOcrExportProgress(null);
    }
  };

  const effectiveOrientationLabel = activePage
    ? (() => {
        const swap = activePage.rotationDeg === 90 || activePage.rotationDeg === 270;
        const w = swap ? activePage.height : activePage.width;
        const h = swap ? activePage.width : activePage.height;
        return h >= w ? 'Upright (Portrait)' : 'Landscape';
      })()
    : 'Ready';

  return (
    <div className="flex-1 bg-slate-50 text-slate-900 flex flex-col min-h-0">
      {/* Hidden native camera + gallery file inputs */}
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleDeviceCameraCaptured}
        className="hidden"
      />
      <input
        ref={addImagesInputRef}
        type="file"
        accept={EXTENDED_IMAGE_ACCEPT}
        multiple
        onChange={handleImportedImagesAdded}
        className="hidden"
      />

      {/* Top Scanner Action Header */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
              Camera Document Scanner
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5 tabular-nums">
              <span>
                {pages.length === 0
                  ? 'No pages scanned yet'
                  : `Page ${activeIndex + 1} of ${pages.length}`}
              </span>
              <span aria-hidden="true">·</span>
              <span>{effectiveOrientationLabel}</span>
              {pages.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={activeFile?.saved ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                    {activeFile?.saved ? 'Saved' : 'Draft (Not saved until you tap Save)'}
                  </span>
                </>
              )}
              {activePage?.stabilized && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-indigo-700 font-medium">
                    Stabilized
                    {Math.abs(activePage.fineAngleDeg) >= 0.5
                      ? ` (${activePage.fineAngleDeg > 0 ? '+' : ''}${activePage.fineAngleDeg.toFixed(1)}°)`
                      : ''}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode === 'review' ? (
              <button
                type="button"
                onClick={() => {
                  setIsManualCropping(false);
                  setStageZoom(1);
                  setMode('camera');
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>{pages.length > 0 ? 'Scan Another Page' : 'Open Camera'}</span>
              </button>
            ) : (
              pages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMode('review')}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Layers className="w-4 h-4" />
                  <span>Review Pages ({pages.length})</span>
                </button>
              )
            )}

            <button
              type="button"
              onClick={() => nativeCameraInputRef.current?.click()}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Use your phone or device's built-in camera app"
            >
              <ScanLine className="w-4 h-4 text-blue-600" />
              <span>Device Camera</span>
            </button>

            <button
              type="button"
              onClick={() => addImagesInputRef.current?.click()}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Add other scanned images or photos to this document"
            >
              <ImagePlus className="w-4 h-4 text-indigo-600" />
              <span>Add Scanned Image</span>
            </button>
          </div>
        </div>

        {/* Scan File Switcher Bar (lets user manage multiple separate scans before saving) */}
        {(scanFiles.length > 1 || pages.length > 0) && (
          <div className="max-w-7xl mx-auto mt-3 pt-3 border-t border-slate-100 flex items-center gap-2 overflow-x-auto">
            <span className="text-xs font-semibold text-slate-500 shrink-0 mr-1">Scan Files:</span>
            {scanFiles.map((file, idx) => {
              const selected = file.id === activeFile?.id;
              return (
                <div
                  key={file.id}
                  className={`flex items-center rounded-lg border transition-colors shrink-0 ${
                    selected
                      ? 'bg-blue-50 border-blue-300 text-blue-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectScanFile(file.id)}
                    className="min-h-[36px] px-3 py-1.5 text-xs font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <span className="max-w-[140px] truncate">{file.name || `Scan ${idx + 1}`}</span>
                    <span className="text-[11px] font-normal text-slate-500 tabular-nums">
                      ({file.pages.length} {file.pages.length === 1 ? 'pg' : 'pgs'}
                      {file.saved ? ' · Saved' : ''})
                    </span>
                  </button>
                  {scanFiles.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveScanFile(file.id)}
                      className="pr-2 pl-1 py-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                      title="Close this scan draft"
                      aria-label={`Remove ${file.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
            <button
              type="button"
              onClick={handleCreateSeparateScanFile}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50/50 text-slate-700 hover:text-blue-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Separate Scan</span>
            </button>
          </div>
        )}
      </div>

      {/* Main Responsive 2-Column Workspace */}
      <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-start">
        {/* LEFT COLUMN: Dominant Stage (Live Camera Viewfinder OR Scanned Page Preview + Flip Controls) */}
        <div className="space-y-4 min-w-0">
          {mode === 'camera' ? (
            <div className="bg-slate-950 rounded-2xl overflow-hidden border border-slate-800 shadow-sm relative">
              {/* Top Camera Mode Bar: Smart Scan ON/OFF Master Toggle + Capture Modes + Auto/Touch + Batch */}
              <div className="bg-slate-900 border-b border-slate-800 px-3.5 py-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {/* Prominent Smart Scan Master Toggle (ON by default, tap to turn OFF for normal photo scanning) */}
                  <button
                    type="button"
                    onClick={handleToggleSmartScanMaster}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 border transition-colors whitespace-nowrap cursor-pointer ${
                      smartScanEnabled
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30'
                        : 'bg-slate-800 border-slate-600 text-slate-300 hover:bg-slate-700'
                    }`}
                    title="Smart Scan auto-detects edges, straightens perspective, and cleans shadows/glare. Tap to switch OFF for normal photo capture."
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Smart Scan: {smartScanEnabled ? 'ON' : 'OFF (Normal)'}</span>
                  </button>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {smartScanEnabled && (
                      <div className="flex items-center gap-1 p-1 bg-slate-800 rounded-xl border border-slate-700/80">
                        <button
                          type="button"
                          onClick={() => {
                            setEdgeDetectEnabled(true);
                            setCaptureTriggerMode('auto');
                          }}
                          className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                            edgeDetectEnabled && captureTriggerMode === 'auto'
                              ? 'bg-blue-600 text-white shadow-xs'
                              : 'text-slate-300 hover:text-white'
                          }`}
                          title="Automatically snaps once the page is stable in frame"
                        >
                          <ScanLine className="w-3.5 h-3.5" />
                          <span>Auto-Capture</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCaptureTriggerMode('touch');
                            steadySinceRef.current = null;
                            setAutoLockProgress(0);
                          }}
                          className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                            !edgeDetectEnabled || captureTriggerMode === 'touch'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-300 hover:text-white'
                          }`}
                          title="Tap anywhere on viewfinder or shutter button to capture"
                        >
                          <Hand className="w-3.5 h-3.5" />
                          <span>Tap</span>
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        const next = !nativeMaxMpMode;
                        setNativeMaxMpMode(next);
                        if (cameraState === 'live') {
                          void startCameraStream(facingMode, next);
                        }
                        onNotify?.(
                          next
                            ? `Locked to Exact Camera Sensor Megapixels${sensorHardwareSpec ? ` (${sensorHardwareSpec.megapixels} • ${sensorHardwareSpec.maxW}×${sensorHardwareSpec.maxH})` : ''} with 1:1 native capture.`
                            : 'Switched to Standard 1080p HD capture.',
                          'info'
                        );
                      }}
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors whitespace-nowrap cursor-pointer ${
                        nativeMaxMpMode
                          ? 'bg-sky-500/20 border-sky-400/60 text-sky-200 hover:bg-sky-500/30'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                      }`}
                      title="Toggle between your camera sensor's exact full hardware megapixels and standard HD"
                    >
                      <Focus className="w-3.5 h-3.5" />
                      <span>
                        {nativeMaxMpMode
                          ? `Exact Camera MP: ${sensorHardwareSpec ? `${sensorHardwareSpec.megapixels} (${sensorHardwareSpec.maxW}×${sensorHardwareSpec.maxH})` : 'Native Max'}`
                          : 'Resolution: Standard HD'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const next = !uncompressedScanMode;
                        setUncompressedScanMode(next);
                        onNotify?.(
                          next
                            ? '100% Uncompressed Raw Rate ON — zero JPEG compression on capture and PDF export.'
                            : 'Standard quality rate active.',
                          'info'
                        );
                      }}
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors whitespace-nowrap cursor-pointer ${
                        uncompressedScanMode
                          ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200 hover:bg-emerald-500/30'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                      }`}
                      title="Capture and save at 100% uncompressed lossless rate (0% compression added)"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{uncompressedScanMode ? '100% Uncompressed (0% Loss)' : 'Standard Quality'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setContinuousBatchMode((v) => !v)}
                      className={`min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors whitespace-nowrap cursor-pointer ${
                        continuousBatchMode
                          ? 'bg-indigo-600 border-indigo-400 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                      }`}
                      title="Keep scanning multiple pages continuously without leaving the camera"
                    >
                      <Repeat className="w-3.5 h-3.5" />
                      <span>Batch: {continuousBatchMode ? 'ON' : 'OFF'}</span>
                    </button>
                  </div>
                </div>

                {/* Specialized Scan Modes: Document, Book, ID / Passport, Business Card */}
                <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                  {(
                    [
                      { id: 'document', label: 'Document', icon: FileText },
                      { id: 'book', label: 'Book (Flat)', icon: BookOpen },
                      { id: 'id-card', label: 'ID / Passport', icon: CreditCard },
                      { id: 'business-card', label: 'Business Card', icon: Contact },
                    ] as const
                  ).map((m) => {
                    const Icon = m.icon;
                    const active = scanCaptureMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setScanCaptureMode(m.id);
                          if (m.id !== 'id-card' && idFrontBlob) {
                            setIdFrontBlob(null);
                            if (idFrontPreviewUrl) {
                              try {
                                URL.revokeObjectURL(idFrontPreviewUrl);
                              } catch {}
                            }
                            setIdFrontPreviewUrl(null);
                          }
                        }}
                        className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-white text-slate-950 shadow-xs'
                            : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}

                  {scanCaptureMode === 'id-card' && (
                    <button
                      type="button"
                      onClick={() =>
                        setIdCardLayout((l) => (l === 'stacked' ? 'side-by-side' : 'stacked'))
                      }
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ml-auto"
                    >
                      Layout: {idCardLayout === 'stacked' ? 'Stacked' : 'Side-by-Side'}
                    </button>
                  )}
                </div>

                {/* ID / Passport Front-Side Status Banner */}
                {scanCaptureMode === 'id-card' && (
                  <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-blue-500/15 border border-blue-400/30 text-xs text-blue-100">
                    <span className="font-semibold">
                      {idFrontBlob
                        ? 'Step 2 of 2: Front captured — Now scan the BACK side of the ID/Passport'
                        : 'Step 1 of 2: Position the FRONT side of the ID or Passport'}
                    </span>
                    {idFrontBlob && (
                      <button
                        type="button"
                        onClick={() => {
                          setIdFrontBlob(null);
                          if (idFrontPreviewUrl) URL.revokeObjectURL(idFrontPreviewUrl);
                          setIdFrontPreviewUrl(null);
                        }}
                        className="text-[11px] underline text-blue-200 hover:text-white shrink-0 cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div
                ref={viewfinderBoxRef}
                className="relative aspect-[3/4] sm:aspect-[4/3] max-h-[68vh] w-full flex items-center justify-center bg-slate-950 select-none"
              >
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className={`pointer-events-none select-none w-full h-full object-contain ${cameraState === 'live' ? 'opacity-100' : 'opacity-0'}`}
                />

                {/* Full-Viewfinder Touch-to-Scan Tap Target (sits above video so mobile browsers never swallow taps) */}
                {cameraState === 'live' && (
                  <button
                    type="button"
                    onClick={() => void handleCaptureFromLiveCamera()}
                    disabled={isCapturing}
                    aria-label="Tap viewfinder to capture scan"
                    className="absolute inset-0 z-10 w-full h-full bg-transparent cursor-pointer touch-manipulation focus:outline-none active:bg-white/10 transition-colors"
                  />
                )}

                {/* Crisp Shutter Flash Feedback */}
                {shutterFlash && (
                  <div className="pointer-events-none absolute inset-0 z-30 bg-white/80 transition-opacity duration-150" />
                )}

                {/* Live Document Edge Detection Overlay (SVG mapped accurately onto object-contain video rect) */}
                {cameraState === 'live' && edgeDetectEnabled && detectedQuad && viewfinderMetrics.cw > 0 && viewfinderMetrics.vw > 0 && (() => {
                  const { cw, ch, vw, vh } = viewfinderMetrics;
                  const containerAspect = cw / ch;
                  const videoAspect = vw / vh;
                  let renderedW = cw;
                  let renderedH = ch;
                  let offsetX = 0;
                  let offsetY = 0;
                  if (videoAspect > containerAspect) {
                    renderedW = cw;
                    renderedH = cw / videoAspect;
                    offsetY = (ch - renderedH) / 2;
                  } else {
                    renderedH = ch;
                    renderedW = ch * videoAspect;
                    offsetX = (cw - renderedW) / 2;
                  }
                  const mapPt = (pt: { x: number; y: number }) => ({
                    x: offsetX + pt.x * renderedW,
                    y: offsetY + pt.y * renderedH,
                  });
                  const tl = mapPt(detectedQuad.topLeft);
                  const tr = mapPt(detectedQuad.topRight);
                  const br = mapPt(detectedQuad.bottomRight);
                  const bl = mapPt(detectedQuad.bottomLeft);
                  const pointsAttr = `${tl.x},${tl.y} ${tr.x},${tr.y} ${br.x},${br.y} ${bl.x},${bl.y}`;
                  const isLocking = captureTriggerMode === 'auto' && autoLockProgress > 0.12;
                  const strokeColor = isLocking ? '#34d399' : '#38bdf8';
                  const fillColor = isLocking ? 'rgba(16, 185, 129, 0.16)' : 'rgba(56, 189, 248, 0.14)';

                  return (
                    <svg
                      viewBox={`0 0 ${cw} ${ch}`}
                      className="pointer-events-none absolute inset-0 z-10 w-full h-full"
                    >
                      <polygon
                        points={pointsAttr}
                        fill={fillColor}
                        stroke={strokeColor}
                        strokeWidth={3}
                        strokeLinejoin="round"
                      />
                      {[tl, tr, br, bl].map((corner, i) => (
                        <circle
                          key={i}
                          cx={corner.x}
                          cy={corner.y}
                          r={6}
                          fill="#ffffff"
                          stroke={strokeColor}
                          strokeWidth={2.5}
                        />
                      ))}
                    </svg>
                  );
                })()}

                {/* Subtle Alignment Guide when camera is live & searching for edges (or Edge Detect Off) */}
                {cameraState === 'live' && (!edgeDetectEnabled || !detectedQuad) && (
                  <div className="pointer-events-none absolute inset-6 sm:inset-10 z-10 flex items-center justify-center">
                    <div className="w-full h-full max-w-md border border-white/25 rounded-lg relative">
                      <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-2 border-l-2 border-white rounded-tl" />
                      <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-2 border-r-2 border-white rounded-tr" />
                      <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-2 border-l-2 border-white rounded-bl" />
                      <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-2 border-r-2 border-white rounded-br" />
                      <div className="absolute inset-x-8 top-1/2 h-px bg-white/20" />
                    </div>
                  </div>
                )}

                {/* Concise Live Guidance Banner (Auto Scan hold progress or Touch-to-Scan prompt) */}
                {cameraState === 'live' && (
                  <div className="pointer-events-none absolute top-3 inset-x-4 z-20 flex justify-center">
                    <div className="bg-slate-950/75 backdrop-blur-sm border border-white/15 rounded-xl px-3.5 py-2 text-center max-w-xs space-y-1.5">
                      <p className="text-xs font-semibold text-white">
                        {!edgeDetectEnabled
                          ? 'Edge Detect Off — Touch screen or Capture to scan'
                          : detectedQuad
                          ? captureTriggerMode === 'auto'
                            ? 'Edges locked — Hold steady (or tap to scan)'
                            : 'Edges detected — Touch anywhere to scan'
                          : captureTriggerMode === 'auto'
                          ? 'Point at document (or tap screen to scan)'
                          : 'Touch anywhere on screen to scan'}
                      </p>
                      {edgeDetectEnabled && captureTriggerMode === 'auto' && detectedQuad && (
                        <div className="w-full h-1.5 bg-white/20 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-400 transition-all duration-150"
                            style={{ width: `${Math.round(autoLockProgress * 100)}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {cameraState === 'starting' && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center text-white gap-3 p-6 text-center">
                    <Loader2 className="w-8 h-8 animate-spin text-blue-400" />
                    <p className="text-sm font-medium text-slate-200">Starting camera viewfinder...</p>
                  </div>
                )}

                {cameraState === 'error' && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center text-white gap-4 p-6 text-center max-w-md mx-auto">
                    <div className="w-14 h-14 rounded-2xl bg-slate-800 flex items-center justify-center">
                      <CameraOff className="w-7 h-7 text-slate-300" />
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="text-base font-semibold text-white">Camera Viewfinder Unavailable</h2>
                      <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{cameraError}</p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => void startCameraStream(facingMode)}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
                      >
                        <RefreshCw className="w-4 h-4" />
                        <span>Retry Camera</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => nativeCameraInputRef.current?.click()}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
                      >
                        <Camera className="w-4 h-4" />
                        <span>Take Photo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => addImagesInputRef.current?.click()}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-900 text-sm font-semibold flex items-center gap-2 cursor-pointer"
                      >
                        <ImagePlus className="w-4 h-4" />
                        <span>Add Scanned Image</span>
                      </button>
                      {typeof window !== 'undefined' && window.self !== window.top && (
                        <a
                          href={window.location.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
                        >
                          <Maximize2 className="w-4 h-4" />
                          <span>Open Full Tab</span>
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {/* Bottom Ergonomic Shutter Scrim */}
                {cameraState === 'live' && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 py-4 flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                      }
                      className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5 backdrop-blur-sm transition-colors cursor-pointer"
                      title="Switch between rear and front camera"
                    >
                      <SwitchCamera className="w-4 h-4" />
                      <span className="hidden sm:inline">
                        {facingMode === 'environment' ? 'Rear' : 'Front'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCaptureFromLiveCamera()}
                      disabled={isCapturing}
                      className="min-h-[52px] px-7 py-3 rounded-full bg-white hover:bg-slate-100 active:scale-[0.98] text-slate-950 font-bold text-sm shadow-lg flex items-center gap-2.5 transition-transform cursor-pointer disabled:opacity-60"
                    >
                      {isCapturing ? (
                        <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                      ) : (
                        <span
                          className={`w-4 h-4 rounded-full ring-4 ${
                            edgeDetectEnabled && detectedQuad
                              ? 'bg-emerald-500 ring-emerald-500/25'
                              : 'bg-blue-600 ring-blue-600/25'
                          }`}
                        />
                      )}
                      <span>
                        {isCapturing
                          ? 'Capturing...'
                          : pages.length > 0
                          ? `Capture Page ${pages.length + 1}`
                          : 'Capture Scan'}
                      </span>
                    </button>

                    {continuousBatchMode && pages.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setMode('review')}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md transition-colors cursor-pointer"
                        title="Finish batch capture and review all pages"
                      >
                        <Check className="w-4 h-4" />
                        <span>Done ({pages.length})</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => addImagesInputRef.current?.click()}
                        className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5 backdrop-blur-sm transition-colors cursor-pointer"
                        title="Add existing scanned photo"
                      >
                        <ImagePlus className="w-4 h-4" />
                        <span className="hidden sm:inline">Import</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* REVIEW & PAGE FLIP STAGE */
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              {/* Top Quick Action Strip for the Active Page */}
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-slate-600 tabular-nums">
                  <span className="font-semibold text-slate-900">
                    Page {activeIndex + 1} of {pages.length}
                  </span>
                  {activePage && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[140px] sm:max-w-[200px]">{activePage.name}</span>
                    </>
                  )}
                </div>

                {/* Zoom + Manual Crop + Multi-Page Flip Controls */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                    <button
                      type="button"
                      onClick={() => setStageZoom((z) => Math.max(1, Math.round((z - 0.25) * 100) / 100))}
                      disabled={stageZoom <= 1}
                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-md text-slate-700 hover:bg-white disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                      title="Zoom out"
                      aria-label="Zoom out"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setStageZoom(1)}
                      className="min-h-[34px] px-2 text-xs font-semibold text-slate-700 hover:bg-white rounded-md tabular-nums cursor-pointer"
                      title="Reset zoom to fit"
                    >
                      {Math.round(stageZoom * 100)}%
                    </button>
                    <button
                      type="button"
                      onClick={() => setStageZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100))}
                      disabled={stageZoom >= 3}
                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-md text-slate-700 hover:bg-white disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                      title="Zoom in on a spot"
                      aria-label="Zoom in"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (isPerspectiveAdjusting) {
                        setIsPerspectiveAdjusting(false);
                      } else {
                        handleStartPerspectiveAdjust();
                      }
                    }}
                    disabled={!activePage}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 ${
                      isPerspectiveAdjusting
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                    }`}
                    title="Drag all 4 page corners individually to straighten angled documents"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>{isPerspectiveAdjusting ? 'Adjusting Corners' : '4-Corner Straighten'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsPerspectiveAdjusting(false);
                      if (isManualCropping) {
                        setIsManualCropping(false);
                      } else {
                        handleStartManualCrop();
                      }
                    }}
                    disabled={!activePage}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 ${
                      isManualCropping
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                    }`}
                    title="Manually drag crop handles or zoom in/out on your scan"
                  >
                    <Crop className="w-3.5 h-3.5" />
                    <span>{isManualCropping ? 'Cropping...' : 'Manual Crop'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleFlipToPage(activeIndex - 1)}
                    disabled={activeIndex <= 0}
                    className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                    title="Flip to previous scanned page"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span className="hidden sm:inline">Prev</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFlipToPage(activeIndex + 1)}
                    disabled={activeIndex >= pages.length - 1}
                    className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                    title="Flip to next scanned page"
                  >
                    <span className="hidden sm:inline">Next</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* 4-Corner Perspective Adjustment Toolbar */}
              {isPerspectiveAdjusting && activePage && (
                <div className="px-4 py-3 bg-emerald-50/90 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="text-xs text-emerald-950">
                    <span className="font-bold">4-Corner Perspective Straighten:</span>{' '}
                    <span className="text-emerald-800">Drag the 4 corner handles onto the page corners, then tap Apply.</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsPerspectiveAdjusting(false)}
                      className="min-h-[36px] px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleApplyPerspectiveWarp()}
                      disabled={isCroppingEdges}
                      className="min-h-[36px] px-3.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{isCroppingEdges ? 'Straightening...' : 'Apply Perspective'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Manual Crop & Zoom Toolbar when Manual Cropping is active */}
              {isManualCropping && activePage && (
                <div className="px-4 py-3 bg-blue-50/80 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-xs font-bold text-blue-950">Manual Crop &amp; Zoom</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-medium text-blue-800">Zoom</span>
                      <input
                        type="range"
                        min={1}
                        max={3}
                        step={0.05}
                        value={stageZoom}
                        onChange={(e) => setStageZoom(parseFloat(e.target.value))}
                        aria-label="Manual crop zoom level"
                        className="w-24 sm:w-32 accent-blue-600 cursor-pointer"
                      />
                      <span className="text-[11px] font-mono font-semibold text-blue-900 tabular-nums w-10">
                        {Math.round(stageZoom * 100)}%
                      </span>
                    </div>
                    {activePage.rawUncroppedBlob && (
                      <button
                        type="button"
                        onClick={() => void handleRestoreFullUncroppedForCrop()}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white border border-blue-300 hover:bg-blue-100 text-blue-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        title="Restore the full uncropped camera capture so you can re-crop a different area"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>Zoom Out to Full Photo</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-mono text-blue-800 tabular-nums mr-1">
                      {Math.round(draftCropRect.width * 100)}% × {Math.round(draftCropRect.height * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleResetCropOnly()}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      Reset Full
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsManualCropping(false);
                        setStageZoom(1);
                      }}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyManualCrop}
                      className="min-h-[36px] px-3.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs whitespace-nowrap cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Apply Crop</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Scanned Page Canvas Display (supports Zoom In/Out, 4-Corner Perspective, & Manual Crop) */}
              <div
                className={`bg-slate-100 p-4 sm:p-6 min-h-[380px] max-h-[65vh] relative overflow-auto ${
                  stageZoom <= 1 ? 'flex items-center justify-center' : ''
                }`}
              >
                {isRenderingPreview && !previewSrc && (
                  <div className="flex flex-col items-center gap-2 text-slate-500 mx-auto my-auto">
                    <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
                    <span className="text-xs font-medium">Rendering scan...</span>
                  </div>
                )}

                {previewSrc && (
                  <div
                    ref={cropFrameRef}
                    className={`relative inline-block select-none ${
                      stageZoom > 1 ? 'align-top' : ''
                    }`}
                    style={
                      stageZoom > 1
                        ? { width: `${Math.round(stageZoom * 100)}%` }
                        : undefined
                    }
                  >
                    <img
                      src={
                        isPerspectiveAdjusting && activePage?.rawUncroppedUrl
                          ? activePage.rawUncroppedUrl
                          : previewSrc
                      }
                      alt={
                        activePage
                          ? `Scanned page ${activeIndex + 1}: ${activePage.name}`
                          : 'Scanned document preview'
                      }
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className={`block rounded-lg shadow-md bg-white select-none transition-transform duration-150 ${
                        stageZoom > 1
                          ? 'w-full h-auto'
                          : 'max-h-[56vh] max-w-full w-auto h-auto object-contain'
                      } ${
                        flipAnimDir === 'right'
                          ? 'translate-x-2 opacity-80'
                          : flipAnimDir === 'left'
                          ? '-translate-x-2 opacity-80'
                          : 'translate-x-0 opacity-100'
                      }`}
                    />

                    {/* Interactive 4-Corner Perspective Quad Handles */}
                    {isPerspectiveAdjusting && (
                      <div className="absolute inset-0 rounded-lg">
                        <svg
                          viewBox="0 0 100 100"
                          preserveAspectRatio="none"
                          className="pointer-events-none absolute inset-0 w-full h-full"
                        >
                          <polygon
                            points={`${draftQuad.topLeft.x * 100},${draftQuad.topLeft.y * 100} ${draftQuad.topRight.x * 100},${draftQuad.topRight.y * 100} ${draftQuad.bottomRight.x * 100},${draftQuad.bottomRight.y * 100} ${draftQuad.bottomLeft.x * 100},${draftQuad.bottomLeft.y * 100}`}
                            fill="rgba(16, 185, 129, 0.16)"
                            stroke="#10b981"
                            strokeWidth="0.7"
                            vectorEffect="non-scaling-stroke"
                          />
                        </svg>
                        {(
                          [
                            { key: 'topLeft', pt: draftQuad.topLeft, label: 'TL' },
                            { key: 'topRight', pt: draftQuad.topRight, label: 'TR' },
                            { key: 'bottomRight', pt: draftQuad.bottomRight, label: 'BR' },
                            { key: 'bottomLeft', pt: draftQuad.bottomLeft, label: 'BL' },
                          ] as const
                        ).map(({ key, pt, label }) => (
                          <div
                            key={key}
                            onPointerDown={handleQuadPointerDown(key)}
                            onPointerMove={handleQuadPointerMove}
                            onPointerUp={handleQuadPointerUp}
                            onPointerCancel={handleQuadPointerUp}
                            style={{
                              left: `${pt.x * 100}%`,
                              top: `${pt.y * 100}%`,
                              touchAction: 'none',
                            }}
                            className="absolute -translate-x-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center cursor-move z-30"
                            aria-label={`Drag ${label} corner`}
                          >
                            <span className="w-6 h-6 rounded-full bg-emerald-500 text-white text-[9px] font-bold border-2 border-white shadow-md flex items-center justify-center">
                              {label}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Interactive Manual Crop Overlay */}
                    {isManualCropping && (
                      <div className="absolute inset-0 rounded-lg">
                        {/* 4 Darkened Outside Scrims */}
                        <div
                          className="pointer-events-none absolute top-0 left-0 right-0 bg-slate-950/55"
                          style={{ height: `${draftCropRect.y * 100}%` }}
                        />
                        <div
                          className="pointer-events-none absolute left-0 right-0 bottom-0 bg-slate-950/55"
                          style={{ top: `${(draftCropRect.y + draftCropRect.height) * 100}%` }}
                        />
                        <div
                          className="pointer-events-none absolute left-0 bg-slate-950/55"
                          style={{
                            top: `${draftCropRect.y * 100}%`,
                            height: `${draftCropRect.height * 100}%`,
                            width: `${draftCropRect.x * 100}%`,
                          }}
                        />
                        <div
                          className="pointer-events-none absolute right-0 bg-slate-950/55"
                          style={{
                            top: `${draftCropRect.y * 100}%`,
                            height: `${draftCropRect.height * 100}%`,
                            left: `${(draftCropRect.x + draftCropRect.width) * 100}%`,
                          }}
                        />

                        {/* Draggable Crop Selection Box */}
                        <div
                          onPointerDown={handleCropPointerDown('move')}
                          onPointerMove={handleCropPointerMove}
                          onPointerUp={handleCropPointerUp}
                          onPointerCancel={handleCropPointerUp}
                          style={{
                            left: `${draftCropRect.x * 100}%`,
                            top: `${draftCropRect.y * 100}%`,
                            width: `${draftCropRect.width * 100}%`,
                            height: `${draftCropRect.height * 100}%`,
                            touchAction: 'none',
                          }}
                          className="absolute border-2 border-white shadow-[0_0_0_1px_rgba(37,99,235,0.9)] cursor-move"
                        >
                          {/* Subtle Rule-of-Thirds Guides */}
                          <div className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/40" />
                          <div className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/40" />
                          <div className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/40" />
                          <div className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/40" />

                          {/* 4 Corner Drag Handles (40x40px touch hit targets) */}
                          <div
                            onPointerDown={handleCropPointerDown('nw')}
                            onPointerMove={handleCropPointerMove}
                            onPointerUp={handleCropPointerUp}
                            onPointerCancel={handleCropPointerUp}
                            style={{ touchAction: 'none' }}
                            className="absolute -top-5 -left-5 w-10 h-10 flex items-center justify-center cursor-nwse-resize z-20"
                            aria-label="Drag top-left crop corner"
                          >
                            <span className="w-4 h-4 rounded-full bg-white border-2 border-blue-600 shadow" />
                          </div>
                          <div
                            onPointerDown={handleCropPointerDown('ne')}
                            onPointerMove={handleCropPointerMove}
                            onPointerUp={handleCropPointerUp}
                            onPointerCancel={handleCropPointerUp}
                            style={{ touchAction: 'none' }}
                            className="absolute -top-5 -right-5 w-10 h-10 flex items-center justify-center cursor-nesw-resize z-20"
                            aria-label="Drag top-right crop corner"
                          >
                            <span className="w-4 h-4 rounded-full bg-white border-2 border-blue-600 shadow" />
                          </div>
                          <div
                            onPointerDown={handleCropPointerDown('se')}
                            onPointerMove={handleCropPointerMove}
                            onPointerUp={handleCropPointerUp}
                            onPointerCancel={handleCropPointerUp}
                            style={{ touchAction: 'none' }}
                            className="absolute -bottom-5 -right-5 w-10 h-10 flex items-center justify-center cursor-nwse-resize z-20"
                            aria-label="Drag bottom-right crop corner"
                          >
                            <span className="w-4 h-4 rounded-full bg-white border-2 border-blue-600 shadow" />
                          </div>
                          <div
                            onPointerDown={handleCropPointerDown('sw')}
                            onPointerMove={handleCropPointerMove}
                            onPointerUp={handleCropPointerUp}
                            onPointerCancel={handleCropPointerUp}
                            style={{ touchAction: 'none' }}
                            className="absolute -bottom-5 -left-5 w-10 h-10 flex items-center justify-center cursor-nesw-resize z-20"
                            aria-label="Drag bottom-left crop corner"
                          >
                            <span className="w-4 h-4 rounded-full bg-white border-2 border-blue-600 shadow" />
                          </div>

                          {/* 4 Edge Midpoint Handles */}
                          <div
                            onPointerDown={handleCropPointerDown('n')}
                            onPointerMove={handleCropPointerMove}
                            onPointerUp={handleCropPointerUp}
                            onPointerCancel={handleCropPointerUp}
                            style={{ touchAction: 'none' }}
                            className="absolute -top-4 left-1/2 -translate-x-1/2 w-12 h-8 flex items-center justify-center cursor-ns-resize z-10"
                            aria-label="Drag top crop edge"
                          >
                            <span className="w-7 h-1.5 rounded-full bg-white border border-blue-600 shadow" />
                          </div>
                          <div
                            onPointerDown={handleCropPointerDown('s')}
                            onPointerMove={handleCropPointerMove}
                            onPointerUp={handleCropPointerUp}
                            onPointerCancel={handleCropPointerUp}
                            style={{ touchAction: 'none' }}
                            className="absolute -bottom-4 left-1/2 -translate-x-1/2 w-12 h-8 flex items-center justify-center cursor-ns-resize z-10"
                            aria-label="Drag bottom crop edge"
                          >
                            <span className="w-7 h-1.5 rounded-full bg-white border border-blue-600 shadow" />
                          </div>
                          <div
                            onPointerDown={handleCropPointerDown('w')}
                            onPointerMove={handleCropPointerMove}
                            onPointerUp={handleCropPointerUp}
                            onPointerCancel={handleCropPointerUp}
                            style={{ touchAction: 'none' }}
                            className="absolute top-1/2 -left-4 -translate-y-1/2 w-8 h-12 flex items-center justify-center cursor-ew-resize z-10"
                            aria-label="Drag left crop edge"
                          >
                            <span className="w-1.5 h-7 rounded-full bg-white border border-blue-600 shadow" />
                          </div>
                          <div
                            onPointerDown={handleCropPointerDown('e')}
                            onPointerMove={handleCropPointerMove}
                            onPointerUp={handleCropPointerUp}
                            onPointerCancel={handleCropPointerUp}
                            style={{ touchAction: 'none' }}
                            className="absolute top-1/2 -right-4 -translate-y-1/2 w-8 h-12 flex items-center justify-center cursor-ew-resize z-10"
                            aria-label="Drag right crop edge"
                          >
                            <span className="w-1.5 h-7 rounded-full bg-white border border-blue-600 shadow" />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {isRenderingPreview && previewSrc && (
                  <div className="sticky top-2 float-right z-30 bg-slate-900/75 text-white px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Updating</span>
                  </div>
                )}
              </div>

              {/* Thumbnail Page Filmstrip + Add Pages / Separate Scan */}
              <div className="px-4 py-3 border-t border-slate-200 bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <span className="text-xs font-semibold text-slate-700">
                    Pages in &ldquo;{activeFile?.name}&rdquo; ({pages.length})
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsManualCropping(false);
                        setStageZoom(1);
                        setMode('camera');
                      }}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>+ Scan Page (Same File)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => addImagesInputRef.current?.click()}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>+ Add Image</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCreateSeparateScanFile}
                      className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <FilePlus2 className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Separate Scan</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1">
                  {pages.map((page, idx) => {
                    const isSelected = idx === activeIndex;
                    return (
                      <div
                        key={page.id}
                        className={`shrink-0 w-24 rounded-xl border p-1.5 transition-colors flex flex-col gap-1.5 ${
                          isSelected
                            ? 'border-blue-600 bg-blue-50/50'
                            : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleFlipToPage(idx)}
                          className="w-full h-24 rounded-lg overflow-hidden bg-white border border-slate-200 flex items-center justify-center cursor-pointer"
                        >
                          <img
                            src={page.originalUrl}
                            alt={`Page ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                            style={{
                              transform: `rotate(${page.rotationDeg}deg) scaleX(${page.flipHorizontal ? -1 : 1}) scaleY(${page.flipVertical ? -1 : 1})`,
                            }}
                          />
                        </button>
                        <div className="flex items-center justify-between gap-1 px-0.5">
                          <span className="text-[11px] font-semibold text-slate-700 tabular-nums">
                            Pg {idx + 1}
                          </span>
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => handleMovePageOrder(idx, -1)}
                              disabled={idx === 0}
                              className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                              title="Move page earlier"
                              aria-label="Move page left"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMovePageOrder(idx, 1)}
                              disabled={idx === pages.length - 1}
                              className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                              title="Move page later"
                              aria-label="Move page right"
                            >
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePage(idx)}
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                              title="Remove page"
                              aria-label="Remove page"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Stabilize, Flip Page, Add Pages & Manual Save As PNG / JPEG Controls */}
        <aside className="bg-white rounded-2xl border border-slate-200 p-5 space-y-6">
          {/* 1. Stabilize (Up & Down) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Stabilize (Up &amp; Down)</h2>
              {activePage && (
                <button
                  type="button"
                  onClick={() => void handleResetActiveTransforms()}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Automatically stands sideways scans upright (up and down), straightens crooked angles, and clarifies paper contrast.
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => void handleStabilizeActivePage()}
                disabled={!activePage || isStabilizing}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
              >
                {isStabilizing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : activePage?.stabilized ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <ArrowUpDown className="w-4 h-4" />
                )}
                <span>
                  {isStabilizing
                    ? 'Stabilizing Upright...'
                    : activePage?.stabilized
                    ? 'Re-Stabilize Upright'
                    : 'Stabilize Upright (Up & Down)'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleAutoCropActiveEdges()}
                disabled={!activePage || isCroppingEdges}
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                title="Detect outer document edges and trim desk borders on this scanned page"
              >
                {isCroppingEdges ? (
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                ) : (
                  <Focus className="w-4 h-4 text-blue-600" />
                )}
                <span>{isCroppingEdges ? 'Detecting Edges...' : 'Auto-Detect & Crop Edges'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (isManualCropping) {
                    setIsManualCropping(false);
                  } else {
                    handleStartManualCrop();
                  }
                }}
                disabled={!activePage}
                className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed ${
                  isManualCropping
                    ? 'bg-blue-600 border-blue-600 text-white hover:bg-blue-700'
                    : isCroppedRect(activePage?.cropRect)
                    ? 'bg-blue-50 border-blue-300 text-blue-800 hover:bg-blue-100'
                    : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                }`}
                title="Zoom in or zoom out and manually drag crop corners around any spot"
              >
                <Crop className={`w-4 h-4 ${isManualCropping ? 'text-white' : 'text-blue-600'}`} />
                <span>
                  {isManualCropping
                    ? 'Close Manual Crop'
                    : isCroppedRect(activePage?.cropRect)
                    ? 'Edit Manual Crop & Zoom'
                    : 'Manual Crop & Zoom'}
                </span>
              </button>

              {(activePage?.rawUncroppedBlob || isCroppedRect(activePage?.cropRect)) && (
                <button
                  type="button"
                  onClick={() => void handleResetCropOnly()}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5 text-slate-500" />
                  <span>Zoom Out to Full Uncropped Photo</span>
                </button>
              )}

              {pages.length > 1 && (
                <button
                  type="button"
                  onClick={() => void handleStabilizeAllPages()}
                  disabled={isStabilizing}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-semibold transition-colors disabled:opacity-45 cursor-pointer"
                >
                  Stabilize All {pages.length} Pages
                </button>
              )}
            </div>

            {/* Fine Straighten Tilt Slider */}
            <div className="pt-1 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-600 flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
                  <span>Fine Straighten</span>
                </span>
                <span className="font-mono text-slate-700 tabular-nums">
                  {activePage
                    ? `${activePage.fineAngleDeg > 0 ? '+' : ''}${activePage.fineAngleDeg.toFixed(1)}°`
                    : '0.0°'}
                </span>
              </div>
              <input
                type="range"
                min={-15}
                max={15}
                step={0.5}
                disabled={!activePage}
                value={activePage?.fineAngleDeg ?? 0}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  updateActivePage((p) => ({ ...p, fineAngleDeg: val }));
                }}
                aria-label="Fine straighten tilt angle"
                className="w-full accent-indigo-600 cursor-pointer disabled:opacity-40"
              />
            </div>
          </section>

          <hr className="border-slate-200" />

          {/* 2. Flip Page & Rotate */}
          <section className="space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Flip &amp; Rotate Page</h2>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!activePage}
                onClick={() =>
                  updateActivePage((p) => ({ ...p, flipHorizontal: !p.flipHorizontal }))
                }
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                  activePage?.flipHorizontal
                    ? 'bg-blue-50 border-blue-300 text-blue-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
                title="Mirror page horizontally (left to right)"
              >
                <FlipHorizontal2 className="w-4 h-4 shrink-0" />
                <span>Flip Left ↔ Right</span>
              </button>

              <button
                type="button"
                disabled={!activePage}
                onClick={() =>
                  updateActivePage((p) => ({ ...p, flipVertical: !p.flipVertical }))
                }
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap ${
                  activePage?.flipVertical
                    ? 'bg-blue-50 border-blue-300 text-blue-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
                title="Flip page upside down (top to bottom)"
              >
                <FlipVertical2 className="w-4 h-4 shrink-0" />
                <span>Flip Up ↕ Down</span>
              </button>

              <button
                type="button"
                disabled={!activePage}
                onClick={() =>
                  updateActivePage((p) => ({
                    ...p,
                    rotationDeg: normalizeQuarterRotation(p.rotationDeg - 90),
                  }))
                }
                className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Rotate 90° L</span>
              </button>

              <button
                type="button"
                disabled={!activePage}
                onClick={() =>
                  updateActivePage((p) => ({
                    ...p,
                    rotationDeg: normalizeQuarterRotation(p.rotationDeg + 90),
                  }))
                }
                className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                <RotateCw className="w-4 h-4 shrink-0" />
                <span>Rotate 90° R</span>
              </button>
            </div>

            {/* Per-Page Smart Cleanup + Shadow/Glare + Book Flattening + Business Card Tools */}
            <div className="space-y-2 pt-1">
              <span className="text-xs font-medium text-slate-600 block">Smart Scan Cleanup (Per Page)</span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!activePage}
                  onClick={() =>
                    updateActivePage((p) => ({
                      ...p,
                      smartEnhanced: p.smartEnhanced === false ? true : false,
                    }))
                  }
                  className={`min-h-[40px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 ${
                    activePage?.smartEnhanced !== false
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                  title="Toggle Smart Scan cleanup on or off for this page only"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>Smart: {activePage?.smartEnhanced !== false ? 'ON' : 'OFF'}</span>
                </button>

                <button
                  type="button"
                  disabled={!activePage}
                  onClick={() =>
                    updateActivePage((p) => ({
                      ...p,
                      smartEnhanced: true,
                      removeShadowsGlare: !p.removeShadowsGlare,
                    }))
                  }
                  className={`min-h-[40px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 ${
                    activePage?.removeShadowsGlare
                      ? 'bg-amber-50 border-amber-300 text-amber-900'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                  title="Remove uneven desk shadows and phone flash glare"
                >
                  <Sun className="w-3.5 h-3.5 shrink-0" />
                  <span>No Shadow/Glare</span>
                </button>

                <button
                  type="button"
                  disabled={!activePage}
                  onClick={() =>
                    updateActivePage((p) => ({
                      ...p,
                      smartEnhanced: true,
                      bookDewarp: !p.bookDewarp,
                    }))
                  }
                  className={`min-h-[40px] px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 ${
                    activePage?.bookDewarp
                      ? 'bg-indigo-50 border-indigo-300 text-indigo-900'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                  title="Flatten curved pages from open books"
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>Book Flatten</span>
                </button>

                <button
                  type="button"
                  disabled={!activePage || isStabilizing}
                  onClick={() => void handleSplitBookSpread()}
                  className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
                  title="Split an open 2-page book spread into separate Left and Right pages"
                >
                  <SplitSquareHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span>Split 2 Pages</span>
                </button>
              </div>

              <button
                type="button"
                disabled={!activePage || isExtractingCard}
                onClick={() => void handleExtractBusinessCardFromActive()}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-slate-700 hover:text-blue-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
              >
                {isExtractingCard ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                ) : (
                  <Contact className="w-3.5 h-3.5 text-blue-600" />
                )}
                <span>{isExtractingCard ? 'Reading Card via OCR...' : 'Extract Business Card Contact (.vcf)'}</span>
              </button>
            </div>

            {/* Scan Tone Filter Segmented Control */}
            <div className="space-y-1.5 pt-1">
              <span className="text-xs font-medium text-slate-600 block">Enhancement Mode</span>
              <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 rounded-xl">
                {FILTER_OPTIONS.map((opt) => {
                  const selected = (activePage?.filterMode ?? 'document') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={!activePage}
                      onClick={() =>
                        updateActivePage((p) => ({ ...p, smartEnhanced: true, filterMode: opt.id }))
                      }
                      className={`min-h-[36px] px-1 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                        selected
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <hr className="border-slate-200" />

          {/* 3. Explicit Manual Save Scan as PDF, Searchable OCR PDF, PNG, or JPEG */}
          <section className="space-y-3.5">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Save Scan (PDF, OCR PDF, PNG, JPEG)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Scans capture and save at 100% uncompressed rate matching your camera&apos;s exact megapixels.
              </p>
            </div>

            {/* Uncompressed & Exact Camera Megapixels Toggle Card in Save Panel */}
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-950">
                  {activePage
                    ? `Active Scan: ${((activePage.width * activePage.height) / 1_000_000).toFixed(1)} MP (${activePage.width} × ${activePage.height} px)`
                    : sensorHardwareSpec
                    ? `Camera Sensor: ${sensorHardwareSpec.megapixels} (${sensorHardwareSpec.maxW} × ${sensorHardwareSpec.maxH} px)`
                    : 'Native Camera Megapixels Active'}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold">
                  {uncompressedScanMode ? '0% Compression' : '95% Quality'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const next = !nativeMaxMpMode;
                    setNativeMaxMpMode(next);
                    if (cameraState === 'live') {
                      void startCameraStream(facingMode, next);
                    }
                  }}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                    nativeMaxMpMode
                      ? 'bg-sky-600 border-sky-600 text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {nativeMaxMpMode ? 'Exact Camera MP: ON' : 'Exact Camera MP: OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => setUncompressedScanMode((v) => !v)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                    uncompressedScanMode
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {uncompressedScanMode ? '100% Uncompressed: ON' : '100% Uncompressed: OFF'}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="camera-scan-filename"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                File Name
              </label>
              <input
                id="camera-scan-filename"
                type="text"
                value={activeFile?.name ?? ''}
                onChange={(e) => {
                  const nextName = e.target.value;
                  updateActiveFile((file) => ({ ...file, name: nextName, saved: false }));
                }}
                placeholder="Scanned_Document"
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-blue-600"
              />
            </div>

            {/* PDF / OCR-PDF / PNG / JPEG Format Selector */}
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-600 block">Export Format</span>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setSaveFormat('pdf')}
                  className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                    saveFormat === 'pdf'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>PDF Document</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSaveFormat('ocr-pdf')}
                  className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                    saveFormat === 'ocr-pdf'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Offline OCR makes scanned PDF text searchable and copyable"
                >
                  <ScanText className="w-3.5 h-3.5" />
                  <span>Searchable OCR</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSaveFormat('png')}
                  className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    saveFormat === 'png'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  PNG (Lossless)
                </button>
                <button
                  type="button"
                  onClick={() => setSaveFormat('jpeg')}
                  className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    saveFormat === 'jpeg'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  JPEG (Compact)
                </button>
              </div>
            </div>

            {/* Multi-page output mode when 2+ pages exist and exporting images */}
            {pages.length > 1 && (saveFormat === 'png' || saveFormat === 'jpeg') && (
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-slate-600 block">
                  Multi-Page Image Layout ({pages.length} Pages)
                </span>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setCombineMode('single-strip')}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      combineMode === 'single-strip'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    1 Combined Image
                  </button>
                  <button
                    type="button"
                    onClick={() => setCombineMode('separate')}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      combineMode === 'separate'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Separate Files
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                disabled={pages.length === 0 || isSaving}
                onClick={() => void handleSaveExport(false)}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
              >
                {isSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>
                  {isSaving
                    ? ocrExportProgress || `Saving ${saveFormat.toUpperCase()}...`
                    : `Save as ${saveFormat === 'ocr-pdf' ? 'Searchable OCR PDF' : saveFormat.toUpperCase()}`}
                </span>
              </button>

              <button
                type="button"
                disabled={pages.length === 0 || isSaving}
                onClick={() => void handleSaveExport(true)}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
              >
                <Eye className="w-4 h-4 text-blue-600" />
                <span>
                  Save {saveFormat === 'ocr-pdf' ? 'OCR PDF' : saveFormat.toUpperCase()} &amp; Open in Viewer
                </span>
              </button>
            </div>
          </section>
        </aside>
      </div>

      {/* Post-Scan Prompt Modal: Check capture, continue on same file, or start a separate scan */}
      {postScanPrompt && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="post-scan-dialog-title"
        >
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-2xl p-5 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto sm:hidden" />

            <div className="space-y-1">
              <h2 id="post-scan-dialog-title" className="text-base font-bold text-slate-900">
                Page {postScanPrompt.pageNumber} Captured — Continue or Review?
              </h2>
              <p className="text-xs text-slate-500">
                Nothing is saved automatically. Check your scan, continue adding pages, or start a separate scan file.
              </p>
            </div>

            <div className="bg-slate-100 rounded-xl p-3 flex items-center justify-center border border-slate-200">
              <img
                src={postScanPrompt.previewUrl}
                alt={`Captured page ${postScanPrompt.pageNumber}`}
                referrerPolicy="no-referrer"
                className="max-h-52 w-auto rounded-lg shadow-xs object-contain bg-white"
              />
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handlePromptReviewBeforeSaving}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Review, Stabilize &amp; Save When Ready</span>
              </button>

              <button
                type="button"
                onClick={handlePromptContinueSameFile}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-900 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4 text-indigo-600" />
                <span>Scan Another Page on Same File</span>
              </button>

              <button
                type="button"
                onClick={handlePromptStartSeparateScan}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4 text-slate-600" />
                <span>
                  {postScanPrompt.totalPagesInFile > 1
                    ? 'Put This Page in a Separate Scan File'
                    : 'Start a Separate Scan File'}
                </span>
              </button>

              <button
                type="button"
                onClick={handlePromptRetakeDiscard}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl text-red-600 hover:bg-red-50 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Discard &amp; Retake Page</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Business Card -> Contact (.vcf) Review & Export Modal */}
      {businessCardContact && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-2xl p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Contact className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Business Card Contact</h2>
                  <p className="text-xs text-slate-500">Extracted offline — edit if needed and save to Contacts (.vcf)</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBusinessCardContact(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              {(
                [
                  { key: 'fullName', label: 'Full Name', placeholder: 'Jane Doe' },
                  { key: 'title', label: 'Job Title', placeholder: 'Managing Director' },
                  { key: 'organization', label: 'Company', placeholder: 'Acme Corp' },
                  { key: 'phone', label: 'Phone', placeholder: '+1 (555) 123-4567' },
                  { key: 'email', label: 'Email', placeholder: 'jane@acme.com' },
                  { key: 'website', label: 'Website', placeholder: 'https://acme.com' },
                  { key: 'address', label: 'Address', placeholder: '123 Main St, Suite 400' },
                ] as const
              ).map((field) => (
                <div key={field.key}>
                  <label className="block font-semibold text-slate-600 mb-1">{field.label}</label>
                  <input
                    type="text"
                    value={businessCardContact[field.key]}
                    onChange={(e) =>
                      setBusinessCardContact((prev) =>
                        prev ? { ...prev, [field.key]: e.target.value } : prev
                      )
                    }
                    placeholder={field.placeholder}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setBusinessCardContact(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleDownloadVCard}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Save Contact (.vcf)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
