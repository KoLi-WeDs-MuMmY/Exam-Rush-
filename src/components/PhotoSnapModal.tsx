import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ImagePlus,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  CompressedPhoto,
  compressImageFile,
  compressVideoFrame,
} from '../utils/imageCompress';
import { soundEngine } from '../utils/soundEngine';

interface PhotoSnapModalProps {
  isOpen: boolean;
  title?: string;
  maxPages?: number;
  initialPhotos?: CompressedPhoto[];
  onClose: () => void;
  onConfirm?: (photo: CompressedPhoto) => void;
  onConfirmMultiple?: (photos: CompressedPhoto[]) => void;
}

export const PhotoSnapModal: React.FC<PhotoSnapModalProps> = ({
  isOpen,
  title = 'Snap Handwritten Answer',
  maxPages = 1,
  initialPhotos = [],
  onClose,
  onConfirm,
  onConfirmMultiple,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [captured, setCaptured] = useState<CompressedPhoto | null>(null);
  const [pages, setPages] = useState<CompressedPhoto[]>(initialPhotos);
  const [processing, setProcessing] = useState(false);

  const isMulti = maxPages > 1 || Boolean(onConfirmMultiple);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Live camera unavailable in this browser. Upload a photo from your gallery below.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
    } catch {
      setCameraError(
        'Camera access blocked or unavailable. Choose an image from gallery instead.'
      );
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setCaptured(null);
      setCameraError(null);
      return;
    }
    setPages(initialPhotos.slice(0, maxPages));
    setCaptured(null);
    void startCamera();
    return () => {
      stopCamera();
    };
  }, [isOpen, maxPages]);

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current && !captured) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => undefined);
    }
  }, [cameraActive, captured]);

  if (!isOpen) return null;

  const handleCaptureFrame = () => {
    if (!videoRef.current) return;
    soundEngine.play('tap');
    try {
      const photo = compressVideoFrame(videoRef.current);
      setCaptured(photo);
      stopCamera();
    } catch (err) {
      soundEngine.play('error');
      setCameraError(
        err instanceof Error ? err.message : 'Unable to capture photo.'
      );
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    soundEngine.play('tap');
    setProcessing(true);
    setCameraError(null);
    try {
      if (isMulti && files.length > 1) {
        const remainingSlots = Math.max(0, maxPages - pages.length);
        const toProcess = files.slice(0, remainingSlots);
        const compressed: CompressedPhoto[] = [];
        for (const f of toProcess) {
          compressed.push(await compressImageFile(f));
        }
        setPages((prev) => [...prev, ...compressed].slice(0, maxPages));
      } else {
        const photo = await compressImageFile(files[0]);
        stopCamera();
        setCaptured(photo);
      }
    } catch (err) {
      soundEngine.play('error');
      setCameraError(
        err instanceof Error ? err.message : 'Could not load image.'
      );
    } finally {
      setProcessing(false);
      e.target.value = '';
    }
  };

  const handleRetake = () => {
    soundEngine.play('tap');
    setCaptured(null);
    void startCamera();
  };

  const handleAddCapturedPage = () => {
    if (!captured) return;
    soundEngine.play('progress');
    const updated = [...pages, captured].slice(0, maxPages);
    setPages(updated);
    setCaptured(null);
    if (updated.length < maxPages) {
      void startCamera();
    }
  };

  const handleConfirmAll = () => {
    soundEngine.play('progress');
    if (isMulti && onConfirmMultiple) {
      const finalPages = captured
        ? [...pages, captured].slice(0, maxPages)
        : pages;
      if (finalPages.length > 0) {
        onConfirmMultiple(finalPages);
      }
      return;
    }
    if (captured && onConfirm) {
      onConfirm(captured);
    }
  };

  const canAttachMore = pages.length < maxPages;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-snap-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div className="glass-surface w-full max-w-lg rounded-b-none p-4 sm:rounded-2xl sm:p-5 space-y-3.5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 border-b border-[#1E1C19]/10 pb-3 dark:border-[#DCD3C4]/12">
          <div>
            <h2
              id="photo-snap-title"
              className="font-display text-base font-bold text-[#181715] dark:text-[#F5F1EA]"
            >
              {title}
            </h2>
            <p className="text-[11px] text-[#6B6254] dark:text-[#9D9384]">
              {isMulti
                ? `Attach up to ${maxPages} handwritten pages · Auto-compressed (${pages.length}/${maxPages})`
                : 'Keep handwriting bright & steady · Auto-compressed for fast grading'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.play('tap');
              onClose();
            }}
            aria-label="Close photo capture"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#6B6254] hover:text-[#181715] dark:text-[#BFB4A0] dark:hover:text-[#F5F1EA] cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Multi-page Thumbnail Strip */}
        {isMulti && pages.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-[#6B6254] dark:text-[#9D9384]">
              <span>Attached Pages</span>
              <span className="font-mono tabular-nums">
                {pages.length}/{maxPages}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {pages.map((p, idx) => (
                <div
                  key={idx}
                  className="relative overflow-hidden rounded-xl border border-[#1E1C19]/15 bg-[#0A0A0B] aspect-[3/4] dark:border-[#DCD3C4]/18"
                >
                  <img
                    src={p.thumbUrl}
                    alt={`Page ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute left-1 top-1 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#F5F1EA]">
                    P{idx + 1}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove page ${idx + 1}`}
                    onClick={() => {
                      soundEngine.play('tap');
                      setPages((prev) => prev.filter((_, i) => i !== idx));
                    }}
                    className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-md bg-black/75 text-[#F5F1EA] hover:bg-black cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Camera Viewfinder OR Captured Preview */}
        {(captured || canAttachMore) && (
          <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl border border-[#1E1C19]/15 bg-[#0A0A0B]">
            {captured ? (
              <img
                src={captured.previewUrl}
                alt="Captured handwritten answer preview"
                className="h-full w-full object-contain"
              />
            ) : cameraActive && !cameraError ? (
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center gap-2 px-6 text-center">
                <Camera className="h-8 w-8 text-[#9D9384]" aria-hidden="true" />
                <p className="text-xs text-[#CEC5B6]">
                  {cameraError || 'Starting camera...'}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Hidden Gallery File Input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple={isMulti}
          onChange={(e) => void handleFileChange(e)}
          className="hidden"
        />

        {/* Controls */}
        {captured ? (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleRetake}
                className="stone-btn-ghost min-h-[44px] text-xs cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Retake</span>
              </button>

              {isMulti && pages.length + 1 < maxPages ? (
                <button
                  type="button"
                  onClick={handleAddCapturedPage}
                  className="stone-btn-ghost min-h-[44px] text-xs cursor-pointer"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add Page ({pages.length + 1}/{maxPages})</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleConfirmAll}
                  className="stone-btn-primary min-h-[44px] text-xs cursor-pointer"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {isMulti
                      ? `Attach ${pages.length + 1} Page(s)`
                      : 'Use Photo'}
                  </span>
                </button>
              )}
            </div>

            {isMulti && pages.length + 1 < maxPages && (
              <button
                type="button"
                onClick={handleConfirmAll}
                className="stone-btn-primary min-h-[44px] w-full text-xs cursor-pointer"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>Done · Attach {pages.length + 1} Page(s)</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {canAttachMore && (
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => fileInputRef.current?.click()}
                  className="stone-btn-ghost min-h-[44px] text-xs cursor-pointer"
                >
                  <ImagePlus className="h-4 w-4" aria-hidden="true" />
                  <span>{processing ? 'Loading...' : 'From Gallery'}</span>
                </button>
                <button
                  type="button"
                  disabled={!cameraActive || Boolean(cameraError)}
                  onClick={handleCaptureFrame}
                  className="stone-btn-primary min-h-[44px] text-xs disabled:opacity-45 cursor-pointer"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>Snap Page</span>
                </button>
              </div>
            )}

            {isMulti && pages.length > 0 && (
              <button
                type="button"
                onClick={handleConfirmAll}
                className="stone-btn-primary min-h-[44px] w-full text-xs cursor-pointer"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>Done · Use {pages.length} Page(s)</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
