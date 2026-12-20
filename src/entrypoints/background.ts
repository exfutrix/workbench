import { SEARCH_ENGINES } from '$lib/defaults';
import { generateOklchBadge } from '$lib/icons/badge';
import { buildSearchUrl, searchPalette } from '$lib/search';
import {
  STATE_KEY,
  cloneState,
  isSafeUrl,
  loadState,
  saveState,
} from '$lib/storage';
import type { ShortcutItem } from '$lib/types';

const MENU_ROOT_ID = 'wb-save-root';
const MENU_OPEN_SIDEPANEL_ID = 'wb-open-sidepanel';
const MENU_GROUP_PREFIX = 'wb-save-grp:';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function rebuildContextMenus(): Promise<void> {
  if (!chrome.contextMenus) return;
  try {
    const state = await loadState();
    const groups = [...state.groups].sort((a, b) => a.order - b.order);

    await new Promise<void>((resolve) => {
      chrome.contextMenus.removeAll(() => resolve());
    });

    chrome.contextMenus.create({
      id: MENU_ROOT_ID,
      title: '收藏到 Workbench',
      contexts: ['page', 'link'],
    });

    for (const grp of groups) {
      chrome.contextMenus.create({
        id: `${MENU_GROUP_PREFIX}${grp.id}`,
        parentId: MENU_ROOT_ID,
        title: grp.name,
        contexts: ['page', 'link'],
      });
    }

    chrome.contextMenus.create({
      id: MENU_OPEN_SIDEPANEL_ID,
      title: '打开 Workbench 侧边栏',
      contexts: ['page', 'link'],
    });
  } catch {
    // Service Worker 周期内忽略瞬时竞争错误
  }
}

async function handleContextSave(
  groupId: string,
  info: chrome.contextMenus.OnClickData,
  tab?: chrome.tabs.Tab
): Promise<void> {
  const rawUrl = (info.linkUrl || info.pageUrl || tab?.url || '').trim();
  if (!rawUrl || !isSafeUrl(rawUrl)) return;

  const rawTitle = (
    info.linkUrl
      ? info.selectionText || new URL(rawUrl).hostname.replace(/^www\./, '')
      : tab?.title || new URL(rawUrl).hostname.replace(/^www\./, '')
  ).trim();

  const state = await loadState();
  const targetGroup =
    state.groups.find((g) => g.id === groupId) ?? state.groups[0];
  if (!targetGroup) return;

  // 同组内按 URL 去重
  const normalizedKey = rawUrl.replace(/\/+$/, '').toLowerCase();
  const dup = state.shortcuts.some(
    (s) =>
      s.groupId === targetGroup.id &&
      s.url.replace(/\/+$/, '').toLowerCase() === normalizedKey
  );
  if (dup) return;

  const badge = generateOklchBadge(rawUrl, rawTitle);
  const maxOrder = state.shortcuts.reduce(
    (acc, s) => Math.max(acc, s.order),
    -1
  );

  const newShortcut: ShortcutItem = {
    id: `sc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    groupId: targetGroup.id,
    folderId: null,
    title: rawTitle.slice(0, 60) || '新收藏',
    url: rawUrl,
    altUrl: '',
    alias: '',
    isSearchTemplate: false,
    iconMode: 'badge',
    badgeColor: badge.badgeColor,
    badgeText: badge.badgeText,
    keywords: [],
    visitTimestamps: [],
    visitCount: 0,
    lastVisitedAt: null,
    order: maxOrder + 1,
  };

  const next = cloneState(state);
  next.shortcuts.push(newShortcut);
  next.settings.lastPopupGroupId = targetGroup.id;
  next.updatedAt = Date.now();
  await saveState(next);
}

function openOmniboxUrl(
  url: string,
  disposition: chrome.omnibox.OnInputEnteredDisposition
): void {
  const extOrigin = chrome.runtime?.getURL?.('') || '';
  const allowed = (Boolean(extOrigin) && url.startsWith(extOrigin)) || isSafeUrl(url);
  if (!allowed) return;
  if (disposition === 'newForegroundTab') {
    void chrome.tabs.create({ url, active: true });
  } else if (disposition === 'newBackgroundTab') {
    void chrome.tabs.create({ url, active: false });
  } else {
    void chrome.tabs.update({ url });
  }
}

export default defineBackground(() => {
  chrome.runtime.onInstalled.addListener(() => {
    void rebuildContextMenus();
  });

  chrome.runtime.onStartup.addListener(() => {
    void rebuildContextMenus();
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes[STATE_KEY]) {
      void rebuildContextMenus();
    }
  });

  chrome.contextMenus.onClicked.addListener((info, tab) => {
    const id = String(info.menuItemId || '');
    if (id === MENU_OPEN_SIDEPANEL_ID && tab?.windowId !== undefined) {
      chrome.sidePanel?.open({ windowId: tab.windowId }).catch(() => {});
      return;
    }
    if (!id.startsWith(MENU_GROUP_PREFIX)) return;
    const groupId = id.slice(MENU_GROUP_PREFIX.length);
    void handleContextSave(groupId, info, tab);
  });

  chrome.commands?.onCommand.addListener((command, tab) => {
    if (command === 'open-sidepanel' && tab?.windowId !== undefined) {
      chrome.sidePanel?.open({ windowId: tab.windowId }).catch(() => {});
    }
  });

  // ===== Chrome Omnibox 地址栏直达（关键字 w） =====
  if (chrome.omnibox) {
    chrome.omnibox.setDefaultSuggestion({
      description: 'Workbench：输入短码、关键词，或 g / gh / b 搜索',
    });

    chrome.omnibox.onInputChanged.addListener((text, suggest) => {
      void (async () => {
        const state = await loadState();
        const res = searchPalette(
          text,
          state.groups,
          state.shortcuts,
          state.settings.defaultEngine,
          false,
          state.folders
        );
        const suggestions = res.items
          .filter((item) => item.url && isSafeUrl(item.url))
          .slice(0, 6)
          .map((item) => {
            const aliasPart = item.alias
              ? `<dim>[${escapeXml(item.alias)}]</dim> `
              : '';
            return {
              content: item.url!,
              description: `${aliasPart}<match>${escapeXml(item.title)}</match> <dim>${escapeXml(item.subtitle)}</dim>`,
            };
          });
        suggest(suggestions);
      })();
    });

    chrome.omnibox.onInputEntered.addListener((text, disposition) => {
      void (async () => {
        const trimmed = text.trim();
        if (!trimmed) {
          openOmniboxUrl(chrome.runtime.getURL('newtab.html'), disposition);
          return;
        }
        if (isSafeUrl(trimmed)) {
          openOmniboxUrl(trimmed, disposition);
          return;
        }

        const state = await loadState();
        const res = searchPalette(
          trimmed,
          state.groups,
          state.shortcuts,
          state.settings.defaultEngine,
          false,
          state.folders
        );
        const top = res.items.find((item) => item.url && isSafeUrl(item.url));
        if (top?.url) {
          openOmniboxUrl(top.url, disposition);
          return;
        }

        const fallback =
          SEARCH_ENGINES.find(
            (e) => e.id === state.settings.defaultEngine
          ) ?? SEARCH_ENGINES[0];
        openOmniboxUrl(buildSearchUrl(fallback.urlTemplate, trimmed), disposition);
      })();
    });
  }
});
