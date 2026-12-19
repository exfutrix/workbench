<script lang="ts">
  import Plus from 'lucide-svelte/icons/plus';
  import Flag from 'lucide-svelte/icons/flag';
  import X from 'lucide-svelte/icons/x';
  import { searchPalette } from '$lib/search';
  import { executePaletteItem, loadAuthorizedOpenTabs } from '$lib/searchActions';
  import { store } from '$lib/store.svelte';
  import type { OpenTabInfo, PaletteItem } from '$lib/types';
  import SearchDropdownList from './SearchDropdownList.svelte';
  import ViewSwitcher from './ViewSwitcher.svelte';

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
  let isNarrow = $state(false);
  let inputEl = $state<HTMLInputElement | null>(null);
  let wrapEl = $state<HTMLDivElement | null>(null);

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

  let searchResult = $derived(
    hasQuery
      ? searchPalette(
          query,
          store.data.groups,
          store.data.shortcuts,
          store.data.settings.defaultEngine,
          store.undoCount > 0,
          store.data.folders,
          openTabs
        )
      : { mode: 'search' as const, activeBadge: '', isLocalOnly: false, items: [] }
  );

  let flatItems = $derived(searchResult.items);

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
    if (initial !== undefined) {
      query = initial;
      activeIndex = 0;
      dropdownOpen = initial.trim().length > 0;
    } else if (query.trim().length > 0) {
      dropdownOpen = true;
    }
    void loadAuthorizedOpenTabs().then((tabs) => {
      openTabs = tabs;
    });
    queueMicrotask(() => {
      inputEl?.focus();
      const len = inputEl?.value.length ?? 0;
      inputEl?.setSelectionRange(len, len);
    });
  }

  export function toggleSearchFocus(): void {
    if (typeof document !== 'undefined' && document.activeElement === inputEl) {
      query = '';
      activeIndex = 0;
      dropdownOpen = false;
      inputEl?.blur();
      return;
    }
    focusSearch();
  }

  function resetSearch(blur = false): void {
    query = '';
    activeIndex = 0;
    dropdownOpen = false;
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
      } else if (activeItem.kind === 'shortcut') {
        e.preventDefault();
        query = activeItem.title;
        activeIndex = 0;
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
  <button
    type="button"
    class="clock-btn tabular"
    onclick={() => store.toggleFocusMode()}
    title={store.data.settings.focusMode ? '点击恢复启动页 (Z)' : '点击进入禅意专注态 (Z)'}
  >
    <span class="clock-time">{timeText}</span>
    <span class="clock-cue" aria-hidden="true">
      {store.data.settings.focusMode ? '点击返回启动页' : '点击进入专注态 · Z'}
    </span>
  </button>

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
          void loadAuthorizedOpenTabs().then((tabs) => {
            openTabs = tabs;
          });
          if (query.trim().length > 0) dropdownOpen = true;
        }}
        oninput={() => {
          activeIndex = 0;
          dropdownOpen = query.trim().length > 0;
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

    {#if showDropdown}
      <div class="inline-dropdown-anchor">
        <SearchDropdownList
          items={flatItems}
          {activeIndex}
          onHover={(i) => {
            activeIndex = i;
          }}
          onSelect={(item, useAlt, newTab) => handleExecute(item, useAlt, newTab)}
        />
      </div>
    {/if}
  </div>

  {#if !store.data.settings.focusMode}
    <div class="hero-switcher">
      <ViewSwitcher />
    </div>
  {/if}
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

  .clock-btn {
    position: relative;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    border: none;
    background: transparent;
    padding: 4px 20px 18px;
    border-radius: 20px;
    color: var(--fg-primary);
    transition: background-color var(--dur-mid) var(--ease-out),
      transform 120ms var(--ease-out);
  }

  .clock-btn:hover {
    background: var(--list-row-hover);
  }

  .clock-btn:active {
    transform: scale(0.98);
  }

  .clock-time {
    font-family: var(--font-display);
    font-size: clamp(3.75rem, 6.6vw, 5.1rem);
    font-weight: 350;
    line-height: 1.02;
    letter-spacing: -0.04em;
    font-variant-numeric: tabular-nums;
  }

  .clock-cue {
    position: absolute;
    bottom: 4px;
    left: 50%;
    transform: translateX(-50%);
    white-space: nowrap;
    font-size: 0.7rem;
    color: var(--fg-muted);
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--dur-mid) var(--ease-out);
  }

  .clock-btn:hover .clock-cue,
  .clock-btn:focus-visible .clock-cue {
    opacity: 1;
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
    transform: scale(0.96);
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
    transform: scale(0.95);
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
    transition: background-color var(--dur-mid) var(--ease-out),
      color var(--dur-mid) var(--ease-out);
  }

  .search-clear-btn:hover {
    background: var(--bg-subtle);
    color: var(--fg-primary);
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

  .hero-switcher {
    margin-top: 20px;
    display: flex;
    justify-content: center;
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
