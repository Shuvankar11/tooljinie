/**
 * Validates and sanitizes user profile pictures (DP) entirely on the client:
 * 1. Allow-list MIME types: JPEG, PNG, WebP (rejects SVG/HTML/active payloads).
 * 2. Inspects file magic bytes (never trusts extension or MIME header alone).
 * 3. Rejects files over 5 MB raw.
 * 4. Re-encodes onto a 256x256 Canvas2D JPEG to strip EXIF metadata & shrink
 *    below ~45 KB so it stores securely inside free-tier Firestore rules.
 */

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RAW_BYTES = 5 * 1024 * 1024;
export const MAX_AVATAR_DATA_URL_LENGTH = 60_000;

async function matchesImageMagicBytes(file: File): Promise<boolean> {
  const buf = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (buf.length < 12) return false;

  // JPEG: FF D8 FF
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  const isPng =
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a;
  // WebP: RIFF....WEBP
  const isWebp =
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50;

  return isJpeg || isPng || isWebp;
}

export async function processAvatarImage(file: File): Promise<string> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error('Please choose a JPG, PNG, or WebP image.');
  }
  if (file.size <= 0 || file.size > MAX_RAW_BYTES) {
    throw new Error('Image must be smaller than 5 MB.');
  }
  if (!(await matchesImageMagicBytes(file))) {
    throw new Error('Selected file is not a valid image.');
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = bitmapUrl;
    });

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Your browser could not process this image.');
    }

    // Center-crop square cover fit
    const minSide = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx = ((img.naturalWidth || img.width) - minSide) / 2;
    const sy = ((img.naturalHeight || img.height) - minSide) / 2;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

    for (const quality of [0.82, 0.72, 0.6, 0.48]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= MAX_AVATAR_DATA_URL_LENGTH) {
        return dataUrl;
      }
    }

    // Final compact resize fallback if photo has very high entropy
    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = 160;
    smallCanvas.height = 160;
    const sCtx = smallCanvas.getContext('2d');
    if (!sCtx) throw new Error('Image compression failed.');
    sCtx.drawImage(canvas, 0, 0, 160, 160);
    const compact = smallCanvas.toDataURL('image/jpeg', 0.65);
    if (compact.length > MAX_AVATAR_DATA_URL_LENGTH) {
      throw new Error('Image is still too large. Please try another photo.');
    }
    return compact;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function isSafeAvatarDataUrl(url?: string | null): boolean {
  if (!url) return false;
  return (
    url.startsWith('data:image/jpeg;base64,') &&
    url.length <= MAX_AVATAR_DATA_URL_LENGTH
  );
}
