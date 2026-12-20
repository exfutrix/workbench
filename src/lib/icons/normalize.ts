export interface NormalizedIconResult {
  blob: Blob;
  mode: 'full-bleed' | 'framed';
  luminance: number;
  needsLightPlate: boolean;
  needsDarkPlate: boolean;
  dominantColor: string | null;
}

export interface ProportionalRect {
  dw: number;
  dh: number;
  dx: number;
  dy: number;
  scale: number;
}

export interface IconPixelAnalysis {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  bw: number;
  bh: number;
  areaFill: number;
  aspect: number;
  midEdgeOpacity: number;
  avgLum: number;
  dominantEdgeColor: string | null;
  mode: 'full-bleed' | 'framed';
  needsLightPlate: boolean;
  needsDarkPlate: boolean;
}

const OUTPUT_SIZE = 96;
const PROBE_MAX_DIM = 192;
const ALPHA_THRESHOLD = 20;

/**
 * 严格等比缩放居中矩形计算（杜绝任何非 1:1 拉伸变形）
 */
export function computeProportionalRect(
  bw: number,
  bh: number,
  canvasSize: number,
  fillRatio: number
): ProportionalRect {
  const safeW = Math.max(1, bw);
  const safeH = Math.max(1, bh);
  const target = Math.round(canvasSize * fillRatio);
  const scale = target / Math.max(safeW, safeH);
  const dw = safeW * scale;
  const dh = safeH * scale;
  const dx = (canvasSize - dw) / 2;
  const dy = (canvasSize - dh) / 2;
  return { dw, dh, dx, dy, scale };
}

function relativeLuminance(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/**
 * 纯像素分析函数：
 * - 基于非透明包围盒面积填充率（areaFill）+ 内部四边中段不透明度（midEdgeOpacity）判定
 *   full-bleed / framed，彻底避免四角透明的圆角实底 App 图标被误判为 framed
 * - 同步吸取内部四边中段主色 dominantEdgeColor 供满幅底色平滑融合
 */
export function analyzeIconPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number
): IconPixelAnalysis | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  let lumSum = 0;
  let opaquePixels = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const a = data[idx + 3];
      if (a > ALPHA_THRESHOLD) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        lumSum += relativeLuminance(data[idx], data[idx + 1], data[idx + 2]);
        opaquePixels++;
      }
    }
  }

  if (opaquePixels === 0 || maxX < minX || maxY < minY) {
    return null;
  }

  const bw = Math.max(1, maxX - minX + 1);
  const bh = Math.max(1, maxY - minY + 1);
  const areaFill = opaquePixels / (bw * bh);
  const aspect = Math.min(bw, bh) / Math.max(bw, bh);
  const avgLum = lumSum / opaquePixels;

  // 采样包围盒内部四边中段（各取中央 50% 区间，向内缩进约 4% 跳过抗锯齿边）
  const inset = Math.max(1, Math.round(Math.min(bw, bh) * 0.04));
  const xStart = Math.min(maxX, minX + Math.floor(bw * 0.25));
  const xEnd = Math.max(xStart, maxX - Math.floor(bw * 0.25));
  const yStart = Math.min(maxY, minY + Math.floor(bh * 0.25));
  const yEnd = Math.max(yStart, maxY - Math.floor(bh * 0.25));

  const topY = Math.min(maxY, minY + inset);
  const botY = Math.max(minY, maxY - inset);
  const leftX = Math.min(maxX, minX + inset);
  const rightX = Math.max(minX, maxX - inset);

  let midOpaque = 0;
  let midTotal = 0;
  const rVals: number[] = [];
  const gVals: number[] = [];
  const bVals: number[] = [];

  const samplePoint = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    midTotal++;
    if (data[idx + 3] >= 220) {
      midOpaque++;
      rVals.push(data[idx]);
      gVals.push(data[idx + 1]);
      bVals.push(data[idx + 2]);
    }
  };

  for (let x = xStart; x <= xEnd; x++) {
    samplePoint(x, topY);
    samplePoint(x, botY);
  }
  for (let y = yStart; y <= yEnd; y++) {
    samplePoint(leftX, y);
    samplePoint(rightX, y);
  }

  const midEdgeOpacity = midTotal > 0 ? midOpaque / midTotal : 0;

  let dominantEdgeColor: string | null = null;
  if (rVals.length > 0) {
    const median = (arr: number[]) => {
      const sorted = [...arr].sort((a, b) => a - b);
      return sorted[Math.floor(sorted.length / 2)];
    };
    const r = median(rVals);
    const g = median(gVals);
    const b = median(bVals);
    dominantEdgeColor = `rgb(${r}, ${g}, ${b})`;
  }

  // 面积填充率 >= 82% 且接近方形（aspect >= 0.78）且内部四边中段实底不透明 -> full-bleed
  const isFullBleed =
    areaFill >= 0.82 && aspect >= 0.78 && midEdgeOpacity >= 0.85;

  return {
    minX,
    minY,
    maxX,
    maxY,
    bw,
    bh,
    areaFill,
    aspect,
    midEdgeOpacity,
    avgLum,
    dominantEdgeColor,
    mode: isFullBleed ? 'full-bleed' : 'framed',
    needsLightPlate: !isFullBleed && avgLum < 0.28,
    needsDarkPlate: !isFullBleed && avgLum > 0.84,
  };
}

async function decodeIconBlob(blob: Blob): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  dispose: () => void;
}> {
  if (blob.type === 'image/svg+xml' || typeof createImageBitmap !== 'function') {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.decoding = 'async';
    try {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('SVG/图片解码失败'));
        img.src = objectUrl;
      });
      const w = img.naturalWidth || 96;
      const h = img.naturalHeight || 96;
      return {
        source: img,
        width: w,
        height: h,
        dispose: () => URL.revokeObjectURL(objectUrl),
      };
    } catch (err) {
      URL.revokeObjectURL(objectUrl);
      throw err;
    }
  }

  const bmp = await createImageBitmap(blob);
  return {
    source: bmp,
    width: bmp.width,
    height: bmp.height,
    dispose: () => bmp.close(),
  };
}

function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('无法导出归一化图标'))),
      'image/png'
    );
  });
}

/**
 * 离屏 Canvas 像素自动分类与严格等比光学校准
 */
export async function normalizeIconBlob(
  blob: Blob,
  options?: { minDimension?: number }
): Promise<NormalizedIconResult | null> {
  const minDim = options?.minDimension ?? 16;

  let decoded: Awaited<ReturnType<typeof decodeIconBlob>>;
  try {
    decoded = await decodeIconBlob(blob);
  } catch {
    return null;
  }

  try {
    if (decoded.width < minDim || decoded.height < minDim) {
      return null;
    }

    // Step A: 按原图真实宽高比绘制探测画布（严禁先拉成 96x96 正方形）
    const maxSrcDim = Math.max(decoded.width, decoded.height);
    const targetProbeMax = Math.max(
      OUTPUT_SIZE,
      Math.min(PROBE_MAX_DIM, maxSrcDim)
    );
    const probeScale = targetProbeMax / maxSrcDim;
    const probeW = Math.max(1, Math.round(decoded.width * probeScale));
    const probeH = Math.max(1, Math.round(decoded.height * probeScale));

    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = probeW;
    probeCanvas.height = probeH;
    const pCtx = probeCanvas.getContext('2d', { willReadFrequently: true });
    if (!pCtx) return null;

    pCtx.clearRect(0, 0, probeW, probeH);
    pCtx.drawImage(decoded.source, 0, 0, probeW, probeH);

    // Step B: 像素分析
    const imgData = pCtx.getImageData(0, 0, probeW, probeH);
    const analysis = analyzeIconPixels(imgData.data, probeW, probeH);
    if (!analysis) return null;

    // Step C: 输出 96x96 归一化画布
    const outCanvas = document.createElement('canvas');
    outCanvas.width = OUTPUT_SIZE;
    outCanvas.height = OUTPUT_SIZE;
    const oCtx = outCanvas.getContext('2d');
    if (!oCtx) return null;

    if (analysis.mode === 'full-bleed') {
      // 满幅圆角实底：吸取内部边缘主色填满容器，消除白框套彩框；前景裁切后严格等比贴合
      if (analysis.dominantEdgeColor) {
        oCtx.fillStyle = analysis.dominantEdgeColor;
        oCtx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      } else {
        oCtx.clearRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      }
      const rect = computeProportionalRect(
        analysis.bw,
        analysis.bh,
        OUTPUT_SIZE,
        1.0
      );
      oCtx.drawImage(
        probeCanvas,
        analysis.minX,
        analysis.minY,
        analysis.bw,
        analysis.bh,
        rect.dx,
        rect.dy,
        rect.dw,
        rect.dh
      );
      const outBlob = await canvasToPng(outCanvas);
      return {
        blob: outBlob,
        mode: 'full-bleed',
        luminance: analysis.avgLum,
        needsLightPlate: false,
        needsDarkPlate: false,
        dominantColor: analysis.dominantEdgeColor,
      };
    }

    // framed：透明镂空标统一光学最长边占容器 60%（严格等比，无拉伸变形）
    const rect = computeProportionalRect(
      analysis.bw,
      analysis.bh,
      OUTPUT_SIZE,
      0.6
    );
    oCtx.clearRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    oCtx.drawImage(
      probeCanvas,
      analysis.minX,
      analysis.minY,
      analysis.bw,
      analysis.bh,
      rect.dx,
      rect.dy,
      rect.dw,
      rect.dh
    );

    const outBlob = await canvasToPng(outCanvas);
    return {
      blob: outBlob,
      mode: 'framed',
      luminance: analysis.avgLum,
      needsLightPlate: analysis.needsLightPlate,
      needsDarkPlate: analysis.needsDarkPlate,
      dominantColor: analysis.dominantEdgeColor,
    };
  } catch {
    return null;
  } finally {
    decoded.dispose();
  }
}
