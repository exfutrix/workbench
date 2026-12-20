import { isExtensionEnvironment } from './storage';
import { store } from './store.svelte';
import type { OpenTabInfo, PaletteItem } from './types';

export async function loadAuthorizedOpenTabs(): Promise<OpenTabInfo[]> {
  if (!isExtensionEnvironment()) return [];
  try {
    const mod = await import('./teleport');
    return await mod.queryAuthorizedOpenTabs();
  } catch {
    return [];
  }
}

export function executePaletteItem(
  item: PaletteItem | null,
  opts: {
    useAlt?: boolean;
    newTab?: boolean;
    onDone: () => void;
    onRunCommand: (commandId: string) => void;
  }
): void {
  if (!item) return;

  if (item.kind === 'open-tab' && item.tabId !== undefined) {
    opts.onDone();
    if (typeof chrome !== 'undefined' && chrome.tabs?.update) {
      void chrome.tabs.update(item.tabId, { active: true });
      if (item.windowId !== undefined && chrome.windows?.update) {
        void chrome.windows.update(item.windowId, { focused: true });
      }
    }
    return;
  }

  if (item.kind === 'command' && item.commandId) {
    opts.onDone();
    opts.onRunCommand(item.commandId);
    return;
  }

  if (item.kind === 'math' && item.mathValue !== undefined) {
    store.copyText(item.mathValue, `计算结果已复制：${item.mathValue}`);
    opts.onDone();
    return;
  }

  const url = opts.useAlt && item.altUrl ? item.altUrl : item.url;
  if (url) {
    opts.onDone();
    store.openUrl(url, { newTab: Boolean(opts.newTab), shortcutId: item.shortcutId });
  }
}
