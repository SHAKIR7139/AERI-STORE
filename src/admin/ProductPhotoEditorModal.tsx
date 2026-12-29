import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Check,
  Sparkles,
  RotateCcw,
  RotateCw,
  FlipHorizontal,
  Sliders,
  Crop,
  Eraser,
  Eye,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import type { DraftImageItem } from '../types';

type EditorTab = 'auto' | 'bg' | 'adjust' | 'frame';
type BgPreset = 'original' | 'white' | 'studio' | 'cream' | 'dark';
type FitMode = 'pad' | 'fill' | 'original';
type BadgeMode = 'none' | 'aeri' | 'warranty' | 'original';

interface EditorSettings {
  brightness: number; // 60..150
  contrast: number; // 60..160
  saturation: number; // 0..180
  sharpness: number; // 0..100
  warmth: number; // -40..40
  rotation: number; // 0 | 90 | 180 | 270
  flipH: boolean;
  fitMode: FitMode;
  padding: number; // 0..22 (%)
  zoom: number; // 80..150 (%)
  panX: number; // -35..35 (%)
  panY: number; // -35..35 (%)
  removeBg: boolean;
  bgTolerance: number; // 8..75
  bgPreset: BgPreset;
  dropShadow: boolean;
  autoCrop: boolean;
  badgeMode: BadgeMode;
}

const DEFAULT_SETTINGS: EditorSettings = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  sharpness: 0,
  warmth: 0,
  rotation: 0,
  flipH: false,
  fitMode: 'pad',
  padding: 6,
  zoom: 100,
  panX: 0,
  panY: 0,
  removeBg: false,
  bgTolerance: 28,
  bgPreset: 'white',
  dropShadow: false,
  autoCrop: false,
  badgeMode: 'none',
};

const BG_PRESETS: Array<{ id: BgPreset; label: string; color: string }> = [
  { id: 'white', label: 'Pure White', color: '#FFFFFF' },
  { id: 'studio', label: 'Soft Gray', color: '#F1F5F9' },
  { id: 'cream', label: 'Warm Cream', color: '#FAF7F2' },
  { id: 'dark', label: 'Dark Studio', color: '#0F172A' },
  { id: 'original', label: 'Original', color: 'transparent' },
];

interface ProductPhotoEditorModalProps {
  imageItem: DraftImageItem;
  imageIndex: number;
  onSave: (updated: {
    blob: Blob;
    thumbnailDataUrl: string;
    sizeBytes: number;
    width: number;
    height: number;
  }) => void;
  onClose: () => void;
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

/**
 * Computes fast luminance histogram stats to suggest balanced auto-enhancement settings.
 */
function analyzeAutoEnhance(img: HTMLImageElement): Pick<
  EditorSettings,
  'brightness' | 'contrast' | 'saturation' | 'sharpness'
> {
  const sampleCanvas = document.createElement('canvas');
  const size = 96;
  sampleCanvas.width = size;
  sampleCanvas.height = size;
  const sctx = sampleCanvas.getContext('2d');
  if (!sctx) {
    return { brightness: 108, contrast: 112, saturation: 112, sharpness: 25 };
  }
  sctx.drawImage(img, 0, 0, size, size);
  let data: Uint8ClampedArray;
  try {
    data = sctx.getImageData(0, 0, size, size).data;
  } catch {
    return { brightness: 108, contrast: 112, saturation: 112, sharpness: 25 };
  }

  let lumSum = 0;
  const total = size * size;
  const hist = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) {
    const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    lumSum += lum;
    hist[lum] += 1;
  }
  const avgLum = lumSum / total;

  // Find 2nd and 98th percentile luminance for contrast stretch estimate
  let acc = 0;
  let p2 = 0;
  let p98 = 255;
  for (let b = 0; b < 256; b += 1) {
    acc += hist[b];
    if (acc >= total * 0.02) {
      p2 = b;
      break;
    }
  }
  acc = 0;
  for (let b = 255; b >= 0; b -= 1) {
    acc += hist[b];
    if (acc >= total * 0.02) {
      p98 = b;
      break;
    }
  }

  const range = Math.max(80, p98 - p2);
  const brightness = Math.min(126, Math.max(96, Math.round(100 + (142 - avgLum) * 0.28)));
  const contrast = Math.min(126, Math.max(106, Math.round(100 + (225 - range) * 0.22)));

  return {
    brightness,
    contrast,
    saturation: 112,
    sharpness: 30,
  };
}

/**
 * Edge-connected flood-fill background cleaner (starts from image borders/corners)
 * so white/gray walls or tabletops are removed cleanly without eating bright spots inside the product.
 */
function cleanEdgeBackground(
  canvas: HTMLCanvasElement,
  tolerance: number
): HTMLCanvasElement {
  const w = canvas.width;
  const h = canvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return canvas;

  ctx.drawImage(canvas, 0, 0);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  // Sample border reference colors from corners and edge midpoints
  const sampleCoords = [
    [1, 1],
    [w - 2, 1],
    [1, h - 2],
    [w - 2, h - 2],
    [Math.floor(w / 2), 1],
    [Math.floor(w / 2), h - 2],
    [1, Math.floor(h / 2)],
    [w - 2, Math.floor(h / 2)],
  ];
  const refs: Array<[number, number, number]> = [];
  for (const [sx, sy] of sampleCoords) {
    const idx = (Math.max(0, Math.min(h - 1, sy)) * w + Math.max(0, Math.min(w - 1, sx))) * 4;
    if (d[idx + 3] > 20) {
      refs.push([d[idx], d[idx + 1], d[idx + 2]]);
    }
  }
  if (refs.length === 0) return canvas;

  const tolSq = (tolerance * 2.55) ** 2;
  const softTolSq = ((tolerance + 12) * 2.55) ** 2;

  const colorDistSq = (r: number, g: number, b: number): number => {
    let best = Infinity;
    for (let i = 0; i < refs.length; i += 1) {
      const dr = r - refs[i][0];
      const dg = g - refs[i][1];
      const db = b - refs[i][2];
      const dist = dr * dr + dg * dg + db * db;
      if (dist < best) best = dist;
    }
    return best;
  };

  const total = w * h;
  const visited = new Uint8Array(total);
  const mask = new Uint8Array(total); // 1 = removed, 2 = soft feather
  const stack: number[] = [];

  const pushSeed = (x: number, y: number) => {
    const pos = y * w + x;
    if (visited[pos]) return;
    visited[pos] = 1;
    const idx = pos * 4;
    const dist = colorDistSq(d[idx], d[idx + 1], d[idx + 2]);
    if (dist <= tolSq) {
      mask[pos] = 1;
      stack.push(pos);
    } else if (dist <= softTolSq) {
      mask[pos] = 2;
    }
  };

  for (let x = 0; x < w; x += 1) {
    pushSeed(x, 0);
    pushSeed(x, h - 1);
  }
  for (let y = 0; y < h; y += 1) {
    pushSeed(0, y);
    pushSeed(w - 1, y);
  }

  let head = 0;
  const queue = new Int32Array(total);
  for (let i = 0; i < stack.length; i += 1) {
    queue[i] = stack[i];
  }
  let tail = stack.length;

  while (head < tail) {
    const pos = queue[head++];
    const x = pos % w;
    const y = (pos - x) / w;

    const neighbors = [
      x > 0 ? pos - 1 : -1,
      x < w - 1 ? pos + 1 : -1,
      y > 0 ? pos - w : -1,
      y < h - 1 ? pos + w : -1,
    ];
    for (let k = 0; k < 4; k += 1) {
      const npos = neighbors[k];
      if (npos === -1 || visited[npos]) continue;
      visited[npos] = 1;
      const idx = npos * 4;
      const dist = colorDistSq(d[idx], d[idx + 1], d[idx + 2]);
      if (dist <= tolSq) {
        mask[npos] = 1;
        queue[tail++] = npos;
      } else if (dist <= softTolSq) {
        mask[npos] = 2;
      }
    }
  }

  for (let i = 0; i < total; i += 1) {
    if (mask[i] === 1) {
      d[i * 4 + 3] = 0;
    } else if (mask[i] === 2) {
      d[i * 4 + 3] = Math.round(d[i * 4 + 3] * 0.45);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return out;
}

/**
 * Lightweight 3x3 unsharp convolution filter for crisp product edges & logos.
 */
function applySharpness(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number) {
  const strength = (amount / 100) * 0.85;
  if (strength <= 0.02) return;
  const srcData = ctx.getImageData(0, 0, w, h);
  const src = srcData.data;
  const out = ctx.createImageData(w, h);
  const dst = out.data;
  dst.set(src);

  const centerW = 1 + 4 * strength;
  const sideW = -strength;

  for (let y = 1; y < h - 1; y += 1) {
    const rowOffset = y * w;
    for (let x = 1; x < w - 1; x += 1) {
      const i = (rowOffset + x) * 4;
      const up = ((y - 1) * w + x) * 4;
      const dn = ((y + 1) * w + x) * 4;
      const lt = (rowOffset + x - 1) * 4;
      const rt = (rowOffset + x + 1) * 4;
      for (let c = 0; c < 3; c += 1) {
        dst[i + c] = clampByte(
          src[i + c] * centerW +
            (src[up + c] + src[dn + c] + src[lt + c] + src[rt + c]) * sideW
        );
      }
      dst[i + 3] = src[i + 3];
    }
  }
  ctx.putImageData(out, 0, 0);
}

/**
 * Warmth tint adjustment applied in-place to RGB channels.
 */
function applyWarmth(ctx: CanvasRenderingContext2D, w: number, h: number, warmth: number) {
  if (Math.abs(warmth) < 1) return;
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const shift = warmth * 0.7;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    d[i] = clampByte(d[i] + shift);
    d[i + 2] = clampByte(d[i + 2] - shift);
  }
  ctx.putImageData(imgData, 0, 0);
}

/**
 * Computes tight bounding box of the product subject using alpha (after BG removal)
 * or border color contrast so photos can be auto-cropped and centered neatly.
 */
function findSubjectBounds(
  canvas: HTMLCanvasElement,
  useAlpha: boolean
): { sx: number; sy: number; sw: number; sh: number } | null {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx || w < 8 || h < 8) return null;

  const data = ctx.getImageData(0, 0, w, h).data;
  let refR = 255;
  let refG = 255;
  let refB = 255;
  if (!useAlpha) {
    const corners = [
      (1 * w + 1) * 4,
      (1 * w + (w - 2)) * 4,
      ((h - 2) * w + 1) * 4,
      ((h - 2) * w + (w - 2)) * 4,
    ];
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (const c of corners) {
      sr += data[c];
      sg += data[c + 1];
      sb += data[c + 2];
    }
    refR = sr / 4;
    refG = sg / 4;
    refB = sb / 4;
  }

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      const idx = (row + x) * 4;
      let isSubject = false;
      if (useAlpha) {
        isSubject = data[idx + 3] > 24;
      } else {
        const dr = Math.abs(data[idx] - refR);
        const dg = Math.abs(data[idx + 1] - refG);
        const db = Math.abs(data[idx + 2] - refB);
        isSubject = dr + dg + db > 52;
      }
      if (isSubject) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) return null;
  const rawW = maxX - minX + 1;
  const rawH = maxY - minY + 1;
  // Ignore degenerate tiny noise boxes
  if (rawW < w * 0.12 || rawH < h * 0.12) return null;

  const pad = Math.round(Math.max(rawW, rawH) * 0.02);
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const ex = Math.min(w, maxX + 1 + pad);
  const ey = Math.min(h, maxY + 1 + pad);
  return { sx, sy, sw: Math.max(1, ex - sx), sh: Math.max(1, ey - sy) };
}

/**
 * Draws a soft elliptical studio ground shadow beneath the product subject.
 */
function drawStudioDropShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  isDarkBg: boolean
) {
  const cx = x + w / 2;
  const cy = y + h * 0.96;
  const rx = Math.max(20, w * 0.38);
  const ry = Math.max(8, Math.min(28, h * 0.055));

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const grad = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
  if (isDarkBg) {
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
    grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.22)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  } else {
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.24)');
    grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.09)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Draws an optional subtle Aeri Store watermark or warranty corner badge.
 */
function drawCornerBadge(
  ctx: CanvasRenderingContext2D,
  outW: number,
  outH: number,
  badgeMode: BadgeMode
) {
  if (badgeMode === 'none') return;
  const label =
    badgeMode === 'aeri'
      ? 'AERI STORE'
      : badgeMode === 'warranty'
      ? '7-Day Warranty'
      : '100% Original';
  const fontSize = Math.max(12, Math.round(outW * 0.028));
  ctx.save();
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const textW = ctx.measureText(label).width;
  const padX = Math.round(fontSize * 0.85);
  const padY = Math.round(fontSize * 0.45);
  const boxW = textW + padX * 2;
  const boxH = fontSize + padY * 2;
  const margin = Math.round(outW * 0.032);
  const x = margin;
  const y = outH - margin - boxH;
  const radius = Math.round(boxH * 0.35);

  // Draw rounded badge pill
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + boxW - radius, y);
  ctx.quadraticCurveTo(x + boxW, y, x + boxW, y + radius);
  ctx.lineTo(x + boxW, y + boxH - radius);
  ctx.quadraticCurveTo(x + boxW, y + boxH, x + boxW - radius, y + boxH);
  ctx.lineTo(x + radius, y + boxH);
  ctx.quadraticCurveTo(x, y + boxH, x, y + boxH - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();

  if (badgeMode === 'aeri') {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  } else if (badgeMode === 'warranty') {
    ctx.fillStyle = 'rgba(67, 56, 202, 0.88)';
  } else {
    ctx.fillStyle = 'rgba(5, 150, 105, 0.88)';
  }
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + boxW / 2, y + boxH / 2 + 0.5);
  ctx.restore();
}

export const ProductPhotoEditorModal: React.FC<ProductPhotoEditorModalProps> = ({
  imageItem,
  imageIndex,
  onSave,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<EditorTab>('auto');
  const [settings, setSettings] = useState<EditorSettings>({ ...DEFAULT_SETTINGS });
  const [showOriginal, setShowOriginal] = useState(false);
  const [loadingImg, setLoadingImg] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [autoAppliedLabel, setAutoAppliedLabel] = useState('');

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceImgRef = useRef<HTMLImageElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  // Load source image safely (blob first, then data URL / remote URL with CORS check)
  useEffect(() => {
    let cancelled = false;
    setLoadingImg(true);
    setErrorMsg('');

    const load = (src: string, crossOrigin?: string) => {
      const img = new Image();
      if (crossOrigin) {
        img.crossOrigin = crossOrigin;
      }
      img.onload = () => {
        if (cancelled) return;
        sourceImgRef.current = img;
        setLoadingImg(false);
      };
      img.onerror = () => {
        if (cancelled) return;
        setErrorMsg(
          'Is photo ko browser mein edit nahi kiya ja sakta (external site restriction). Photo ko pehle phone se download karke dubara upload karein.'
        );
        setLoadingImg(false);
      };
      img.src = src;
    };

    if (imageItem.blob && imageItem.blob.size > 0) {
      const blobUrl = URL.createObjectURL(imageItem.blob);
      objectUrlRef.current = blobUrl;
      load(blobUrl);
    } else if (imageItem.thumbnailDataUrl?.startsWith('data:image/')) {
      load(imageItem.thumbnailDataUrl);
    } else if (imageItem.remoteUrl) {
      const isSameOriginOrRelative =
        imageItem.remoteUrl.startsWith('/') ||
        (typeof window !== 'undefined' &&
          imageItem.remoteUrl.startsWith(window.location.origin));
      load(imageItem.remoteUrl, isSameOriginOrRelative ? undefined : 'anonymous');
    } else {
      setErrorMsg('Photo load nahi ho saki.');
      setLoadingImg(false);
    }

    return () => {
      cancelled = true;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [imageItem]);

  const renderToCanvas = useCallback(
    (targetCanvas: HTMLCanvasElement, maxDim: number, forceOriginal = false) => {
      const img = sourceImgRef.current;
      if (!img) return false;

      const s = forceOriginal ? DEFAULT_SETTINGS : settings;
      const rot = ((s.rotation % 360) + 360) % 360;
      const swapDims = rot === 90 || rot === 270;
      const srcW = swapDims ? img.naturalHeight : img.naturalWidth;
      const srcH = swapDims ? img.naturalWidth : img.naturalHeight;

      if (!srcW || !srcH) return false;

      // Determine output canvas dimensions
      let outW: number;
      let outH: number;
      if (forceOriginal || s.fitMode === 'original') {
        const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
        outW = Math.max(1, Math.round(srcW * scale));
        outH = Math.max(1, Math.round(srcH * scale));
      } else {
        outW = maxDim;
        outH = maxDim;
      }

      targetCanvas.width = outW;
      targetCanvas.height = outH;
      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return false;

      // Step 1: Draw rotated/flipped & color-filtered source onto working canvas
      const workMax = maxDim;
      const workScale = Math.min(1, workMax / Math.max(srcW, srcH));
      const workW = Math.max(1, Math.round(srcW * workScale));
      const workH = Math.max(1, Math.round(srcH * workScale));

      const workCanvas = document.createElement('canvas');
      workCanvas.width = workW;
      workCanvas.height = workH;
      const wctx = workCanvas.getContext('2d');
      if (!wctx) return false;

      wctx.save();
      wctx.translate(workW / 2, workH / 2);
      wctx.rotate((rot * Math.PI) / 180);
      wctx.scale(s.flipH ? -1 : 1, 1);
      if (!forceOriginal) {
        wctx.filter = `brightness(${s.brightness}%) contrast(${s.contrast}%) saturate(${s.saturation}%)`;
      }
      const drawW = swapDims ? workH : workW;
      const drawH = swapDims ? workW : workH;
      wctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      wctx.restore();

      // Step 2: Optional warmth & sharpness adjustments
      if (!forceOriginal) {
        try {
          if (Math.abs(s.warmth) >= 1) {
            applyWarmth(wctx, workW, workH, s.warmth);
          }
          if (s.sharpness > 0) {
            applySharpness(wctx, workW, workH, s.sharpness);
          }
        } catch {
          setErrorMsg(
            'External photo par browser filter restriction hai. Photo ko download karke upload karein.'
          );
          return false;
        }
      }

      // Step 3: Optional smart edge background cleaner
      let subjectCanvas = workCanvas;
      if (!forceOriginal && s.removeBg) {
        try {
          subjectCanvas = cleanEdgeBackground(workCanvas, s.bgTolerance);
        } catch {
          setErrorMsg(
            'Background clean is photo par run nahi ho saka. Photo ko gallery se re-upload karein.'
          );
          return false;
        }
      }

      // Step 3b: Optional auto-crop & tightly center product subject
      let subjW = subjectCanvas.width;
      let subjH = subjectCanvas.height;
      if (!forceOriginal && s.autoCrop) {
        try {
          const bounds = findSubjectBounds(subjectCanvas, s.removeBg);
          if (bounds) {
            const cropCanvas = document.createElement('canvas');
            cropCanvas.width = bounds.sw;
            cropCanvas.height = bounds.sh;
            const cctx = cropCanvas.getContext('2d');
            if (cctx) {
              cctx.drawImage(
                subjectCanvas,
                bounds.sx,
                bounds.sy,
                bounds.sw,
                bounds.sh,
                0,
                0,
                bounds.sw,
                bounds.sh
              );
              subjectCanvas = cropCanvas;
              subjW = bounds.sw;
              subjH = bounds.sh;
            }
          }
        } catch {
          // Ignore auto-crop errors gracefully
        }
      }

      // Step 4: Fill background color
      const bgObj = BG_PRESETS.find((b) => b.id === s.bgPreset) || BG_PRESETS[0];
      if (!forceOriginal && bgObj.id !== 'original') {
        ctx.fillStyle = bgObj.color;
        ctx.fillRect(0, 0, outW, outH);
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, outW, outH);
      }

      // Step 5: Composite subject according to fitMode, padding, zoom, and pan
      const padPx = forceOriginal || s.fitMode === 'fill' ? 0 : (outW * s.padding) / 100;
      const availW = Math.max(10, outW - padPx * 2);
      const availH = Math.max(10, outH - padPx * 2);
      const baseScale =
        s.fitMode === 'fill' && !forceOriginal
          ? Math.max(availW / subjW, availH / subjH)
          : Math.min(availW / subjW, availH / subjH);

      const finalScale = baseScale * (forceOriginal ? 1 : s.zoom / 100);
      const destW = subjW * finalScale;
      const destH = subjH * finalScale;
      const offsetX = forceOriginal ? 0 : (outW * s.panX) / 100;
      const offsetY = forceOriginal ? 0 : (outH * s.panY) / 100;
      const drawX = (outW - destW) / 2 + offsetX;
      const drawY = (outH - destH) / 2 + offsetY;

      // Step 5b: Optional soft studio drop shadow under product
      const isDarkBg = !forceOriginal && bgObj.id === 'dark';
      if (!forceOriginal && s.dropShadow) {
        drawStudioDropShadow(ctx, drawX, drawY, destW, destH, isDarkBg);
      }

      ctx.save();
      if (!forceOriginal && s.dropShadow && s.removeBg) {
        ctx.shadowColor = isDarkBg ? 'rgba(0, 0, 0, 0.5)' : 'rgba(15, 23, 42, 0.18)';
        ctx.shadowBlur = Math.max(8, Math.round(outW * 0.022));
        ctx.shadowOffsetY = Math.max(4, Math.round(outW * 0.01));
      }
      ctx.drawImage(subjectCanvas, drawX, drawY, destW, destH);
      ctx.restore();

      // Step 6: Optional subtle Aeri Store watermark or warranty badge
      if (!forceOriginal && s.badgeMode !== 'none') {
        drawCornerBadge(ctx, outW, outH, s.badgeMode);
      }

      return true;
    },
    [settings]
  );

  // Re-render preview smoothly whenever settings change
  useEffect(() => {
    if (loadingImg || !sourceImgRef.current || !previewCanvasRef.current) return;
    renderToCanvas(previewCanvasRef.current, 560, showOriginal);
  }, [loadingImg, settings, showOriginal, renderToCanvas]);

  const applyPreset = (
    label: string,
    patch: Partial<EditorSettings>
  ) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    setAutoAppliedLabel(label);
    setErrorMsg('');
  };

  const handleSmartAutoEnhance = () => {
    if (!sourceImgRef.current) return;
    const auto = analyzeAutoEnhance(sourceImgRef.current);
    applyPreset('Smart Auto-Enhance applied', {
      ...auto,
      warmth: 0,
    });
  };

  const handleWhiteStudioPreset = () => {
    if (!sourceImgRef.current) return;
    const auto = analyzeAutoEnhance(sourceImgRef.current);
    applyPreset('White Studio + Auto-Crop & Shadow applied', {
      ...auto,
      removeBg: true,
      autoCrop: true,
      dropShadow: true,
      bgPreset: 'white',
      bgTolerance: 30,
      fitMode: 'pad',
      padding: 8,
    });
  };

  const handleSaveEdited = async () => {
    if (!sourceImgRef.current || saving) return;
    setSaving(true);
    setErrorMsg('');

    try {
      const exportCanvas = document.createElement('canvas');
      const ok = renderToCanvas(exportCanvas, 800, false);
      if (!ok) {
        setSaving(false);
        return;
      }

      // Compress to <= 200KB JPG matching Aeri Store upload limits
      const maxBytes = 200 * 1024;
      let quality = 0.88;
      let blob: Blob | null = null;

      while (quality >= 0.45) {
        blob = await new Promise<Blob | null>((resolve) =>
          exportCanvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
        );
        if (blob && blob.size <= maxBytes) break;
        quality -= 0.08;
      }

      if (!blob) {
        setErrorMsg('Photo export nahi ho saki. Dobara try karein.');
        return;
      }

      const thumbCanvas = document.createElement('canvas');
      const thumbMax = 240;
      const tScale = Math.min(1, thumbMax / Math.max(exportCanvas.width, exportCanvas.height));
      thumbCanvas.width = Math.max(1, Math.round(exportCanvas.width * tScale));
      thumbCanvas.height = Math.max(1, Math.round(exportCanvas.height * tScale));
      const tctx = thumbCanvas.getContext('2d');
      tctx?.drawImage(exportCanvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
      const thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.8);

      onSave({
        blob,
        thumbnailDataUrl,
        sizeBytes: blob.size,
        width: exportCanvas.width,
        height: exportCanvas.height,
      });
    } catch {
      setErrorMsg(
        'Photo save karne mein masla aaya. Agar ye external URL photo hai to download karke gallery se upload karein.'
      );
    } finally {
      setSaving(false);
    }
  };

  const resetAll = () => {
    setSettings({ ...DEFAULT_SETTINGS });
    setAutoAppliedLabel('');
    setErrorMsg('');
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          maxHeight: '95vh',
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Top Bar */}
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 truncate">
                Photo Studio Editor #{imageIndex + 1}
              </h2>
              <p className="text-[11px] text-slate-500">
                100% Free &middot; Works offline &middot; Auto-compressed JPG
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={resetAll}
              title="Reset all changes"
              className="min-h-[36px] px-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close photo editor"
              className="min-h-[36px] min-w-[36px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Live Canvas Preview */}
        <div className="bg-slate-100 p-3 flex flex-col items-center justify-center relative shrink-0 border-b border-slate-200">
          {loadingImg ? (
            <div className="h-56 sm:h-64 flex flex-col items-center justify-center gap-2 text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
              <span className="text-xs font-medium">Loading photo...</span>
            </div>
          ) : (
            <div className="relative flex items-center justify-center">
              <canvas
                ref={previewCanvasRef}
                className="max-h-56 sm:max-h-64 w-auto max-w-full rounded-xl border border-slate-300 bg-white shadow-sm"
              />
              {showOriginal && (
                <span className="absolute top-2 left-2 bg-slate-900/80 text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
                  Original
                </span>
              )}
              <button
                type="button"
                onPointerDown={() => setShowOriginal(true)}
                onPointerUp={() => setShowOriginal(false)}
                onPointerLeave={() => setShowOriginal(false)}
                onPointerCancel={() => setShowOriginal(false)}
                className="absolute bottom-2 right-2 bg-white/95 border border-slate-300 text-slate-800 text-[11px] font-semibold px-2.5 py-1 rounded-lg shadow-xs inline-flex items-center gap-1 select-none active:bg-slate-900 active:text-white"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Hold: Original</span>
              </button>
            </div>
          )}

          {autoAppliedLabel && !errorMsg && (
            <p className="mt-2 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1">
              {autoAppliedLabel}
            </p>
          )}

          {errorMsg && (
            <div className="mt-2 w-full flex items-start gap-2 text-[11px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Controls Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {/* Tabs */}
          <div className="grid grid-cols-4 gap-1.5 bg-slate-100 p-1 rounded-xl">
            {(
              [
                { id: 'auto', label: 'Smart', icon: Sparkles },
                { id: 'bg', label: 'BG Clean', icon: Eraser },
                { id: 'adjust', label: 'Adjust', icon: Sliders },
                { id: 'frame', label: 'Frame', icon: Crop },
              ] as Array<{ id: EditorTab; label: string; icon: React.ComponentType<any> }>
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[38px] rounded-lg text-[11px] font-bold flex flex-col sm:flex-row items-center justify-center gap-1 transition ${
                    active
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {activeTab === 'auto' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={loadingImg}
                  onClick={handleWhiteStudioPreset}
                  className="min-h-[52px] p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 text-left transition disabled:opacity-50"
                >
                  <div className="text-xs font-bold text-indigo-900">White Studio</div>
                  <div className="text-[10px] text-indigo-700">
                    Clean BG + bright 1:1 fit
                  </div>
                </button>

                <button
                  type="button"
                  disabled={loadingImg}
                  onClick={handleSmartAutoEnhance}
                  className="min-h-[52px] p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-left transition disabled:opacity-50"
                >
                  <div className="text-xs font-bold text-emerald-900">Auto-Enhance</div>
                  <div className="text-[10px] text-emerald-700">
                    Balanced light &amp; crisp detail
                  </div>
                </button>

                <button
                  type="button"
                  disabled={loadingImg}
                  onClick={() =>
                    applyPreset('Crisp Product preset applied', {
                      brightness: 108,
                      contrast: 118,
                      saturation: 114,
                      sharpness: 50,
                      warmth: 0,
                    })
                  }
                  className="min-h-[52px] p-2.5 rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100 text-left transition disabled:opacity-50"
                >
                  <div className="text-xs font-bold text-slate-900">Crisp &amp; Sharp</div>
                  <div className="text-[10px] text-slate-600">
                    Highlights metal &amp; box text
                  </div>
                </button>

                <button
                  type="button"
                  disabled={loadingImg}
                  onClick={() =>
                    applyPreset('Dark Luxury Studio applied', {
                      brightness: 104,
                      contrast: 120,
                      saturation: 118,
                      sharpness: 40,
                      removeBg: true,
                      autoCrop: true,
                      dropShadow: true,
                      bgPreset: 'dark',
                      bgTolerance: 28,
                      fitMode: 'pad',
                      padding: 8,
                    })
                  }
                  className="min-h-[52px] p-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:bg-slate-800 text-left transition disabled:opacity-50"
                >
                  <div className="text-xs font-bold text-white">Dark Studio</div>
                  <div className="text-[10px] text-slate-300">
                    Sleek dark background look
                  </div>
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Tip: Plain/light walls par <strong>White Studio</strong> aur <strong>Dark Studio</strong> best result dete hain. Fine-tune karne ke liye <strong>BG Clean</strong> tab use karein.
              </p>
            </div>
          )}

          {activeTab === 'bg' && (
            <div className="space-y-3">
              <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer">
                <div>
                  <span className="text-xs font-bold text-slate-900 block">
                    Smart Clean Background
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Removes matching outer wall/table color cleanly
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.removeBg}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, removeBg: e.target.checked }))
                  }
                  className="w-4 h-4 accent-indigo-600"
                />
              </label>

              {settings.removeBg && (
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold text-slate-700">Clean Strength (Tolerance)</span>
                    <span className="font-mono font-bold text-indigo-700">
                      {settings.bgTolerance}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={75}
                    value={settings.bgTolerance}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        bgTolerance: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </div>
              )}

              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Background Color
                </span>
                <div className="flex flex-wrap gap-2">
                  {BG_PRESETS.map((bg) => {
                    const active = settings.bgPreset === bg.id;
                    return (
                      <button
                        key={bg.id}
                        type="button"
                        onClick={() =>
                          setSettings((prev) => ({ ...prev, bgPreset: bg.id }))
                        }
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 transition ${
                          active
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span
                          style={{ backgroundColor: bg.color }}
                          className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                        />
                        <span>{bg.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer">
                <div>
                  <span className="text-xs font-bold text-slate-900 block">
                    Soft Studio Drop Shadow
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Adds natural shadow underneath the product
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.dropShadow}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, dropShadow: e.target.checked }))
                  }
                  className="w-4 h-4 accent-indigo-600"
                />
              </label>
            </div>
          )}

          {activeTab === 'adjust' && (
            <div className="space-y-2.5">
              {(
                [
                  { key: 'brightness', label: 'Brightness', min: 60, max: 150, suffix: '%' },
                  { key: 'contrast', label: 'Contrast', min: 60, max: 160, suffix: '%' },
                  { key: 'saturation', label: 'Color', min: 0, max: 180, suffix: '%' },
                  { key: 'sharpness', label: 'Sharpness', min: 0, max: 100, suffix: '' },
                  { key: 'warmth', label: 'Warmth', min: -40, max: 40, suffix: '' },
                ] as const
              ).map((ctrl) => (
                <div key={ctrl.key}>
                  <div className="flex items-center justify-between text-xs mb-0.5">
                    <span className="font-semibold text-slate-700">{ctrl.label}</span>
                    <span className="font-mono text-[11px] text-slate-600">
                      {settings[ctrl.key]}
                      {ctrl.suffix}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={ctrl.min}
                    max={ctrl.max}
                    value={settings[ctrl.key]}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        [ctrl.key]: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </div>
              ))}
            </div>
          )}

          {activeTab === 'frame' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'pad', label: '1:1 Fit (Pad)' },
                    { id: 'fill', label: '1:1 Crop Fill' },
                    { id: 'original', label: 'Original Ratio' },
                  ] as Array<{ id: FitMode; label: string }>
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() =>
                      setSettings((prev) => ({ ...prev, fitMode: mode.id }))
                    }
                    className={`min-h-[38px] px-2 rounded-xl border text-[11px] font-bold transition ${
                      settings.fitMode === mode.id
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSettings((prev) => ({
                      ...prev,
                      rotation: (prev.rotation + 270) % 360,
                    }))
                  }
                  className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Rotate L</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSettings((prev) => ({
                      ...prev,
                      rotation: (prev.rotation + 90) % 360,
                    }))
                  }
                  className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Rotate R</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSettings((prev) => ({ ...prev, flipH: !prev.flipH }))
                  }
                  className={`flex-1 min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                    settings.flipH
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <FlipHorizontal className="w-3.5 h-3.5" />
                  <span>Flip</span>
                </button>
              </div>

              {settings.fitMode === 'pad' && (
                <div>
                  <div className="flex items-center justify-between text-xs mb-0.5">
                    <span className="font-semibold text-slate-700">Border Padding</span>
                    <span className="font-mono text-[11px] text-slate-600">
                      {settings.padding}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={22}
                    value={settings.padding}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        padding: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </div>
              )}

              <div>
                <div className="flex items-center justify-between text-xs mb-0.5">
                  <span className="font-semibold text-slate-700">Zoom</span>
                  <span className="font-mono text-[11px] text-slate-600">
                    {settings.zoom}%
                  </span>
                </div>
                <input
                  type="range"
                  min={80}
                  max={150}
                  value={settings.zoom}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, zoom: Number(e.target.value) }))
                  }
                  className="w-full accent-indigo-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-0.5">
                    <span className="font-semibold text-slate-700">Move Left/Right</span>
                    <span className="font-mono text-slate-500">{settings.panX}</span>
                  </div>
                  <input
                    type="range"
                    min={-35}
                    max={35}
                    value={settings.panX}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, panX: Number(e.target.value) }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-0.5">
                    <span className="font-semibold text-slate-700">Move Up/Down</span>
                    <span className="font-mono text-slate-500">{settings.panY}</span>
                  </div>
                  <input
                    type="range"
                    min={-35}
                    max={35}
                    value={settings.panY}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, panY: Number(e.target.value) }))
                    }
                    className="w-full accent-indigo-600"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer">
                <div>
                  <span className="text-xs font-bold text-slate-900 block">
                    Auto-Crop &amp; Center Product
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Tightly frames the product in the middle
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoCrop}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, autoCrop: e.target.checked }))
                  }
                  className="w-4 h-4 accent-indigo-600"
                />
              </label>

              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Corner Badge / Watermark (Optional)
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'none', label: 'None' },
                      { id: 'aeri', label: 'Aeri Store' },
                      { id: 'warranty', label: '7-Day Warranty' },
                      { id: 'original', label: '100% Original' },
                    ] as Array<{ id: BadgeMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({ ...prev, badgeMode: opt.id }))
                      }
                      className={`min-h-[36px] px-2 rounded-xl border text-[11px] font-bold transition ${
                        settings.badgeMode === opt.id
                          ? 'bg-indigo-600 border-indigo-600 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 border-t border-slate-200 bg-white flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loadingImg || saving}
            onClick={() => void handleSaveEdited()}
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>Apply Edited Photo</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
