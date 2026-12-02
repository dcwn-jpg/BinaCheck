// Client-side photo compression shared by every image upload in BinaCheck.
// The client compresses to a max 1024px JPEG (q=0.8) before upload so
// handwritten notes stay legible while Vision payloads stay small.

const MAX_IMAGE_WIDTH = 1024;
const IMAGE_JPEG_QUALITY = 0.8;

/**
 * Downscale an uploaded photo to at most 1024px wide and re-encode as a
 * JPEG data URL (quality 0.8). Returns null for images the browser
 * cannot decode.
 */
export async function compressImageToDataUrl(file: File): Promise<string | null> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = dataUrl;
  });
  if (!img) return null;

  const scale = Math.min(1, MAX_IMAGE_WIDTH / img.naturalWidth);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const compressed = canvas.toDataURL("image/jpeg", IMAGE_JPEG_QUALITY);
  return compressed.startsWith("data:image/jpeg;base64,") ? compressed : null;
}
