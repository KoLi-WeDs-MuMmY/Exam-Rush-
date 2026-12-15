export interface CompressedPhoto {
  base64: string;
  mimeType: 'image/jpeg';
  previewUrl: string;
  thumbUrl: string;
  width: number;
  height: number;
}

function drawResized(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  maxEdge: number,
  quality: number
): { dataUrl: string; base64: string; width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(srcWidth, srcHeight, 1));
  const width = Math.max(1, Math.round(srcWidth * scale));
  const height = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image canvas.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;

  return { dataUrl, base64, width, height };
}

export function compressVideoFrame(video: HTMLVideoElement): CompressedPhoto {
  const srcW = video.videoWidth || 1280;
  const srcH = video.videoHeight || 720;
  const main = drawResized(video, srcW, srcH, 1280, 0.82);
  const thumb = drawResized(video, srcW, srcH, 240, 0.65);

  return {
    base64: main.base64,
    mimeType: 'image/jpeg',
    previewUrl: main.dataUrl,
    thumbUrl: thumb.dataUrl,
    width: main.width,
    height: main.height,
  };
}

export function compressImageFile(file: File): Promise<CompressedPhoto> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        try {
          const main = drawResized(img, img.naturalWidth, img.naturalHeight, 1280, 0.82);
          const thumb = drawResized(img, img.naturalWidth, img.naturalHeight, 240, 0.65);
          resolve({
            base64: main.base64,
            mimeType: 'image/jpeg',
            previewUrl: main.dataUrl,
            thumbUrl: thumb.dataUrl,
            width: main.width,
            height: main.height,
          });
        } catch (err) {
          reject(err instanceof Error ? err : new Error('Failed to process image.'));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
