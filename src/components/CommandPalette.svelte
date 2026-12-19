<script lang="ts">
  import Search from 'lucide-svelte/icons/search';
  import Terminal from 'lucide-svelte/icons/terminal';
  import Calculator from 'lucide-svelte/icons/calculator';
  import Globe from 'lucide-svelte/icons/globe';
  import ArrowUpRight from 'lucide-svelte/icons/arrow-up-right';
  import Layers from 'lucide-svelte/icons/layers';
  import { searchPalette } from '$lib/search';
  import { isExtensionEnvironment } from '$lib/storage';
  import { store } from '$lib/store.svelte';
  import type { OpenTabInfo, PaletteItem } from '$lib/types';
  import AppBrandIcon from './AppBrandIcon.svelte';

  interface Props {
    open: boolean;
    initialQuery?: string;
    onClose: () => void;
    onRunCommand: (commandId: string) => void;
  }

  let { open, initialQuery = '', onClose, onRunCommand }: Props = $props();

  let inputEl = $state<HTMLInputElement | null>(null);
  let query = $state('');
  let activeIndex = $state(0);
  let openTabs = $state<OpenTabInfo[]>([]);

  async function loadAuthorizedOpenTabs() {
    if (
      !isExtensionEnvironment() ||
      typeof chrome === 'undefined' ||
      !chrome.permissions?.contains ||
      !chrome.tabs?.query
    ) {
      openTabs = [];
      return;
    }
    try {
      const granted = await chrome.permissions.contains({ permissions: ['tabs'] });
      if (!granted) {
        openTabs = [];
        return;
      }
      const tabs = await chrome.tabs.query({});
      openTabs = tabs
        .filter(
          (t) =>
            typeof t.id === 'number' &&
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
      openTabs = [];
    }
  }

  $effect(() => {
    if (open) {
      query = initialQuery;
      activeIndex = 0;
      void loadAuthorizedOpenTabs();
      queueMicrotask(() => {
        inputEl?.focus();
        const len = inputEl?.value.length ?? 0;
        inputEl?.setSelectionRange(len, len);
      });
    }
  });

  let searchResult = $derived(
    searchPalette(
      query,
      store.data.groups,
      store.data.shortcuts,
      store.data.settings.defaultEngine,
      store.undoCount > 0,
      store.data.folders,
      openTabs
    )
  );

  let flatItems = $derived(searchResult.items);

  $effect(() => {
    if (activeIndex >= flatItems.length) {
      activeIndex = Math.max(0, flatItems.length - 1);
    }
  });

  let activeItem = $derived(flatItems[activeIndex] ?? null);
  let activeDescendantId = $derived(
    activeItem ? `palette-opt-${activeItem.id}` : undefined
  );

  function executeItem(item: PaletteItem | null, useAlt = false, newTab = false) {
    if (!item) return;

    if (item.kind === 'open-tab' && item.tabId !== undefined) {
      onClose();
      if (typeof chrome !== 'undefined' && chrome.tabs?.update) {
        void chrome.tabs.update(item.tabId, { active: true });
        if (item.windowId !== undefined && chrome.windows?.update) {
          void chrome.windows.update(item.windowId, { focused: true });
        }
      }
      return;
    }

    if (item.kind === 'command' && item.commandId) {
      onClose();
      onRunCommand(item.commandId);
      return;
    }

    if (item.kind === 'math' && item.mathValue !== undefined) {
      store.copyText(item.mathValue, `计算结果已复制：${item.mathValue}`);
      onClose();
      return;
    }

    const url = useAlt && item.altUrl ? item.altUrl : item.url;
    if (url) {
      onClose();
      store.openUrl(url, { newTab, shortcutId: item.shortcutId });
    }
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatItems.length > 0) {
        activeIndex = (activeIndex + 1) % flatItems.length;
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatItems.length > 0) {
        activeIndex = (activeIndex - 1 + flatItems.length) % flatItems.length;
      }
      return;
    }

    if (e.key === 'Tab') {
      if (activeItem?.alias) {
        e.preventDefault();
        query = activeItem.alias;
        activeIndex = 0;
      } else if (activeItem && activeItem.kind === 'shortcut') {
        e.preventDefault();
        query = activeItem.title;
        activeIndex = 0;
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const useAlt = e.ctrlKey && Boolean(activeItem?.altUrl);
      const newTab = e.ctrlKey || e.metaKey || e.shiftKey;
      executeItem(activeItem, useAlt, newTab);
    }
  }

  function shouldShowSection(idx: number): boolean {
    if (idx === 0) return true;
    return flatItems[idx].section !== flatItems[idx - 1].section;
  }
</script>

{#if open}
  <div
    class="palette-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div
      class="palette-shell"
      role="dialog"
      aria-modal="true"
      aria-label="全局命令面板"
    >
      <div class="palette-input-row">
        <Search size={18} strokeWidth={1.75} class="palette-search-icon" />
        {#if searchResult.activeBadge}
          <span class="active-badge">{searchResult.activeBadge}</span>
        {/if}
        <input
          bind:this={inputEl}
          class="palette-input"
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-listbox"
          aria-activedescendant={activeDescendantId}
          aria-autocomplete="list"
          placeholder="搜索短码、中文拼音、算式，或 g / gh / b 搜索，> 命令..."
          autocomplete="off"
          spellcheck="false"
          bind:value={query}
          onkeydown={handleKeydown}
          oninput={() => {
            activeIndex = 0;
          }}
        />
      </div>

      <div id="palette-listbox" class="palette-list" role="listbox">
        {#if flatItems.length === 0}
          <div class="palette-empty">
            未找到匹配项。试试短码（如 <code>pt</code>）、拼音（如 <code>bz</code>）或输入 <code>&gt;</code> 打开命令模式。
          </div>
        {:else}
          {#each flatItems as item, idx (item.id)}
            {#if shouldShowSection(idx)}
              <div class="palette-section">{item.section}</div>
            {/if}
            <div
              id={`palette-opt-${item.id}`}
              class="palette-row"
              class:is-active={idx === activeIndex}
              role="option"
              tabindex="-1"
              aria-selected={idx === activeIndex}
              onmouseenter={() => {
                activeIndex = idx;
              }}
              onclick={(e) =>
                executeItem(
                  item,
                  e.ctrlKey && Boolean(item.altUrl),
                  e.ctrlKey || e.metaKey
                )}
              onkeydown={() => {}}
            >
              <span class="row-icon">
                {#if item.kind === 'shortcut'}
                  <AppBrandIcon
                    title={item.title}
                    url={item.url}
                    iconMode={item.iconMode}
                    builtinIcon={item.builtinIcon}
                    iconCacheKey={item.iconCacheKey}
                    normalizedMode={item.normalizedMode}
                    iconNeedsLightPlate={item.iconNeedsLightPlate}
                    iconNeedsDarkPlate={item.iconNeedsDarkPlate}
                    badgeColor={item.badgeColor}
                    badgeText={item.badgeText}
                    size={16}
                  />
                {:else if item.kind === 'open-tab'}
                  <Layers size={15} strokeWidth={1.75} />
                {:else if item.kind === 'command'}
                  <Terminal size={15} strokeWidth={1.75} />
                {:else if item.kind === 'math'}
                  <Calculator size={15} strokeWidth={1.75} />
                {:else if item.kind === 'direct-url'}
                  <ArrowUpRight size={15} strokeWidth={1.75} />
                {:else}
                  <Globe size={15} strokeWidth={1.75} />
                {/if}
              </span>

              <span class="row-content">
                <span class="row-title">{item.title}</span>
                <span class="row-subtitle">{item.subtitle}</span>
              </span>

              {#if item.kind === 'open-tab'}
                <span class="row-tag is-pin">切至已开标签</span>
              {:else if item.isExactAlias}
                <span class="row-tag is-pin mono">精确置顶</span>
              {:else if item.alias}
                <span class="row-tag mono">{item.alias}</span>
              {/if}
            </div>
          {/each}
        {/if}
      </div>

      <footer class="palette-footer">
        <span class="hint"><kbd class="kbd">↵</kbd> 打开</span>
        <span class="hint"><kbd class="kbd">Ctrl+↵</kbd> 备用地址</span>
        <span class="hint"><kbd class="kbd">Tab</kbd> 补全</span>
        <span class="hint"><kbd class="kbd">Esc</kbd> 关闭</span>
      </footer>
    </div>
  </div>
{/if}

<style>
  /* Layer 3 严格 0ms 零动画纪律 */
  .palette-backdrop {
    position: fixed;
    inset: 0;
    z-index: 800;
    background: var(--backdrop);
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 15vh 16px 20px;
    transition: none;
    animation: none;
  }

  .palette-shell {
    width: 100%;
    max-width: 640px;
    max-height: 70vh;
    display: flex;
    flex-direction: column;
    border-radius: var(--r-panel);
    background: var(--bg-elevated);
    box-shadow: var(--shadow-palette);
    overflow: hidden;
    transition: none;
    animation: none;
  }

  .palette-input-row {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 54px;
    padding: 0 18px;
    border-bottom: 1px solid var(--border-hairline);
    color: var(--fg-muted);
    flex-shrink: 0;
  }

  .active-badge {
    flex-shrink: 0;
    height: 24px;
    padding: 0 9px;
    display: inline-flex;
    align-items: center;
    border-radius: var(--r-pill);
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 0.75rem;
    font-weight: 600;
  }

  .palette-input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: none;
    background: transparent;
    color: var(--fg-primary);
    font-size: 0.9375rem;
    outline: none;
    box-shadow: none;
  }

  .palette-input::placeholder {
    color: var(--fg-muted);
  }

  .palette-list {
    flex: 1;
    overflow-y: auto;
    padding: 6px 8px 10px;
  }

  .palette-section {
    padding: 8px 10px 4px;
    font-size: 0.71875rem;
    font-weight: 600;
    color: var(--fg-muted);
    letter-spacing: 0.02em;
  }

  /* 方向键选行严格 0ms 无动画 */
  .palette-row {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 10px;
    border-radius: 10px;
    cursor: pointer;
    transition: none;
  }

  .palette-row.is-active {
    background: var(--bg-subtle);
  }

  .row-icon {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--bg-subtle);
    color: var(--fg-secondary);
    overflow: hidden;
  }

  .palette-row.is-active .row-icon {
    color: var(--accent);
  }

  .row-content {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .row-title {
    font-size: 0.875rem;
    font-weight: 500;
    color: var(--fg-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .row-subtitle {
    font-size: 0.75rem;
    color: var(--fg-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .row-tag {
    flex-shrink: 0;
    padding: 2px 7px;
    border-radius: 6px;
    background: var(--bg-canvas);
    border: 1px solid var(--border-hairline);
    color: var(--fg-secondary);
    font-size: 0.71875rem;
  }

  .row-tag.is-pin {
    background: var(--accent-soft);
    border-color: transparent;
    color: var(--accent);
  }

  .palette-empty {
    padding: 28px 20px;
    text-align: center;
    color: var(--fg-muted);
    font-size: 0.84375rem;
  }

  .palette-empty code {
    font-family: var(--font-mono);
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  /* 底部常驻 36px 快捷键提示栏 */
  .palette-footer {
    height: 36px;
    flex-shrink: 0;
    padding: 0 16px;
    border-top: 1px solid var(--border-hairline);
    background: var(--bg-canvas);
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 16px;
  }

  .hint {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 0.71875rem;
    color: var(--fg-muted);
  }

  @media (max-width: 540px) {
    .palette-backdrop {
      padding-top: 8vh;
    }

    .palette-footer {
      justify-content: center;
      gap: 10px;
    }
  }
</style>
