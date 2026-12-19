import { matchExclusiveBrandSpec } from '../defaults';
import {
  getCachedIcon,
  getExtensionFaviconUrl,
  putCachedIcon,
} from '../storage';
import type { ThemeId } from '../types';
import { generateOklchBadge } from './badge';
import { extractHostname, lookupCatalogIconUrls } from './catalog';
import { normalizeIconBlob } from './normalize';

export interface PipelineIconResult {
  iconCacheKey?: string;
  normalizedMode?: 'full-bleed' | 'framed';
  iconNeedsLightPlate: boolean;
  iconNeedsDarkPlate: boolean;
  badgeColor: string;
  badgeText: string;
  sourceTier: 1 | 2 | 3 | 4;
}

export const ICON_CACHE_PREFIX = 'icon:v2:';

const memoryObjectUrls = new Map<string, string>();
const inflightLoads = new Map<string, Promise<string | null>>();

async function fetchWithTimeout(
  url: string,
  timeoutMs = 4500
): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      credentials: 'omit',
    });
    if (!res.ok) return null;
    return res;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function makeCacheKey(rawUrl: string, itemId?: string): string {
  // 优先按条目 ID 隔离缓存键，杜绝 github.com 等同域名下不同仓库互撞覆盖
  if (itemId) {
    return `${ICON_CACHE_PREFIX}${itemId}`;
  }
  try {
    const u = new URL(rawUrl);
    const cleanPath = u.pathname.replace(/\/+$/, '').toLowerCase();
    return `${ICON_CACHE_PREFIX}url:${u.origin.toLowerCase()}${cleanPath}`;
  } catch {
    const host = extractHostname(rawUrl);
    return `${ICON_CACHE_PREFIX}${host || rawUrl.slice(0, 64)}`;
  }
}

/**
 * 读取 IndexedDB 中已归一化的本地图标为 ObjectURL（严格零外网请求，自动忽略旧版 v1 键）
 */
export async function resolveCachedIconUrl(key: string): Promise<{
  url: string;
  mode: 'full-bleed' | 'framed';
  needsLightPlate: boolean;
  needsDarkPlate: boolean;
} | null> {
  if (!key || !key.startsWith(ICON_CACHE_PREFIX)) return null;
  const cached = await getCachedIcon(key);
  if (!cached) return null;

  let objUrl = memoryObjectUrls.get(key);
  if (!objUrl) {
    objUrl = URL.createObjectURL(cached.blob);
    memoryObjectUrls.set(key, objUrl);
  }
  return {
    url: objUrl,
    mode: cached.mode,
    needsLightPlate: cached.needsLightPlate,
    needsDarkPlate: cached.needsDarkPlate,
  };
}

export async function getCachedIconObjectUrl(key: string): Promise<string | null> {
  const existing = memoryObjectUrls.get(key);
  if (existing) return existing;
  const pending = inflightLoads.get(key);
  if (pending) return pending;

  const task = (async () => {
    const info = await resolveCachedIconUrl(key);
    return info ? info.url : null;
  })();
  inflightLoads.set(key, task);
  try {
    return await task;
  } finally {
    inflightLoads.delete(key);
  }
}

export function invalidateIconMemoryUrl(key: string): void {
  const prev = memoryObjectUrls.get(key);
  if (prev) {
    URL.revokeObjectURL(prev);
    memoryObjectUrls.delete(key);
  }
}

/**
 * 四级图标获取 + 像素归一化管线：
 * 仅在新增条目或用户手动刷新图标时触发，严禁首屏自动调用。
 *
 * Tier 1: Top 65+ 域名映射 -> jsDelivr dashboard-icons / selfh.st SVG
 * Tier 2: Chrome MV3 本地 /_favicon/
 * Tier 3: CORS 友好的高清兜底 icon.horse（拦截 404 与 16px 灰地球占位）
 * Tier 4: 确定性 OKLCH 字母徽章
 */
export async function fetchAndNormalizeIcon(
  rawUrl: string,
  title: string,
  theme: ThemeId,
  itemId?: string
): Promise<PipelineIconResult> {
  const exclusive = matchExclusiveBrandSpec({ id: itemId, title, url: rawUrl });
  if (exclusive) {
    return {
      iconNeedsLightPlate: false,
      iconNeedsDarkPlate: false,
      badgeColor: exclusive.badgeColor,
      badgeText: exclusive.badgeText,
      sourceTier: 4,
    };
  }

  const fallback = generateOklchBadge(rawUrl, title);
  const host = extractHostname(rawUrl);
  const cacheKey = makeCacheKey(rawUrl, itemId);

  // Tier 1: 内置 Top 65+ jsDelivr SVG 矢量图标
  const tier1Urls = lookupCatalogIconUrls(rawUrl, theme);
  for (const svgUrl of tier1Urls) {
    const res = await fetchWithTimeout(svgUrl, 4000);
    if (!res) continue;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('svg') && !contentType.includes('image')) {
      continue;
    }
    const rawText = await res.text();
    if (!rawText.includes('<svg')) continue;
    const svgBlob = new Blob([rawText], { type: 'image/svg+xml' });
    const normalized = await normalizeIconBlob(svgBlob, { minDimension: 16 });
    if (!normalized) continue;

    invalidateIconMemoryUrl(cacheKey);
    await putCachedIcon({
      key: cacheKey,
      blob: normalized.blob,
      mode: normalized.mode,
      luminance: normalized.luminance,
      needsLightPlate: normalized.needsLightPlate,
      needsDarkPlate: normalized.needsDarkPlate,
      sourceTier: 1,
      updatedAt: Date.now(),
    });
    return {
      iconCacheKey: cacheKey,
      normalizedMode: normalized.mode,
      iconNeedsLightPlate: normalized.needsLightPlate,
      iconNeedsDarkPlate: normalized.needsDarkPlate,
      badgeColor: fallback.badgeColor,
      badgeText: fallback.badgeText,
      sourceTier: 1,
    };
  }

  // Tier 2: 扩展环境本地 MV3 /_favicon/
  const extFavUrl = getExtensionFaviconUrl(rawUrl);
  if (extFavUrl) {
    const res = await fetchWithTimeout(extFavUrl, 2000);
    if (res) {
      const blob = await res.blob();
      if (blob.type.startsWith('image/') && blob.size > 200) {
        const normalized = await normalizeIconBlob(blob, { minDimension: 20 });
        if (normalized) {
          invalidateIconMemoryUrl(cacheKey);
          await putCachedIcon({
            key: cacheKey,
            blob: normalized.blob,
            mode: normalized.mode,
            luminance: normalized.luminance,
            needsLightPlate: normalized.needsLightPlate,
            needsDarkPlate: normalized.needsDarkPlate,
            sourceTier: 2,
            updatedAt: Date.now(),
          });
          return {
            iconCacheKey: cacheKey,
            normalizedMode: normalized.mode,
            iconNeedsLightPlate: normalized.needsLightPlate,
            iconNeedsDarkPlate: normalized.needsDarkPlate,
            badgeColor: fallback.badgeColor,
            badgeText: fallback.badgeText,
            sourceTier: 2,
          };
        }
      }
    }
  }

  // Tier 3: icon.horse CORS 兜底（校验响应类型与 >=24px，拦截 16px 灰地球）
  if (
    host &&
    host !== 'localhost' &&
    !/^\d{1,3}(\.\d{1,3}){3}$/.test(host) &&
    rawUrl.startsWith('http')
  ) {
    const res = await fetchWithTimeout(
      `https://icon.horse/icon/${encodeURIComponent(host)}`,
      4500
    );
    if (res) {
      const ct = res.headers.get('content-type') || '';
      if (ct.startsWith('image/')) {
        const blob = await res.blob();
        if (blob.size > 300) {
          const normalized = await normalizeIconBlob(blob, { minDimension: 24 });
          if (normalized) {
            invalidateIconMemoryUrl(cacheKey);
            await putCachedIcon({
              key: cacheKey,
              blob: normalized.blob,
              mode: normalized.mode,
              luminance: normalized.luminance,
              needsLightPlate: normalized.needsLightPlate,
              needsDarkPlate: normalized.needsDarkPlate,
              sourceTier: 3,
              updatedAt: Date.now(),
            });
            return {
              iconCacheKey: cacheKey,
              normalizedMode: normalized.mode,
              iconNeedsLightPlate: normalized.needsLightPlate,
              iconNeedsDarkPlate: normalized.needsDarkPlate,
              badgeColor: fallback.badgeColor,
              badgeText: fallback.badgeText,
              sourceTier: 3,
            };
          }
        }
      }
    }
  }

  // Tier 4: 确定性 OKLCH 字母徽章
  return {
    iconNeedsLightPlate: false,
    iconNeedsDarkPlate: false,
    badgeColor: fallback.badgeColor,
    badgeText: fallback.badgeText,
    sourceTier: 4,
  };
}
