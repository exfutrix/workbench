import { isExtensionEnvironment } from './storage';
import type { OpenTabInfo, PaletteItem } from './types';

export interface TeleportPermissionState {
  supported: boolean;
  tabs: boolean;
  bookmarks: boolean;
  allGranted: boolean;
}

const EMPTY_PERM: TeleportPermissionState = {
  supported: false,
  tabs: false,
  bookmarks: false,
  allGranted: false,
};

function hasPermissionsApi(): boolean {
  return (
    isExtensionEnvironment() &&
    typeof chrome !== 'undefined' &&
    typeof chrome.permissions?.contains === 'function'
  );
}

export async function getTeleportPermissionState(): Promise<TeleportPermissionState> {
  if (!hasPermissionsApi()) return { ...EMPTY_PERM };
  try {
    const [tabs, bookmarks] = await Promise.all([
      chrome.permissions.contains({ permissions: ['tabs'] }),
      chrome.permissions.contains({ permissions: ['bookmarks'] }),
    ]);
    return {
      supported: true,
      tabs: Boolean(tabs),
      bookmarks: Boolean(bookmarks),
      allGranted: Boolean(tabs && bookmarks),
    };
  } catch {
    return { ...EMPTY_PERM };
  }
}

export async function requestTeleportPermissions(): Promise<TeleportPermissionState> {
  if (
    !hasPermissionsApi() ||
    typeof chrome.permissions?.request !== 'function'
  ) {
    return { ...EMPTY_PERM };
  }
  try {
    await chrome.permissions.request({
      permissions: ['tabs', 'bookmarks'],
    });
  } catch {
    // 忽略用户取消或受限上下文异常
  }
  return getTeleportPermissionState();
}

export async function queryAuthorizedOpenTabs(
  skipPermCheck = false
): Promise<OpenTabInfo[]> {
  if (!hasPermissionsApi() || typeof chrome.tabs?.query !== 'function') {
    return [];
  }
  try {
    if (!skipPermCheck) {
      const granted = await chrome.permissions.contains({ permissions: ['tabs'] });
      if (!granted) return [];
    }
    const [currentTab, allTabs] = await Promise.all([
      chrome.tabs.getCurrent?.().catch(() => undefined) ?? Promise.resolve(undefined),
      chrome.tabs.query({}),
    ]);
    const currentId = currentTab?.id;
    return allTabs
      .filter(
        (t) =>
          typeof t.id === 'number' &&
          t.id !== currentId &&
          typeof t.url === 'string' &&
          (t.url.startsWith('https://') || t.url.startsWith('http://'))
      )
      .map((t) => ({
        id: t.id!,
        windowId: t.windowId,
        title: (t.title || t.url || '').trim(),
        url: t.url!,
      }));
  } catch {
    return [];
  }
}

export async function searchBrowserTeleport(
  rawQuery: string,
  permOverride?: TeleportPermissionState
): Promise<{
  tabs: PaletteItem[];
  bookmarks: PaletteItem[];
  perm: TeleportPermissionState;
}> {
  const q = rawQuery.trim();
  if (!q || q.startsWith('>') || !hasPermissionsApi()) {
    return { tabs: [], bookmarks: [], perm: permOverride ?? { ...EMPTY_PERM } };
  }

  const qLower = q.toLowerCase();
  const perm = permOverride ?? (await getTeleportPermissionState());

  const tabsTask: Promise<PaletteItem[]> = perm.tabs
    ? queryAuthorizedOpenTabs(true).then((allTabs) => {
        const hits: PaletteItem[] = [];
        for (const tab of allTabs) {
          if (
            tab.title.toLowerCase().includes(qLower) ||
            tab.url.toLowerCase().includes(qLower)
          ) {
            hits.push({
              id: `tp-tab-${tab.id}`,
              kind: 'open-tab',
              section: '已打开标签页',
              sectionOrder: -1,
              title: tab.title || tab.url,
              subtitle: tab.url,
              url: tab.url,
              tabId: tab.id,
              windowId: tab.windowId,
              score: 960,
            });
          }
          if (hits.length >= 3) break;
        }
        return hits;
      })
    : Promise.resolve([]);

  const bookmarksTask: Promise<PaletteItem[]> =
    perm.bookmarks && typeof chrome.bookmarks?.search === 'function'
      ? chrome.bookmarks
          .search(q)
          .then((nodes) => {
            const hits: PaletteItem[] = [];
            for (const node of nodes) {
              if (
                !node.url ||
                (!node.url.startsWith('https://') &&
                  !node.url.startsWith('http://'))
              ) {
                continue;
              }
              hits.push({
                id: `tp-bm-${node.id}`,
                kind: 'bookmark',
                section: '浏览器书签',
                sectionOrder: -1,
                title: (node.title || node.url).trim(),
                subtitle: node.url,
                url: node.url,
                score: 920,
              });
              if (hits.length >= 6) break;
            }
            return hits;
          })
          .catch(() => [])
      : Promise.resolve([]);

  const [tabs, rawBookmarks] = await Promise.all([tabsTask, bookmarksTask]);
  const tabUrls = new Set(
    tabs.map((t) => (t.url || '').replace(/\/+$/, '').toLowerCase())
  );
  const bookmarks = rawBookmarks
    .filter((b) => !tabUrls.has((b.url || '').replace(/\/+$/, '').toLowerCase()))
    .slice(0, 3);

  return { tabs, bookmarks, perm };
}

export async function teleportToTab(
  tabId: number,
  windowId?: number
): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.tabs?.update) return;
  try {
    await chrome.tabs.update(tabId, { active: true });
    if (windowId !== undefined && chrome.windows?.update) {
      await chrome.windows.update(windowId, { focused: true });
    }
  } catch {
    // 忽略标签已关闭等情况
  }
}
