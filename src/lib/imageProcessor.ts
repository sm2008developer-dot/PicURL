import type {
  CropPreset,
  ImageEditState,
  LinkFormat,
  OutputFormat,
  ProcessingOptions,
} from '../types';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }
  return `${value >= 100 || unitIdx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIdx]}`;
}

export function formatSavingsPercent(original: number, processed: number): number {
  if (original <= 0) return 0;
  return Math.round(((original - processed) / original) * 100);
}

export function formatCountdown(expiresAt: number, now = Date.now()): string {
  const diffMs = expiresAt - now;
  if (diffMs <= 0) return '0m';
  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function mimeToExtension(mime: string): string {
  switch (mime) {
    case 'image/webp':
      return 'webp';
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/gif':
      return 'gif';
    case 'image/avif':
      return 'avif';
    default:
      return 'webp';
  }
}

export function formatEmbedCode(
  url: string,
  title: string,
  format: LinkFormat,
  isImage = true,
  shareUrl?: string,
): string {
  const safeAlt = title.replace(/"/g, '&quot;');
  const safeMd = title.replace(/[\[\]()]/g, '');
  const downloadUrl = url.includes('?') ? `${url}&download=1` : `${url}?download=1`;
  const computedShareUrl = shareUrl || url.replace(/\/(f|i)\//, '/p/');

  switch (format) {
    case 'share':
      return computedShareUrl;
    case 'download':
      return downloadUrl;
    case 'html':
      return isImage
        ? `<img src="${url}" alt="${safeAlt}" />`
        : `<a href="${downloadUrl}" download>${safeAlt}</a>`;
    case 'markdown':
      return isImage ? `![${safeMd}](${url})` : `[${safeMd}](${downloadUrl})`;
    case 'bbcode':
      return isImage ? `[img]${url}[/img]` : `[url=${downloadUrl}]${safeAlt}[/url]`;
    case 'direct':
    default:
      return url;
  }
}

export function isSafeDisplayUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/f/') || url.startsWith('/i/') || url.startsWith('/src/assets/')) return true;
  if (url.startsWith('blob:')) return true;
  if (/^data:image\/(png|jpeg|webp|gif|avif);base64,/i.test(url)) return true;
  try {
    const parsed = new URL(url, window.location.origin);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = src;
  });
}

export async function readImageDimensions(
  file: Blob,
): Promise<{ width: number; height: number; previewUrl: string }> {
  const previewUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(previewUrl);
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      previewUrl,
    };
  } catch (err) {
    URL.revokeObjectURL(previewUrl);
    throw err;
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image data'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to encode image data'));
    reader.readAsDataURL(blob);
  });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createDefaultEditState(
  width: number,
  height: number,
  format: OutputFormat = 'image/webp',
  quality = 0.85,
): ImageEditState {
  return {
    rotate: 0,
    flipH: false,
    flipV: false,
    brightness: 100,
    contrast: 100,
    saturation: 100,
    grayscale: false,
    cropPreset: 'free',
    cropScale: 1,
    cropOffsetX: 0,
    cropOffsetY: 0,
    format,
    quality,
    targetWidth: width,
    targetHeight: height,
    lockAspect: true,
  };
}

function getAspectNumber(preset: CropPreset): number | null {
  switch (preset) {
    case '1:1':
      return 1;
    case '16:9':
      return 16 / 9;
    case '4:3':
      return 4 / 3;
    case '9:16':
      return 9 / 16;
    default:
      return null;
  }
}

function resolveTargetMime(requested: OutputFormat, originalMime: string): string {
  if (requested !== 'original') return requested;
  if (
    originalMime === 'image/jpeg' ||
    originalMime === 'image/png' ||
    originalMime === 'image/webp'
  ) {
    return originalMime;
  }
  return 'image/webp';
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          // Fallback to PNG if requested encoder is unavailable in browser
          canvas.toBlob(
            (fallbackBlob) => {
              if (fallbackBlob) resolve(fallbackBlob);
              else reject(new Error('Browser could not encode image.'));
            },
            'image/png',
          );
        }
      },
      mime,
      mime === 'image/png' ? undefined : Math.min(1, Math.max(0.1, quality)),
    );
  });
}

export interface ProcessedResult {
  blob: Blob;
  width: number;
  height: number;
  mime: string;
  extension: string;
}

/**
 * Client-side batch optimizer: compresses, resizes, converts format, and strips EXIF locally via Canvas API.
 */
export async function processImageClientSide(
  sourceFile: Blob,
  originalMime: string,
  options: ProcessingOptions,
): Promise<ProcessedResult> {
  const objectUrl = URL.createObjectURL(sourceFile);
  try {
    const img = await loadImageElement(objectUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;

    let outW = srcW;
    let outH = srcH;

    if (options.resizeMode === 'max-width' && options.maxWidth > 0 && srcW > options.maxWidth) {
      const ratio = options.maxWidth / srcW;
      outW = Math.round(options.maxWidth);
      outH = Math.max(1, Math.round(srcH * ratio));
    } else if (options.resizeMode === 'exact' && options.width > 0 && options.height > 0) {
      outW = Math.min(8192, Math.max(16, Math.round(options.width)));
      outH = Math.min(8192, Math.max(16, Math.round(options.height)));
    }

    // Preserve animated GIFs untouched if user kept original format, original size, and disabled auto-optimize
    if (
      originalMime === 'image/gif' &&
      options.format === 'original' &&
      options.resizeMode === 'original' &&
      !options.autoOptimize
    ) {
      return {
        blob: sourceFile,
        width: srcW,
        height: srcH,
        mime: 'image/gif',
        extension: 'gif',
      };
    }

    const targetMime = resolveTargetMime(
      options.format === 'original' && options.autoOptimize && originalMime === 'image/png' && sourceFile.size > 400_000
        ? 'image/webp'
        : options.format,
      originalMime,
    );

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable.');
    }

    // Fill crisp white backdrop when converting transparent assets to JPEG
    if (targetMime === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, outW, outH);

    const effectiveQuality = options.autoOptimize ? options.quality : 0.94;
    let blob = await canvasToBlob(canvas, targetMime, effectiveQuality);

    // If auto-optimize didn't shrink an already-compressed file of the same dimensions & format, keep original
    if (
      options.autoOptimize &&
      outW === srcW &&
      outH === srcH &&
      blob.type === originalMime &&
      blob.size >= sourceFile.size
    ) {
      blob = sourceFile;
    }

    const finalMime = blob.type || targetMime;
    return {
      blob,
      width: outW,
      height: outH,
      mime: finalMime,
      extension: mimeToExtension(finalMime),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Renders full client-side edits (rotate, flip, aspect crop, tone adjustments, resize, format) to Canvas & Blob.
 */
export async function renderEditedImage(
  sourceSrc: string,
  originalMime: string,
  edit: ImageEditState,
): Promise<ProcessedResult> {
  const img = await loadImageElement(sourceSrc);
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;

  // Step 1: Rotate & flip onto intermediate canvas
  const isRotated90 = edit.rotate % 180 !== 0;
  const rotW = isRotated90 ? natH : natW;
  const rotH = isRotated90 ? natW : natH;

  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = rotW;
  tempCanvas.height = rotH;
  const tctx = tempCanvas.getContext('2d');
  if (!tctx) throw new Error('Canvas unavailable.');

  tctx.save();
  tctx.translate(rotW / 2, rotH / 2);
  tctx.rotate((edit.rotate * Math.PI) / 180);
  tctx.scale(edit.flipH ? -1 : 1, edit.flipV ? -1 : 1);
  tctx.filter = `brightness(${edit.brightness}%) contrast(${edit.contrast}%) saturate(${edit.saturation}%) ${
    edit.grayscale ? 'grayscale(100%)' : ''
  }`.trim();
  tctx.drawImage(img, -natW / 2, -natH / 2, natW, natH);
  tctx.restore();

  // Step 2: Calculate crop box on rotated canvas
  const targetRatio = getAspectNumber(edit.cropPreset);
  let cropW = rotW;
  let cropH = rotH;

  if (targetRatio) {
    const currentRatio = rotW / rotH;
    if (currentRatio > targetRatio) {
      cropH = rotH;
      cropW = Math.round(rotH * targetRatio);
    } else {
      cropW = rotW;
      cropH = Math.round(rotW / targetRatio);
    }
  }

  const scale = Math.min(1, Math.max(0.35, edit.cropScale));
  cropW = Math.max(16, Math.round(cropW * scale));
  cropH = Math.max(16, Math.round(cropH * scale));

  const maxOffsetX = (rotW - cropW) / 2;
  const maxOffsetY = (rotH - cropH) / 2;
  const sx = Math.round((rotW - cropW) / 2 + edit.cropOffsetX * maxOffsetX);
  const sy = Math.round((rotH - cropH) / 2 + edit.cropOffsetY * maxOffsetY);

  // Step 3: Output dimensions
  let outW = cropW;
  let outH = cropH;
  if (edit.targetWidth > 0 && edit.targetHeight > 0 && edit.cropPreset === 'free' && edit.cropScale === 1) {
    outW = Math.min(8192, Math.max(16, Math.round(edit.targetWidth)));
    outH = Math.min(8192, Math.max(16, Math.round(edit.targetHeight)));
  } else if (edit.targetWidth > 0 && edit.targetWidth < cropW) {
    const ratio = edit.targetWidth / cropW;
    outW = Math.round(edit.targetWidth);
    outH = Math.max(16, Math.round(cropH * ratio));
  }

  const targetMime = resolveTargetMime(edit.format, originalMime);
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const octx = outCanvas.getContext('2d');
  if (!octx) throw new Error('Canvas unavailable.');

  if (targetMime === 'image/jpeg') {
    octx.fillStyle = '#FFFFFF';
    octx.fillRect(0, 0, outW, outH);
  }

  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(tempCanvas, sx, sy, cropW, cropH, 0, 0, outW, outH);

  const blob = await canvasToBlob(outCanvas, targetMime, edit.quality);
  const finalMime = blob.type || targetMime;

  return {
    blob,
    width: outW,
    height: outH,
    mime: finalMime,
    extension: mimeToExtension(finalMime),
  };
}
