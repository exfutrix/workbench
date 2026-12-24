export interface WallpaperPaletteMeta {
  hue: number;
  chroma: number;
  avgLuma: number;
  clockZoneLuma: number;
  polarity: 'light' | 'dark';
  scrimAlpha: number;
  accentColor: string;
}

const SAMPLE_SIZE = 32;
const MIN_CHROMA = 0.04;
const MAX_CHROMA = 0.11;
const SCRIM_LUMA_THRESHOLD = 0.68;
const SCRIM_MIN_ALPHA = 0.18;
const SCRIM_MAX_ALPHA = 0.26;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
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
  h = h * 60;
  if (h < 0) h += 360;
  return { h, s, l };
}

/**
 * 离屏 32×32 极速采样：提取低饱和主色（chroma 钳制 0.04~0.11）
 * 与中上部时钟/快捷方式区局部相对亮度（clockZoneLuma）及暗角守卫透明度。
 */
export function extractWallpaperPalette(source: HTMLCanvasElement): WallpaperPaletteMeta {
  const fallback: WallpaperPaletteMeta = {
    hue: 248,
    chroma: 0.055,
    avgLuma: 0.28,
    clockZoneLuma: 0.28,
    polarity: 'dark',
    scrimAlpha: 0,
    accentColor: 'oklch(0.740 0.055 248.0)',
  };

  try {
    const sample = document.createElement('canvas');
    sample.width = SAMPLE_SIZE;
    sample.height = SAMPLE_SIZE;
    const sctx = sample.getContext('2d', { willReadFrequently: true });
    if (!sctx) return fallback;
    sctx.drawImage(source, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    const { data } = sctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);

    const buckets = new Array<number>(12).fill(0);
    const hueSinSums = new Array<number>(12).fill(0);
    const hueCosSums = new Array<number>(12).fill(0);
    const satSums = new Array<number>(12).fill(0);
    let totalWeight = 0;
    let lumaSum = 0;
    let lumaCount = 0;
    let clockLumaSum = 0;
    let clockLumaCount = 0;

    // 屏幕中上部时钟与核心文字区 (x: ~15%–85%, y: ~12%–58%)
    for (let y = 0; y < SAMPLE_SIZE; y++) {
      const inClockY = y >= 4 && y <= 18;
      for (let x = 0; x < SAMPLE_SIZE; x++) {
        const offset = (y * SAMPLE_SIZE + x) * 4;
        if (data[offset + 3] < 200) continue;
        const r = data[offset];
        const g = data[offset + 1];
        const b = data[offset + 2];
        const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        lumaSum += luma;
        lumaCount++;
        if (inClockY && x >= 5 && x <= 26) {
          clockLumaSum += luma;
          clockLumaCount++;
        }

        const { h, s, l } = rgbToHsl(r, g, b);
        if (s < 0.12 || l < 0.1 || l > 0.9) continue;
        const idx = Math.floor(h / 30) % 12;
        const w = s * (1 - Math.abs(l - 0.5));
        const rad = (h * Math.PI) / 180;
        buckets[idx] += w;
        hueSinSums[idx] += Math.sin(rad) * w;
        hueCosSums[idx] += Math.cos(rad) * w;
        satSums[idx] += s * w;
        totalWeight += w;
      }
    }

    const avgLuma = lumaCount > 0 ? lumaSum / lumaCount : 0.28;
    const clockZoneLuma = clockLumaCount > 0 ? clockLumaSum / clockLumaCount : avgLuma;

    let hue = 248;
    let chroma = 0.045;
    if (totalWeight >= 0.4) {
      let bestIdx = 0;
      for (let i = 1; i < 12; i++) {
        if (buckets[i] > buckets[bestIdx]) bestIdx = i;
      }
      const weight = Math.max(0.0001, buckets[bestIdx]);
      let deg = (Math.atan2(hueSinSums[bestIdx], hueCosSums[bestIdx]) * 180) / Math.PI;
      if (deg < 0) deg += 360;
      hue = Math.round(deg * 10) / 10;
      const avgSat = satSums[bestIdx] / weight;
      chroma = Math.round(clamp(MIN_CHROMA + avgSat * (MAX_CHROMA - MIN_CHROMA), MIN_CHROMA, MAX_CHROMA) * 1000) / 1000;
    }

    const polarity: 'light' | 'dark' =
      clockZoneLuma >= 0.62 || avgLuma >= 0.6 ? 'light' : 'dark';
    let scrimAlpha = 0;
    if (clockZoneLuma > SCRIM_LUMA_THRESHOLD) {
      const t = clamp((clockZoneLuma - SCRIM_LUMA_THRESHOLD) / (1 - SCRIM_LUMA_THRESHOLD), 0, 1);
      scrimAlpha = Math.round((SCRIM_MIN_ALPHA + t * (SCRIM_MAX_ALPHA - SCRIM_MIN_ALPHA)) * 1000) / 1000;
    }

    return {
      hue,
      chroma,
      avgLuma: Math.round(avgLuma * 1000) / 1000,
      clockZoneLuma: Math.round(clockZoneLuma * 1000) / 1000,
      polarity,
      scrimAlpha,
      accentColor: `oklch(0.740 ${chroma.toFixed(3)} ${hue.toFixed(1)})`,
    };
  } catch {
    return fallback;
  }
}
