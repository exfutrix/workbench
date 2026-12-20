import { isExtensionEnvironment } from './storage';

export type ServiceHealth = 'idle' | 'checking' | 'up' | 'down';

export interface GithubActivityDay {
  date: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface GithubActivitySummary {
  username: string;
  total: number;
  days: GithubActivityDay[];
  updatedAt: number;
}

const GH_CACHE_KEY = 'workbench_gh_activity_v2';
const GH_CACHE_TTL_MS = 30 * 60 * 1000;
const GH_ERROR_COOLDOWN_MS = 15 * 60 * 1000;
const GH_USERNAME_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;
const PROBE_TIMEOUT_MS = 1500;
const PROBE_CONCURRENCY = 3;

interface StoredGithubCache {
  username: string;
  summary: GithubActivitySummary | null;
  cooldownUntil?: number;
}

export function isLocalServiceUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local')
    ) {
      return true;
    }
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const a = Number(ipv4[1]);
      const b = Number(ipv4[2]);
      if (a === 127 || a === 10) return true;
      if (a === 192 && b === 168) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function probeSingleService(
  url: string,
  outerSignal?: AbortSignal
): Promise<ServiceHealth> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  const onOuterAbort = () => controller.abort();
  if (outerSignal) {
    if (outerSignal.aborted) {
      clearTimeout(timer);
      return 'down';
    }
    outerSignal.addEventListener('abort', onOuterAbort, { once: true });
  }
  try {
    await fetch(url, {
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    return 'up';
  } catch {
    return 'down';
  } finally {
    clearTimeout(timer);
    if (outerSignal) outerSignal.removeEventListener('abort', onOuterAbort);
  }
}

export async function probeLocalServices(
  targets: Array<{ id: string; url: string }>,
  outerSignal?: AbortSignal
): Promise<Record<string, ServiceHealth>> {
  const result: Record<string, ServiceHealth> = {};
  if (targets.length === 0) return result;

  // 静态演示环境（dist-web）跳过混合内容探测，避免控制台出现无意义红字报错
  if (!isExtensionEnvironment()) {
    for (const t of targets) {
      result[t.id] = 'down';
    }
    return result;
  }

  let cursor = 0;
  const workerCount = Math.min(PROBE_CONCURRENCY, targets.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < targets.length) {
      if (outerSignal?.aborted) break;
      const idx = cursor++;
      const target = targets[idx];
      result[target.id] = await probeSingleService(target.url, outerSignal);
    }
  });
  await Promise.all(workers);
  return result;
}

function localIsoDay(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isValidSummary(
  parsed: unknown,
  expectedUser: string
): parsed is GithubActivitySummary {
  if (!parsed || typeof parsed !== 'object') return false;
  const s = parsed as GithubActivitySummary;
  if (
    typeof s.username !== 'string' ||
    s.username.toLowerCase() !== expectedUser.toLowerCase() ||
    typeof s.updatedAt !== 'number' ||
    s.updatedAt > Date.now() + 60_000 ||
    !Array.isArray(s.days) ||
    s.days.length !== 14
  ) {
    return false;
  }
  const today = localIsoDay(new Date());
  if (s.days[13]?.date !== today) return false;
  const seen = new Set<string>();
  for (const d of s.days) {
    if (
      !d ||
      typeof d.date !== 'string' ||
      seen.has(d.date) ||
      typeof d.count !== 'number' ||
      ![0, 1, 2, 3, 4].includes(d.level)
    ) {
      return false;
    }
    seen.add(d.date);
  }
  return true;
}

function readGithubCache(username: string): StoredGithubCache | null {
  try {
    const raw = localStorage.getItem(GH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredGithubCache;
    if (
      !parsed ||
      typeof parsed.username !== 'string' ||
      parsed.username.toLowerCase() !== username.toLowerCase()
    ) {
      return null;
    }
    return {
      username: parsed.username,
      summary: isValidSummary(parsed.summary, username) ? parsed.summary : null,
      cooldownUntil:
        typeof parsed.cooldownUntil === 'number' &&
        parsed.cooldownUntil <= Date.now() + GH_ERROR_COOLDOWN_MS * 2
          ? parsed.cooldownUntil
          : undefined,
    };
  } catch {
    return null;
  }
}

function writeGithubCache(record: StoredGithubCache): void {
  try {
    localStorage.setItem(GH_CACHE_KEY, JSON.stringify(record));
  } catch {
    // 忽略配额或隐私模式限制
  }
}

interface GithubPublicEvent {
  type?: string;
  created_at?: string;
  payload?: {
    size?: number;
    commits?: unknown[];
  };
}

export async function fetchGithub14DayActivity(
  rawUsername: string,
  outerSignal?: AbortSignal
): Promise<GithubActivitySummary | null> {
  const username = rawUsername.trim().replace(/^@/, '').slice(0, 39);
  if (!username || !GH_USERNAME_RE.test(username)) return null;

  const cacheRec = readGithubCache(username);
  const cached = cacheRec?.summary ?? null;
  const nowMs = Date.now();
  if (cached && nowMs - cached.updatedAt < GH_CACHE_TTL_MS) {
    return cached;
  }
  if (cacheRec?.cooldownUntil && nowMs < cacheRec.cooldownUntil) {
    return cached;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return cached;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  const onOuterAbort = () => controller.abort();
  if (outerSignal) {
    if (outerSignal.aborted) {
      clearTimeout(timer);
      return cached;
    }
    outerSignal.addEventListener('abort', onOuterAbort, { once: true });
  }

  try {
    const res = await fetch(
      `https://api.github.com/users/${encodeURIComponent(username)}/events/public?per_page=30`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
        },
        signal: controller.signal,
      }
    );
    if (!res.ok) {
      if (res.status === 403 || res.status === 404 || res.status === 429) {
        writeGithubCache({
          username,
          summary: cached,
          cooldownUntil: Date.now() + GH_ERROR_COOLDOWN_MS,
        });
      }
      return cached;
    }
    const events = (await res.json()) as GithubPublicEvent[];
    if (!Array.isArray(events)) {
      return cached;
    }

    const counts = new Map<string, number>();
    const dayKeys: string[] = [];
    const now = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = localIsoDay(d);
      dayKeys.push(key);
      counts.set(key, 0);
    }

    for (const ev of events) {
      if (!ev?.created_at) continue;
      const dt = new Date(ev.created_at);
      if (Number.isNaN(dt.getTime())) continue;
      const key = localIsoDay(dt);
      if (!counts.has(key)) continue;
      const delta =
        ev.type === 'PushEvent'
          ? Math.max(
              1,
              typeof ev.payload?.size === 'number'
                ? ev.payload.size
                : Array.isArray(ev.payload?.commits)
                  ? ev.payload.commits.length
                  : 1
            )
          : 1;
      counts.set(key, (counts.get(key) ?? 0) + delta);
    }

    const maxCount = Math.max(0, ...dayKeys.map((k) => counts.get(k) ?? 0));
    const days: GithubActivityDay[] = dayKeys.map((date) => {
      const count = counts.get(date) ?? 0;
      let level: 0 | 1 | 2 | 3 | 4 = 0;
      if (count > 0 && maxCount > 0) {
        const ratio = count / maxCount;
        if (ratio >= 0.75) level = 4;
        else if (ratio >= 0.5) level = 3;
        else if (ratio >= 0.25) level = 2;
        else level = 1;
      }
      return { date, count, level };
    });

    const total = days.reduce((acc, d) => acc + d.count, 0);
    const summary: GithubActivitySummary = {
      username,
      total,
      days,
      updatedAt: Date.now(),
    };
    writeGithubCache({ username, summary });
    return summary;
  } catch {
    return cached;
  } finally {
    clearTimeout(timer);
    if (outerSignal) outerSignal.removeEventListener('abort', onOuterAbort);
  }
}
