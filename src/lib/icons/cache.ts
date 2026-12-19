import { getCachedIcon } from '../storage';

export const ICON_CACHE_PREFIX = 'icon:v2:';

const memoryObjectUrls = new Map<string, string>();
const inflightLoads = new Map<string, Promise<string | null>>();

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
