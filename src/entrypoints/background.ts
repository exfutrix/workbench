import { SEARCH_ENGINES } from '$lib/defaults';
import { generateOklchBadge } from '$lib/icons/badge';
import {
  buildSearchUrl,
  ensurePinyinMatcher,
  searchPalette,
} from '$lib/search';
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

let lastGroupsSig = '';
let menuRebuildChain: Promise<void> = Promise.resolve();

function createMenuSafe(props: chrome.contextMenus.CreateProperties): void {
  chrome.contextMenus.create(props, () => {
    void chrome.runtime?.lastError;
  });
}

function rebuildContextMenus(force = false): Promise<void> {
  if (!chrome.contextMenus) return Promise.resolve();
  menuRebuildChain = menuRebuildChain
    .then(async () => {
      try {
        const state = await loadState();
        const groups = [...state.groups].sort((a, b) => a.order - b.order);
        const sig = groups.map((g) => `${g.id}:${g.name}`).join('|');
        if (!force && sig === lastGroupsSig) return;
        lastGroupsSig = sig;

        await new Promise<void>((resolve) => {
          chrome.contextMenus.removeAll(() => {
            void chrome.runtime?.lastError;
            resolve();
          });
        });

        createMenuSafe({
          id: MENU_ROOT_ID,
          title: '收藏到 Workbench',
          contexts: ['page', 'link'],
        });

        for (const grp of groups) {
          createMenuSafe({
            id: `${MENU_GROUP_PREFIX}${grp.id}`,
            parentId: MENU_ROOT_ID,
            title: grp.name,
            contexts: ['page', 'link'],
          });
        }

        createMenuSafe({
          id: MENU_OPEN_SIDEPANEL_ID,
          title: '打开 Workbench 侧边栏',
          contexts: ['page', 'link'],
        });
      } catch {
        // Service Worker 周期内忽略瞬时竞争错误
      }
    })
    .catch(() => {});
  return menuRebuildChain;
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
    void rebuildContextMenus(true);
  });

  chrome.runtime.onStartup.addListener(() => {
    void rebuildContextMenus(true);
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes[STATE_KEY]) {
      void rebuildContextMenus(false);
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

    let omniboxSeq = 0;
    chrome.omnibox.onInputChanged.addListener((text, suggest) => {
      const seq = ++omniboxSeq;
      void (async () => {
        const [state] = await Promise.all([loadState(), ensurePinyinMatcher()]);
        if (seq !== omniboxSeq) return;
        const res = searchPalette(
          text,
          state.groups,
          state.shortcuts,
          state.settings.defaultEngine,
          false,
          state.folders
        );
        const seenContent = new Set<string>();
        const suggestions = res.items
          .filter((item) => {
            if (!item.url || !isSafeUrl(item.url)) return false;
            if (seenContent.has(item.url)) return false;
            seenContent.add(item.url);
            return true;
          })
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

        const [state] = await Promise.all([loadState(), ensurePinyinMatcher()]);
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
