import {
  clearWallpaperBlobs,
  getWallpaperBlob,
  putWallpaperBlob,
} from './storage';

const MAX_WIDTH = 1920;
const MAX_HEIGHT = 1080;

function canvasToBlob(canvas: HTMLCanvasElement, quality = 0.86): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
          return;
        }
        canvas.toBlob(
          (fallback) => {
            if (fallback) resolve(fallback);
            else reject(new Error('Canvas 导出失败'));
          },
          'image/jpeg',
          quality
        );
      },
      'image/webp',
      quality
    );
  });
}

async function decodeImage(blob: Blob): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  dispose: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(blob);
    return {
      source: bmp,
      width: bmp.width,
      height: bmp.height,
      dispose: () => bmp.close(),
    };
  }
  const objectUrl = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = 'async';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('无法解码壁纸图片'));
    img.src = objectUrl;
  });
  return {
    source: img,
    width: img.naturalWidth,
    height: img.naturalHeight,
    dispose: () => URL.revokeObjectURL(objectUrl),
  };
}

/**
 * 离线 Canvas 预烘焙壁纸：
 * 缩放原图至 <=1920x1080 存入 IndexedDB 'raw'，
 * 再将模糊（含 overscan 防白边）+ 暗度遮罩直接烘焙为静态底图存入 'baked'，
 * 运行时零实时全屏 backdrop-filter GPU 掉帧。
 */
export async function rebakeWallpaper(
  blur: number,
  dim: number
): Promise<Blob | null> {
  const rawRec = await getWallpaperBlob('raw');
  if (!rawRec) return null;

  const safeBlur = Math.max(0, Math.min(24, Math.round(blur)));
  const safeDim = Math.max(0, Math.min(75, Math.round(dim)));

  const decoded = await decodeImage(rawRec.blob);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = decoded.width;
    canvas.height = decoded.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if (safeBlur > 0) {
      // Overscan 防止高斯模糊产生四周透明边缘发白
      const pad = Math.ceil(safeBlur * 2.2);
      ctx.filter = `blur(${safeBlur}px)`;
      ctx.drawImage(
        decoded.source,
        -pad,
        -pad,
        decoded.width + pad * 2,
        decoded.height + pad * 2
      );
      ctx.filter = 'none';
    } else {
      ctx.drawImage(decoded.source, 0, 0, decoded.width, decoded.height);
    }

    if (safeDim > 0) {
      ctx.fillStyle = `rgba(10, 12, 16, ${safeDim / 100})`;
      ctx.fillRect(0, 0, decoded.width, decoded.height);
    }

    const bakedBlob = await canvasToBlob(canvas, 0.84);
    await putWallpaperBlob({
      id: 'baked',
      blob: bakedBlob,
      blur: safeBlur,
      dim: safeDim,
      updatedAt: Date.now(),
    });
    return bakedBlob;
  } finally {
    decoded.dispose();
  }
}

/**
 * 离屏 Canvas 采样壁纸主色相并钳制为低饱和、高可读性的安全 OKLCH 强调色
 */
function rgbToHue(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  h = Math.round(h * 60);
  if (h < 0) h += 360;
  return { h, s, l };
}

export function extractSafeAccentFromCanvas(canvas: HTMLCanvasElement): string | null {
  try {
    const sample = document.createElement('canvas');
    sample.width = 24;
    sample.height = 24;
    const sctx = sample.getContext('2d', { willReadFrequently: true });
    if (!sctx) return null;
    sctx.drawImage(canvas, 0, 0, 24, 24);
    const { data } = sctx.getImageData(0, 0, 24, 24);

    const buckets = new Array<number>(12).fill(0);
    const hueSums = new Array<number>(12).fill(0);
    let totalWeight = 0;

    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 200) continue;
      const { h, s, l } = rgbToHue(data[i], data[i + 1], data[i + 2]);
      if (s < 0.14 || l < 0.10 || l > 0.90) continue;
      const idx = Math.floor(h / 30) % 12;
      const w = s * (1 - Math.abs(l - 0.5));
      buckets[idx] += w;
      hueSums[idx] += h * w;
      totalWeight += w;
    }

    if (totalWeight < 0.5) return null;
    let bestIdx = 0;
    for (let i = 1; i < 12; i++) {
      if (buckets[i] > buckets[bestIdx]) bestIdx = i;
    }
    const hue = Math.round((hueSums[bestIdx] / Math.max(0.001, buckets[bestIdx])) * 10) / 10;
    return `oklch(0.740 0.105 ${hue})`;
  } catch {
    return null;
  }
}

export async function processAndBakeWallpaper(
  file: File,
  blur: number,
  dim: number
): Promise<{ ok: boolean; error?: string; accentColor?: string | null }> {
  if (!file.type.startsWith('image/')) {
    return { ok: false, error: '请选择图片文件（JPG / PNG / WebP）' };
  }
  if (file.size > 20 * 1024 * 1024) {
    return { ok: false, error: '图片体积超过 20 MB，请压缩后重试' };
  }

  try {
    const decoded = await decodeImage(file);
    let targetW = decoded.width;
    let targetH = decoded.height;
    const scale = Math.min(1, MAX_WIDTH / targetW, MAX_HEIGHT / targetH);
    targetW = Math.max(1, Math.round(targetW * scale));
    targetH = Math.max(1, Math.round(targetH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      decoded.dispose();
      return { ok: false, error: '浏览器不支持 Canvas 渲染' };
    }
    ctx.drawImage(decoded.source, 0, 0, targetW, targetH);
    decoded.dispose();

    const accentColor = extractSafeAccentFromCanvas(canvas);
    const rawBlob = await canvasToBlob(canvas, 0.88);
    await putWallpaperBlob({
      id: 'raw',
      blob: rawBlob,
      updatedAt: Date.now(),
    });

    await rebakeWallpaper(blur, dim);
    return { ok: true, accentColor };
  } catch {
    return { ok: false, error: '壁纸解码或烘焙失败，请换一张图片重试' };
  }
}

export async function loadBakedWallpaperUrl(): Promise<string | null> {
  const baked = await getWallpaperBlob('baked');
  if (!baked) return null;
  return URL.createObjectURL(baked.blob);
}

export async function hasRawWallpaper(): Promise<boolean> {
  const raw = await getWallpaperBlob('raw');
  return raw !== null;
}

export async function clearWallpaper(): Promise<void> {
  await clearWallpaperBlobs();
}
