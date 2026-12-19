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

export async function processAndBakeWallpaper(
  file: File,
  blur: number,
  dim: number
): Promise<{ ok: boolean; error?: string }> {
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

    const rawBlob = await canvasToBlob(canvas, 0.88);
    await putWallpaperBlob({
      id: 'raw',
      blob: rawBlob,
      updatedAt: Date.now(),
    });

    await rebakeWallpaper(blur, dim);
    return { ok: true };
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
