export interface CompressedImageResult {
  blob: Blob;
  fileName: string;
  sizeBytes: number;
  originalSizeBytes: number;
  width: number;
  height: number;
  thumbnailDataUrl: string;
}

const DEFAULT_MAX_WIDTH = 800;
const DEFAULT_MAX_BYTES = 200 * 1024; // 200 KB
const DEFAULT_THUMB_WIDTH = 140;

function toJpgFileName(rawName: string): string {
  const base = (rawName || 'product_image')
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 64);
  return `${base || 'image'}.jpg`;
}

function loadImageElement(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode image file. Please choose a valid JPG, PNG, or WebP photo.'));
    };
    img.src = objectUrl;
  });
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (!b) {
          reject(new Error('Image compression failed while generating JPG output.'));
          return;
        }
        resolve(b);
      },
      'image/jpeg',
      quality
    );
  });
}

function drawResizedCanvas(
  source: ImageBitmap | HTMLImageElement,
  targetWidth: number,
  targetHeight: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(targetWidth));
  canvas.height = Math.max(1, Math.round(targetHeight));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable in this browser.');
  }
  // White fill ensures transparent PNG/WebP images convert cleanly to JPG
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function compressImageToJpg(
  file: File | Blob,
  options?: {
    maxWidth?: number;
    maxHeight?: number;
    maxBytes?: number;
    thumbWidth?: number;
  }
): Promise<CompressedImageResult> {
  const maxWidth = options?.maxWidth ?? DEFAULT_MAX_WIDTH;
  const maxHeight = options?.maxHeight ?? 1600;
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_BYTES;
  const thumbWidth = options?.thumbWidth ?? DEFAULT_THUMB_WIDTH;
  const originalName = file instanceof File ? file.name : 'image.jpg';
  const originalSizeBytes = file.size;

  if (file.type && !file.type.startsWith('image/')) {
    throw new Error(`"${originalName}" is not a valid image file.`);
  }

  let bitmap: ImageBitmap | null = null;
  let fallbackImg: HTMLImageElement | null = null;
  let srcWidth = 0;
  let srcHeight = 0;

  try {
    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file);
        srcWidth = bitmap.width;
        srcHeight = bitmap.height;
      } catch {
        bitmap = null;
      }
    }

    if (!bitmap) {
      fallbackImg = await loadImageElement(file);
      srcWidth = fallbackImg.naturalWidth || fallbackImg.width;
      srcHeight = fallbackImg.naturalHeight || fallbackImg.height;
    }

    const source = (bitmap || fallbackImg)!;
    if (!srcWidth || !srcHeight) {
      throw new Error(`"${originalName}" has invalid image dimensions.`);
    }

    let targetWidth = srcWidth > maxWidth ? maxWidth : srcWidth;
    let targetHeight = Math.max(1, Math.round((srcHeight * targetWidth) / srcWidth));

    if (targetHeight > maxHeight) {
      targetHeight = maxHeight;
      targetWidth = Math.max(1, Math.round((srcWidth * targetHeight) / srcHeight));
    }

    let finalBlob: Blob | null = null;
    let finalWidth = targetWidth;
    let finalHeight = targetHeight;

    const qualitySteps = [0.85, 0.76, 0.68, 0.58, 0.48, 0.38, 0.3];

    // Step 1: Try decreasing JPEG quality at targetWidth (<= 800px)
    let canvas = drawResizedCanvas(source, targetWidth, targetHeight);
    for (const q of qualitySteps) {
      const candidate = await canvasToJpegBlob(canvas, q);
      finalBlob = candidate;
      if (candidate.size <= maxBytes) {
        break;
      }
    }

    // Step 2: If still > maxBytes (e.g. dense high-detail screenshot), scale down further
    const dimensionScales = [0.8, 0.65, 0.5, 0.38];
    if (finalBlob && finalBlob.size > maxBytes) {
      for (const scale of dimensionScales) {
        const w = Math.max(160, Math.round(targetWidth * scale));
        const h = Math.max(120, Math.round(targetHeight * scale));
        canvas = drawResizedCanvas(source, w, h);
        for (const q of [0.68, 0.52, 0.38, 0.28]) {
          const candidate = await canvasToJpegBlob(canvas, q);
          finalBlob = candidate;
          finalWidth = w;
          finalHeight = h;
          if (candidate.size <= maxBytes) {
            break;
          }
        }
        if (finalBlob.size <= maxBytes) {
          break;
        }
      }
    }

    if (!finalBlob) {
      throw new Error(`Failed to compress "${originalName}".`);
    }

    // Generate tiny thumbnail data URL for instant offline & Sync Status preview
    const tW = Math.min(finalWidth, thumbWidth);
    const tH = Math.max(1, Math.round((finalHeight * tW) / finalWidth));
    const thumbCanvas = drawResizedCanvas(source, tW, tH);
    const thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.65);

    return {
      blob: finalBlob,
      fileName: toJpgFileName(originalName),
      sizeBytes: finalBlob.size,
      originalSizeBytes,
      width: finalWidth,
      height: finalHeight,
      thumbnailDataUrl,
    };
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}
