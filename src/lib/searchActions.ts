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
    const tid = item.tabId;
    const wid = item.windowId;
    void import('./teleport').then((mod) => mod.teleportToTab(tid, wid));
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
