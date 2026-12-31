import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { MediaImg } from './MediaImg';

interface ImageZoomLightboxProps {
  images: string[];
  initialIndex?: number;
  alt: string;
  onClose: () => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const ZOOM_STEP = 0.5;

function clamp(val: number, min: number, max: number) {
  return Math.min(max, Math.max(min, val));
}

function getTouchDistance(t1: React.Touch, t2: React.Touch) {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
}

export const ImageZoomLightbox: React.FC<ImageZoomLightboxProps> = ({
  images,
  initialIndex = 0,
  alt,
  onClose,
}) => {
  const [index, setIndex] = useState(() =>
    clamp(initialIndex, 0, Math.max(0, images.length - 1))
  );
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const pinchRef = useRef<{
    initialDistance: number;
    initialScale: number;
  } | null>(null);
  const lastTapRef = useRef<number>(0);

  const safeIndex = clamp(index, 0, Math.max(0, images.length - 1));
  const currentSrc = images[safeIndex] || '';
  const hasMultiple = images.length > 1;

  const clampOffset = (x: number, y: number, targetScale: number) => {
    if (targetScale <= 1) return { x: 0, y: 0 };
    const stage = stageRef.current;
    const rect = stage?.getBoundingClientRect();
    const maxX = rect ? (rect.width * (targetScale - 1)) / 2 : 300;
    const maxY = rect ? (rect.height * (targetScale - 1)) / 2 : 300;
    return {
      x: clamp(x, -maxX, maxX),
      y: clamp(y, -maxY, maxY),
    };
  };

  const resetZoom = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  const applyScale = (nextRaw: number) => {
    const next = clamp(Number(nextRaw.toFixed(2)), MIN_SCALE, MAX_SCALE);
    setScale(next);
    setOffset((prev) => clampOffset(prev.x, prev.y, next));
  };

  const goPrev = () => {
    if (!hasMultiple) return;
    resetZoom();
    setIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const goNext = () => {
    if (!hasMultiple) return;
    resetZoom();
    setIndex((prev) => (prev + 1) % images.length);
  };

  useEffect(() => {
    setIndex(clamp(initialIndex, 0, Math.max(0, images.length - 1)));
    resetZoom();
  }, [initialIndex, images.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' && hasMultiple) goPrev();
      else if (e.key === 'ArrowRight' && hasMultiple) goNext();
      else if (e.key === '+' || e.key === '=') applyScale(scale + ZOOM_STEP);
      else if (e.key === '-') applyScale(scale - ZOOM_STEP);
      else if (e.key === '0') resetZoom();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (typeof document === 'undefined' || !currentSrc) return null;

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const delta = e.deltaY < 0 ? 0.35 : -0.35;
    applyScale(scale + delta);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (scale > 1.05) {
      resetZoom();
      return;
    }
    const targetScale = 2.25;
    const rect = stageRef.current?.getBoundingClientRect();
    if (rect) {
      const relX = e.clientX - (rect.left + rect.width / 2);
      const relY = e.clientY - (rect.top + rect.height / 2);
      setScale(targetScale);
      setOffset(clampOffset(-relX * 0.9, -relY * 0.9, targetScale));
    } else {
      applyScale(targetScale);
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (scale <= 1 || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: offset.x,
      originY: offset.y,
      moved: false,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
    setOffset(clampOffset(drag.originX + dx, drag.originY + dy, scale));
  };

  const handleMouseUp = () => {
    setIsDragging(false);
    dragRef.current = null;
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.touches.length === 2) {
      dragRef.current = null;
      setIsDragging(false);
      pinchRef.current = {
        initialDistance: getTouchDistance(e.touches[0], e.touches[1]),
        initialScale: scale,
      };
      return;
    }

    if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        lastTapRef.current = 0;
        if (scale > 1.05) {
          resetZoom();
        } else {
          const targetScale = 2.25;
          const rect = stageRef.current?.getBoundingClientRect();
          if (rect) {
            const relX = e.touches[0].clientX - (rect.left + rect.width / 2);
            const relY = e.touches[0].clientY - (rect.top + rect.height / 2);
            setScale(targetScale);
            setOffset(clampOffset(-relX * 0.85, -relY * 0.85, targetScale));
          } else {
            applyScale(targetScale);
          }
        }
        return;
      }
      lastTapRef.current = now;

      if (scale > 1) {
        setIsDragging(true);
        dragRef.current = {
          startX: e.touches[0].clientX,
          startY: e.touches[0].clientY,
          originX: offset.x,
          originY: offset.y,
          moved: false,
        };
      } else {
        dragRef.current = {
          startX: e.touches[0].clientX,
          startY: e.touches[0].clientY,
          originX: 0,
          originY: 0,
          moved: false,
        };
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.touches.length === 2 && pinchRef.current) {
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      if (pinchRef.current.initialDistance > 0) {
        const ratio = dist / pinchRef.current.initialDistance;
        applyScale(pinchRef.current.initialScale * ratio);
      }
      return;
    }

    const drag = dragRef.current;
    if (e.touches.length === 1 && drag && scale > 1) {
      const dx = e.touches[0].clientX - drag.startX;
      const dy = e.touches[0].clientY - drag.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
      setOffset(clampOffset(drag.originX + dx, drag.originY + dy, scale));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (pinchRef.current && e.touches.length < 2) {
      pinchRef.current = null;
    }
    const drag = dragRef.current;
    if (drag && scale <= 1 && hasMultiple && e.changedTouches.length === 1) {
      const dx = e.changedTouches[0].clientX - drag.startX;
      const dy = e.changedTouches[0].clientY - drag.startY;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) goNext();
        else goPrev();
      }
    }
    setIsDragging(false);
    dragRef.current = null;
  };

  return createPortal(
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16 }}
        onClick={onClose}
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        data-zoom-lightbox="true"
        role="dialog"
        aria-modal="true"
        aria-label={alt}
        className="fixed inset-0 z-[80] bg-slate-950/95 backdrop-blur-xs flex flex-col select-none touch-none"
      >
        {/* Top Controls Bar */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 py-3 z-20"
        >
          <div className="flex items-center gap-2 min-w-0">
            {hasMultiple && (
              <span className="px-2.5 py-1 rounded-full bg-white/15 text-white text-xs font-bold tabular-nums">
                {safeIndex + 1} / {images.length}
              </span>
            )}
            <span className="hidden sm:inline text-xs text-white/75 truncate max-w-[240px]">
              {alt}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="inline-flex items-center gap-0.5 rounded-full bg-white/12 border border-white/15 p-1">
              <button
                type="button"
                onClick={() => applyScale(scale - ZOOM_STEP)}
                disabled={scale <= MIN_SCALE}
                aria-label="Zoom out"
                className="w-8 h-8 rounded-full text-white hover:bg-white/20 disabled:opacity-35 flex items-center justify-center transition"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => (scale > 1.05 ? resetZoom() : applyScale(2))}
                aria-label="Toggle zoom level"
                className="min-w-[46px] h-8 px-2 rounded-full text-white text-[11px] font-bold tabular-nums hover:bg-white/20 transition"
              >
                {Math.round(scale * 100)}%
              </button>
              <button
                type="button"
                onClick={() => applyScale(scale + ZOOM_STEP)}
                disabled={scale >= MAX_SCALE}
                aria-label="Zoom in"
                className="w-8 h-8 rounded-full text-white hover:bg-white/20 disabled:opacity-35 flex items-center justify-center transition"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              {scale > 1.05 && (
                <button
                  type="button"
                  onClick={resetZoom}
                  aria-label="Reset zoom"
                  title="Reset zoom"
                  className="w-8 h-8 rounded-full text-white hover:bg-white/20 flex items-center justify-center transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close zoom preview"
              className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Zoomable Image Stage */}
        <div
          ref={stageRef}
          onWheel={handleWheel}
          onDoubleClick={handleDoubleClick}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onClick={(e) => e.stopPropagation()}
          className={`flex-1 min-h-0 relative flex items-center justify-center overflow-hidden px-3 sm:px-14 ${
            scale > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
          }`}
        >
          {hasMultiple && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goPrev();
              }}
              aria-label="Previous image"
              className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center transition"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}

          <div
            style={{
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`,
              transition: isDragging ? 'none' : 'transform 160ms ease-out',
            }}
            className="max-w-full max-h-full flex items-center justify-center will-change-transform"
          >
            <MediaImg
              src={currentSrc}
              alt={alt}
              draggable={false}
              referrerPolicy="no-referrer"
              className="max-w-[92vw] max-h-[72vh] sm:max-h-[78vh] rounded-2xl object-contain bg-white shadow-2xl pointer-events-none"
            />
          </div>

          {hasMultiple && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goNext();
              }}
              aria-label="Next image"
              className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center transition"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Bottom Hint & Thumbnails */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="shrink-0 flex flex-col items-center gap-2 px-3 pb-4 pt-2 z-20"
        >
          {hasMultiple && (
            <div className="flex items-center gap-2 overflow-x-auto max-w-full pb-0.5">
              {images.map((imgUrl, idx) => (
                <button
                  key={`${imgUrl}_${idx}`}
                  type="button"
                  onClick={() => {
                    resetZoom();
                    setIndex(idx);
                  }}
                  aria-label={`View image ${idx + 1}`}
                  className={`w-11 h-11 rounded-xl overflow-hidden border-2 shrink-0 bg-white transition ${
                    idx === safeIndex
                      ? 'border-white ring-2 ring-indigo-400 scale-105'
                      : 'border-white/25 opacity-60 hover:opacity-100'
                  }`}
                >
                  <MediaImg
                    src={imgUrl}
                    alt={`${alt} thumbnail ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
          <p className="text-[11px] text-white/60 text-center">
            <span className="sm:hidden">Pinch or double-tap to zoom · Drag to move</span>
            <span className="hidden sm:inline">
              Scroll or double-click to zoom · Drag to pan when zoomed
            </span>
          </p>
        </div>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
};
