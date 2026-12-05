import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Check,
  Image as ImageIcon,
  RotateCcw,
  Scissors,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  applyCleanWhiteBgFilter,
  applySoftTechnicalContrastFilter,
  CATALOG_CROP_EXPORT_QUALITY,
  CATALOG_CROP_MAX_WIDTH,
  exportCompressedCanvasDataUrl,
} from '../utils/catalogImporterLogic';
import {
  adaptCropRectToAspect,
  clampZoom,
  computeCropOutputDimensions,
  computePinchZoom,
  createInitialCropRect,
  cropRectToPixelBounds,
  CROP_MAX_ZOOM,
  CROP_MIN_ZOOM,
  moveCropRect,
  resizeCropRect,
  type CropAspectRatio,
  type CropFilterMode,
  type CropRectNorm,
  type CropResizeHandle,
} from '../utils/imageCropLogic';

export interface CropSourceOption {
  id: string;
  label: string;
  src: string;
  initialBox2d?: [number, number, number, number];
}

export interface ImageCropResult {
  dataUrl: string;
  aspect: CropAspectRatio;
  filter: CropFilterMode;
  width: number;
  height: number;
}

interface ImageCropModalProps {
  open: boolean;
  imageSrc: string | null;
  alternateSources?: CropSourceOption[];
  title?: string;
  subtitle?: string;
  defaultAspect?: CropAspectRatio;
  defaultFilter?: CropFilterMode;
  initialBox2d?: [number, number, number, number];
  maxWidth?: number;
  quality?: number;
  allowPhotoReplace?: boolean;
  onCancel: () => void;
  onConfirm: (result: ImageCropResult) => void;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('No se pudo leer la imagen seleccionada.'));
    };
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.readAsDataURL(file);
  });
}

export const ImageCropModal: React.FC<ImageCropModalProps> = ({
  open,
  imageSrc,
  alternateSources,
  title = 'Recortar y ajustar imagen',
  subtitle,
  defaultAspect = '1:1',
  defaultFilter = 'none',
  initialBox2d,
  maxWidth = CATALOG_CROP_MAX_WIDTH,
  quality = CATALOG_CROP_EXPORT_QUALITY,
  allowPhotoReplace = true,
  onCancel,
  onConfirm,
}) => {
  const [activeSrc, setActiveSrc] = useState<string | null>(imageSrc);
  const [activeBox2d, setActiveBox2d] = useState<[number, number, number, number] | undefined>(
    initialBox2d
  );
  const [activeSourceId, setActiveSourceId] = useState<string>('default');
  const [aspect, setAspect] = useState<CropAspectRatio>(defaultAspect);
  const [filterMode, setFilterMode] = useState<CropFilterMode>(defaultFilter);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [cropRect, setCropRect] = useState<CropRectNorm>({
    x: 0.08,
    y: 0.08,
    width: 0.84,
    height: 0.84,
  });
  const [stageBounds, setStageBounds] = useState<{ width: number; height: number }>({
    width: 340,
    height: 300,
  });
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const dragStateRef = useRef<
    | {
        mode: 'move' | 'pan' | CropResizeHandle;
        startX: number;
        startY: number;
        startRect: CropRectNorm;
        startPan: { x: number; y: number };
      }
    | null
  >(null);

  const pinchStateRef = useRef<{ startDistance: number; startZoom: number } | null>(null);

  const prevOpenRef = useRef<boolean>(false);

  // Sync props ONLY when modal transitions to open (or imageSrc changes), never resetting on parent re-renders
  useEffect(() => {
    if (!open) {
      prevOpenRef.current = false;
      return;
    }
    const justOpened = !prevOpenRef.current;
    prevOpenRef.current = true;
    if (justOpened) {
      setActiveSrc(imageSrc);
      setActiveBox2d(initialBox2d);
      setActiveSourceId(alternateSources?.[0]?.id || 'default');
      setAspect(defaultAspect);
      setFilterMode(defaultFilter);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setNaturalSize(null);
      setLoadError(null);
      setPreviewUrl('');
    }
  }, [open, imageSrc, initialBox2d, defaultAspect, defaultFilter, alternateSources]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  // Measure viewport stage
  useEffect(() => {
    if (!open) return;
    const measure = () => {
      if (!stageRef.current) return;
      const rect = stageRef.current.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setStageBounds({ width: rect.width, height: rect.height });
      }
    };
    measure();
    window.addEventListener('resize', measure);
    const raf = requestAnimationFrame(measure);
    return () => {
      window.removeEventListener('resize', measure);
      cancelAnimationFrame(raf);
    };
  }, [open, activeSrc]);

  // Compute displayed image box inside stage
  const displayMetrics = useMemo(() => {
    const nw = naturalSize?.width || 1;
    const nh = naturalSize?.height || 1;
    const pad = 16;
    const availW = Math.max(120, stageBounds.width - pad * 2);
    const availH = Math.max(120, stageBounds.height - pad * 2);
    const fitScale = Math.min(availW / nw, availH / nh);
    const baseW = Math.max(40, nw * fitScale);
    const baseH = Math.max(40, nh * fitScale);
    return {
      baseW,
      baseH,
      displayW: baseW * zoom,
      displayH: baseH * zoom,
    };
  }, [naturalSize, stageBounds, zoom]);

  const handleImageLoaded = (el: HTMLImageElement) => {
    const nw = el.naturalWidth || el.width || 1;
    const nh = el.naturalHeight || el.height || 1;
    setNaturalSize({ width: nw, height: nh });
    setLoadError(null);
    const nextRect = createInitialCropRect(nw, nh, aspect, activeBox2d);
    setCropRect(nextRect);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleSwitchAspect = (nextAspect: CropAspectRatio) => {
    if (nextAspect === aspect) return;
    setAspect(nextAspect);
    if (naturalSize) {
      setCropRect((prev) =>
        adaptCropRectToAspect(prev, naturalSize.width, naturalSize.height, nextAspect)
      );
    }
  };

  const handleResetCrop = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    if (naturalSize) {
      setCropRect(createInitialCropRect(naturalSize.width, naturalSize.height, aspect, activeBox2d));
    }
  };

  const handleLocalFileChosen = async (file: File) => {
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setActiveSrc(dataUrl);
      setActiveBox2d(undefined);
      setActiveSourceId('uploaded-photo');
      setFilterMode('none');
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'No se pudo cargar la foto.');
    }
  };

  const renderCroppedDataUrl = useCallback(
    (targetMaxWidth: number, targetQuality: number): ImageCropResult | null => {
      const img = imgRef.current;
      if (!img || !naturalSize) return null;
      const { width: outW, height: outH } = computeCropOutputDimensions(aspect, targetMaxWidth);
      const px = cropRectToPixelBounds(cropRect, naturalSize.width, naturalSize.height);

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, px.sx, px.sy, px.sw, px.sh, 0, 0, outW, outH);

      if (filterMode === 'technical-lines') {
        const imgData = ctx.getImageData(0, 0, outW, outH);
        const cleaned = applySoftTechnicalContrastFilter(imgData.data, 224, 70);
        ctx.putImageData(new ImageData(new Uint8ClampedArray(cleaned), outW, outH), 0, 0);
      } else if (filterMode === 'clean-white') {
        const imgData = ctx.getImageData(0, 0, outW, outH);
        const cleaned = applyCleanWhiteBgFilter(imgData.data);
        ctx.putImageData(new ImageData(new Uint8ClampedArray(cleaned), outW, outH), 0, 0);
      }

      const dataUrl = exportCompressedCanvasDataUrl(canvas, targetQuality);
      return { dataUrl, aspect, filter: filterMode, width: outW, height: outH };
    },
    [aspect, cropRect, filterMode, naturalSize]
  );

  // Live lightweight preview thumbnail
  useEffect(() => {
    if (!open || !naturalSize || !activeSrc) return;
    const timer = window.setTimeout(() => {
      try {
        const res = renderCroppedDataUrl(140, 0.78);
        if (res?.dataUrl) setPreviewUrl(res.dataUrl);
      } catch {
        // ignore tainted canvas preview errors
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, naturalSize, activeSrc, cropRect, aspect, filterMode, renderCroppedDataUrl]);

  const clampPan = useCallback(
    (nextPan: { x: number; y: number }, targetZoom: number) => {
      if (targetZoom <= 1.01) return { x: 0, y: 0 };
      const maxPanX = Math.max(0, (displayMetrics.baseW * targetZoom - stageBounds.width) / 2 + 80);
      const maxPanY = Math.max(0, (displayMetrics.baseH * targetZoom - stageBounds.height) / 2 + 80);
      return {
        x: Math.max(-maxPanX, Math.min(maxPanX, nextPan.x)),
        y: Math.max(-maxPanY, Math.min(maxPanY, nextPan.y)),
      };
    },
    [displayMetrics.baseW, displayMetrics.baseH, stageBounds.width, stageBounds.height]
  );

  const startDrag = (
    mode: 'move' | 'pan' | CropResizeHandle,
    clientX: number,
    clientY: number
  ) => {
    dragStateRef.current = {
      mode,
      startX: clientX,
      startY: clientY,
      startRect: cropRect,
      startPan: pan,
    };
  };

  const applyDragMove = useCallback(
    (clientX: number, clientY: number) => {
      const state = dragStateRef.current;
      if (!state || !naturalSize) return;
      const dxPx = clientX - state.startX;
      const dyPx = clientY - state.startY;

      if (state.mode === 'pan') {
        setPan(
          clampPan(
            { x: state.startPan.x + dxPx, y: state.startPan.y + dyPx },
            zoom
          )
        );
        return;
      }

      const dxNorm = dxPx / Math.max(1, displayMetrics.displayW);
      const dyNorm = dyPx / Math.max(1, displayMetrics.displayH);

      if (state.mode === 'move') {
        setCropRect(moveCropRect(state.startRect, dxNorm, dyNorm));
      } else {
        setCropRect(
          resizeCropRect(
            state.startRect,
            state.mode,
            dxNorm,
            dyNorm,
            naturalSize.width,
            naturalSize.height,
            aspect
          )
        );
      }
    },
    [aspect, clampPan, displayMetrics.displayH, displayMetrics.displayW, naturalSize, zoom]
  );

  const endDrag = () => {
    dragStateRef.current = null;
  };

  const handleConfirm = () => {
    if (!naturalSize) return;
    setIsExporting(true);
    try {
      const result = renderCroppedDataUrl(maxWidth, quality);
      if (!result) {
        setLoadError('No se pudo generar el recorte de la imagen.');
        return;
      }
      onConfirm(result);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Error al exportar el recorte.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const outputDims = useMemo(
    () => computeCropOutputDimensions(aspect, maxWidth),
    [aspect, maxWidth]
  );

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      id="modal-image-crop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      className="fixed inset-0 z-[10050] bg-slate-950/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[680px] max-h-[96vh] bg-slate-900 text-slate-100 border border-slate-700 rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Scissors className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
              <h2 className="m-0 text-[16px] sm:text-[17px] font-extrabold text-white truncate">
                {title}
              </h2>
            </div>
            {subtitle && (
              <p className="m-0 mt-0.5 text-[12px] text-slate-400 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            id="btn-crop-modal-close"
            onClick={onCancel}
            aria-label="Cerrar recortador"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Optional Source Switcher & Direct Photo Replacement */}
        {(allowPhotoReplace || (alternateSources && alternateSources.length > 1)) && (
          <div className="px-4 sm:px-5 py-2.5 bg-slate-950/60 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
            {alternateSources && alternateSources.length > 1 ? (
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Fuente de imagen">
                {alternateSources.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setActiveSourceId(opt.id);
                      setActiveSrc(opt.src);
                      setActiveBox2d(opt.initialBox2d);
                      setZoom(1);
                      setPan({ x: 0, y: 0 });
                    }}
                    className={`min-h-[36px] px-3 rounded-lg text-[12px] font-bold cursor-pointer transition-colors ${
                      activeSourceId === opt.id
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : (
              <span className="text-[11.5px] text-slate-400">
                Arrastra el marco o las esquinas · Pellizca con 2 dedos para zoom
              </span>
            )}

            {allowPhotoReplace && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  id="btn-crop-pick-camera"
                  onClick={() => cameraInputRef.current?.click()}
                  className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  <span>Cámara</span>
                </button>
                <button
                  type="button"
                  id="btn-crop-pick-gallery"
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11.5px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Galería</span>
                </button>
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleLocalFileChosen(f);
                    e.currentTarget.value = '';
                  }}
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleLocalFileChosen(f);
                    e.currentTarget.value = '';
                  }}
                />
              </div>
            )}
          </div>
        )}

        {/* Interactive Crop Stage */}
        <div
          ref={stageRef}
          data-testid="crop-stage"
          className="relative w-full h-[250px] sm:h-[340px] bg-slate-950 overflow-hidden select-none flex items-center justify-center shrink-0"
          style={{ touchAction: 'none' }}
          onWheel={(e) => {
            if (!activeSrc) return;
            e.preventDefault();
            const delta = e.deltaY < 0 ? 0.18 : -0.18;
            setZoom((prev) => {
              const next = clampZoom(prev + delta);
              setPan((p) => clampPan(p, next));
              return next;
            });
          }}
          onPointerDown={(e) => {
            if (!activeSrc || e.button !== 0) return;
            if (zoom > 1.01) {
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              startDrag('pan', e.clientX, e.clientY);
            }
          }}
          onPointerMove={(e) => {
            if (pinchStateRef.current) return;
            if (dragStateRef.current) {
              applyDragMove(e.clientX, e.clientY);
            }
          }}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onTouchStart={(e) => {
            if (e.touches.length === 2) {
              dragStateRef.current = null;
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              pinchStateRef.current = {
                startDistance: Math.hypot(dx, dy),
                startZoom: zoom,
              };
            }
          }}
          onTouchMove={(e) => {
            if (e.touches.length === 2 && pinchStateRef.current) {
              e.preventDefault();
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              const nextZoom = computePinchZoom(
                pinchStateRef.current.startZoom,
                pinchStateRef.current.startDistance,
                Math.hypot(dx, dy)
              );
              setZoom(nextZoom);
              setPan((p) => clampPan(p, nextZoom));
            }
          }}
          onTouchEnd={(e) => {
            if (e.touches.length < 2) {
              pinchStateRef.current = null;
            }
          }}
        >
          {!activeSrc ? (
            <div className="p-6 text-center max-w-[320px]">
              <p className="m-0 text-[13.5px] font-bold text-slate-200">
                Sin imagen cargada todavía
              </p>
              <p className="m-0 mt-1 text-[12px] text-slate-400">
                Usa Cámara o Galería arriba para elegir una foto real del perfil o herraje y recortarla aquí.
              </p>
            </div>
          ) : (
            <div
              className="relative"
              style={{
                width: displayMetrics.displayW,
                height: displayMetrics.displayH,
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0)`,
              }}
            >
              <img
                ref={imgRef}
                src={activeSrc}
                alt="Vista previa para recorte"
                draggable={false}
                referrerPolicy="no-referrer"
                onLoad={(e) => handleImageLoaded(e.currentTarget)}
                onError={() => setLoadError('No se pudo cargar la imagen para recortar.')}
                data-preserve-light="true"
                className="w-full h-full object-contain block pointer-events-none bg-white"
              />

              {/* Dimmed backdrop around crop area + interactive crop box */}
              {naturalSize && (
                <div
                  data-testid="crop-box"
                  role="application"
                  aria-label="Marco de recorte arrastrable"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                    startDrag('move', e.clientX, e.clientY);
                  }}
                  onPointerMove={(e) => {
                    if (pinchStateRef.current) return;
                    if (dragStateRef.current) {
                      e.stopPropagation();
                      applyDragMove(e.clientX, e.clientY);
                    }
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    endDrag();
                  }}
                  onPointerCancel={endDrag}
                  className="absolute border-2 border-sky-400 cursor-move"
                  style={{
                    left: `${cropRect.x * 100}%`,
                    top: `${cropRect.y * 100}%`,
                    width: `${cropRect.width * 100}%`,
                    height: `${cropRect.height * 100}%`,
                    boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.62)',
                  }}
                >
                  {/* Subtle rule-of-thirds grid */}
                  <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                    {Array.from({ length: 9 }).map((_, idx) => (
                      <div key={idx} className="border border-white/25" />
                    ))}
                  </div>

                  {/* 4 Corner Touch Handles (44x44 hitbox) */}
                  {(
                    [
                      { id: 'nw', pos: '-top-5 -left-5 cursor-nwse-resize', dot: 'top-3.5 left-3.5' },
                      { id: 'ne', pos: '-top-5 -right-5 cursor-nesw-resize', dot: 'top-3.5 right-3.5' },
                      { id: 'sw', pos: '-bottom-5 -left-5 cursor-nesw-resize', dot: 'bottom-3.5 left-3.5' },
                      { id: 'se', pos: '-bottom-5 -right-5 cursor-nwse-resize', dot: 'bottom-3.5 right-3.5' },
                    ] as const
                  ).map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      aria-label={`Redimensionar esquina ${h.id}`}
                      data-crop-handle={h.id}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                        startDrag(h.id, e.clientX, e.clientY);
                      }}
                      onPointerMove={(e) => {
                        if (pinchStateRef.current) return;
                        if (dragStateRef.current) {
                          e.stopPropagation();
                          applyDragMove(e.clientX, e.clientY);
                        }
                      }}
                      onPointerUp={(e) => {
                        e.stopPropagation();
                        endDrag();
                      }}
                      onPointerCancel={endDrag}
                      className={`absolute w-11 h-11 bg-transparent border-0 p-0 flex items-center justify-center ${h.pos}`}
                    >
                      <span
                        data-preserve-light="true"
                        className={`absolute w-4 h-4 rounded-full bg-white border-2 border-sky-400 shadow-md ${h.dot}`}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {loadError && (
            <div className="absolute inset-x-4 bottom-3 rounded-xl bg-rose-950/95 border border-rose-500/70 px-3 py-2 text-[12px] font-bold text-rose-100 text-center">
              {loadError}
            </div>
          )}
        </div>

        {/* Controls Footer */}
        <div className="p-4 sm:p-5 bg-slate-900 border-t border-slate-800 flex flex-col gap-3 overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Aspect Ratio Selector */}
            <div className="flex items-center gap-2">
              <span className="text-[11.5px] font-bold text-slate-400">Proporción:</span>
              <div
                className="inline-flex p-1 rounded-xl bg-slate-800 border border-slate-700"
                role="group"
                aria-label="Proporción de recorte"
              >
                <button
                  type="button"
                  id="btn-crop-aspect-1-1"
                  aria-pressed={aspect === '1:1'}
                  onClick={() => handleSwitchAspect('1:1')}
                  className={`min-h-[34px] px-3 rounded-lg text-[12px] font-extrabold cursor-pointer transition-colors ${
                    aspect === '1:1'
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  1:1 Cuadrado
                </button>
                <button
                  type="button"
                  id="btn-crop-aspect-4-3"
                  aria-pressed={aspect === '4:3'}
                  onClick={() => handleSwitchAspect('4:3')}
                  className={`min-h-[34px] px-3 rounded-lg text-[12px] font-extrabold cursor-pointer transition-colors ${
                    aspect === '4:3'
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  4:3 Tarjeta
                </button>
              </div>
            </div>

            {/* Cleanup Mode Selector */}
            <div className="flex items-center gap-1.5" role="group" aria-label="Limpieza de fondo">
              {(
                [
                  { id: 'none', label: 'Color real' },
                  { id: 'clean-white', label: 'Fondo blanco' },
                  { id: 'technical-lines', label: 'Líneas CAD' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  id={`btn-crop-filter-${opt.id}`}
                  type="button"
                  aria-pressed={filterMode === opt.id}
                  onClick={() => setFilterMode(opt.id)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-[11.5px] font-bold border cursor-pointer transition-colors ${
                    filterMode === opt.id
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Zoom Bar + Live Card Preview */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex-1 min-w-[200px] flex items-center gap-2">
              <button
                type="button"
                aria-label="Alejar zoom"
                onClick={() =>
                  setZoom((z) => {
                    const next = clampZoom(z - 0.25);
                    setPan((p) => clampPan(p, next));
                    return next;
                  })
                }
                className="min-w-[38px] min-h-[38px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" aria-hidden="true" />
              </button>
              <input
                id="inp-crop-zoom-slider"
                type="range"
                aria-label="Nivel de zoom"
                min={CROP_MIN_ZOOM}
                max={CROP_MAX_ZOOM}
                step={0.05}
                value={zoom}
                onChange={(e) => {
                  const next = clampZoom(Number(e.target.value));
                  setZoom(next);
                  setPan((p) => clampPan(p, next));
                }}
                className="flex-1 accent-sky-400 cursor-pointer"
              />
              <button
                type="button"
                aria-label="Acercar zoom"
                onClick={() =>
                  setZoom((z) => {
                    const next = clampZoom(z + 0.25);
                    setPan((p) => clampPan(p, next));
                    return next;
                  })
                }
                className="min-w-[38px] min-h-[38px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" aria-hidden="true" />
              </button>
              <span className="mono text-[11.5px] font-bold text-slate-300 w-10 text-right tabular-nums">
                {zoom.toFixed(1)}×
              </span>
              <button
                type="button"
                onClick={handleResetCrop}
                aria-label="Restablecer encuadre"
                title="Restablecer encuadre"
                className="min-w-[38px] min-h-[38px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {previewUrl && (
              <div className="flex items-center gap-2.5 pl-2 border-l border-slate-800">
                <div
                  data-preserve-light="true"
                  className="bg-white rounded-lg border border-slate-600 p-0.5 flex items-center justify-center overflow-hidden shrink-0"
                  style={{
                    width: aspect === '4:3' ? 56 : 46,
                    height: aspect === '4:3' ? 42 : 46,
                  }}
                >
                  <img
                    src={previewUrl}
                    alt="Vista previa de salida"
                    className="w-full h-full object-contain block"
                  />
                </div>
                <div className="text-[11px] text-slate-400 leading-tight mono tabular-nums">
                  <div className="font-bold text-slate-200">
                    {outputDims.width}×{outputDims.height} px
                  </div>
                  <div>WebP/JPG · {aspect}</div>
                </div>
              </div>
            )}
          </div>

          {/* Primary Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              id="btn-crop-modal-cancel"
              onClick={onCancel}
              className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[13px] font-bold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              id="btn-crop-modal-confirm"
              disabled={!activeSrc || !naturalSize || isExporting}
              onClick={handleConfirm}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-[13.5px] font-extrabold inline-flex items-center gap-2 cursor-pointer shadow-lg"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>{isExporting ? 'Aplicando...' : 'Aplicar recorte'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
