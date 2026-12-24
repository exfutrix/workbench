<script lang="ts">
  import { fly } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import Download from 'lucide-svelte/icons/download';
  import Upload from 'lucide-svelte/icons/upload';
  import RotateCcw from 'lucide-svelte/icons/rotate-ccw';
  import History from 'lucide-svelte/icons/history';
  import ImagePlus from 'lucide-svelte/icons/image-plus';
  import Trash2 from 'lucide-svelte/icons/trash-2';
  import Bookmark from 'lucide-svelte/icons/bookmark';
  import HardDrive from 'lucide-svelte/icons/hard-drive';
  import Copy from 'lucide-svelte/icons/copy';
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import ChevronDown from 'lucide-svelte/icons/chevron-down';
  import ChevronRight from 'lucide-svelte/icons/chevron-right';
  import Plus from 'lucide-svelte/icons/plus';
  import X from 'lucide-svelte/icons/x';
  import { SEARCH_ENGINES, THEME_META } from '$lib/defaults';
  import { focusTrap } from '$lib/focusTrap';
  import { isExtensionEnvironment } from '$lib/storage';
  import { store } from '$lib/store.svelte';
  import type {
    ClockDisplayMode,
    DailyWallpaperFrequency,
    DockStyle,
    HeroFontFamily,
    HeroFontWeight,
    WallpaperTexture,
  } from '$lib/types';

  export type SettingsTabId =
    | 'general'
    | 'appearance'
    | 'dock'
    | 'sync'
    | 'about';

  interface Props {
    open: boolean;
    initialTab?: SettingsTabId;
    onClose: () => void;
    onTriggerSync: () => Promise<void>;
  }

  let { open, initialTab = 'appearance', onClose, onTriggerSync }: Props = $props();

  let vault = $state('');
  let dailyPath = $state('');
  let githubUsername = $state('');
  let rssFeedUrl = $state('');
  let tabTitleInput = $state('');
  let customFontInput = $state('');
  let weatherCityInput = $state('');
  let quickTitle = $state('');
  let quickUrl = $state('');

  let teleportGranted = $state(false);
  let teleportSupported = $state(false);

  let wpBlur = $state(0);
  let wpDim = $state(18);
  let wpBrightness = $state(100);
  let wpFadeIn = $state(280);
  let wpBusy = $state(false);

  let fileInput = $state<HTMLInputElement | null>(null);
  let bmInput = $state<HTMLInputElement | null>(null);
  let wpInput = $state<HTMLInputElement | null>(null);
  let bodyEl = $state<HTMLDivElement | null>(null);

  let resetArmed = $state(false);
  let showAllSnapshots = $state(false);
  let syncExpanded = $state(false);

  // GitHub Gist 云同步状态（按需懒加载凭证模块）
  let syncToken = $state('');
  let syncGistId = $state('');
  let syncPassphrase = $state('');
  let syncAutoIdle = $state(false);
  let syncLastAt = $state<number | null>(null);
  let syncEtag = $state('');
  let syncLoaded = $state(false);
  let showPatGuide = $state(false);

  let showAll = $derived(Boolean(store.data.settings.showAllSettings));
  let wp = $derived(store.data.settings.wallpaper);
  let wpActive = $derived(Boolean(store.wallpaperUrl || wp.enabled));
  let wpSource = $derived(wp.source ?? (wp.enabled ? 'local' : 'none'));
  let dockMaxItems = $derived(store.data.settings.dockMaxItems ?? 8);
  let dockPinCount = $derived(store.getDockShortcuts().length);
  let wxSettings = $derived(
    store.data.settings.weather ?? {
      enabled: false,
      city: '',
      unit: 'c' as const,
      display: 'both' as const,
    }
  );
  let visibleSnapshots = $derived(
    showAllSnapshots ? store.snapshots : store.snapshots.slice(0, 6)
  );
  let configPreviewJson = $derived(
    showAll ? JSON.stringify(store.data, null, 2) : ''
  );

  async function loadSyncFieldsLazy() {
    const mod = await import('$lib/sync/gist');
    const creds = await mod.loadSyncCredentials();
    syncToken = creds.token;
    syncGistId = creds.gistId;
    syncPassphrase = creds.passphrase;
    syncAutoIdle = creds.autoCheckOnIdle;
    syncLastAt = creds.lastSyncAt;
    syncEtag = creds.baseEtag;
    syncLoaded = true;
  }

  async function saveSyncFieldsLazy(silent = true) {
    const mod = await import('$lib/sync/gist');
    const existing = await mod.loadSyncCredentials();
    const nextGistId = syncGistId.trim();
    const gistChanged = existing.gistId.trim() !== nextGistId;
    await mod.saveSyncCredentials({
      ...existing,
      token: syncToken,
      gistId: nextGistId,
      passphrase: syncPassphrase,
      autoCheckOnIdle: syncAutoIdle,
      baseEtag: gistChanged ? '' : existing.baseEtag,
      lastSyncedUpdatedAt: gistChanged ? null : existing.lastSyncedUpdatedAt,
    });
    if (gistChanged) {
      syncEtag = '';
    }
    if (!silent) store.showToast('同步配置已安全保存至本地');
  }

  async function loadTeleportStatusLazy() {
    if (!isExtensionEnvironment()) {
      teleportSupported = false;
      teleportGranted = false;
      return;
    }
    const mod = await import('$lib/teleport');
    const perm = await mod.getTeleportPermissionState();
    teleportSupported = perm.supported;
    teleportGranted = perm.allGranted;
  }

  async function enableTeleportFromSettings() {
    if (!isExtensionEnvironment()) return;
    const mod = await import('$lib/teleport');
    const perm = await mod.requestTeleportPermissions();
    teleportSupported = perm.supported;
    teleportGranted = perm.allGranted;
    if (perm.allGranted) {
      store.showToast('已开启标签页与书签瞬移');
    }
  }

  $effect(() => {
    if (open) {
      vault = store.data.settings.obsidian.vault;
      dailyPath = store.data.settings.obsidian.dailyPath;
      githubUsername = store.data.settings.githubUsername || '';
      rssFeedUrl = store.data.settings.rssFeedUrl || '';
      tabTitleInput = store.data.settings.tabTitle || '';
      customFontInput = store.data.settings.customFontFamily || '';
      weatherCityInput = store.data.settings.weather?.city || '';
      wpBlur = store.data.settings.wallpaper.blur;
      wpDim = store.data.settings.wallpaper.dim;
      wpBrightness = store.data.settings.wallpaper.brightness ?? 100;
      wpFadeIn = store.data.settings.wallpaper.fadeInMs ?? 280;
      resetArmed = false;
      void store.refreshStorageDiagnostics();
      void loadTeleportStatusLazy();
      if (initialTab === 'sync') {
        syncExpanded = true;
        if (!syncLoaded) void loadSyncFieldsLazy();
        queueMicrotask(() => {
          const target = bodyEl?.querySelector('#settings-sec-sync');
          target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    }
  });

  $effect(() => {
    if (open && syncExpanded && !syncLoaded) {
      void loadSyncFieldsLazy();
    }
  });

  $effect(() => {
    if (!open || typeof chrome === 'undefined' || !chrome.permissions) return;
    const onPermChange = () => {
      void loadTeleportStatusLazy();
    };
    type PermEventLike = {
      addListener?: (cb: () => void) => void;
      removeListener?: (cb: () => void) => void;
    };
    const onAdded = chrome.permissions.onAdded as unknown as PermEventLike | undefined;
    const onRemoved = chrome.permissions.onRemoved as unknown as PermEventLike | undefined;
    onAdded?.addListener?.(onPermChange);
    onRemoved?.addListener?.(onPermChange);
    return () => {
      onAdded?.removeListener?.(onPermChange);
      onRemoved?.removeListener?.(onPermChange);
    };
  });

  function formatSyncTime(ts: number | null): string {
    if (!ts) return '尚未同步';
    return new Date(ts).toLocaleString('zh-CN', { hour12: false });
  }

  function formatBytes(bytes: number | null): string {
    if (bytes === null) return '不可用';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function saveObsidian() {
    store.updateObsidianSettings(vault, dailyPath);
    store.showToast('Obsidian 配置已保存');
  }

  function saveGithubUsername() {
    const clean = githubUsername.trim().replace(/^@/, '').slice(0, 39);
    githubUsername = clean;
    store.setGithubUsername(clean);
  }

  function saveRssFeedUrl() {
    store.setRssFeedUrl(rssFeedUrl.trim());
    rssFeedUrl = store.data.settings.rssFeedUrl || '';
  }

  function saveWeatherCity() {
    const clean = weatherCityInput.trim().slice(0, 40);
    weatherCityInput = clean;
    store.updateWeatherSettings({ city: clean });
  }

  function submitQuickLink() {
    const url = quickUrl.trim();
    if (!url) return;
    const groupId =
      store.data.settings.activeGroupId !== 'all'
        ? store.data.settings.activeGroupId
        : store.data.groups[0]?.id || 'ai';
    const res = store.saveShortcut({
      title: quickTitle.trim(),
      url,
      groupId,
      iconMode: 'badge',
    });
    if (!res.ok) {
      store.showToast(res.error || '添加失败');
      return;
    }
    quickTitle = '';
    quickUrl = '';
  }

  async function handleWallpaperUpload(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    wpBusy = true;
    const res = await store.uploadWallpaper(file);
    wpBusy = false;
    if (!res.ok) store.showToast(res.error || '壁纸处理失败');
    input.value = '';
  }

  function handleWallpaperSliderPreview() {
    if (!wpActive) return;
    store.updateWallpaperVisuals(
      {
        blur: wpBlur,
        dim: wpDim,
        brightness: wpBrightness,
        fadeInMs: wpFadeIn,
      },
      false
    );
  }

  function applyWallpaperSliders() {
    if (!wpActive) return;
    store.updateWallpaperVisuals(
      {
        blur: wpBlur,
        dim: wpDim,
        brightness: wpBrightness,
        fadeInMs: wpFadeIn,
      },
      true
    );
  }

  async function handleSelectWallpaperSource(source: 'none' | 'local' | 'daily') {
    if (source === 'none') {
      if (wpActive) await store.removeWallpaper();
      return;
    }
    if (source === 'local') {
      wpInput?.click();
      return;
    }
    if (source === 'daily') {
      if (wpSource === 'daily' && store.wallpaperUrl) return;
      await store.loadDailyWallpaper({ forceRefresh: false, silent: false });
    }
  }

  async function handleImport(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = store.importJson(text);
    if (!res.ok) store.showToast(res.error || '导入失败');
    input.value = '';
  }

  async function handleBookmarksImport(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const text = await file.text();
    await store.importChromeBookmarks(text);
    input.value = '';
  }

  function handleReset() {
    if (!resetArmed) {
      resetArmed = true;
      return;
    }
    store.resetDefaults();
    resetArmed = false;
  }

  function handleEnterBlur(e: KeyboardEvent, onCommit: () => void) {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      onCommit();
      (e.currentTarget as HTMLElement | null)?.blur();
    }
  }
</script>

{#if open}
  <div
    class="settings-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div
      class="settings-window settings-drawer"
      role="dialog"
      aria-modal="true"
      aria-label="偏好设置"
      use:focusTrap
      transition:fly={{ x: 400, duration: 240, opacity: 1, easing: cubicOut }}
    >
      <header class="drawer-head">
        <h2>偏好设置</h2>
        <button
          type="button"
          class="drawer-close-btn"
          onclick={onClose}
          aria-label="关闭设置"
          title="关闭 (Esc)"
        >
          <X size={17} strokeWidth={1.9} />
        </button>
      </header>

      <div class="drawer-body" bind:this={bodyEl}>
        <!-- 通用 -->
        <section class="ios-section" aria-label="通用">
          <h3 class="ios-sec-title">通用</h3>
          <div class="ios-card">
            <div class="ios-row">
              <div class="ios-row-meta">
                <span class="ios-row-title">显示所有设置</span>
                <span class="ios-row-sub">展开字体、纹理、自定义 CSS 与 JSON 管理</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={showAll}
                aria-label="显示所有设置"
                class="ios-switch"
                class:is-on={showAll}
                onclick={() => store.setShowAllSettings(!showAll)}
              >
                <span class="ios-switch-thumb" aria-hidden="true"></span>
              </button>
            </div>

            <div class="ios-row ios-row-stack">
              <span class="ios-row-title">主题模式</span>
              <div class="theme-grid">
                {#each THEME_META as t (t.id)}
                  <button
                    type="button"
                    class="theme-card"
                    class:active={store.data.settings.theme === t.id}
                    onclick={() => store.setTheme(t.id)}
                  >
                    <span class="swatch-preview" style:background={t.swatchCanvas}>
                      <span class="swatch-dot" style:background={t.swatchAccent}></span>
                      <span class="swatch-bar" style:background={t.swatchInk}></span>
                    </span>
                    <span class="theme-name">{t.name}</span>
                  </button>
                {/each}
              </div>
            </div>

            <div class="ios-row ios-row-stack">
              <span class="ios-row-title">默认搜索引擎</span>
              <div class="segmented engine-segmented" role="radiogroup" aria-label="默认搜索引擎">
                {#each SEARCH_ENGINES as eng (eng.id)}
                  <button
                    type="button"
                    role="radio"
                    aria-checked={store.data.settings.defaultEngine === eng.id}
                    class:active={store.data.settings.defaultEngine === eng.id}
                    onclick={() => store.setDefaultEngine(eng.id)}
                  >
                    {eng.shortLabel}
                  </button>
                {/each}
              </div>
            </div>

            {#if showAll}
              <div class="ios-row">
                <span class="ios-row-title">选项卡标题</span>
                <input
                  class="ios-input ios-input-compact"
                  type="text"
                  maxlength="40"
                  placeholder="新标签页"
                  aria-label="选项卡标题"
                  bind:value={tabTitleInput}
                  oninput={() => store.setTabTitle(tabTitleInput)}
                  onblur={() => store.setTabTitle(tabTitleInput)}
                />
              </div>

              <div class="ios-row">
                <div class="ios-row-meta">
                  <span class="ios-row-title">隐藏右下角图标</span>
                  <span class="ios-row-sub">静息时隐身，悬停右下角浮现</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(store.data.settings.hideCornerIcons)}
                  aria-label="隐藏右下角图标"
                  class="ios-switch"
                  class:is-on={Boolean(store.data.settings.hideCornerIcons)}
                  onclick={() =>
                    store.setHideCornerIcons(!store.data.settings.hideCornerIcons)}
                >
                  <span class="ios-switch-thumb" aria-hidden="true"></span>
                </button>
              </div>
            {/if}
          </div>
        </section>

        <!-- 背景 -->
        <section class="ios-section" aria-label="背景">
          <div class="ios-sec-head">
            <h3 class="ios-sec-title">背景</h3>
            <span class="ios-sec-tag mono">IndexedDB</span>
          </div>
          <div class="ios-card">
            <div class="ios-row ios-row-stack">
              <div class="segmented" role="radiogroup" aria-label="背景来源">
                <button
                  type="button"
                  role="radio"
                  aria-checked={wpSource === 'none'}
                  class:active={wpSource === 'none'}
                  onclick={() => void handleSelectWallpaperSource('none')}
                >
                  纯光影底
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={wpSource === 'local'}
                  class:active={wpSource === 'local'}
                  onclick={() => void handleSelectWallpaperSource('local')}
                >
                  本地图片
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={wpSource === 'daily'}
                  class:active={wpSource === 'daily'}
                  disabled={store.dailyWallpaperBusy}
                  onclick={() => void handleSelectWallpaperSource('daily')}
                >
                  每日摄影
                </button>
              </div>
              <input
                bind:this={wpInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                class="sr-only"
                onchange={handleWallpaperUpload}
              />
            </div>

            <div class="ios-row">
              <div class="ios-row-meta">
                <span class="ios-row-title">
                  {wpSource === 'daily'
                    ? '每日在线摄影'
                    : '自定义本地图片'}
                </span>
                <span class="ios-row-sub">
                  {#if wpSource === 'daily' && wp.dailyPhotoCredit}
                    图片来自 {wp.dailyPhotoCredit}
                  {:else}
                    仅存本地 IndexedDB，不同步原图
                  {/if}
                </span>
              </div>
              <div class="inline-actions">
                {#if wpSource === 'daily'}
                  <button
                    type="button"
                    class="ios-pill-btn"
                    aria-label="刷新每日摄影"
                    disabled={store.dailyWallpaperBusy}
                    onclick={() =>
                      void store.loadDailyWallpaper({
                        forceRefresh: true,
                        silent: false,
                      })}
                  >
                    <RefreshCw size={13} strokeWidth={2} />
                    {store.dailyWallpaperBusy ? '获取中' : '换一张'}
                  </button>
                {:else}
                  <button
                    type="button"
                    class="ios-pill-btn"
                    disabled={wpBusy}
                    onclick={() => wpInput?.click()}
                  >
                    <ImagePlus size={13} strokeWidth={2} />
                    {wpBusy ? '保存中' : wpActive ? '更换' : '选择图片'}
                  </button>
                {/if}
                {#if wpActive}
                  <button
                    type="button"
                    class="ios-pill-btn is-subtle"
                    onclick={() => void store.removeWallpaper()}
                  >
                    <Trash2 size={13} strokeWidth={1.85} />
                    恢复纯光影底
                  </button>
                {/if}
              </div>
            </div>

            {#if wpSource === 'daily'}
              <div class="ios-row">
                <span class="ios-row-title">切换频率</span>
                <select
                  class="ios-select"
                  aria-label="每日摄影切换频率"
                  value={wp.dailyFrequency ?? 'daily'}
                  onchange={(e) =>
                    store.updateWallpaperVisuals(
                      {
                        dailyFrequency: (e.currentTarget as HTMLSelectElement)
                          .value as DailyWallpaperFrequency,
                      },
                      true
                    )}
                >
                  <option value="daily">每日自动</option>
                  <option value="manual">仅手动刷新</option>
                </select>
              </div>
            {/if}

            {#if wpActive}
              <div class="ios-row ios-row-stack wp-sliders">
                <label class="slider-row">
                  <span>模糊度 <strong class="mono">{wpBlur}px</strong></span>
                  <input
                    type="range"
                    aria-label="壁纸模糊度"
                    min="0"
                    max="32"
                    step="1"
                    bind:value={wpBlur}
                    oninput={handleWallpaperSliderPreview}
                    onchange={applyWallpaperSliders}
                  />
                </label>
                <label class="slider-row">
                  <span>亮度 <strong class="mono">{wpBrightness}%</strong></span>
                  <input
                    type="range"
                    aria-label="壁纸亮度"
                    min="40"
                    max="120"
                    step="1"
                    bind:value={wpBrightness}
                    oninput={handleWallpaperSliderPreview}
                    onchange={applyWallpaperSliders}
                  />
                </label>
                <label class="slider-row">
                  <span>暗角压暗 <strong class="mono">{wpDim}%</strong></span>
                  <input
                    type="range"
                    aria-label="暗角压暗"
                    min="0"
                    max="45"
                    step="1"
                    bind:value={wpDim}
                    oninput={handleWallpaperSliderPreview}
                    onchange={applyWallpaperSliders}
                  />
                </label>
                {#if showAll}
                  <label class="slider-row">
                    <span>淡入时间 <strong class="mono">{wpFadeIn}ms</strong></span>
                    <input
                      type="range"
                      aria-label="壁纸淡入时间"
                      min="0"
                      max="800"
                      step="20"
                      bind:value={wpFadeIn}
                      oninput={handleWallpaperSliderPreview}
                      onchange={applyWallpaperSliders}
                    />
                  </label>
                {/if}
                {#if wp.accentColor}
                  <div class="accent-row">
                    <span class="accent-chip">
                      <span class="accent-dot" style:background={wp.accentColor}></span>
                      <span>壁纸自动取色</span>
                    </span>
                    <button
                      type="button"
                      class="ios-text-btn"
                      onclick={() => store.resetWallpaperAccent()}
                    >
                      恢复默认色
                    </button>
                  </div>
                {/if}
              </div>

              {#if showAll}
                <div class="ios-row">
                  <span class="ios-row-title">纹理叠加</span>
                  <select
                    class="ios-select"
                    aria-label="壁纸纹理叠加"
                    value={wp.texture ?? 'none'}
                    onchange={(e) =>
                      store.updateWallpaperVisuals(
                        {
                          texture: (e.currentTarget as HTMLSelectElement)
                            .value as WallpaperTexture,
                        },
                        true
                      )}
                  >
                    <option value="none">无</option>
                    <option value="grain">胶片颗粒</option>
                    <option value="dots">微点阵</option>
                    <option value="paper">纸纹</option>
                  </select>
                </div>
              {/if}
            {/if}
          </div>
        </section>

        <!-- 快速链接 -->
        <section class="ios-section" aria-label="快速链接">
          <h3 class="ios-sec-title">快速链接</h3>
          <div class="ios-card">
            <div class="ios-row">
              <div class="ios-row-meta">
                <span class="ios-row-title">显示桌面快捷方式</span>
                <span class="ios-row-sub">默认隐藏，按 D 键随时呼出</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(store.data.settings.showDockShortcuts)}
                aria-label="显示桌面快捷方式"
                class="ios-switch"
                class:is-on={Boolean(store.data.settings.showDockShortcuts)}
                onclick={() =>
                  store.setShowDockShortcuts(!store.data.settings.showDockShortcuts)}
              >
                <span class="ios-switch-thumb" aria-hidden="true"></span>
              </button>
            </div>

            <div class="ios-row ios-row-stack">
              <span class="ios-row-title">添加链接</span>
              <div class="quick-add-row">
                <input
                  class="ios-input quick-title"
                  type="text"
                  placeholder="标题"
                  aria-label="快捷方式标题"
                  bind:value={quickTitle}
                  onkeydown={(e) => handleEnterBlur(e, submitQuickLink)}
                />
                <input
                  class="ios-input quick-url"
                  type="text"
                  placeholder="example.com"
                  aria-label="快捷方式网址"
                  bind:value={quickUrl}
                  onkeydown={(e) => handleEnterBlur(e, submitQuickLink)}
                />
                <button
                  type="button"
                  class="ios-icon-btn"
                  aria-label="快速添加链接"
                  onclick={submitQuickLink}
                >
                  <Plus size={15} strokeWidth={2} />
                </button>
              </div>
            </div>

            <div class="ios-row">
              <span class="ios-row-title">在新标签页打开链接</span>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(store.data.settings.openLinksInNewTab)}
                aria-label="在新标签页打开链接"
                class="ios-switch"
                class:is-on={Boolean(store.data.settings.openLinksInNewTab)}
                onclick={() =>
                  store.setOpenLinksInNewTab(!store.data.settings.openLinksInNewTab)}
              >
                <span class="ios-switch-thumb" aria-hidden="true"></span>
              </button>
            </div>

            <div class="ios-row">
              <span class="ios-row-title">已固定桌面应用</span>
              <span class="ios-badge mono">{dockPinCount} / {dockMaxItems}</span>
            </div>

            {#if showAll}
              <div class="ios-row ios-row-stack">
                <label class="slider-row">
                  <span>图标圆角 <strong class="mono">{store.data.settings.dockRadius ?? 13}px</strong></span>
                  <input
                    type="range"
                    aria-label="图标圆角"
                    min="6"
                    max="24"
                    step="1"
                    value={store.data.settings.dockRadius ?? 13}
                    oninput={(e) =>
                      store.setDockRadius(Number((e.currentTarget as HTMLInputElement).value))}
                  />
                </label>
                <label class="slider-row">
                  <span>每行链接数 <strong class="mono">{dockMaxItems}</strong></span>
                  <input
                    type="range"
                    aria-label="每行链接数"
                    min="4"
                    max="10"
                    step="1"
                    value={dockMaxItems}
                    oninput={(e) =>
                      store.setDockMaxItems(Number((e.currentTarget as HTMLInputElement).value))}
                  />
                </label>
              </div>

              <div class="ios-row">
                <span class="ios-row-title">显示风格</span>
                <select
                  class="ios-select"
                  aria-label="快捷方式风格"
                  value={store.data.settings.dockStyle ?? 'icon'}
                  onchange={(e) =>
                    store.setDockStyle(
                      (e.currentTarget as HTMLSelectElement).value as DockStyle
                    )}
                >
                  <option value="icon">仅图标</option>
                  <option value="icon-label">图标与标题</option>
                </select>
              </div>

              <div class="ios-row">
                <span class="ios-row-title">Launchpad 密度</span>
                <div class="segmented compact-seg">
                  <button
                    type="button"
                    class:active={store.data.settings.iconSize === 'standard'}
                    onclick={() => store.setIconSize('standard')}
                  >
                    舒展
                  </button>
                  <button
                    type="button"
                    class:active={store.data.settings.iconSize === 'compact'}
                    onclick={() => store.setIconSize('compact')}
                  >
                    紧凑
                  </button>
                </div>
              </div>

              <div class="ios-row">
                <span class="ios-row-title">色彩风格</span>
                <div class="segmented compact-seg" role="radiogroup" aria-label="图标色彩风格">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={store.data.settings.iconStyle !== 'monochrome'}
                    class:active={store.data.settings.iconStyle !== 'monochrome'}
                    onclick={() => store.setIconStyle('color')}
                  >
                    原色图标
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={store.data.settings.iconStyle === 'monochrome'}
                    class:active={store.data.settings.iconStyle === 'monochrome'}
                    onclick={() => store.setIconStyle('monochrome')}
                  >
                    极简同色
                  </button>
                </div>
              </div>
            {/if}
          </div>
        </section>

        <!-- 时间与日期 -->
        <section class="ios-section" aria-label="时间与日期">
          <h3 class="ios-sec-title">时间与日期</h3>
          <div class="ios-card">
            <div class="ios-row">
              <span class="ios-row-title">启用时钟与日期</span>
              <button
                type="button"
                role="switch"
                aria-checked={store.data.settings.showClock !== false}
                aria-label="启用时钟与日期"
                class="ios-switch"
                class:is-on={store.data.settings.showClock !== false}
                onclick={() => store.setShowClock(store.data.settings.showClock === false)}
              >
                <span class="ios-switch-thumb" aria-hidden="true"></span>
              </button>
            </div>

            <div class="ios-row">
              <span class="ios-row-title">12 小时制</span>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(store.data.settings.clockHour12)}
                aria-label="12 小时制"
                class="ios-switch"
                class:is-on={Boolean(store.data.settings.clockHour12)}
                onclick={() => store.setClockHour12(!store.data.settings.clockHour12)}
              >
                <span class="ios-switch-thumb" aria-hidden="true"></span>
              </button>
            </div>

            <div class="ios-row">
              <span class="ios-row-title">显示秒</span>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(store.data.settings.clockShowSeconds)}
                aria-label="显示秒"
                class="ios-switch"
                class:is-on={Boolean(store.data.settings.clockShowSeconds)}
                onclick={() => store.setClockShowSeconds(!store.data.settings.clockShowSeconds)}
              >
                <span class="ios-switch-thumb" aria-hidden="true"></span>
              </button>
            </div>

            <div class="ios-row ios-row-stack">
              <label class="slider-row">
                <span>时钟大小 <strong class="mono">{Math.round((store.data.settings.clockScale ?? 1) * 100)}%</strong></span>
                <input
                  type="range"
                  aria-label="时钟大小"
                  min="0.75"
                  max="1.4"
                  step="0.05"
                  value={store.data.settings.clockScale ?? 1}
                  oninput={(e) =>
                    store.setClockScale(Number((e.currentTarget as HTMLInputElement).value))}
                />
              </label>
            </div>

            {#if showAll}
              <div class="ios-row">
                <span class="ios-row-title">显示内容</span>
                <select
                  class="ios-select"
                  aria-label="时钟显示内容"
                  value={store.data.settings.clockDisplay ?? 'both'}
                  onchange={(e) =>
                    store.setClockDisplay(
                      (e.currentTarget as HTMLSelectElement).value as ClockDisplayMode
                    )}
                >
                  <option value="both">时钟和日期</option>
                  <option value="clock">仅时钟</option>
                  <option value="date">仅日期</option>
                </select>
              </div>
            {/if}
          </div>
        </section>

        <!-- 天气与问候 -->
        <section class="ios-section" aria-label="天气与问候">
          <h3 class="ios-sec-title">天气与问候</h3>
          <div class="ios-card">
            <div class="ios-row">
              <span class="ios-row-title">问候语</span>
              <button
                type="button"
                role="switch"
                aria-checked={store.data.settings.showGreeting !== false}
                aria-label="显示问候语"
                class="ios-switch"
                class:is-on={store.data.settings.showGreeting !== false}
                onclick={() =>
                  store.setShowGreeting(store.data.settings.showGreeting === false)}
              >
                <span class="ios-switch-thumb" aria-hidden="true"></span>
              </button>
            </div>

            <div class="ios-row">
              <span class="ios-row-title">问候昵称</span>
              <input
                class="ios-input ios-input-compact"
                type="text"
                maxlength="24"
                placeholder="姓名"
                aria-label="问候昵称"
                value={store.data.settings.greetingName ?? ''}
                oninput={(e) =>
                  store.setGreetingName((e.currentTarget as HTMLInputElement).value)}
              />
            </div>

            {#if showAll}
              <div class="ios-row ios-row-stack">
                <label class="slider-row">
                  <span>问候语大小 <strong class="mono">{Math.round((store.data.settings.greetingScale ?? 1) * 100)}%</strong></span>
                  <input
                    type="range"
                    aria-label="问候语大小"
                    min="0.75"
                    max="1.4"
                    step="0.05"
                    value={store.data.settings.greetingScale ?? 1}
                    oninput={(e) =>
                      store.setGreetingScale(Number((e.currentTarget as HTMLInputElement).value))}
                  />
                </label>
              </div>
            {/if}

            <div class="ios-row">
              <div class="ios-row-meta">
                <span class="ios-row-title">极简天气</span>
                <span class="ios-row-sub">关闭时零网络请求，开启后按 30 分钟缓存</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={wxSettings.enabled}
                aria-label="启用极简天气"
                class="ios-switch"
                class:is-on={wxSettings.enabled}
                onclick={() =>
                  store.updateWeatherSettings({ enabled: !wxSettings.enabled })}
              >
                <span class="ios-switch-thumb" aria-hidden="true"></span>
              </button>
            </div>

            {#if wxSettings.enabled}
              <div class="ios-row">
                <span class="ios-row-title">城市</span>
                <input
                  class="ios-input ios-input-compact"
                  type="text"
                  maxlength="40"
                  placeholder="如 上海 / Beijing"
                  aria-label="天气城市"
                  bind:value={weatherCityInput}
                  onblur={saveWeatherCity}
                  onkeydown={(e) => handleEnterBlur(e, saveWeatherCity)}
                />
              </div>

              <div class="ios-row">
                <span class="ios-row-title">温度单位</span>
                <div class="segmented compact-seg">
                  <button
                    type="button"
                    class:active={wxSettings.unit === 'c'}
                    onclick={() => store.updateWeatherSettings({ unit: 'c' })}
                  >
                    °C
                  </button>
                  <button
                    type="button"
                    class:active={wxSettings.unit === 'f'}
                    onclick={() => store.updateWeatherSettings({ unit: 'f' })}
                  >
                    °F
                  </button>
                </div>
              </div>

              <div class="ios-row">
                <span class="ios-row-title">显示方式</span>
                <select
                  class="ios-select"
                  aria-label="天气显示方式"
                  value={wxSettings.display}
                  onchange={(e) =>
                    store.updateWeatherSettings({
                      display: (e.currentTarget as HTMLSelectElement).value as
                        | 'both'
                        | 'icon',
                    })}
                >
                  <option value="both">描述和图标</option>
                  <option value="icon">仅图标</option>
                </select>
              </div>
            {/if}

            <div class="ios-row">
              <div class="ios-row-meta">
                <span class="ios-row-title">默认显示搜索栏</span>
                <span class="ios-row-sub">关闭时保持留白，按 / 或双击呼出</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(store.data.settings.showSearchByDefault)}
                aria-label="默认显示搜索栏"
                class="ios-switch"
                class:is-on={Boolean(store.data.settings.showSearchByDefault)}
                onclick={() =>
                  store.setShowSearchByDefault(!store.data.settings.showSearchByDefault)}
              >
                <span class="ios-switch-thumb" aria-hidden="true"></span>
              </button>
            </div>
          </div>
        </section>

        <!-- 字体与光影（显示所有设置） -->
        {#if showAll}
          <section class="ios-section" aria-label="字体与光影">
            <h3 class="ios-sec-title">字体与光影</h3>
            <div class="ios-card">
              <div class="ios-row">
                <span class="ios-row-title">字体系列</span>
                <select
                  class="ios-select"
                  aria-label="字体系列"
                  value={store.data.settings.fontFamily ?? 'sans'}
                  onchange={(e) =>
                    store.setFontFamily(
                      (e.currentTarget as HTMLSelectElement).value as HeroFontFamily
                    )}
                >
                  <option value="sans">系统无衬线</option>
                  <option value="serif">衬线书房</option>
                  <option value="mono">等宽极客</option>
                  <option value="custom">自定义本地字体</option>
                </select>
              </div>

              {#if store.data.settings.fontFamily === 'custom'}
                <div class="ios-row">
                  <span class="ios-row-title">字体名称</span>
                  <input
                    class="ios-input ios-input-compact"
                    type="text"
                    maxlength="60"
                    placeholder="例如 Segoe UI"
                    aria-label="自定义本地字体"
                    bind:value={customFontInput}
                    oninput={() => store.setCustomFontFamily(customFontInput)}
                    onblur={() => store.setCustomFontFamily(customFontInput)}
                  />
                </div>
              {/if}

              <div class="ios-row">
                <span class="ios-row-title">字重</span>
                <div class="segmented compact-seg">
                  {#each [200, 300, 400, 500] as wt (wt)}
                    <button
                      type="button"
                      class:active={(store.data.settings.fontWeight ?? 300) === wt}
                      onclick={() => store.setFontWeight(wt as HeroFontWeight)}
                    >
                      {wt}
                    </button>
                  {/each}
                </div>
              </div>

              <div class="ios-row ios-row-stack">
                <label class="slider-row">
                  <span>文字阴影 <strong class="mono">{store.data.settings.textShadowStrength ?? 35}%</strong></span>
                  <input
                    type="range"
                    aria-label="文字阴影强度"
                    min="0"
                    max="100"
                    step="5"
                    value={store.data.settings.textShadowStrength ?? 35}
                    oninput={(e) =>
                      store.setTextShadowStrength(
                        Number((e.currentTarget as HTMLInputElement).value)
                      )}
                  />
                </label>
              </div>

              <div class="ios-row ios-row-stack">
                <details class="custom-css-details">
                  <summary>自定义 CSS</summary>
                  <div class="custom-css-body">
                    <textarea
                      class="ios-textarea custom-css-input mono"
                      rows="4"
                      placeholder={'/* 例如：.clock-time { letter-spacing: -0.05em; } */'}
                      value={store.data.settings.customCss}
                      oninput={(e) =>
                        store.setCustomCss((e.currentTarget as HTMLTextAreaElement).value)}
                    ></textarea>
                    <div class="custom-css-actions">
                      <button
                        type="button"
                        class="ios-text-btn"
                        onclick={() => store.setCustomCss('')}
                      >
                        清空
                      </button>
                    </div>
                  </div>
                </details>
              </div>
            </div>
          </section>
        {/if}

        <!-- 工作台与扩展 -->
        <section class="ios-section" aria-label="工作台与扩展">
          <h3 class="ios-sec-title">工作台与扩展</h3>
          <div class="ios-card">
            <div class="ios-row ios-row-stack">
              <label class="field-label" for="gh-username">GitHub 用户名（14 天活跃微热力条）</label>
              <input
                id="gh-username"
                class="ios-input mono"
                type="text"
                placeholder="例如：exfutrix（留空关闭）"
                bind:value={githubUsername}
                onblur={saveGithubUsername}
              />
            </div>

            <div class="ios-row ios-row-stack">
              <label class="field-label" for="rss-feed-url">订阅简报 RSS / Atom URL</label>
              <input
                id="rss-feed-url"
                class="ios-input mono"
                type="url"
                placeholder="https://example.com/feed.xml（留空关闭）"
                bind:value={rssFeedUrl}
                onblur={saveRssFeedUrl}
              />
            </div>

            {#if teleportSupported}
              <div class="ios-row">
                <div class="ios-row-meta">
                  <span class="ios-row-title">标签页与书签瞬移</span>
                  <span class="ios-row-sub">按需申请 tabs / bookmarks 权限</span>
                </div>
                <button
                  type="button"
                  class="ios-pill-btn"
                  onclick={() => void enableTeleportFromSettings()}
                  disabled={teleportGranted}
                >
                  {teleportGranted ? '已开启' : '授权开启'}
                </button>
              </div>
            {/if}

            {#if showAll}
              <div class="ios-row ios-row-stack">
                <label class="field-label" for="ob-vault">Obsidian Vault 名称</label>
                <input
                  id="ob-vault"
                  class="ios-input"
                  type="text"
                  placeholder="例如：MyVault"
                  bind:value={vault}
                  onblur={saveObsidian}
                />
              </div>
              <div class="ios-row ios-row-stack">
                <label class="field-label" for="ob-path">Obsidian 日记路径</label>
                <input
                  id="ob-path"
                  class="ios-input mono"
                  type="text"
                  placeholder="例如：Daily/2026-12-23.md"
                  bind:value={dailyPath}
                  onblur={saveObsidian}
                />
              </div>
            {/if}
          </div>
        </section>

        <!-- 设置管理与同步 -->
        <section id="settings-sec-sync" class="ios-section" aria-label="设置管理">
          <h3 class="ios-sec-title">设置管理与同步</h3>
          <div class="ios-card">
            <div class="ios-row">
              <div class="ios-row-meta">
                <span class="ios-row-title">GitHub Gist 云同步</span>
                <span class="ios-row-sub">上次同步：{formatSyncTime(syncLastAt)}</span>
              </div>
              <button
                type="button"
                class="ios-pill-btn"
                aria-expanded={syncExpanded}
                onclick={() => (syncExpanded = !syncExpanded)}
              >
                {syncExpanded ? '收起' : '配置'}
              </button>
            </div>

            {#if syncExpanded}
              <div class="ios-row ios-row-stack">
                <label class="field-label" for="gist-pat">GitHub PAT（仅存本地）</label>
                <input
                  id="gist-pat"
                  class="ios-input mono"
                  type="password"
                  placeholder="github_pat_..."
                  autocomplete="off"
                  bind:value={syncToken}
                  onblur={() => void saveSyncFieldsLazy(true)}
                />
                <button
                  type="button"
                  class="guide-toggle"
                  aria-expanded={showPatGuide}
                  onclick={() => (showPatGuide = !showPatGuide)}
                >
                  {#if showPatGuide}
                    <ChevronDown size={13} strokeWidth={1.75} />
                  {:else}
                    <ChevronRight size={13} strokeWidth={1.75} />
                  {/if}
                  <span>3 步申请 Fine-grained Token</span>
                </button>
                {#if showPatGuide}
                  <ol class="pat-guide">
                    <li>打开 GitHub Settings → Developer settings → Fine-grained tokens。</li>
                    <li>仅勾选 <code>Gists: Read and write</code> 权限。</li>
                    <li>粘贴后留空 Gist ID 将自动新建私密同步文件。</li>
                  </ol>
                {/if}
              </div>

              <div class="ios-row ios-row-stack">
                <label class="field-label" for="gist-id">Gist ID（选填）</label>
                <input
                  id="gist-id"
                  class="ios-input mono"
                  type="text"
                  placeholder="首次推送后自动回填"
                  bind:value={syncGistId}
                  onblur={() => void saveSyncFieldsLazy(true)}
                />
              </div>

              <div class="ios-row ios-row-stack">
                <label class="field-label" for="gist-pass">端到端加密口令（AES-GCM）</label>
                <input
                  id="gist-pass"
                  class="ios-input"
                  type="password"
                  placeholder="留空则明文存私密 Gist"
                  autocomplete="off"
                  bind:value={syncPassphrase}
                  onblur={() => void saveSyncFieldsLazy(true)}
                />
              </div>

              <div class="ios-row">
                <span class="ios-row-title">空闲静默检查更新</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={syncAutoIdle}
                  aria-label="启动后空闲静默检查更新"
                  class="ios-switch"
                  class:is-on={syncAutoIdle}
                  onclick={() => {
                    syncAutoIdle = !syncAutoIdle;
                    void saveSyncFieldsLazy(true);
                  }}
                >
                  <span class="ios-switch-thumb" aria-hidden="true"></span>
                </button>
              </div>

              <div class="ios-row">
                <span class="ios-row-sub mono">{syncEtag ? `ETag ${syncEtag.slice(0, 10)}` : '未连接'}</span>
                <button
                  type="button"
                  class="ios-pill-btn is-primary"
                  disabled={store.syncBusy}
                  onclick={async () => {
                    await saveSyncFieldsLazy(true);
                    await onTriggerSync();
                    await loadSyncFieldsLazy();
                  }}
                >
                  {store.syncBusy ? '同步中...' : '立即同步'}
                </button>
              </div>
            {/if}

            {#if showAll}
              <div class="ios-row ios-row-stack">
                <textarea
                  class="ios-textarea mono json-preview"
                  rows="5"
                  readonly
                  aria-label="当前配置 JSON 预览"
                  value={configPreviewJson}
                ></textarea>
                <div class="json-actions">
                  <button
                    type="button"
                    class="ios-pill-btn"
                    onclick={() => void store.copyText(configPreviewJson, '已复制配置 JSON')}
                  >
                    <Copy size={13} strokeWidth={1.85} />
                    复制
                  </button>
                  <div class="inline-actions">
                    <button
                      type="button"
                      class="ios-pill-btn"
                      onclick={() => fileInput?.click()}
                    >
                      <Upload size={13} strokeWidth={1.85} />
                      导入
                    </button>
                    <button
                      type="button"
                      class="ios-pill-btn"
                      onclick={() => store.exportJson()}
                    >
                      <Download size={13} strokeWidth={1.85} />
                      导出
                    </button>
                  </div>
                </div>
                <input
                  bind:this={fileInput}
                  type="file"
                  accept="application/json,.json"
                  class="sr-only"
                  onchange={handleImport}
                />
              </div>

              <div class="ios-row">
                <div class="ios-row-meta">
                  <span class="ios-row-title">导入 Chrome 书签</span>
                  <span class="ios-row-sub">纯前端解析，按文件夹自动分组</span>
                </div>
                <button
                  type="button"
                  class="ios-pill-btn"
                  onclick={() => bmInput?.click()}
                >
                  <Bookmark size={13} strokeWidth={1.85} />
                  导入 HTML
                </button>
                <input
                  bind:this={bmInput}
                  type="file"
                  accept=".html,text/html"
                  class="sr-only"
                  onchange={handleBookmarksImport}
                />
              </div>

              <div class="ios-row">
                <span class="ios-row-title inline-label">
                  <HardDrive size={14} strokeWidth={1.75} />
                  本地存储
                </span>
                <span class="ios-row-sub mono">
                  {formatBytes(store.storageEstimate.usageBytes)} · {store.iconCacheCount} 图标
                </span>
              </div>

              {#if visibleSnapshots.length > 0}
                <div class="ios-row ios-row-stack">
                  <div class="ios-sec-head inline-snap-head">
                    <span class="ios-row-title inline-label">
                      <History size={14} strokeWidth={1.75} />
                      本地快照（90 天）
                    </span>
                    {#if store.snapshots.length > 6}
                      <button
                        type="button"
                        class="ios-text-btn"
                        onclick={() => (showAllSnapshots = !showAllSnapshots)}
                      >
                        {showAllSnapshots ? '收起' : `全部 ${store.snapshots.length}`}
                      </button>
                    {/if}
                  </div>
                  <div class="snap-list">
                    {#each visibleSnapshots as snap (snap.date)}
                      <div class="snap-item">
                        <span class="mono">{snap.date}</span>
                        <span class="ios-row-sub">{snap.shortcutCount} 项</span>
                        <button
                          type="button"
                          class="ios-text-btn"
                          onclick={() => void store.restoreSnapshot(snap.date)}
                        >
                          恢复
                        </button>
                      </div>
                    {/each}
                  </div>
                </div>
              {/if}
            {/if}
          </div>
        </section>

        <!-- 快捷键速查 -->
        <section class="ios-section" aria-label="快捷键">
          <h3 class="ios-sec-title">快捷键速查</h3>
          <div class="ios-card">
            <div class="ios-row">
              <span class="ios-row-title">显示 / 隐藏桌面快捷方式</span>
              <kbd class="kbd">D</kbd>
            </div>
            <div class="ios-row">
              <span class="ios-row-title">展开 / 收起 Launchpad</span>
              <kbd class="kbd">G</kbd>
            </div>
            <div class="ios-row">
              <span class="ios-row-title">命令中枢 / 搜索</span>
              <span class="kbd-pair"><kbd class="kbd">/</kbd><kbd class="kbd">Ctrl K</kbd></span>
            </div>
            <div class="ios-row">
              <span class="ios-row-title">沉浸专注态 / 工作台</span>
              <span class="kbd-pair"><kbd class="kbd">Z</kbd><kbd class="kbd">2</kbd></span>
            </div>
          </div>
        </section>

        <!-- 重置 -->
        <section class="ios-section" aria-label="重置">
          <div class="ios-card">
            <div class="ios-row">
              <span class="ios-row-title">重置所有设置</span>
              <button
                type="button"
                class="ios-pill-btn"
                class:is-danger={resetArmed}
                onclick={handleReset}
              >
                <RotateCcw size={13} strokeWidth={1.85} />
                {resetArmed ? '确认重置' : '重置'}
              </button>
            </div>
          </div>
        </section>

        <footer class="drawer-foot">
          Workbench · 本地优先 · 四层空间工作台
        </footer>
      </div>
    </div>
  </div>
{/if}

<style>
  /* 透明背景层：不压暗、不模糊左侧画布，保证壁纸/字重/阴影所见即所得实时预览 */
  .settings-backdrop {
    position: fixed;
    inset: 0;
    z-index: 750;
    background: transparent;
  }

  .settings-drawer {
    position: fixed;
    top: 0;
    right: 0;
    bottom: 0;
    width: min(396px, 100vw);
    height: 100dvh;
    display: flex;
    flex-direction: column;
    background: #f2f3f7;
    color: #1c1c1e;
    border-left: 1px solid rgba(15, 23, 42, 0.08);
    box-shadow: -12px 0 36px -14px rgba(15, 23, 42, 0.16);
    overflow: hidden;
  }

  :global(:root[data-theme='dark']) .settings-drawer {
    background: oklch(0.145 0.008 262);
    color: oklch(0.95 0.005 260);
    border-left-color: rgba(255, 255, 255, 0.10);
    box-shadow: -16px 0 42px -12px rgba(0, 0, 0, 0.55);
  }

  .drawer-head {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 18px 10px;
    border-bottom: 1px solid rgba(15, 23, 42, 0.06);
  }

  :global(:root[data-theme='dark']) .drawer-head {
    border-bottom-color: rgba(255, 255, 255, 0.08);
  }

  .drawer-head h2 {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 600;
    letter-spacing: -0.01em;
  }

  .drawer-close-btn {
    width: 30px;
    height: 30px;
    border: none;
    border-radius: 50%;
    background: rgba(15, 23, 42, 0.06);
    color: inherit;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background-color 150ms ease;
  }

  .drawer-close-btn:hover {
    background: rgba(15, 23, 42, 0.12);
  }

  :global(:root[data-theme='dark']) .drawer-close-btn {
    background: rgba(255, 255, 255, 0.10);
  }

  :global(:root[data-theme='dark']) .drawer-close-btn:hover {
    background: rgba(255, 255, 255, 0.18);
  }

  .drawer-body {
    flex: 1;
    overflow-y: auto;
    overflow-x: hidden;
    padding: 14px 16px 32px;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .ios-section {
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-width: 0;
  }

  .ios-sec-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .ios-sec-title {
    margin: 0;
    padding: 0 10px;
    font-size: 0.78rem;
    font-weight: 500;
    color: #6e6e73;
  }

  :global(:root[data-theme='dark']) .ios-sec-title {
    color: oklch(0.68 0.01 260);
  }

  .ios-sec-tag {
    padding-right: 10px;
    font-size: 0.6875rem;
    color: #8e8e93;
  }

  .ios-card {
    background: #ffffff;
    border-radius: 16px;
    border: 1px solid rgba(15, 23, 42, 0.05);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
    overflow: hidden;
    min-width: 0;
  }

  :global(:root[data-theme='dark']) .ios-card {
    background: oklch(0.205 0.009 262);
    border-color: rgba(255, 255, 255, 0.07);
    box-shadow: none;
  }

  .ios-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 11px 14px;
    min-width: 0;
    border-bottom: 1px solid rgba(15, 23, 42, 0.06);
  }

  .ios-row:last-child {
    border-bottom: none;
  }

  :global(:root[data-theme='dark']) .ios-row {
    border-bottom-color: rgba(255, 255, 255, 0.07);
  }

  .ios-row-stack {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }

  .ios-row-meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1;
  }

  .ios-row-title {
    font-size: 0.855rem;
    font-weight: 450;
    line-height: 1.3;
    white-space: nowrap;
  }

  .ios-row-sub {
    font-size: 0.72rem;
    color: #8e8e93;
    line-height: 1.35;
  }

  .inline-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  /* iOS 风格绿色开关 */
  .ios-switch {
    position: relative;
    flex-shrink: 0;
    width: 44px;
    height: 26px;
    padding: 2px;
    border: none;
    border-radius: 999px;
    background: #d1d1d6;
    display: inline-flex;
    align-items: center;
    transition: background-color 180ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  :global(:root[data-theme='dark']) .ios-switch {
    background: oklch(0.32 0.01 260);
  }

  .ios-switch.is-on {
    background: #34c759;
  }

  .ios-switch-thumb {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: #ffffff;
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.16);
    transform: translate3d(0, 0, 0);
    transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .ios-switch.is-on .ios-switch-thumb {
    transform: translate3d(18px, 0, 0);
  }

  /* 分段控制胶囊 */
  .segmented {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 2px;
    padding: 3px;
    border-radius: 10px;
    background: #ebedf0;
    width: 100%;
    min-width: 0;
  }

  :global(:root[data-theme='dark']) .segmented {
    background: oklch(0.16 0.008 262);
  }

  .segmented.compact-seg {
    width: auto;
    flex-shrink: 0;
  }

  .segmented button {
    border: none;
    border-radius: 8px;
    background: transparent;
    color: inherit;
    font-size: 0.76rem;
    font-weight: 500;
    padding: 6px 8px;
    white-space: nowrap;
    transition: background-color 150ms ease, box-shadow 150ms ease;
  }

  .segmented button.active {
    background: #ffffff;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12);
  }

  :global(:root[data-theme='dark']) .segmented button.active {
    background: oklch(0.30 0.012 262);
    box-shadow: none;
  }

  /* 主题色块网格 */
  .theme-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .theme-card {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    padding: 8px;
    border-radius: 12px;
    border: 1.5px solid rgba(15, 23, 42, 0.06);
    background: #f7f8fa;
    color: inherit;
    text-align: left;
    transition: border-color 160ms ease, transform 120ms ease;
  }

  :global(:root[data-theme='dark']) .theme-card {
    background: oklch(0.17 0.008 262);
    border-color: rgba(255, 255, 255, 0.08);
  }

  .theme-card.active {
    border-color: #0a84ff;
  }

  .swatch-preview {
    width: 100%;
    height: 30px;
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 10px;
    border: 1px solid rgba(0, 0, 0, 0.06);
  }

  .swatch-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
  }

  .swatch-bar {
    width: 24px;
    height: 4px;
    border-radius: 99px;
    opacity: 0.7;
  }

  .theme-name {
    font-size: 0.77rem;
    font-weight: 500;
  }

  /* 输入框 / 选择器 / 胶囊按钮 */
  .ios-input,
  .ios-select,
  .ios-textarea {
    min-width: 0;
    max-width: 100%;
    box-sizing: border-box;
    border: 1px solid transparent;
    border-radius: 10px;
    background: #ebedf0;
    color: inherit;
    font-size: 0.8125rem;
    padding: 7px 10px;
    outline: none;
    transition: border-color 150ms ease, background-color 150ms ease;
  }

  :global(:root[data-theme='dark']) .ios-input,
  :global(:root[data-theme='dark']) .ios-select,
  :global(:root[data-theme='dark']) .ios-textarea {
    background: oklch(0.16 0.008 262);
  }

  .ios-input:focus,
  .ios-select:focus,
  .ios-textarea:focus {
    border-color: #0a84ff;
    background: #ffffff;
  }

  :global(:root[data-theme='dark']) .ios-input:focus,
  :global(:root[data-theme='dark']) .ios-select:focus,
  :global(:root[data-theme='dark']) .ios-textarea:focus {
    background: oklch(0.22 0.01 262);
  }

  .ios-input-compact {
    width: 146px;
    flex-shrink: 0;
  }

  .ios-select {
    width: auto;
    max-width: 158px;
    flex-shrink: 0;
    cursor: pointer;
    padding-right: 12px;
  }

  .ios-textarea {
    width: 100%;
    resize: vertical;
    line-height: 1.45;
  }

  .json-preview {
    font-size: 0.72rem;
    color: #52525b;
  }

  :global(:root[data-theme='dark']) .json-preview {
    color: oklch(0.76 0.01 260);
  }

  .quick-add-row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .quick-title {
    width: 90px;
    flex-shrink: 0;
  }

  .quick-url {
    flex: 1;
    min-width: 0;
  }

  .ios-icon-btn {
    flex-shrink: 0;
    width: 32px;
    height: 32px;
    border: none;
    border-radius: 9px;
    background: #e5f1ff;
    color: #0a84ff;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  :global(:root[data-theme='dark']) .ios-icon-btn {
    background: rgba(10, 132, 255, 0.22);
    color: #64b5ff;
  }

  .inline-actions,
  .json-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    justify-content: space-between;
  }

  .ios-pill-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    border: none;
    border-radius: 9px;
    background: #e8f1ff;
    color: #0a68d9;
    font-size: 0.76rem;
    font-weight: 500;
    padding: 6px 10px;
    white-space: nowrap;
    transition: background-color 140ms ease;
  }

  :global(:root[data-theme='dark']) .ios-pill-btn {
    background: rgba(10, 132, 255, 0.18);
    color: #7cc0ff;
  }

  .ios-pill-btn:hover:not(:disabled) {
    background: #d8e8ff;
  }

  .ios-pill-btn:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .ios-pill-btn.is-primary {
    background: #0a84ff;
    color: #ffffff;
  }

  .ios-pill-btn.is-subtle {
    background: #ebedf0;
    color: #52525b;
  }

  :global(:root[data-theme='dark']) .ios-pill-btn.is-subtle {
    background: oklch(0.28 0.01 262);
    color: oklch(0.84 0.01 260);
  }

  .ios-pill-btn.is-danger {
    background: #ff3b30;
    color: #ffffff;
  }

  .ios-text-btn {
    border: none;
    background: transparent;
    color: #0a84ff;
    font-size: 0.76rem;
    font-weight: 500;
    padding: 2px 4px;
  }

  .ios-badge {
    font-size: 0.75rem;
    padding: 3px 8px;
    border-radius: 99px;
    background: #ebedf0;
    color: #52525b;
  }

  :global(:root[data-theme='dark']) .ios-badge {
    background: oklch(0.27 0.01 262);
    color: oklch(0.84 0.01 260);
  }

  /* 滑块 */
  .slider-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 0.8rem;
  }

  .slider-row span {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .slider-row input[type='range'] {
    width: 100%;
    accent-color: #0a84ff;
    margin: 2px 0;
  }

  .accent-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-top: 4px;
  }

  .accent-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.76rem;
  }

  .accent-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 1px solid rgba(0, 0, 0, 0.12);
  }

  .custom-css-details summary {
    cursor: pointer;
    font-size: 0.84rem;
    font-weight: 500;
    list-style: none;
  }

  .custom-css-body {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 8px;
  }

  .custom-css-actions {
    display: flex;
    justify-content: flex-end;
  }

  .guide-toggle {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    border: none;
    background: transparent;
    color: #0a84ff;
    font-size: 0.74rem;
    padding: 2px 0;
  }

  .pat-guide {
    margin: 0;
    padding-left: 18px;
    font-size: 0.73rem;
    color: #6e6e73;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .inline-snap-head {
    padding: 0;
  }

  .snap-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .snap-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.76rem;
    padding: 4px 0;
  }

  .kbd-pair {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .drawer-foot {
    text-align: center;
    font-size: 0.72rem;
    color: #8e8e93;
    padding-top: 4px;
  }
</style>
