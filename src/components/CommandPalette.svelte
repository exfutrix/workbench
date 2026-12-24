<script lang="ts">
  import Search from 'lucide-svelte/icons/search';
  import X from 'lucide-svelte/icons/x';
  import { fadeSoft, popSoft } from '$lib/motion';
  import { ensurePinyinMatcher, isPinyinReady, searchPalette } from '$lib/search';
  import { executePaletteItem, loadAuthorizedOpenTabs } from '$lib/searchActions';
  import { isExtensionEnvironment } from '$lib/storage';
  import { store } from '$lib/store.svelte';
  import type { OpenTabInfo, PaletteItem } from '$lib/types';
  import SearchDropdownList from './SearchDropdownList.svelte';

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
  let teleportTabs = $state<PaletteItem[]>([]);
  let teleportBookmarks = $state<PaletteItem[]>([]);
  let teleportCanPrompt = $state(false);
  let teleportSeq = 0;
  let teleportTimer: ReturnType<typeof setTimeout> | null = null;
  let imeComposing = false;
  let pinyinReady = $state(isPinyinReady());

  function runTeleportSearch(rawQuery: string): void {
    const seq = ++teleportSeq;
    if (teleportTimer !== null) {
      clearTimeout(teleportTimer);
      teleportTimer = null;
    }
    if (!isExtensionEnvironment()) {
      teleportTabs = [];
      teleportBookmarks = [];
      teleportCanPrompt = false;
      return;
    }
    const q = rawQuery.trim();
    if (!q || q.startsWith('>') || q.startsWith('@')) {
      teleportTabs = [];
      teleportBookmarks = [];
      return;
    }
    teleportTimer = setTimeout(() => {
      teleportTimer = null;
      void (async () => {
        try {
          const mod = await import('$lib/teleport');
          const res = await mod.searchBrowserTeleport(q);
          if (seq !== teleportSeq) return;
          teleportCanPrompt = res.perm.supported && !res.perm.allGranted;
          teleportTabs = res.tabs;
          teleportBookmarks = res.bookmarks;
        } catch {
          if (seq !== teleportSeq) return;
          teleportTabs = [];
          teleportBookmarks = [];
        }
      })();
    }, 65);
  }

  async function handleEnableTeleport(): Promise<void> {
    if (!isExtensionEnvironment()) return;
    try {
      const mod = await import('$lib/teleport');
      const perm = await mod.requestTeleportPermissions();
      teleportCanPrompt = perm.supported && !perm.allGranted;
      if (perm.tabs || perm.bookmarks) {
        store.showToast('已开启标签页与书签瞬移');
        if (query.trim().length > 0) runTeleportSearch(query);
      }
    } catch {
      // 忽略取消授权
    }
    inputEl?.focus();
  }

  $effect(() => {
    if (!open) {
      openTabs = [];
      teleportTabs = [];
      teleportBookmarks = [];
      if (teleportTimer !== null) {
        clearTimeout(teleportTimer);
        teleportTimer = null;
      }
      return;
    }
    let alive = true;
    query = initialQuery;
    activeIndex = 0;
    if (!pinyinReady) {
      void ensurePinyinMatcher().then((ok) => {
        if (alive && ok) pinyinReady = true;
      });
    }
    void loadAuthorizedOpenTabs().then((tabs) => {
      if (alive) openTabs = tabs;
    });
    if (isExtensionEnvironment()) {
      void import('$lib/teleport').then((mod) =>
        mod.getTeleportPermissionState().then((perm) => {
          if (alive) teleportCanPrompt = perm.supported && !perm.allGranted;
        })
      );
    }
    queueMicrotask(() => {
      inputEl?.focus();
      const len = inputEl?.value.length ?? 0;
      inputEl?.setSelectionRange(len, len);
    });
    return () => {
      alive = false;
    };
  });

  let hasQuery = $derived(query.trim().length > 0);

  let searchResult = $derived.by(() => {
    const _py = pinyinReady;
    void _py;
    return hasQuery
      ? searchPalette(
          query,
          store.data.groups,
          store.data.shortcuts,
          store.data.settings.defaultEngine,
          store.undoCount > 0,
          store.data.folders,
          openTabs
        )
      : { mode: 'search' as const, activeBadge: '', isLocalOnly: false, items: [] };
  });

  let flatItems = $derived.by(() => {
    const base = searchResult.items;
    if (!hasQuery || query.trim().startsWith('>') || query.trim().startsWith('@')) return base;
    if (teleportTabs.length === 0 && teleportBookmarks.length === 0) return base;
    const pinnedAliases = base.filter((it) => it.isExactAlias);
    const seenTabIds = new Set(teleportTabs.map((t) => t.tabId));
    const seenUrls = new Set(
      [...pinnedAliases, ...teleportTabs, ...teleportBookmarks].map((it) =>
        (it.url || '').replace(/\/+$/, '').toLowerCase()
      )
    );
    const rest = base.filter((it) => {
      if (it.isExactAlias) return false;
      if (it.kind === 'open-tab' && seenTabIds.has(it.tabId)) return false;
      if (
        (it.kind === 'open-tab' || it.kind === 'bookmark') &&
        seenUrls.has((it.url || '').replace(/\/+$/, '').toLowerCase())
      ) {
        return false;
      }
      return true;
    });
    return [...pinnedAliases, ...teleportTabs, ...teleportBookmarks, ...rest];
  });

  $effect(() => {
    if (activeIndex >= flatItems.length) {
      activeIndex = Math.max(0, flatItems.length - 1);
    }
  });

  let activeItem = $derived(flatItems[activeIndex] ?? null);
  let activeDescendantId = $derived(
    hasQuery && activeItem ? `palette-opt-${activeItem.id}` : undefined
  );

  function executeItem(item: PaletteItem | null, useAlt = false, newTab = false): void {
    executePaletteItem(item, {
      useAlt,
      newTab,
      onDone: onClose,
      onRunCommand,
    });
  }

  function handleKeydown(e: KeyboardEvent): void {
    if (e.isComposing || e.keyCode === 229 || imeComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }

    if (e.key === 'ArrowDown' && hasQuery && flatItems.length > 0) {
      e.preventDefault();
      activeIndex = (activeIndex + 1) % flatItems.length;
      return;
    }

    if (e.key === 'ArrowUp' && hasQuery && flatItems.length > 0) {
      e.preventDefault();
      activeIndex = (activeIndex - 1 + flatItems.length) % flatItems.length;
      return;
    }

    if (e.key === 'Tab' && hasQuery && activeItem) {
      if (activeItem.alias) {
        e.preventDefault();
        query = activeItem.alias;
        activeIndex = 0;
      } else if (activeItem.kind === 'shortcut') {
        e.preventDefault();
        query = activeItem.title;
        activeIndex = 0;
      }
      return;
    }

    if (e.key === 'Enter' && hasQuery) {
      e.preventDefault();
      const useAlt = e.ctrlKey && Boolean(activeItem?.altUrl);
      const newTab = e.ctrlKey || e.metaKey || e.shiftKey;
      executeItem(activeItem, useAlt, newTab);
    }
  }
</script>

{#if open}
  <div
    class="palette-backdrop"
    role="presentation"
    transition:fadeSoft={{ duration: 220 }}
    onclick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div
      class="palette-shell"
      role="dialog"
      aria-modal="true"
      aria-label="全局命令面板"
      transition:popSoft={{ duration: 240, y: -4, scale: 0.97 }}
    >
      <div class="spotlight-capsule">
        <Search size={18} strokeWidth={1.75} class="spotlight-icon" />
        {#if hasQuery && searchResult.activeBadge}
          <span class="active-badge">{searchResult.activeBadge}</span>
        {/if}
        <input
          bind:this={inputEl}
          class="palette-input"
          type="text"
          role="combobox"
          aria-expanded={hasQuery}
          aria-controls="palette-listbox"
          aria-activedescendant={activeDescendantId}
          aria-autocomplete="list"
          placeholder="搜索快捷方式、标签页，输入 @g/@gh/@mdn/@yt 定向搜索，或 > 执行命令..."
          autocomplete="off"
          spellcheck="false"
          bind:value={query}
          oncompositionstart={() => {
            imeComposing = true;
          }}
          oncompositionend={() => {
            imeComposing = false;
          }}
          onkeydown={handleKeydown}
          oninput={() => {
            activeIndex = 0;
            runTeleportSearch(query);
          }}
        />
        {#if query.length > 0}
          <button
            type="button"
            class="spotlight-clear"
            aria-label="清空搜索"
            title="清空"
            onclick={() => {
              query = '';
              activeIndex = 0;
              inputEl?.focus();
            }}
          >
            <X size={15} strokeWidth={1.75} />
          </button>
        {/if}
      </div>

      {#if hasQuery}
        <div
          class="spotlight-dd-wrap"
          in:popSoft={{ duration: 220, y: -4, scale: 0.97 }}
          out:popSoft={{ duration: 150, y: -4, scale: 0.98 }}
        >
          <SearchDropdownList
            items={flatItems}
            {activeIndex}
            showTeleportPrompt={teleportCanPrompt && !query.trim().startsWith('>') && !query.trim().startsWith('@')}
            onEnableTeleport={() => void handleEnableTeleport()}
            onHover={(i) => {
              activeIndex = i;
            }}
            onSelect={(item, useAlt, newTab) => executeItem(item, useAlt, newTab)}
          />
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  /* Layer 3 严格 0ms 零动画 · 极轻浅色柔雾 Spotlight */
  .palette-backdrop {
    position: fixed;
    inset: 0;
    z-index: 800;
    background: var(--spotlight-backdrop);
    backdrop-filter: blur(6px);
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
    display: flex;
    flex-direction: column;
    gap: 10px;
    background: transparent;
    box-shadow: none;
    overflow: visible;
    transition: none;
    animation: none;
  }

  .spotlight-capsule {
    width: 100%;
    height: 58px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 14px 0 18px;
    border-radius: var(--r-pill);
    border: 1px solid var(--card-border);
    background: var(--bg-surface);
    box-shadow: var(--shadow-float);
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

  .palette-input:focus-visible {
    box-shadow: none;
  }

  .spotlight-clear {
    width: 30px;
    height: 30px;
    flex-shrink: 0;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: var(--fg-muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background-color var(--dur-mid) var(--ease-smooth),
      color var(--dur-mid) var(--ease-smooth),
      transform 120ms var(--ease-smooth);
  }

  .spotlight-clear:hover {
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  .spotlight-clear:active {
    transform: scale(0.975);
  }

  @media (max-width: 540px) {
    .palette-backdrop {
      padding-top: 10vh;
    }

    .palette-input {
      font-size: 0.875rem;
    }
  }
</style>
