<script lang="ts">
  import Plus from 'lucide-svelte/icons/plus';
  import Flag from 'lucide-svelte/icons/flag';
  import X from 'lucide-svelte/icons/x';
  import { popSoft } from '$lib/motion';
  import { ensurePinyinMatcher, isPinyinReady, searchPalette } from '$lib/search';
  import { executePaletteItem } from '$lib/searchActions';
  import { isExtensionEnvironment } from '$lib/storage';
  import { store } from '$lib/store.svelte';
  import type { OpenTabInfo, PaletteItem } from '$lib/types';
  import type SearchDropdownListType from './SearchDropdownList.svelte';

  interface Props {
    onEditMilestone: () => void;
    onAddShortcut: () => void;
    onRunCommand: (commandId: string) => void;
  }

  let { onEditMilestone, onAddShortcut, onRunCommand }: Props = $props();

  let now = $state(new Date());
  let query = $state('');
  let activeIndex = $state(0);
  let dropdownOpen = $state(false);
  let openTabs = $state<OpenTabInfo[]>([]);
  let teleportTabs = $state<PaletteItem[]>([]);
  let teleportBookmarks = $state<PaletteItem[]>([]);
  let teleportCanPrompt = $state(false);
  let teleportSeq = 0;
  let teleportDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  let pinyinReady = $state(isPinyinReady());
  let DropdownComp = $state<typeof SearchDropdownListType | null>(null);
  let dropdownLoading: Promise<void> | null = null;
  let isNarrow = $state(false);
  let inputEl = $state<HTMLInputElement | null>(null);
  let wrapEl = $state<HTMLDivElement | null>(null);

  function warmPinyin(): void {
    if (pinyinReady) return;
    void ensurePinyinMatcher().then((ok) => {
      if (ok) pinyinReady = true;
    });
  }

  $effect(() => {
    if (pinyinReady || typeof window === 'undefined') return;
    const ric = (
      window as unknown as {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      }
    ).requestIdleCallback;
    const cancelRic = (
      window as unknown as { cancelIdleCallback?: (id: number) => void }
    ).cancelIdleCallback;
    if (typeof ric === 'function') {
      const id = ric(() => warmPinyin(), { timeout: 1400 });
      return () => cancelRic?.(id);
    }
    const timer = window.setTimeout(warmPinyin, 1000);
    return () => window.clearTimeout(timer);
  });

  function ensureDropdown(): void {
    warmPinyin();
    if (DropdownComp || dropdownLoading) return;
    dropdownLoading = import('./SearchDropdownList.svelte').then((mod) => {
      DropdownComp = mod.default;
      dropdownLoading = null;
    });
  }

  async function refreshTeleportState(): Promise<void> {
    if (!isExtensionEnvironment()) {
      teleportCanPrompt = false;
      return;
    }
    try {
      const mod = await import('$lib/teleport');
      const perm = await mod.getTeleportPermissionState();
      teleportCanPrompt = perm.supported && !perm.allGranted;
    } catch {
      teleportCanPrompt = false;
    }
  }

  function runTeleportSearch(rawQuery: string): void {
    const seq = ++teleportSeq;
    if (teleportDebounceTimer !== null) {
      clearTimeout(teleportDebounceTimer);
      teleportDebounceTimer = null;
    }
    if (!isExtensionEnvironment()) {
      teleportTabs = [];
      teleportBookmarks = [];
      return;
    }
    const q = rawQuery.trim();
    if (!q || q.startsWith('>')) {
      teleportTabs = [];
      teleportBookmarks = [];
      return;
    }
    teleportDebounceTimer = setTimeout(() => {
      teleportDebounceTimer = null;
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
    }, 70);
  }

  async function handleEnableTeleport(): Promise<void> {
    if (!isExtensionEnvironment()) return;
    try {
      const mod = await import('$lib/teleport');
      const perm = await mod.requestTeleportPermissions();
      teleportCanPrompt = perm.supported && !perm.allGranted;
      if (perm.tabs || perm.bookmarks) {
        store.showToast('已开启标签页与书签瞬移');
        if (query.trim().length > 0) {
          void runTeleportSearch(query);
        }
      }
    } catch {
      // 忽略取消授权
    }
    inputEl?.focus();
  }

  // 空闲预取搜索下拉组件，保持 0ms 开合且不占首屏包体
  $effect(() => {
    if (typeof window === 'undefined') return;
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(() => ensureDropdown(), { timeout: 800 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(() => ensureDropdown(), 400);
    return () => window.clearTimeout(timer);
  });

  $effect(() => {
    const timer = setInterval(() => {
      now = new Date();
    }, 1000);
    return () => clearInterval(timer);
  });

  $effect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(max-width: 540px)');
    const sync = () => {
      isNarrow = mq.matches;
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  });

  let hasQuery = $derived(query.trim().length > 0);
  let showDropdown = $derived(dropdownOpen && hasQuery);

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
    if (!hasQuery || query.trim().startsWith('>')) return base;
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
    showDropdown && activeItem ? `palette-opt-${activeItem.id}` : undefined
  );

  export function focusSearch(initial?: string): void {
    ensureDropdown();
    if (initial !== undefined) {
      if (!initial.trim()) {
        resetSearch(false);
      } else {
        query = initial;
        activeIndex = 0;
        dropdownOpen = true;
        runTeleportSearch(initial);
      }
    } else if (query.trim().length > 0) {
      dropdownOpen = true;
      runTeleportSearch(query);
    }
    void refreshTeleportState();
    queueMicrotask(() => {
      inputEl?.focus();
      const len = inputEl?.value.length ?? 0;
      inputEl?.setSelectionRange(len, len);
    });
  }

  export function toggleSearchFocus(): void {
    if (typeof document !== 'undefined' && document.activeElement === inputEl) {
      resetSearch(true);
      return;
    }
    focusSearch();
  }

  function resetSearch(blur = false): void {
    teleportSeq++;
    if (teleportDebounceTimer !== null) {
      clearTimeout(teleportDebounceTimer);
      teleportDebounceTimer = null;
    }
    query = '';
    activeIndex = 0;
    dropdownOpen = false;
    teleportTabs = [];
    teleportBookmarks = [];
    if (blur) {
      inputEl?.blur();
    }
  }

  function handleExecute(item: PaletteItem | null, useAlt = false, newTab = false): void {
    executePaletteItem(item, {
      useAlt,
      newTab,
      onDone: () => resetSearch(true),
      onRunCommand,
    });
  }

  function handleInputKeydown(e: KeyboardEvent): void {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      resetSearch(true);
      return;
    }

    if (e.key === 'ArrowDown' && showDropdown && flatItems.length > 0) {
      e.preventDefault();
      activeIndex = (activeIndex + 1) % flatItems.length;
      return;
    }

    if (e.key === 'ArrowUp' && showDropdown && flatItems.length > 0) {
      e.preventDefault();
      activeIndex = (activeIndex - 1 + flatItems.length) % flatItems.length;
      return;
    }

    if (e.key === 'Tab' && showDropdown && activeItem) {
      if (activeItem.alias) {
        e.preventDefault();
        query = activeItem.alias;
        activeIndex = 0;
        runTeleportSearch(query);
      } else if (activeItem.kind === 'shortcut') {
        e.preventDefault();
        query = activeItem.title;
        activeIndex = 0;
        runTeleportSearch(query);
      }
      return;
    }

    if (e.key === 'Enter' && showDropdown) {
      e.preventDefault();
      const useAlt = e.ctrlKey && Boolean(activeItem?.altUrl);
      const newTab = e.ctrlKey || e.metaKey || e.shiftKey;
      handleExecute(activeItem, useAlt, newTab);
    }
  }

  function handleWindowPointerDown(e: PointerEvent): void {
    if (dropdownOpen && wrapEl && e.target instanceof Node && !wrapEl.contains(e.target)) {
      dropdownOpen = false;
    }
  }

  let timeText = $derived.by(() => {
    const h = String(now.getHours()).padStart(2, '0');
    const m = String(now.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  });

  let dateText = $derived.by(() => {
    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return `${now.getMonth() + 1} 月 ${now.getDate()} 日 · ${weekdays[now.getDay()]}`;
  });

  let greeting = $derived.by(() => {
    const h = now.getHours();
    if (h < 5) return '夜深了';
    if (h < 9) return '早上好';
    if (h < 12) return '上午好';
    if (h < 14) return '中午好';
    if (h < 18) return '下午好';
    if (h < 22) return '晚上好';
    return '夜深了';
  });

  let milestoneDays = $derived.by(() => {
    const target = new Date(`${store.data.milestone.targetDate}T00:00:00`);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.ceil((target.getTime() - today.getTime()) / 86_400_000);
  });

  let milestoneLabel = $derived.by(() => {
    const { targetDate, title } = store.data.milestone;
    if (Number.isNaN(milestoneDays)) return `${title} · ${targetDate}`;
    if (milestoneDays > 0) return `距 ${targetDate} ${title} ${milestoneDays} 天`;
    if (milestoneDays === 0) return `今日 ${title}`;
    return `${title} 已过 ${Math.abs(milestoneDays)} 天`;
  });
</script>

<svelte:window onpointerdown={handleWindowPointerDown} />

<section class="hero" aria-label="时间与全局搜索">
  <div class="clock-display tabular" aria-label={`当前时间 ${timeText}`}>
    <span class="clock-time">{timeText}</span>
  </div>

  <div class="hero-date-row">
    <span class="meta-date">{dateText}</span>
    <span class="meta-sep" aria-hidden="true">·</span>
    <span class="meta-greeting">{greeting}</span>
  </div>

  <button
    type="button"
    class="milestone-pill tabular"
    onclick={onEditMilestone}
    title="点击编辑里程碑"
  >
    <Flag size={12} strokeWidth={1.75} />
    <span>{milestoneLabel}</span>
  </button>

  <div class="search-capsule-wrap" bind:this={wrapEl}>
    <div class="search-capsule">
      <button
        type="button"
        class="search-add-btn"
        onclick={onAddShortcut}
        aria-label="添加快捷方式"
        title="添加快捷方式"
      >
        <Plus size={18} strokeWidth={1.75} />
      </button>

      {#if hasQuery && searchResult.activeBadge}
        <span class="active-badge">{searchResult.activeBadge}</span>
      {/if}

      <input
        bind:this={inputEl}
        class="hero-search-input"
        type="text"
        role="combobox"
        aria-label="搜索快捷方式或执行命令"
        aria-expanded={showDropdown}
        aria-controls="palette-listbox"
        aria-activedescendant={activeDescendantId}
        aria-autocomplete="list"
        autocomplete="off"
        spellcheck="false"
        placeholder={isNarrow
          ? '搜索短码、拼音或 > 命令...'
          : '输入短码、中文拼音、算式，或按 > 执行命令...'}
        bind:value={query}
        onfocus={() => {
          ensureDropdown();
          void refreshTeleportState();
          if (query.trim().length > 0) {
            dropdownOpen = true;
            void runTeleportSearch(query);
          }
        }}
        oninput={() => {
          ensureDropdown();
          activeIndex = 0;
          dropdownOpen = query.trim().length > 0;
          void runTeleportSearch(query);
        }}
        onkeydown={handleInputKeydown}
      />

      {#if query.length > 0}
        <button
          type="button"
          class="search-clear-btn"
          aria-label="清空搜索"
          title="清空"
          onclick={() => {
            resetSearch(false);
            inputEl?.focus();
          }}
        >
          <X size={15} strokeWidth={1.75} />
        </button>
      {:else}
        <span class="search-keys" aria-hidden="true">
          <kbd class="kbd kbd-light">/</kbd>
          <kbd class="kbd kbd-light">Ctrl K</kbd>
        </span>
      {/if}
    </div>

    {#if showDropdown && DropdownComp}
      <div
        class="inline-dropdown-anchor"
        in:popSoft={{ duration: 220, y: -4, scale: 0.97 }}
        out:popSoft={{ duration: 160, y: -4, scale: 0.98 }}
      >
        <DropdownComp
          items={flatItems}
          {activeIndex}
          showTeleportPrompt={teleportCanPrompt && !query.trim().startsWith('>')}
          onEnableTeleport={() => void handleEnableTeleport()}
          onHover={(i) => {
            activeIndex = i;
          }}
          onSelect={(item, useAlt, newTab) => handleExecute(item, useAlt, newTab)}
        />
      </div>
    {/if}
  </div>
</section>

<style>
  .hero {
    width: 100%;
    max-width: 680px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }

  .clock-display {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 4px 0 12px;
    color: var(--fg-primary);
    user-select: none;
  }

  .clock-time {
    font-family: var(--font-display);
    font-size: clamp(3.75rem, 6.6vw, 5.1rem);
    font-weight: 350;
    line-height: 1.02;
    letter-spacing: -0.04em;
    font-variant-numeric: tabular-nums;
  }

  .hero-date-row {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    margin-top: 2px;
    margin-bottom: 14px;
    font-size: 0.875rem;
    color: var(--fg-secondary);
  }

  .meta-sep {
    color: var(--fg-muted);
    opacity: 0.7;
  }

  .milestone-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 14px;
    margin-bottom: 24px;
    border-radius: var(--r-pill);
    border: 1px solid var(--card-border);
    background: var(--bg-surface);
    color: var(--fg-secondary);
    font-size: 0.78125rem;
    font-weight: 500;
    box-shadow: var(--shadow-pill);
    transition: box-shadow var(--dur-mid) var(--ease-out),
      color var(--dur-mid) var(--ease-out),
      transform 120ms var(--ease-out);
  }

  .milestone-pill:hover {
    box-shadow: var(--shadow-pill-hover);
    color: var(--accent);
  }

  .milestone-pill:active {
    transform: scale(0.975);
  }

  :global(:root[data-theme='atmosphere']) :is(.milestone-pill, .search-capsule),
  :global(:root[data-wallpaper='on']) :is(.milestone-pill, .search-capsule) {
    background: var(--glass-bg);
    backdrop-filter: var(--glass-pill-blur);
    -webkit-backdrop-filter: var(--glass-pill-blur);
    border: var(--glass-border);
    box-shadow: var(--glass-shadow);
  }

  :global(:root[data-theme='atmosphere']) :is(.milestone-pill:hover, .search-capsule:hover),
  :global(:root[data-wallpaper='on']) :is(.milestone-pill:hover, .search-capsule:hover) {
    background: var(--glass-bg-hover);
    border-color: var(--glass-border-hover);
    box-shadow: var(--glass-shadow-hover);
  }

  :global(:root[data-theme='atmosphere']) .search-capsule:focus-within,
  :global(:root[data-wallpaper='on']) .search-capsule:focus-within {
    background: var(--glass-bg-hover);
    border-color: var(--glass-border-hover);
    box-shadow: var(--glass-shadow-hover), 0 0 0 3px var(--accent-soft);
  }

  :global(:root[data-wallpaper='on']) .milestone-pill {
    color: var(--fg-secondary);
  }

  :global(:root[data-wallpaper='on']) .milestone-pill:hover {
    color: var(--fg-primary);
  }

  :global(:root[data-wallpaper='on']) :is(.clock-display, .hero-date-row, .meta-sep) {
    color: var(--fg-on-wallpaper);
    text-shadow: var(--wallpaper-text-shadow);
  }

  :global(:root[data-wallpaper='on']) .hero-date-row {
    color: var(--fg-on-wallpaper-sub);
  }

  .search-capsule-wrap {
    position: relative;
    z-index: 120;
    width: 100%;
    max-width: 640px;
  }

  .search-capsule {
    width: 100%;
    height: 58px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 14px 0 10px;
    border-radius: var(--r-pill);
    border: 1px solid var(--card-border);
    background: var(--bg-surface);
    box-shadow: var(--shadow-pill);
    transition: box-shadow var(--dur-mid) var(--ease-out);
  }

  .search-capsule:hover {
    box-shadow: var(--shadow-pill-hover);
  }

  .search-capsule:focus-within {
    box-shadow: var(--shadow-pill-hover), 0 0 0 3px var(--accent-soft);
  }

  .search-add-btn {
    width: 38px;
    height: 38px;
    flex-shrink: 0;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: var(--fg-muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background-color var(--dur-mid) var(--ease-out),
      color var(--dur-mid) var(--ease-out),
      transform 120ms var(--ease-out);
  }

  .search-add-btn:hover {
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  .search-add-btn:active {
    transform: scale(0.975);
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

  .hero-search-input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: none;
    background: transparent;
    color: var(--fg-primary);
    font-size: 0.9375rem;
    padding: 0 4px;
    outline: none;
    box-shadow: none;
  }

  .hero-search-input::placeholder {
    color: var(--fg-muted);
  }

  .hero-search-input:focus-visible {
    box-shadow: none;
  }

  .search-clear-btn {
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

  .search-clear-btn:hover {
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  .search-clear-btn:active {
    transform: scale(0.975);
  }

  .search-keys {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex-shrink: 0;
  }

  .kbd-light {
    background: var(--bg-subtle);
    border-color: transparent;
    color: var(--fg-muted);
  }

  .inline-dropdown-anchor {
    position: absolute;
    top: calc(100% + 10px);
    left: 0;
    right: 0;
    z-index: 130;
  }

  @media (max-width: 540px) {
    .search-keys {
      display: none;
    }

    .hero-search-input {
      font-size: 0.875rem;
    }
  }
</style>
