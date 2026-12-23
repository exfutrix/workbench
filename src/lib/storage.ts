import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  SOUND_IDS,
  createDefaultAmbientTracks,
  createDefaultState,
  matchExclusiveBrandSpec,
  matchPresetBrandSpec,
  todayIsoDate,
} from './defaults';
import type {
  AppSettings,
  CachedIconRecord,
  DailySnapshot,
  IconSize,
  IconStyle,
  ShortcutItem,
  ThemeId,
  ViewLayer,
  WorkbenchState,
} from './types';

export const STATE_KEY = 'workbench_state_v3';
export const SYNC_CREDS_KEY = 'workbench_sync_creds_v1';
export const SYNC_IDLE_FLAG_KEY = 'workbench_sync_idle_flag';
export const ICON_CACHE_PREFIX = 'icon:v2:';
export const ICON_MIGRATION_FLAG = 'workbench_icon_fix_v3';
const APPEARANCE_KEY = 'workbench_appearance_v3';
const LEGACY_STATE_KEY = 'workbench_v2_state';
const DB_NAME = 'workbench-db';
const DB_VERSION = 3;
const MAX_SNAPSHOTS = 90;
const MAX_SCRATCHPAD_LEN = 50_000;

const VALID_THEMES = new Set<ThemeId>(['atmosphere', 'paper', 'dark', 'apple']);
const SAFE_PROTOCOLS = new Set([
  'https:',
  'http:',
  'obsidian:',
  'vscode:',
  'cursor:',
  'mailto:',
]);

export interface WallpaperBlobRecord {
  id: 'raw' | 'baked';
  blob: Blob;
  blur?: number;
  dim?: number;
  updatedAt: number;
}

interface WorkbenchDB extends DBSchema {
  snapshots: {
    key: string;
    value: DailySnapshot;
  };
  iconCache: {
    key: string;
    value: CachedIconRecord;
  };
  wallpapers: {
    key: 'raw' | 'baked';
    value: WallpaperBlobRecord;
  };
}

let dbPromise: Promise<IDBPDatabase<WorkbenchDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<WorkbenchDB>> | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!dbPromise) {
    dbPromise = openDB<WorkbenchDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion, _newVersion, transaction) {
        if (!db.objectStoreNames.contains('snapshots')) {
          db.createObjectStore('snapshots', { keyPath: 'date' });
        }
        if (!db.objectStoreNames.contains('iconCache')) {
          db.createObjectStore('iconCache', { keyPath: 'key' });
        } else if (oldVersion > 0 && oldVersion < 3) {
          // 升级至 DB v3 时自动清空旧版畸变/误判图标缓存，确保重装即生效
          void transaction.objectStore('iconCache').clear();
        }
        if (!db.objectStoreNames.contains('wallpapers')) {
          db.createObjectStore('wallpapers', { keyPath: 'id' });
        }
      },
      blocking(_currentVersion, _blockedVersion, event) {
        (event.target as IDBDatabase | null)?.close();
        dbPromise = null;
      },
      terminated() {
        dbPromise = null;
      },
    }).catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}

export function isExtensionEnvironment(): boolean {
  return (
    typeof chrome !== 'undefined' &&
    Boolean(chrome.runtime && chrome.runtime.id)
  );
}

export function isExtensionStorageAvailable(): boolean {
  return (
    typeof chrome !== 'undefined' &&
    Boolean(chrome.storage && chrome.storage.local)
  );
}

export function isSafeUrl(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return SAFE_PROTOCOLS.has(parsed.protocol.toLowerCase());
  } catch {
    return false;
  }
}

export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return isSafeUrl(trimmed) ? trimmed : '';
  }
  if (/^(localhost|127\.0\.0\.1|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/|$)/i.test(trimmed)) {
    const candidate = `http://${trimmed}`;
    return isSafeUrl(candidate) ? candidate : '';
  }
  const candidate = `https://${trimmed}`;
  return isSafeUrl(candidate) ? candidate : '';
}

export function getExtensionFaviconUrl(url: string): string | null {
  if (!isExtensionEnvironment()) return null;
  if (!url.startsWith('https://') && !url.startsWith('http://')) return null;
  try {
    const favUrl = new URL(chrome.runtime.getURL('/_favicon/'));
    favUrl.searchParams.set('pageUrl', url);
    favUrl.searchParams.set('size', '64');
    return favUrl.toString();
  } catch {
    return null;
  }
}

const SAFE_OKLCH_RE = /^oklch\(\s*(0\.\d+)\s+(0\.\d+)\s+(\d+(?:\.\d+)?)\s*\)$/;
const SAFE_BADGE_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|oklch\([^;{}()]+\))$/;
const CUSTOM_CSS_STYLE_ID = 'wb-custom-css';
const MAX_CUSTOM_CSS_LEN = 32_000;

export function resolveThemeColor(
  theme: ThemeId,
  activeView: ViewLayer,
  wallpaperEnabled: boolean
): string {
  if (wallpaperEnabled) return theme === 'dark' ? '#14171f' : '#1e2636';
  if (theme === 'atmosphere') {
    return activeView === 'workspace' ? '#f3f6fb' : '#f2f6fb';
  }
  if (theme === 'paper') return '#f5f2ea';
  if (theme === 'dark') return '#0e1014';
  return '#f4f5f7';
}

export function sanitizeCustomCss(raw: string): string {
  if (typeof raw !== 'string') return '';
  return raw
    .slice(0, MAX_CUSTOM_CSS_LEN)
    .replace(/@import\b[^;\n]*;?/gi, '/* blocked @import */')
    .replace(/url\(\s*(['"]?)\s*(?:https?:|\/\/)[^)]*\)/gi, 'url()');
}

export function applyCustomCss(css: string): void {
  if (typeof document === 'undefined') return;
  const existing = document.getElementById(CUSTOM_CSS_STYLE_ID);
  if (
    typeof location !== 'undefined' &&
    location.search.includes('safemode=1')
  ) {
    existing?.remove();
    return;
  }
  const trimmed = sanitizeCustomCss(css).trim();
  if (!trimmed) {
    existing?.remove();
    return;
  }
  const styleEl =
    existing instanceof HTMLStyleElement
      ? existing
      : document.createElement('style');
  styleEl.id = CUSTOM_CSS_STYLE_ID;
  styleEl.textContent = trimmed;
  if (!existing) {
    document.head.appendChild(styleEl);
  }
}

export function applyWallpaperAccent(
  wallpaperEnabled: boolean,
  accentColor?: string | null
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const match =
    wallpaperEnabled && typeof accentColor === 'string'
      ? accentColor.trim().match(SAFE_OKLCH_RE)
      : null;

  if (!match) {
    root.style.removeProperty('--accent');
    root.style.removeProperty('--accent-hover');
    root.style.removeProperty('--accent-soft');
    return;
  }

  const l = Number(match[1]);
  const c = Number(match[2]);
  const h = Number(match[3]);
  const isDark = root.getAttribute('data-theme') === 'dark';
  const effL = isDark ? Math.max(0.72, l) : Math.min(0.46, l);
  const effC = isDark ? c : Math.min(0.145, c + 0.025);
  const hoverL = isDark ? Math.min(0.88, effL + 0.06) : Math.max(0.36, effL - 0.06);
  root.style.setProperty('--accent', `oklch(${effL.toFixed(3)} ${effC.toFixed(3)} ${h.toFixed(1)})`);
  root.style.setProperty('--accent-hover', `oklch(${hoverL.toFixed(3)} ${effC.toFixed(3)} ${h.toFixed(1)})`);
  root.style.setProperty('--accent-soft', `oklch(${effL.toFixed(3)} ${effC.toFixed(3)} ${h.toFixed(1)} / 0.16)`);
}

function updateThemeColorMeta(color: string): void {
  if (typeof document === 'undefined') return;
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!(meta instanceof HTMLMetaElement)) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', color);
}

export function syncAppearanceSnapshot(settings: AppSettings): void {
  try {
    const theme: ThemeId = VALID_THEMES.has(settings.theme)
      ? settings.theme
      : 'atmosphere';
    const iconSize: IconSize =
      settings.iconSize === 'compact' ? 'compact' : 'standard';
    const iconStyle: IconStyle =
      settings.iconStyle === 'monochrome' ? 'monochrome' : 'color';
    const activeView: ViewLayer =
      settings.activeView === 'workspace' ? 'workspace' : 'launcher';
    const wallpaperEnabled = Boolean(settings.wallpaper?.enabled);
    const wallpaperIsLight = Boolean(settings.wallpaper?.isLightImage);
    const wallpaperAccent =
      typeof settings.wallpaper?.accentColor === 'string' &&
      SAFE_OKLCH_RE.test(settings.wallpaper.accentColor.trim())
        ? settings.wallpaper.accentColor.trim()
        : null;

    const snapshot = {
      theme,
      iconSize,
      iconStyle,
      activeView,
      focusMode: Boolean(settings.focusMode),
      wallpaperEnabled,
      wallpaperIsLight,
      wallpaperAccent,
    };
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(snapshot));

    const root = document.documentElement;
    const isNewtab = root.getAttribute('data-page') === 'newtab';
    const applyWallpaper = isNewtab && wallpaperEnabled;

    root.setAttribute('data-theme', theme);
    root.setAttribute('data-icon-size', iconSize);
    root.setAttribute('data-icon-style', iconStyle);
    root.setAttribute('data-view', activeView);
    if (snapshot.focusMode) {
      root.setAttribute('data-focus-mode', 'on');
    } else {
      root.removeAttribute('data-focus-mode');
    }
    if (applyWallpaper) {
      root.setAttribute('data-wallpaper', 'on');
      root.setAttribute('data-wallpaper-tone', wallpaperIsLight ? 'light' : 'dark');
    } else {
      root.removeAttribute('data-wallpaper');
      root.removeAttribute('data-wallpaper-tone');
    }
    const bgMap: Record<ThemeId, string> = {
      atmosphere: '#f5f8fc',
      paper: '#f5f2ea',
      dark: '#0e1014',
      apple: '#f4f5f7',
    };
    root.style.backgroundColor = applyWallpaper
      ? wallpaperIsLight
        ? '#e4ebf3'
        : theme === 'dark'
          ? '#14171f'
          : '#1e2636'
      : bgMap[theme];
    root.style.colorScheme = theme === 'dark' ? 'dark' : 'light';
    updateThemeColorMeta(resolveThemeColor(theme, activeView, applyWallpaper));
    applyWallpaperAccent(applyWallpaper, wallpaperAccent);
    applyCustomCss(settings.customCss || '');
  } catch {
    // 忽略隐私模式下 localStorage 限制
  }
}

function hydrateState(raw: unknown): WorkbenchState {
  const defaults = createDefaultState();
  if (!raw || typeof raw !== 'object') return defaults;

  const src = raw as Partial<
    Omit<WorkbenchState, 'shortcuts' | 'settings'>
  > & {
    version?: number;
    shortcuts?: Array<Partial<ShortcutItem> & { key?: string }>;
    settings?: Partial<AppSettings>;
  };

  const groups =
    Array.isArray(src.groups) && src.groups.length > 0
      ? src.groups.map((g, idx) => ({
          id: String(g.id || `grp-${idx}`),
          name: String(g.name || '分组'),
          order: typeof g.order === 'number' ? g.order : idx,
        }))
      : defaults.groups;

  const defaultGroupIds = new Set(groups.map((g) => g.id));
  const folders = Array.isArray(src.folders)
    ? src.folders.filter((f) => f && typeof f.id === 'string')
    : [];
  const validFolderIds = new Set(folders.map((f) => f.id));

  const shortcuts: ShortcutItem[] = Array.isArray(src.shortcuts)
    ? src.shortcuts
        .filter((s) => s && typeof s.url === 'string' && isSafeUrl(s.url))
        .map((s, idx) => {
          const title = String(s.title || s.url || '未命名');
          const url = String(s.url);
          const id = String(s.id || `sc-${idx}-${Date.now()}`);
          const exclusive = matchExclusiveBrandSpec({ id, title, url });
          const hasValidV2Cache =
            !exclusive &&
            typeof s.iconCacheKey === 'string' &&
            s.iconCacheKey.startsWith(ICON_CACHE_PREFIX);
          const folderId =
            typeof s.folderId === 'string' && validFolderIds.has(s.folderId)
              ? s.folderId
              : null;

          return {
            id,
            groupId:
              s.groupId && defaultGroupIds.has(s.groupId)
                ? s.groupId
                : groups[0].id,
            folderId,
              title,
              url,
              altUrl: typeof s.altUrl === 'string' ? s.altUrl : '',
              alias: String(s.alias ?? s.key ?? '').trim().toLowerCase(),
              isSearchTemplate: Boolean(
                s.isSearchTemplate || (s.url && s.url.includes('%s'))
              ),
              iconMode: exclusive
                ? 'builtin'
                : s.iconMode === 'builtin' ||
                    s.iconMode === 'auto' ||
                    s.iconMode === 'cover' ||
                    s.iconMode === 'badge'
                  ? s.iconMode
                  : 'badge',
              builtinIcon: exclusive ? exclusive.builtinIcon : s.builtinIcon,
              // 自动剥离旧版 v1 图标缓存键，并强锁 PeakTome / SupportOps-Agent 内置图标
              iconCacheKey: hasValidV2Cache ? s.iconCacheKey : undefined,
              normalizedMode:
                hasValidV2Cache &&
                (s.normalizedMode === 'full-bleed' || s.normalizedMode === 'framed')
                  ? s.normalizedMode
                  : undefined,
              iconNeedsLightPlate: exclusive ? false : Boolean(s.iconNeedsLightPlate),
              iconNeedsDarkPlate: exclusive ? false : Boolean(s.iconNeedsDarkPlate),
              badgeColor: exclusive
                ? exclusive.badgeColor
                : typeof s.badgeColor === 'string' &&
                    SAFE_BADGE_COLOR_RE.test(s.badgeColor.trim())
                  ? s.badgeColor.trim()
                  : '#2d5a4c',
              badgeText: exclusive
                ? exclusive.badgeText
                : String(s.badgeText || s.title?.slice(0, 2) || 'WB')
                    .slice(0, 2)
                    .toUpperCase(),
              keywords: Array.isArray(s.keywords)
                ? s.keywords.map((k) => String(k))
                : [],
              visitTimestamps: Array.isArray(s.visitTimestamps)
                ? s.visitTimestamps.filter((t) => typeof t === 'number').slice(-50)
                : [],
              visitCount:
                typeof s.visitCount === 'number' ? s.visitCount : 0,
              lastVisitedAt:
                typeof s.lastVisitedAt === 'number' ? s.lastVisitedAt : null,
              order: typeof s.order === 'number' ? s.order : idx,
              pinnedToDock:
                typeof s.pinnedToDock === 'boolean' ? s.pinnedToDock : undefined,
            };
          })
      : defaults.shortcuts;

  const settingsSrc: Partial<AppSettings> = src.settings ?? {};
  const theme: ThemeId = VALID_THEMES.has(settingsSrc.theme as ThemeId)
    ? (settingsSrc.theme as ThemeId)
    : defaults.settings.theme;

  return {
    version: 3,
    milestone: {
      title: String(src.milestone?.title || defaults.milestone.title),
      targetDate: String(
        src.milestone?.targetDate || defaults.milestone.targetDate
      ),
      startDate: String(
        src.milestone?.startDate || defaults.milestone.startDate
      ),
    },
    dailyFocus: typeof src.dailyFocus === 'string' ? src.dailyFocus : '',
    scratchpad:
      typeof src.scratchpad === 'string'
        ? src.scratchpad.slice(0, MAX_SCRATCHPAD_LEN)
        : '',
    groups,
    folders,
    shortcuts,
    todos: Array.isArray(src.todos)
      ? src.todos.map((t, idx) => ({
          id: String(t.id || `td-${idx}-${Date.now()}`),
          text: String(t.text || ''),
          done: Boolean(t.done),
          createdAt:
            typeof t.createdAt === 'number' ? t.createdAt : Date.now(),
        }))
      : defaults.todos,
    snippets: Array.isArray(src.snippets)
      ? src.snippets.map((sn, idx) => ({
          id: String(sn.id || `sn-${idx}-${Date.now()}`),
          label: String(sn.label || '命令'),
          command: String(sn.command || ''),
          kind: sn.kind === 'prompt' ? 'prompt' : 'command',
        }))
      : defaults.snippets,
    settings: {
      theme,
      iconSize:
        settingsSrc.iconSize === 'compact' ? 'compact' : 'standard',
      iconStyle:
        settingsSrc.iconStyle === 'monochrome' ? 'monochrome' : 'color',
      activeView:
        settingsSrc.activeView === 'workspace' ? 'workspace' : 'launcher',
      focusMode: Boolean(settingsSrc.focusMode),
      defaultEngine:
        settingsSrc.defaultEngine === 'bing' ||
        settingsSrc.defaultEngine === 'baidu' ||
        settingsSrc.defaultEngine === 'duckduckgo'
          ? settingsSrc.defaultEngine
          : 'google',
      activeGroupId:
        typeof settingsSrc.activeGroupId === 'string'
          ? settingsSrc.activeGroupId
          : 'all',
      lastPopupGroupId:
        typeof settingsSrc.lastPopupGroupId === 'string' &&
        defaultGroupIds.has(settingsSrc.lastPopupGroupId)
          ? settingsSrc.lastPopupGroupId
          : groups[0].id,
      closeTabsAfterArchive: Boolean(settingsSrc.closeTabsAfterArchive),
      obsidian: {
        vault: String(settingsSrc.obsidian?.vault || ''),
        dailyPath: String(settingsSrc.obsidian?.dailyPath || ''),
      },
      wallpaper: {
        enabled: Boolean(settingsSrc.wallpaper?.enabled),
        blur:
          typeof settingsSrc.wallpaper?.blur === 'number'
            ? Math.max(0, Math.min(16, settingsSrc.wallpaper.blur))
            : 0,
        dim:
          typeof settingsSrc.wallpaper?.dim === 'number'
            ? Math.max(0, Math.min(45, settingsSrc.wallpaper.dim))
            : 18,
        updatedAt:
          typeof settingsSrc.wallpaper?.updatedAt === 'number'
            ? settingsSrc.wallpaper.updatedAt
            : null,
        accentColor:
          typeof settingsSrc.wallpaper?.accentColor === 'string' &&
          SAFE_OKLCH_RE.test(settingsSrc.wallpaper.accentColor.trim())
            ? settingsSrc.wallpaper.accentColor.trim()
            : null,
        isLightImage: Boolean(settingsSrc.wallpaper?.isLightImage),
      },
      servicePanelCollapsed: Boolean(settingsSrc.servicePanelCollapsed),
      customCss:
        typeof settingsSrc.customCss === 'string'
          ? sanitizeCustomCss(settingsSrc.customCss)
          : '',
      githubUsername:
        typeof settingsSrc.githubUsername === 'string'
          ? settingsSrc.githubUsername.trim().replace(/^@/, '').slice(0, 39)
          : '',
      showSearchByDefault: Boolean(settingsSrc.showSearchByDefault),
      greetingName:
        typeof settingsSrc.greetingName === 'string'
          ? settingsSrc.greetingName.trim().slice(0, 24)
          : '',
      ambientSound: (() => {
        const raw = settingsSrc.ambientSound as
          | {
              muted?: boolean;
              tracks?: Partial<Record<string, unknown>>;
              preset?: string;
              volume?: number;
            }
          | undefined;
        const tracks = createDefaultAmbientTracks();
        if (raw?.tracks && typeof raw.tracks === 'object') {
          for (const id of SOUND_IDS) {
            const v = raw.tracks[id];
            if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
              tracks[id] = Math.max(0.05, Math.min(1, v));
            }
          }
        } else if (raw?.preset === 'rain') {
          const legacyVol =
            typeof raw.volume === 'number' && Number.isFinite(raw.volume)
              ? Math.max(0.05, Math.min(1, raw.volume))
              : 0.45;
          tracks['light-rain'] = legacyVol;
        }
        return {
          muted: Boolean(raw?.muted),
          tracks,
        };
      })(),
    },
    updatedAt: typeof src.updatedAt === 'number' ? src.updatedAt : Date.now(),
  };
}

export function cloneState(state: WorkbenchState): WorkbenchState {
  return JSON.parse(JSON.stringify(state)) as WorkbenchState;
}

export async function loadState(): Promise<WorkbenchState> {
  try {
    if (isExtensionStorageAvailable()) {
      const result = await chrome.storage.local.get(STATE_KEY);
      if (result && result[STATE_KEY]) {
        return hydrateState(result[STATE_KEY]);
      }
    }

    const raw = localStorage.getItem(STATE_KEY);
    if (raw) {
      return hydrateState(JSON.parse(raw));
    }

    // 自动兼容迁移旧版 v2 数据
    const legacyRaw = localStorage.getItem(LEGACY_STATE_KEY);
    if (legacyRaw) {
      return hydrateState(JSON.parse(legacyRaw));
    }
  } catch {
    // 读取失败时回退默认数据
  }

  return createDefaultState();
}

export async function saveState(state: WorkbenchState): Promise<void> {
  const plain = cloneState(state);
  syncAppearanceSnapshot(plain.settings);

  try {
    if (isExtensionStorageAvailable()) {
      await chrome.storage.local.set({ [STATE_KEY]: plain });
    } else {
      localStorage.setItem(STATE_KEY, JSON.stringify(plain));
    }
  } catch {
    // 回退尝试 localStorage，保证不抛未捕获异常
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(plain));
    } catch {
      // 忽略配额限制
    }
  }
}

export async function saveDailySnapshot(state: WorkbenchState): Promise<void> {
  const dbP = getDb();
  if (!dbP) return;
  try {
    const db = await dbP;
    const date = todayIsoDate();
    const record: DailySnapshot = {
      date,
      savedAt: Date.now(),
      state: cloneState(state),
    };
    await db.put('snapshots', record);

    const keys = (await db.getAllKeys('snapshots')).sort();
    if (keys.length > MAX_SNAPSHOTS) {
      const toDelete = keys.slice(0, keys.length - MAX_SNAPSHOTS);
      const tx = db.transaction('snapshots', 'readwrite');
      for (const k of toDelete) {
        await tx.store.delete(k);
      }
      await tx.done;
    }
  } catch {
    // IndexedDB 不可用时不影响主流程
  }
}

export async function listSnapshots(): Promise<
  Array<{ date: string; savedAt: number; shortcutCount: number }>
> {
  const dbP = getDb();
  if (!dbP) return [];
  try {
    const db = await dbP;
    const all = await db.getAll('snapshots');
    return all
      .map((item) => ({
        date: item.date,
        savedAt: item.savedAt,
        shortcutCount: item.state.shortcuts.length,
      }))
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch {
    return [];
  }
}

export async function getSnapshot(date: string): Promise<WorkbenchState | null> {
  const dbP = getDb();
  if (!dbP) return null;
  try {
    const db = await dbP;
    const item = await db.get('snapshots', date);
    return item ? hydrateState(item.state) : null;
  } catch {
    return null;
  }
}

export async function getCachedIcon(key: string): Promise<CachedIconRecord | null> {
  const dbP = getDb();
  if (!dbP) return null;
  try {
    const db = await dbP;
    const item = await db.get('iconCache', key);
    if (!item || !(item.blob instanceof Blob)) return null;
    return item;
  } catch {
    return null;
  }
}

export async function putCachedIcon(record: CachedIconRecord): Promise<void> {
  const dbP = getDb();
  if (!dbP) return;
  try {
    const db = await dbP;
    await db.put('iconCache', record);
  } catch {
    // 忽略 IndexedDB 写入异常
  }
}

export async function deleteCachedIcon(key: string): Promise<void> {
  const dbP = getDb();
  if (!dbP) return;
  try {
    const db = await dbP;
    await db.delete('iconCache', key);
  } catch {
    // 忽略异常
  }
}

export async function getIconCacheCount(): Promise<number> {
  const dbP = getDb();
  if (!dbP) return 0;
  try {
    const db = await dbP;
    return await db.count('iconCache');
  } catch {
    return 0;
  }
}

/**
 * 清理旧版本（非 icon:v2: 前缀）的 IndexedDB 图标脏缓存
 */
export async function purgeLegacyIconCache(): Promise<number> {
  const dbP = getDb();
  if (!dbP) return 0;
  try {
    const db = await dbP;
    const keys = await db.getAllKeys('iconCache');
    const stale = keys.filter(
      (k) => typeof k !== 'string' || !k.startsWith(ICON_CACHE_PREFIX)
    );
    if (stale.length === 0) return 0;
    const tx = db.transaction('iconCache', 'readwrite');
    for (const k of stale) {
      await tx.store.delete(k);
    }
    await tx.done;
    return stale.length;
  } catch {
    return 0;
  }
}

/**
 * 恢复 10 个预置条目的专属满幅品牌 Squircle 图标，修复历史同域撞标覆盖
 */
export function restorePresetBrandIcons(state: WorkbenchState): boolean {
  let changed = false;
  for (const sc of state.shortcuts) {
    const spec = matchPresetBrandSpec(sc);
    if (!spec) continue;

    if (
      sc.builtinIcon !== spec.builtinIcon ||
      sc.iconMode !== 'builtin' ||
      sc.badgeColor !== spec.badgeColor ||
      sc.iconCacheKey !== undefined
    ) {
      sc.builtinIcon = spec.builtinIcon;
      sc.iconMode = 'builtin';
      sc.badgeColor = spec.badgeColor;
      sc.badgeText = spec.badgeText;
      sc.iconCacheKey = undefined;
      sc.normalizedMode = undefined;
      sc.iconNeedsLightPlate = false;
      sc.iconNeedsDarkPlate = false;
      changed = true;
    }
  }
  return changed;
}

export async function getWallpaperBlob(
  id: 'raw' | 'baked'
): Promise<WallpaperBlobRecord | null> {
  const dbP = getDb();
  if (!dbP) return null;
  try {
    const db = await dbP;
    const item = await db.get('wallpapers', id);
    if (!item || !(item.blob instanceof Blob)) return null;
    return item;
  } catch {
    return null;
  }
}

export async function purgeOrphanIconCache(
  validKeys: Set<string>
): Promise<number> {
  const dbP = getDb();
  if (!dbP) return 0;
  try {
    const db = await dbP;
    const keys = await db.getAllKeys('iconCache');
    let removed = 0;
    const tx = db.transaction('iconCache', 'readwrite');
    for (const k of keys) {
      if (typeof k === 'string' && !validKeys.has(k)) {
        await tx.store.delete(k);
        removed++;
      }
    }
    await tx.done;
    return removed;
  } catch {
    return 0;
  }
}

export async function putWallpaperBlob(record: WallpaperBlobRecord): Promise<boolean> {
  const dbP = getDb();
  if (!dbP) return false;
  try {
    const db = await dbP;
    await db.put('wallpapers', record);
    return true;
  } catch {
    return false;
  }
}

export async function clearWallpaperBlobs(): Promise<void> {
  const dbP = getDb();
  if (!dbP) return;
  try {
    const db = await dbP;
    const tx = db.transaction('wallpapers', 'readwrite');
    await tx.store.delete('raw');
    await tx.store.delete('baked');
    await tx.done;
  } catch {
    // 忽略异常
  }
}

export async function estimateStorageUsage(): Promise<{
  usageBytes: number | null;
  quotaBytes: number | null;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return { usageBytes: null, quotaBytes: null };
  }
  try {
    const est = await navigator.storage.estimate();
    return {
      usageBytes: typeof est.usage === 'number' ? est.usage : null,
      quotaBytes: typeof est.quota === 'number' ? est.quota : null,
    };
  } catch {
    return { usageBytes: null, quotaBytes: null };
  }
}

export { hydrateState };
