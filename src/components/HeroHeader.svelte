<script lang="ts">
  import Plus from 'lucide-svelte/icons/plus';
  import X from 'lucide-svelte/icons/x';
  import { popSoft } from '$lib/motion';
  import { isExtensionEnvironment } from '$lib/storage';
  import { store } from '$lib/store.svelte';
  import type { PaletteItem } from '$lib/types';
  import type SearchDropdownListType from './SearchDropdownList.svelte';

  import type { WeatherSnapshot } from '$lib/weather';

  type SearchMod = typeof import('$lib/search');
  type SearchActionsMod = typeof import('$lib/searchActions');
  type WeatherMod = typeof import('$lib/weather');

  interface Props {
    onAddShortcut: () => void;
    onRunCommand: (commandId: string) => void;
  }

  let { onAddShortcut, onRunCommand }: Props = $props();

  let now = $state(new Date());
  let weatherData = $state<WeatherSnapshot | null>(null);
  let weatherMod: WeatherMod | null = null;
  let weatherSeq = 0;
  let query = $state('');
  let activeIndex = $state(0);
  let dropdownOpen = $state(false);
  let searchExpanded = $state(false);
  let teleportTabs = $state<PaletteItem[]>([]);
  let teleportBookmarks = $state<PaletteItem[]>([]);
  let teleportCanPrompt = $state(false);
  let teleportSeq = 0;
  let teleportDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  let pinyinReady = $state(false);
  let searchMod = $state<SearchMod | null>(null);
  let searchActionsMod: SearchActionsMod | null = null;
  let DropdownComp = $state<typeof SearchDropdownListType | null>(null);
  let dropdownLoading: Promise<void> | null = null;
  let isNarrow = $state(false);
  let inputEl = $state<HTMLInputElement | null>(null);
  let wrapEl = $state<HTMLDivElement | null>(null);

  function ensureSearchModules(): Promise<void> {
    if (searchMod && searchActionsMod) return Promise.resolve();
    return Promise.all([
      searchMod ? Promise.resolve(searchMod) : import('$lib/search'),
      searchActionsMod ? Promise.resolve(searchActionsMod) : import('$lib/searchActions'),
    ]).then(([sMod, aMod]) => {
      searchMod = sMod;
      searchActionsMod = aMod;
      if (sMod.isPinyinReady()) pinyinReady = true;
    });
  }

  function warmPinyin(): void {
    if (pinyinReady) return;
    void ensureSearchModules().then(() => {
      if (!searchMod) return;
      if (searchMod.isPinyinReady()) {
        pinyinReady = true;
        return;
      }
      void searchMod.ensurePinyinMatcher().then((ok) => {
        if (ok) pinyinReady = true;
      });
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
    if (DropdownComp && searchMod && searchActionsMod) return;
    if (dropdownLoading) return;
    dropdownLoading = Promise.all([
      DropdownComp
        ? Promise.resolve(null)
        : import('./SearchDropdownList.svelte').then((mod) => {
            DropdownComp = mod.default;
          }),
      ensureSearchModules(),
    ]).then(() => {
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
  let isSearchVisible = $derived(
    Boolean(store.data.settings.showSearchByDefault) || searchExpanded || hasQuery
  );
  let isClockShifted = $derived(
    isSearchVisible && !store.data.settings.showSearchByDefault
  );

  let searchResult = $derived.by(() => {
    const _py = pinyinReady;
    void _py;
    const sMod = searchMod;
    return hasQuery && sMod
      ? sMod.searchPalette(
          query,
          store.data.groups,
          store.data.shortcuts,
          store.data.settings.defaultEngine,
          store.undoCount > 0,
          store.data.folders,
          []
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

  function focusInputWhenReady(): void {
    const applyFocus = () => {
      if (!inputEl) return false;
      inputEl.focus();
      const len = inputEl.value.length;
      inputEl.setSelectionRange(len, len);
      return true;
    };
    queueMicrotask(() => {
      if (!applyFocus()) {
        requestAnimationFrame(() => {
          applyFocus();
        });
      }
    });
  }

  export function focusSearch(initial?: string): void {
    ensureDropdown();
    searchExpanded = true;
    if (initial !== undefined) {
      if (!initial.trim()) {
        resetSearch(false);
        searchExpanded = true;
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
    focusInputWhenReady();
  }

  export function closeSearch(): void {
    resetSearch(true);
    searchExpanded = false;
  }

  export function isSearchOpen(): boolean {
    return (
      (searchExpanded || query.trim().length > 0) &&
      !store.data.settings.showSearchByDefault
    );
  }

  export function toggleSearchFocus(): void {
    if (
      typeof document !== 'undefined' &&
      inputEl &&
      document.activeElement === inputEl
    ) {
      closeSearch();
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
    if (!item) return;
    const run = (mod: SearchActionsMod) =>
      mod.executePaletteItem(item, {
        useAlt,
        newTab,
        onDone: () => closeSearch(),
        onRunCommand,
      });
    if (searchActionsMod) {
      run(searchActionsMod);
    } else {
      void ensureSearchModules().then(() => {
        if (searchActionsMod) run(searchActionsMod);
      });
    }
  }

  function handleInputKeydown(e: KeyboardEvent): void {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeSearch();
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
    if (!(e.target instanceof Element)) return;
    if (wrapEl && wrapEl.contains(e.target)) return;
    if (dropdownOpen) {
      dropdownOpen = false;
    }
    if (searchExpanded && !store.data.settings.showSearchByDefault && !query.trim()) {
      closeSearch();
    } else if (searchExpanded && !store.data.settings.showSearchByDefault) {
      // 点击空白处收起按需搜索栏
      closeSearch();
    }
  }

  $effect(() => {
    const wx = store.data.settings.weather;
    const enabled = Boolean(wx?.enabled);
    const city = (wx?.city ?? '').trim();
    const seq = ++weatherSeq;
    if (!enabled || !city) {
      weatherData = null;
      return;
    }
    void (async () => {
      try {
        if (!weatherMod) {
          weatherMod = await import('$lib/weather');
        }
        if (seq !== weatherSeq) return;
        const cached = weatherMod.readCachedWeather(city);
        if (cached) {
          weatherData = cached;
        }
        const fresh = await weatherMod.fetchWeatherForCity(city);
        if (seq !== weatherSeq) return;
        if (fresh) {
          weatherData = fresh;
        }
      } catch {
        // 离线静默降级
      }
    })();
  });

  let showClockSetting = $derived(store.data.settings.showClock !== false);
  let clockDisplay = $derived(store.data.settings.clockDisplay ?? 'both');
  let showTimeEl = $derived(showClockSetting && clockDisplay !== 'date');
  let showDateEl = $derived(showClockSetting && clockDisplay !== 'clock');
  let showGreetingEl = $derived(store.data.settings.showGreeting !== false);

  let timeText = $derived.by(() => {
    const rawH = now.getHours();
    const is12h = Boolean(store.data.settings.clockHour12);
    const hVal = is12h ? rawH % 12 || 12 : rawH;
    const h = is12h ? String(hVal) : String(hVal).padStart(2, '0');
    const m = String(now.getMinutes()).padStart(2, '0');
    if (store.data.settings.clockShowSeconds) {
      const s = String(now.getSeconds()).padStart(2, '0');
      return `${h}:${m}:${s}`;
    }
    return `${h}:${m}`;
  });

  let dateText = $derived.by(() => {
    const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    return `${now.getMonth() + 1}月${now.getDate()}日${weekdays[now.getDay()]}`;
  });

  let weatherTempText = $derived.by(() => {
    if (!weatherData) return '';
    const unit = store.data.settings.weather?.unit === 'f' ? 'f' : 'c';
    const val = unit === 'f' ? Math.round((weatherData.tempC * 9) / 5 + 32) : Math.round(weatherData.tempC);
    return `${val}°`;
  });

  let weatherDisplayMode = $derived(store.data.settings.weather?.display === 'icon' ? 'icon' : 'both');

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

  let greetingLine = $derived.by(() => {
    const name = (store.data.settings.greetingName ?? '').trim();
    return name ? `${greeting}，${name}` : greeting;
  });
</script>

<svelte:window onpointerdown={handleWindowPointerDown} />

<section
  class="hero"
  class:is-clock-shifted={isClockShifted}
  aria-label="时间与全局搜索"
>
  <div class="hero-clock-block">
    {#if showTimeEl || showDateEl}
      <div class="hero-time-group">
        {#if showTimeEl}
          <div class="clock-display tabular" aria-label={`当前时间 ${timeText}`}>
            <span class="clock-time">{timeText}</span>
          </div>
        {/if}

        {#if showDateEl}
          <div class="hero-date-row">
            <span class="meta-date">{dateText}</span>
          </div>
        {/if}
      </div>
    {/if}

    {#if showGreetingEl || (store.data.settings.weather?.enabled && weatherData)}
      <div
        class="hero-greeting-group"
        class:has-top-gap={showTimeEl || showDateEl}
      >
        {#if showGreetingEl}
          <h1 class="hero-greeting">{greetingLine}</h1>
        {/if}

        {#if store.data.settings.weather?.enabled && weatherData}
          <div class="hero-weather" aria-label={`当前天气 ${weatherData.description} ${weatherTempText}`}>
            {#if weatherDisplayMode === 'both'}
              <p class="hero-weather-desc">{weatherData.description}。现在气温 {weatherTempText}</p>
            {/if}
            <div class="hero-weather-chip">
              {#if weatherData.iconKind === 'clear'}
                <svg class="wx-icon wx-sun" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <circle cx="12" cy="12" r="4.5" />
                  <path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none" />
                </svg>
              {:else if weatherData.iconKind === 'rain' || weatherData.iconKind === 'drizzle' || weatherData.iconKind === 'storm'}
                <svg class="wx-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4 14.5A4 4 0 0 1 7.2 7.6 5.5 5.5 0 0 1 17.7 9a3.5 3.5 0 0 1-.2 7H6" />
                  <path d="M8 19v1.5M12 19v1.5M16 19v1.5" />
                </svg>
              {:else if weatherData.iconKind === 'snow'}
                <svg class="wx-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9" />
                </svg>
              {:else}
                <svg class="wx-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M6.5 18h11a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7.4 8.2 3.8 3.8 0 0 0 6.5 18Z" />
                </svg>
              {/if}
              <span class="tabular">{weatherTempText}</span>
            </div>
          </div>
        {/if}
      </div>
    {/if}
  </div>

  {#if isSearchVisible}
    <div class="search-capsule-slot">
      <div
        class="search-capsule-wrap"
        class:is-reveal-anim={!store.data.settings.showSearchByDefault}
        bind:this={wrapEl}
      >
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

  .hero-clock-block {
    display: flex;
    flex-direction: column;
    align-items: center;
    transform: translate3d(0, 0, 0);
    transition: transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .hero.is-clock-shifted .hero-clock-block {
    transform: translate3d(0, -18px, 0);
  }

  .hero-time-group,
  .hero-greeting-group {
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .hero-greeting-group.has-top-gap {
    margin-top: clamp(36px, 9.5vh, 104px);
  }

  @media (max-height: 760px) {
    .hero-greeting-group.has-top-gap {
      margin-top: clamp(22px, 5vh, 46px);
    }
  }

  .clock-display {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    color: var(--fg-primary);
    user-select: none;
  }

  .clock-time {
    font-family: var(--hero-font-family, var(--font-display));
    font-size: calc(clamp(4.8rem, 8.6vw, 6.8rem) * var(--clock-scale, 1));
    font-weight: var(--hero-font-weight, 300);
    line-height: 0.98;
    letter-spacing: -0.025em;
    font-variant-numeric: tabular-nums;
  }

  .hero-date-row {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-top: 8px;
    font-size: clamp(0.98rem, 1.3vw, 1.16rem);
    font-weight: 400;
    letter-spacing: 0.03em;
    color: var(--fg-secondary);
    opacity: 0.9;
    user-select: none;
    animation: hero-micro-shift-up 280ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
  }

  .hero-greeting {
    margin: 0;
    font-family: var(--hero-font-family, var(--font-display));
    font-size: calc(clamp(1.65rem, 2.8vw, 2.35rem) * var(--greeting-scale, 1));
    font-weight: 400;
    line-height: 1.22;
    letter-spacing: -0.01em;
    color: var(--fg-primary);
    user-select: none;
    animation: hero-micro-shift-down 300ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
  }

  .hero-weather {
    margin-top: 8px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    color: var(--fg-secondary);
    user-select: none;
    animation: hero-micro-shift-down 320ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
  }

  .hero-weather-desc {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 400;
    letter-spacing: 0.01em;
  }

  .hero-weather-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 1.05rem;
    font-weight: 500;
  }

  .wx-sun {
    color: #f5c542;
  }

  @keyframes hero-micro-shift-up {
    from {
      transform: translate3d(0, -12px, 0);
      opacity: 0;
    }
    to {
      transform: translate3d(0, 0, 0);
      opacity: 0.9;
    }
  }

  @keyframes hero-micro-shift-down {
    from {
      transform: translate3d(0, 12px, 0);
      opacity: 0;
    }
    to {
      transform: translate3d(0, 0, 0);
      opacity: 1;
    }
  }

  .search-capsule-slot {
    width: 100%;
    max-width: 640px;
    min-height: 58px;
    margin-top: 22px;
    display: flex;
    align-items: flex-start;
    justify-content: center;
  }

  /* 严禁对包裹 backdrop-filter 元素的父容器施加 opacity 动画：仅纯 GPU 位移与微缩放 */
  .search-capsule-wrap.is-reveal-anim {
    transform-origin: center top;
    animation: search-reveal 220ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
  }

  @keyframes search-reveal {
    from {
      transform: translate3d(0, 10px, 0) scale(0.965);
    }
    to {
      transform: translate3d(0, 0, 0) scale(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .hero-clock-block {
      transition: none !important;
    }

    .search-capsule-wrap.is-reveal-anim,
    .hero-date-row,
    .hero-greeting {
      animation: none !important;
    }
  }

  /* Bonjourr 极轻悬浮搜索胶囊：默认态更通透克制，悬停/聚焦再提亮收敛 */
  :global(:root[data-theme='atmosphere']) .search-capsule {
    background: oklch(1 0 0 / 0.58);
    backdrop-filter: var(--glass-pill-blur);
    -webkit-backdrop-filter: var(--glass-pill-blur);
    border: 1px solid oklch(1 0 0 / 0.62);
    box-shadow:
      inset 0 1px 0 oklch(1 0 0 / 0.68),
      0 8px 28px -12px oklch(0.30 0.03 245 / 0.12),
      0 2px 6px -2px oklch(0.30 0.025 245 / 0.05);
  }

  :global(:root[data-wallpaper='on']:not([data-theme='dark'])) .search-capsule {
    background: oklch(1 0 0 / 0.46);
    backdrop-filter: var(--glass-pill-blur);
    -webkit-backdrop-filter: var(--glass-pill-blur);
    border: 1px solid oklch(1 0 0 / 0.42);
    box-shadow:
      inset 0 1px 0 oklch(1 0 0 / 0.58),
      0 10px 30px -12px rgba(8, 14, 28, 0.22);
  }

  :global(:root[data-wallpaper='on'][data-wallpaper-tone='light']) .search-capsule {
    background: oklch(1 0 0 / 0.58);
    border-color: oklch(1 0 0 / 0.62);
    box-shadow:
      inset 0 1px 0 oklch(1 0 0 / 0.80),
      0 8px 26px -12px rgba(15, 23, 42, 0.16);
  }

  :global(:root[data-theme='dark'][data-wallpaper='on']) .search-capsule {
    background: oklch(0.20 0.018 258 / 0.52);
    backdrop-filter: var(--glass-pill-blur);
    -webkit-backdrop-filter: var(--glass-pill-blur);
    border: 1px solid oklch(1 0 0 / 0.16);
    box-shadow:
      inset 0 1px 0 oklch(1 0 0 / 0.28),
      0 12px 32px -12px rgba(0, 0, 0, 0.46);
  }

  :global(:root[data-theme='atmosphere']) .search-capsule:hover,
  :global(:root[data-wallpaper='on']) .search-capsule:hover {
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

  :global(:root[data-wallpaper='on']:not([data-theme='dark'])) .search-capsule:hover,
  :global(:root[data-wallpaper='on']:not([data-theme='dark'])) .search-capsule:focus-within {
    background: oklch(1 0 0 / 0.72);
  }

  :global(:root[data-theme='dark'][data-wallpaper='on']) .search-capsule:hover,
  :global(:root[data-theme='dark'][data-wallpaper='on']) .search-capsule:focus-within {
    background: oklch(0.26 0.018 258 / 0.72);
  }

  :global(:root[data-wallpaper='on']) :is(.clock-display, .hero-date-row, .hero-greeting, .hero-weather) {
    color: var(--fg-on-wallpaper);
    text-shadow: var(--wallpaper-text-shadow);
  }

  :global(:root[data-wallpaper='on']) :is(.hero-date-row, .hero-weather-desc) {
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
    .clock-time {
      font-size: clamp(3.6rem, 16vw, 4.8rem);
    }

    .hero-greeting {
      font-size: clamp(1.35rem, 6vw, 1.75rem);
      margin-top: 14px;
    }

    .search-capsule {
      height: 50px;
    }

    .search-keys {
      display: none;
    }

    .hero-search-input {
      font-size: 0.875rem;
    }
  }

  @media (max-height: 760px) {
    .clock-time {
      font-size: clamp(3.8rem, 7.2vw, 5.2rem);
    }

    .hero-date-row {
      margin-top: 6px;
      font-size: 1rem;
    }

    .hero-greeting {
      margin-top: 14px;
      font-size: clamp(1.35rem, 2.3vw, 1.85rem);
    }

    .search-capsule-slot {
      margin-top: 16px;
    }
  }
</style>
