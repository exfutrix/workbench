import { todayIsoDate } from './defaults';
import {
  clearWallpaperBlobs,
  getWallpaperBlob,
  putWallpaperBlob,
} from './storage';
import type { WallpaperPaletteMeta } from './wallpaperColor';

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
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('无法解码壁纸图片'));
    };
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

export function analyzeWallpaperFromCanvas(canvas: HTMLCanvasElement): {
  accentColor: string | null;
  avgLuma: number;
  isLightImage: boolean;
} {
  try {
    const sample = document.createElement('canvas');
    sample.width = 24;
    sample.height = 24;
    const sctx = sample.getContext('2d', { willReadFrequently: true });
    if (!sctx) return { accentColor: null, avgLuma: 0.25, isLightImage: false };
    sctx.drawImage(canvas, 0, 0, 24, 24);
    const { data } = sctx.getImageData(0, 0, 24, 24);

    const buckets = new Array<number>(12).fill(0);
    const hueSums = new Array<number>(12).fill(0);
    let totalWeight = 0;
    let lumaSum = 0;
    let lumaCount = 0;

    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 200) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      // Rec. 709 相对亮度（0..1）
      lumaSum += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      lumaCount++;
      const { h, s, l } = rgbToHue(r, g, b);
      if (s < 0.14 || l < 0.10 || l > 0.90) continue;
      const idx = Math.floor(h / 30) % 12;
      const w = s * (1 - Math.abs(l - 0.5));
      buckets[idx] += w;
      hueSums[idx] += h * w;
      totalWeight += w;
    }

    const avgLuma = lumaCount > 0 ? lumaSum / lumaCount : 0.25;
    const isLightImage = avgLuma >= 0.58;

    let accentColor: string | null = null;
    if (totalWeight >= 0.5) {
      let bestIdx = 0;
      for (let i = 1; i < 12; i++) {
        if (buckets[i] > buckets[bestIdx]) bestIdx = i;
      }
      const hue = Math.round((hueSums[bestIdx] / Math.max(0.001, buckets[bestIdx])) * 10) / 10;
      accentColor = `oklch(0.740 0.105 ${hue})`;
    }
    return { accentColor, avgLuma, isLightImage };
  } catch {
    return { accentColor: null, avgLuma: 0.25, isLightImage: false };
  }
}

export function extractSafeAccentFromCanvas(canvas: HTMLCanvasElement): string | null {
  return analyzeWallpaperFromCanvas(canvas).accentColor;
}

async function bakeWallpaperBlob(blob: Blob): Promise<{
  ok: boolean;
  error?: string;
  accentColor?: string | null;
  isLightImage?: boolean;
  palette?: WallpaperPaletteMeta;
}> {
  const decoded = await decodeImage(blob);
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

  const { extractWallpaperPalette } = await import('./wallpaperColor');
  const palette = extractWallpaperPalette(canvas);
  const rawBlob = await canvasToBlob(canvas, 0.88);
  await clearWallpaperBlobs();
  const stored = await putWallpaperBlob({
    id: 'raw',
    blob: rawBlob,
    meta: palette,
    updatedAt: Date.now(),
  });
  if (!stored) {
    return { ok: false, error: '本地存储空间不足，壁纸保存失败' };
  }

  return {
    ok: true,
    accentColor: palette.accentColor,
    isLightImage: palette.polarity === 'light',
    palette,
  };
}

export async function processAndBakeWallpaper(
  file: File,
  _blur = 0,
  _dim = 18
): Promise<{
  ok: boolean;
  error?: string;
  accentColor?: string | null;
  isLightImage?: boolean;
  palette?: WallpaperPaletteMeta;
}> {
  if (!file.type.startsWith('image/')) {
    return { ok: false, error: '请选择图片文件（JPG / PNG / WebP）' };
  }
  if (file.size > 20 * 1024 * 1024) {
    return { ok: false, error: '图片体积超过 20 MB，请压缩后重试' };
  }

  try {
    return await bakeWallpaperBlob(file);
  } catch {
    return { ok: false, error: '壁纸解码或保存失败，请换一张图片重试' };
  }
}

interface PicsumItem {
  id: string;
  author?: string;
  width?: number;
  height?: number;
}

function daySeedNumber(isoDate: string): number {
  let hash = 0;
  for (let i = 0; i < isoDate.length; i++) {
    hash = (hash * 31 + isoDate.charCodeAt(i)) >>> 0;
  }
  return hash;
}

async function fetchWithTimeout(url: string, timeoutMs = 9000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function tryFetchPicsumPhoto(
  isoDate: string,
  forceRefresh: boolean
): Promise<{ blob: Blob; credit: string } | null> {
  const seed = daySeedNumber(isoDate);
  const page = forceRefresh ? 1 + Math.floor(Math.random() * 25) : 1 + (seed % 10);
  const listRes = await fetchWithTimeout(
    `https://picsum.photos/v2/list?page=${page}&limit=30`,
    9000
  );
  if (!listRes.ok) return null;
  const list = (await listRes.json()) as PicsumItem[];
  const landscape = Array.isArray(list)
    ? list.filter((it) => it && it.id && (it.width ?? 16) >= (it.height ?? 9) * 1.2)
    : [];
  const pool = landscape.length > 0 ? landscape : list;
  if (!Array.isArray(pool) || pool.length === 0) return null;
  const idx = forceRefresh ? Math.floor(Math.random() * pool.length) : seed % pool.length;
  const chosen = pool[idx];
  const imgRes = await fetchWithTimeout(
    `https://picsum.photos/id/${encodeURIComponent(chosen.id)}/1920/1080`,
    9000
  );
  if (!imgRes.ok) return null;
  const blob = await imgRes.blob();
  if (!blob.type.startsWith('image/') || blob.size < 1024) return null;
  return {
    blob,
    credit: (chosen.author || 'Picsum').trim().slice(0, 60),
  };
}

async function tryFetchWikimediaPhoto(
  isoDate: string
): Promise<{ blob: Blob; credit: string } | null> {
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return null;
  const res = await fetchWithTimeout(
    `https://api.wikimedia.org/feed/v1/wikipedia/en/featured/${y}/${m}/${d}`,
    9000
  );
  if (!res.ok) return null;
  const json = (await res.json()) as {
    image?: {
      image?: { source?: string };
      artist?: { text?: string };
    };
  };
  const src = json.image?.image?.source;
  if (!src || !src.startsWith('https://')) return null;
  const imgRes = await fetchWithTimeout(src, 9000);
  if (!imgRes.ok) return null;
  const blob = await imgRes.blob();
  if (!blob.type.startsWith('image/') || blob.size < 1024) return null;
  const credit = (json.image?.artist?.text || 'Wikimedia Commons').trim().slice(0, 60);
  return { blob, credit };
}

export async function fetchAndBakeDailyWallpaper(options?: {
  forceRefresh?: boolean;
}): Promise<{
  ok: boolean;
  error?: string;
  credit?: string;
  date?: string;
  accentColor?: string | null;
  isLightImage?: boolean;
  palette?: WallpaperPaletteMeta;
}> {
  const isoDate = todayIsoDate();
  const forceRefresh = Boolean(options?.forceRefresh);
  try {
    let fetched = await tryFetchPicsumPhoto(isoDate, forceRefresh).catch(() => null);
    if (!fetched) {
      fetched = await tryFetchWikimediaPhoto(isoDate).catch(() => null);
    }
    if (!fetched) {
      return { ok: false, error: '当前离线或图源暂不可达，已保留本地缓存' };
    }
    const baked = await bakeWallpaperBlob(fetched.blob);
    if (!baked.ok) return baked;
    return {
      ...baked,
      credit: fetched.credit,
      date: isoDate,
    };
  } catch {
    return { ok: false, error: '当前离线或图源暂不可达，已保留本地缓存' };
  }
}

export async function loadWallpaperUrl(): Promise<string | null> {
  const raw = await getWallpaperBlob('raw');
  if (raw) return URL.createObjectURL(raw.blob);
  const legacyBaked = await getWallpaperBlob('baked');
  if (legacyBaked) return URL.createObjectURL(legacyBaked.blob);
  return null;
}

export async function clearWallpaper(): Promise<void> {
  await clearWallpaperBlobs();
}
