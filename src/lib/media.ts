import { MAX_DATA_URL_CHARS } from '../defaults';

/**
 * Draw an image/video frame onto a canvas and return a JPEG data URL small
 * enough to fit in a Firestore document (quality and size step down if needed).
 */
export function compressToDataUrl(
  source: CanvasImageSource,
  width: number,
  height: number,
  { maxSize = 1600, mirror = false }: { maxSize?: number; mirror?: boolean } = {},
): string {
  if (!width || !height) throw new Error('Image has no size yet');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');

  let longest = maxSize;
  for (let attempt = 0; attempt < 5; attempt++) {
    const scale = Math.min(1, longest / Math.max(width, height));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.save();
    if (mirror) {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    ctx.restore();
    for (const q of [0.85, 0.75, 0.65, 0.55]) {
      const url = canvas.toDataURL('image/jpeg', q);
      if (url.length <= MAX_DATA_URL_CHARS) return url;
    }
    longest = Math.round(longest * 0.75);
  }
  throw new Error('Image is too large');
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read this image'));
    img.src = src;
  });
}

/** Compress a picked/uploaded image file (EXIF rotation is applied by the browser). */
export async function fileToDataUrl(file: File, maxSize = 1600): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    return compressToDataUrl(img, img.naturalWidth, img.naturalHeight, { maxSize });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Small preview of a photo for the dashboard grid (~400 px, usually 20–40 KB). */
export async function makeThumb(dataUrl: string): Promise<string> {
  const img = await loadImage(dataUrl);
  const scale = Math.min(1, 400 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.7);
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Best audio format this browser can record (Safari: mp4, others: webm/opus). */
export function pickAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const options = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];
  return options.find((t) => MediaRecorder.isTypeSupported?.(t));
}

export function extensionForMime(mime: string | undefined): string {
  if (!mime) return 'webm';
  if (mime.includes('mp4')) return 'm4a';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('jpeg')) return 'jpg';
  return 'webm';
}

export function dataUrlToBase64(url: string): string {
  return url.slice(url.indexOf(',') + 1);
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadUrl(url: string, filename: string) {
  const res = await fetch(url);
  downloadBlob(await res.blob(), filename);
}
