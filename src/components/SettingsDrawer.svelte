<script lang="ts">
  import Download from 'lucide-svelte/icons/download';
  import Upload from 'lucide-svelte/icons/upload';
  import RotateCcw from 'lucide-svelte/icons/rotate-ccw';
  import History from 'lucide-svelte/icons/history';
  import ImagePlus from 'lucide-svelte/icons/image-plus';
  import Trash2 from 'lucide-svelte/icons/trash-2';
  import Bookmark from 'lucide-svelte/icons/bookmark';
  import HardDrive from 'lucide-svelte/icons/hard-drive';
  import Cloud from 'lucide-svelte/icons/cloud';
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import ChevronDown from 'lucide-svelte/icons/chevron-down';
  import ChevronRight from 'lucide-svelte/icons/chevron-right';
  import Settings2 from 'lucide-svelte/icons/settings-2';
  import Palette from 'lucide-svelte/icons/palette';
  import LayoutGrid from 'lucide-svelte/icons/layout-grid';
  import Info from 'lucide-svelte/icons/info';
  import { SEARCH_ENGINES, THEME_META } from '$lib/defaults';
  import { fadeSoft, popSoft } from '$lib/motion';
  import { focusTrap } from '$lib/focusTrap';
  import { isExtensionEnvironment } from '$lib/storage';
  import { store } from '$lib/store.svelte';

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

  const NAV_ITEMS: Array<{ id: SettingsTabId; label: string; color: string }> = [
    { id: 'general', label: '通用', color: '#6e7681' },
    { id: 'appearance', label: '外观与壁纸', color: '#0a84ff' },
    { id: 'dock', label: '桌面与启动', color: '#5e5ce6' },
    { id: 'sync', label: '数据与同步', color: '#30b0c7' },
    { id: 'about', label: '关于', color: '#34c759' },
  ];

  const NAV_TITLE: Record<SettingsTabId, string> = {
    general: '通用',
    appearance: '外观与壁纸',
    dock: '桌面与启动',
    sync: '数据与同步',
    about: '关于 Workbench',
  };

  let activeTab = $state<SettingsTabId>('appearance');
  let vault = $state('');
  let dailyPath = $state('');
  let githubUsername = $state('');
  let teleportGranted = $state(false);
  let teleportSupported = $state(false);
  let wpBlur = $state(6);
  let wpDim = $state(28);
  let wpBusy = $state(false);
  let fileInput = $state<HTMLInputElement | null>(null);
  let bmInput = $state<HTMLInputElement | null>(null);
  let wpInput = $state<HTMLInputElement | null>(null);
  let resetArmed = $state(false);
  let showAllSnapshots = $state(false);

  // GitHub Gist 云同步状态（仅在切换到「数据与同步」时懒加载凭证模块）
  let syncToken = $state('');
  let syncGistId = $state('');
  let syncPassphrase = $state('');
  let syncAutoIdle = $state(false);
  let syncLastAt = $state<number | null>(null);
  let syncEtag = $state('');
  let syncLoaded = $state(false);
  let showPatGuide = $state(false);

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
      activeTab = initialTab;
      vault = store.data.settings.obsidian.vault;
      dailyPath = store.data.settings.obsidian.dailyPath;
      githubUsername = store.data.settings.githubUsername || '';
      wpBlur = store.data.settings.wallpaper.blur;
      wpDim = store.data.settings.wallpaper.dim;
      resetArmed = false;
      void store.refreshStorageDiagnostics();
      if (initialTab === 'sync') {
        void loadSyncFieldsLazy();
      }
      if (initialTab === 'general') {
        void loadTeleportStatusLazy();
      }
    }
  });

  $effect(() => {
    if (!open) return;
    if (activeTab === 'sync' && !syncLoaded) {
      void loadSyncFieldsLazy();
    }
    if (activeTab === 'general') {
      void loadTeleportStatusLazy();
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
    if (!store.data.settings.wallpaper.enabled && !store.wallpaperUrl) return;
    store.updateWallpaperParams(wpBlur, wpDim, true, false);
  }

  function applyWallpaperSliders() {
    if (!store.data.settings.wallpaper.enabled && !store.wallpaperUrl) return;
    store.updateWallpaperParams(wpBlur, wpDim, true, true);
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

  let visibleSnapshots = $derived(
    showAllSnapshots ? store.snapshots : store.snapshots.slice(0, 6)
  );
  let dockPinCount = $derived(store.getDockShortcuts().length);
</script>

{#if open}
  <div
    class="settings-backdrop"
    style:pointer-events={open ? 'auto' : 'none'}
    role="presentation"
    transition:fadeSoft={{ duration: 180 }}
    onclick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div
      class="settings-window"
      role="dialog"
      aria-modal="true"
      aria-label="系统设置"
      use:focusTrap
      transition:popSoft={{ duration: 220, y: 6, scale: 0.97 }}
    >
      <!-- 左侧 macOS 半透明磨砂侧边栏 -->
      <aside class="settings-sidebar">
        <div class="traffic-lights">
          <button
            type="button"
            class="traffic-dot traffic-close"
            onclick={onClose}
            aria-label="关闭设置"
            title="关闭 (Esc)"
          >
            <span class="traffic-glyph" aria-hidden="true">×</span>
          </button>
          <span class="traffic-dot traffic-min" aria-hidden="true"></span>
          <span class="traffic-dot traffic-max" aria-hidden="true"></span>
        </div>

        <div class="settings-nav" role="tablist" aria-label="设置分区">
          {#each NAV_ITEMS as nav (nav.id)}
            <button
              type="button"
              role="tab"
              class="settings-nav-item"
              class:active={activeTab === nav.id}
              aria-selected={activeTab === nav.id}
              onclick={() => (activeTab = nav.id)}
            >
              <span class="nav-badge" style:background={nav.color} aria-hidden="true">
                {#if nav.id === 'general'}
                  <Settings2 size={13} strokeWidth={2.1} />
                {:else if nav.id === 'appearance'}
                  <Palette size={13} strokeWidth={2.1} />
                {:else if nav.id === 'dock'}
                  <LayoutGrid size={13} strokeWidth={2.1} />
                {:else if nav.id === 'sync'}
                  <Cloud size={13} strokeWidth={2.1} />
                {:else}
                  <Info size={13} strokeWidth={2.1} />
                {/if}
              </span>
              <span class="nav-label">{nav.label}</span>
            </button>
          {/each}
        </div>
      </aside>

      <!-- 右侧苹果原生分组内容区 -->
      <section class="settings-pane" aria-label={NAV_TITLE[activeTab]}>
        <header class="settings-pane-head">
          <h2>{NAV_TITLE[activeTab]}</h2>
        </header>

        <div class="settings-pane-body">
          {#if activeTab === 'general'}
            <!-- 默认搜索引擎 -->
            <div class="mac-section">
              <h3 class="mac-sec-title">默认搜索引擎</h3>
              <div class="mac-group">
                <div class="mac-row mac-row-stack">
                  <div
                    class="segmented engine-segmented"
                    role="radiogroup"
                    aria-label="默认搜索引擎"
                  >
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
                  <p class="mac-hint">
                    快捷前缀：<code>g</code> 搜 Google · <code>gh</code> 搜 GitHub · <code>b</code> 搜哔哩哔哩
                  </p>
                </div>
              </div>
            </div>

            <!-- 工作台活数据与扩展权限 -->
            <div class="mac-section">
              <h3 class="mac-sec-title">工作台与扩展能力</h3>
              <div class="mac-group">
                <div class="mac-row mac-row-stack">
                  <label class="field-label" for="gh-username">GitHub 用户名（14 天活跃微热力条）</label>
                  <input
                    id="gh-username"
                    class="field-input mono"
                    type="text"
                    placeholder="例如：exfutrix（留空关闭）"
                    bind:value={githubUsername}
                    onblur={saveGithubUsername}
                  />
                  <p class="mac-hint">
                    无需 Token，仅拉取公开动态并本地缓存 30 分钟；离线时静默降级。
                  </p>
                </div>
                {#if teleportSupported}
                  <div class="mac-row">
                    <div class="mac-row-meta">
                      <span class="mac-row-title">标签页与书签瞬移</span>
                      <span class="mac-row-sub">按需申请 tabs / bookmarks 可选权限</span>
                    </div>
                    <button
                      type="button"
                      class="btn btn-sm"
                      onclick={() => void enableTeleportFromSettings()}
                      disabled={teleportGranted}
                    >
                      {teleportGranted ? '已开启' : '授权开启'}
                    </button>
                  </div>
                {/if}
              </div>
            </div>

            <!-- Obsidian 配置 -->
            <div class="mac-section">
              <h3 class="mac-sec-title">Obsidian Advanced URI</h3>
              <div class="mac-group">
                <div class="mac-row mac-row-stack">
                  <label class="field-label" for="ob-vault">Vault 名称（留空则使用当前库）</label>
                  <input
                    id="ob-vault"
                    class="field-input"
                    type="text"
                    placeholder="例如：MyVault"
                    bind:value={vault}
                    onblur={saveObsidian}
                  />
                </div>
                <div class="mac-row mac-row-stack">
                  <label class="field-label" for="ob-path">日记路径（留空则默认今日日记）</label>
                  <input
                    id="ob-path"
                    class="field-input mono"
                    type="text"
                    placeholder="例如：Daily/2026-12-19.md"
                    bind:value={dailyPath}
                    onblur={saveObsidian}
                  />
                </div>
              </div>
            </div>
          {:else if activeTab === 'appearance'}
            <!-- 4 套 OKLCH 主题 -->
            <div class="mac-section">
              <h3 class="mac-sec-title">视觉主题</h3>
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
                    <span class="theme-sub">{t.subtitle}</span>
                  </button>
                {/each}
              </div>
            </div>

            <!-- 图标密度与色彩 -->
            <div class="mac-section">
              <h3 class="mac-sec-title">图标外观</h3>
              <div class="mac-group">
                <div class="mac-row">
                  <span class="mac-row-title">磁贴密度</span>
                  <div class="segmented compact-seg">
                    <button
                      type="button"
                      class:active={store.data.settings.iconSize === 'standard'}
                      onclick={() => store.setIconSize('standard')}
                    >
                      舒展标准
                    </button>
                    <button
                      type="button"
                      class:active={store.data.settings.iconSize === 'compact'}
                      onclick={() => store.setIconSize('compact')}
                    >
                      紧凑高效
                    </button>
                  </div>
                </div>
                <div class="mac-row">
                  <span class="mac-row-title">色彩风格</span>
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
              </div>
            </div>

            <!-- 本地自定义壁纸 -->
            <div class="mac-section">
              <div class="sec-head-row">
                <h3 class="mac-sec-title">背景壁纸</h3>
                <span class="sec-tag mono">IndexedDB</span>
              </div>
              <div class="mac-group">
                <div class="mac-row">
                  <div class="mac-row-meta">
                    <span class="mac-row-title">自定义本地图片</span>
                    <span class="mac-row-sub">仅存本地 IndexedDB，不同步云端</span>
                  </div>
                  <div class="inline-actions">
                    <button
                      type="button"
                      class="btn btn-sm"
                      disabled={wpBusy}
                      onclick={() => wpInput?.click()}
                    >
                      <ImagePlus size={14} strokeWidth={1.75} />
                      {wpBusy ? '保存中...' : store.wallpaperUrl ? '更换' : '选择图片'}
                    </button>
                    {#if store.wallpaperUrl || store.data.settings.wallpaper.enabled}
                      <button
                        type="button"
                        class="btn btn-sm wp-clear-btn"
                        onclick={() => void store.removeWallpaper()}
                      >
                        <Trash2 size={14} strokeWidth={1.75} />
                        恢复纯光影底
                      </button>
                    {/if}
                  </div>
                  <input
                    bind:this={wpInput}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    class="sr-only"
                    onchange={handleWallpaperUpload}
                  />
                </div>

                {#if store.wallpaperUrl || store.data.settings.wallpaper.enabled}
                  <div class="mac-row mac-row-stack wp-sliders">
                    <label class="slider-row">
                      <span>壁纸模糊度 <strong class="mono">{wpBlur}px</strong></span>
                      <input
                        type="range"
                        min="0"
                        max="16"
                        step="1"
                        bind:value={wpBlur}
                        oninput={handleWallpaperSliderPreview}
                        onchange={applyWallpaperSliders}
                      />
                    </label>
                    <label class="slider-row">
                      <span>暗角压暗 <strong class="mono">{wpDim}%</strong></span>
                      <input
                        type="range"
                        min="0"
                        max="45"
                        step="1"
                        bind:value={wpDim}
                        oninput={handleWallpaperSliderPreview}
                        onchange={applyWallpaperSliders}
                      />
                    </label>
                    {#if store.data.settings.wallpaper.accentColor}
                      <div class="accent-row">
                        <span class="accent-chip">
                          <span
                            class="accent-dot"
                            style:background={store.data.settings.wallpaper.accentColor}
                          ></span>
                          <span>壁纸自动取色</span>
                        </span>
                        <button
                          type="button"
                          class="btn btn-ghost btn-xs"
                          onclick={() => store.resetWallpaperAccent()}
                        >
                          恢复默认色
                        </button>
                      </div>
                    {/if}
                  </div>
                {/if}
              </div>
            </div>

            <!-- 自定义 CSS -->
            <div class="mac-section">
              <details class="custom-css-details">
                <summary>高级：自定义 CSS</summary>
                <div class="custom-css-body">
                  <p class="mac-hint">
                    实时注入 <code>&lt;style id="wb-custom-css"&gt;</code> 并参与备份/Gist 同步。
                  </p>
                  <textarea
                    class="field-input custom-css-input mono"
                    rows="4"
                    placeholder={'/* 例如：.clock-time { letter-spacing: -0.05em; } */'}
                    value={store.data.settings.customCss}
                    oninput={(e) =>
                      store.setCustomCss((e.currentTarget as HTMLTextAreaElement).value)}
                  ></textarea>
                  <div class="custom-css-actions">
                    <button
                      type="button"
                      class="btn btn-ghost btn-xs"
                      onclick={() => store.setCustomCss('')}
                    >
                      清空
                    </button>
                  </div>
                </div>
              </details>
            </div>
          {:else if activeTab === 'dock'}
            <div class="mac-section">
              <h3 class="mac-sec-title">启动页显示</h3>
              <div class="mac-group">
                <div class="mac-row greeting-name-row">
                  <div class="mac-row-meta">
                    <span class="mac-row-title">问候昵称</span>
                    <span class="mac-row-sub">留空仅显示时段问候，填写后如「下午好，Ricardo」</span>
                  </div>
                  <input
                    class="field-input greeting-name-input"
                    type="text"
                    maxlength="24"
                    placeholder="如 Ricardo"
                    aria-label="问候昵称"
                    value={store.data.settings.greetingName ?? ''}
                    oninput={(e) =>
                      store.setGreetingName((e.currentTarget as HTMLInputElement).value)}
                  />
                </div>
                <div class="mac-row">
                  <div class="mac-row-meta">
                    <span class="mac-row-title">默认显示搜索栏</span>
                    <span class="mac-row-sub">关闭时保持极致留白，键入任意字母、按 / 或双击桌面唤出</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(store.data.settings.showSearchByDefault)}
                    aria-label="默认显示搜索栏"
                    class="mac-switch"
                    class:is-on={Boolean(store.data.settings.showSearchByDefault)}
                    onclick={() =>
                      store.setShowSearchByDefault(!store.data.settings.showSearchByDefault)}
                  >
                    <span class="mac-switch-thumb" aria-hidden="true"></span>
                  </button>
                </div>
              </div>
            </div>

            <div class="mac-section">
              <h3 class="mac-sec-title">桌面快捷图标</h3>
              <div class="mac-group">
                <div class="mac-row">
                  <div class="mac-row-meta">
                    <span class="mac-row-title">已固定桌面应用</span>
                    <span class="mac-row-sub">在 Launchpad 或底部快捷图标上右键即可「固定 / 移除」</span>
                  </div>
                  <span class="mac-badge mono">{dockPinCount} / 10</span>
                </div>
              </div>
            </div>

            <div class="mac-section">
              <h3 class="mac-sec-title">快捷键速查</h3>
              <div class="mac-group">
                <div class="mac-row">
                  <span class="mac-row-title">唤出 Spotlight 搜索</span>
                  <span class="kbd-pair"><kbd class="kbd">/</kbd><kbd class="kbd">Ctrl K</kbd></span>
                </div>
                <div class="mac-row">
                  <span class="mac-row-title">展开 / 收起 Launchpad</span>
                  <kbd class="kbd">G</kbd>
                </div>
                <div class="mac-row">
                  <span class="mac-row-title">启动页 / 工作台</span>
                  <span class="kbd-pair"><kbd class="kbd">1</kbd><kbd class="kbd">2</kbd></span>
                </div>
                <div class="mac-row">
                  <span class="mac-row-title">禅意专注态</span>
                  <kbd class="kbd">Z</kbd>
                </div>
                <div class="mac-row">
                  <span class="mac-row-title">撤销上一步操作</span>
                  <kbd class="kbd">Ctrl Z</kbd>
                </div>
              </div>
            </div>
          {:else if activeTab === 'sync'}
            <!-- GitHub Gist 云同步 -->
            <div class="mac-section">
              <div class="sec-head-row">
                <h3 class="mac-sec-title">GitHub Gist 云同步</h3>
                <span class="sec-tag mono">Secret Gist</span>
              </div>
              <div class="mac-group">
                <div class="mac-row mac-row-stack">
                  <label class="field-label" for="gist-pat">GitHub PAT（仅存本地，绝不上传）</label>
                  <input
                    id="gist-pat"
                    class="field-input mono"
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
                      <li>打开 GitHub Settings → Developer settings → Personal access tokens → Fine-grained tokens。</li>
                      <li>点击 Generate new token，在 Account permissions 中仅勾选 <code>Gists: Read and write</code>。</li>
                      <li>生成后粘贴到上方输入框，留空 Gist ID 将自动新建私密同步文件。</li>
                    </ol>
                  {/if}
                </div>

                <div class="mac-row mac-row-stack">
                  <label class="field-label" for="gist-id">Gist ID（选填，留空自动创建）</label>
                  <input
                    id="gist-id"
                    class="field-input mono"
                    type="text"
                    placeholder="首次推送后自动回填"
                    bind:value={syncGistId}
                    onblur={() => void saveSyncFieldsLazy(true)}
                  />
                </div>

                <div class="mac-row mac-row-stack">
                  <label class="field-label" for="gist-pass">端到端加密口令（选填，AES-GCM）</label>
                  <input
                    id="gist-pass"
                    class="field-input"
                    type="password"
                    placeholder="留空则明文存私密 Gist"
                    autocomplete="off"
                    bind:value={syncPassphrase}
                    onblur={() => void saveSyncFieldsLazy(true)}
                  />
                </div>

                <div class="mac-row">
                  <div class="mac-row-meta">
                    <span class="mac-row-title">启动后空闲静默检查更新</span>
                    <span class="mac-row-sub">默认关闭，不占用首屏请求</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={syncAutoIdle}
                    aria-label="启动后空闲静默检查更新"
                    class="mac-switch"
                    class:is-on={syncAutoIdle}
                    onclick={() => {
                      syncAutoIdle = !syncAutoIdle;
                      void saveSyncFieldsLazy(true);
                    }}
                  >
                    <span class="mac-switch-thumb" aria-hidden="true"></span>
                  </button>
                </div>

                <div class="mac-row">
                  <span class="sync-status mono">
                    {formatSyncTime(syncLastAt)}{syncEtag ? ' · ETag 已缓存' : ''}
                  </span>
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    disabled={store.syncBusy}
                    onclick={async () => {
                      await saveSyncFieldsLazy(true);
                      await onTriggerSync();
                      await loadSyncFieldsLazy();
                    }}
                  >
                    <RefreshCw size={14} strokeWidth={1.75} />
                    {store.syncBusy ? '同步中...' : '立即同步'}
                  </button>
                </div>
              </div>
            </div>

            <!-- 导入导出与迁移 -->
            <div class="mac-section">
              <h3 class="mac-sec-title">备份与迁移</h3>
              <div class="mac-group">
                <div class="mac-row">
                  <span class="mac-row-title">JSON 完整备份</span>
                  <div class="inline-actions">
                    <button type="button" class="btn btn-sm" onclick={() => store.exportJson()}>
                      <Download size={14} strokeWidth={1.75} />
                      导出
                    </button>
                    <button type="button" class="btn btn-sm" onclick={() => fileInput?.click()}>
                      <Upload size={14} strokeWidth={1.75} />
                      导入
                    </button>
                  </div>
                  <input
                    bind:this={fileInput}
                    type="file"
                    accept="application/json"
                    class="sr-only"
                    onchange={handleImport}
                  />
                </div>
                <div class="mac-row">
                  <div class="mac-row-meta">
                    <span class="mac-row-title">Chrome 书签迁移</span>
                    <span class="mac-row-sub">支持导入 bookmarks.html 自动建组</span>
                  </div>
                  <button type="button" class="btn btn-sm" onclick={() => bmInput?.click()}>
                    <Bookmark size={14} strokeWidth={1.75} />
                    选择文件
                  </button>
                  <input
                    bind:this={bmInput}
                    type="file"
                    accept=".html,text/html"
                    class="sr-only"
                    onchange={handleBookmarksImport}
                  />
                </div>
              </div>
            </div>

            <!-- 90 天 IndexedDB 自动快照 -->
            <div class="mac-section">
              <div class="sec-head-row">
                <h3 class="mac-sec-title">
                  <History size={13} strokeWidth={1.85} />
                  本地自动快照（{store.snapshots.length}/90）
                </h3>
                {#if store.snapshots.length > 6}
                  <button
                    type="button"
                    class="link-btn"
                    onclick={() => (showAllSnapshots = !showAllSnapshots)}
                  >
                    {showAllSnapshots ? '收起' : '展开全部'}
                  </button>
                {/if}
              </div>
              <div class="mac-group">
                {#if store.snapshots.length === 0}
                  <div class="mac-row">
                    <span class="mac-row-sub">数据变更后将自动按日保存本地 IndexedDB 快照。</span>
                  </div>
                {:else}
                  {#each visibleSnapshots as snap (snap.date)}
                    <div class="mac-row snap-row">
                      <span class="mono snap-date">{snap.date}</span>
                      <span class="snap-meta">{snap.shortcutCount} 条链接</span>
                      <button
                        type="button"
                        class="snap-restore"
                        onclick={() => store.restoreSnapshot(snap.date)}
                      >
                        回滚
                      </button>
                    </div>
                  {/each}
                {/if}
              </div>
            </div>

            <!-- 危险操作 -->
            <div class="mac-section">
              <h3 class="mac-sec-title">重置</h3>
              <button
                type="button"
                class="btn reset-btn"
                class:btn-danger={resetArmed}
                onclick={handleReset}
              >
                <RotateCcw size={14} strokeWidth={1.75} />
                {resetArmed ? '再次点击确认恢复默认' : '恢复初始预置数据'}
              </button>
            </div>
          {:else}
            <div class="mac-section about-hero">
              <div class="about-icon squircle" aria-hidden="true">W</div>
              <div class="about-meta">
                <h3>Workbench 个人工作台</h3>
                <p class="mono">Version 2.0.0 · Local-First</p>
              </div>
            </div>

            <div class="mac-section">
              <h3 class="mac-sec-title">
                <HardDrive size={13} strokeWidth={1.85} />
                本地存储与环境诊断
              </h3>
              <div class="mac-group">
                <div class="mac-row">
                  <span class="mac-row-title">运行模式</span>
                  <span class="mac-badge mono">
                    {isExtensionEnvironment() ? 'Chrome MV3' : 'Web Static'}
                  </span>
                </div>
                <div class="mac-row">
                  <span class="mac-row-title">快捷方式 / 分组</span>
                  <span class="mac-badge mono">
                    {store.data.shortcuts.length} / {store.data.groups.length}
                  </span>
                </div>
                <div class="mac-row">
                  <span class="mac-row-title">缓存图标</span>
                  <span class="mac-badge mono">{store.iconCacheCount} 个</span>
                </div>
                <div class="mac-row">
                  <span class="mac-row-title">已用本地存储</span>
                  <span class="mac-badge mono">{formatBytes(store.storageEstimate.usageBytes)}</span>
                </div>
                <div class="mac-row">
                  <span class="mac-row-title">自定义壁纸</span>
                  <span class="mac-badge mono">
                    {store.data.settings.wallpaper.enabled ? '已启用' : '关闭'}
                  </span>
                </div>
              </div>
            </div>
          {/if}
        </div>
      </section>
    </div>
  </div>
{/if}

<style>
  .settings-backdrop {
    position: fixed;
    inset: 0;
    z-index: 750;
    background: var(--drawer-backdrop);
    backdrop-filter: blur(4px);
    -webkit-backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
  }

  .settings-window {
    width: min(760px, 92vw);
    height: min(604px, 86vh);
    border-radius: 16px;
    background: oklch(0.962 0.004 248 / 0.97);
    border: 1px solid oklch(0.30 0.015 248 / 0.14);
    box-shadow:
      0 28px 72px -18px rgba(15, 23, 42, 0.34),
      0 4px 16px -4px rgba(15, 23, 42, 0.12),
      inset 0 1px 0 oklch(1 0 0 / 0.85);
    display: grid;
    grid-template-columns: 210px minmax(0, 1fr);
    overflow: hidden;
  }

  :global(:root[data-theme='dark']) .settings-window {
    background: oklch(0.185 0.011 262 / 0.96);
    border-color: oklch(1 0 0 / 0.16);
    box-shadow:
      0 30px 76px -16px rgba(0, 0, 0, 0.72),
      inset 0 1px 0 oklch(1 0 0 / 0.12);
  }

  /* 左侧中性冷调磨砂侧边栏（消除暖粉偏色） */
  .settings-sidebar {
    background: oklch(0.942 0.005 248 / 0.92);
    backdrop-filter: blur(20px) saturate(1.25);
    -webkit-backdrop-filter: blur(20px) saturate(1.25);
    border-right: 1px solid oklch(0.30 0.015 248 / 0.10);
    padding: 14px 12px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }

  :global(:root[data-theme='dark']) .settings-sidebar {
    background: oklch(0.155 0.010 262 / 0.88);
    border-right-color: oklch(1 0 0 / 0.09);
  }

  .traffic-lights {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 2px 6px 4px;
  }

  .traffic-dot {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    padding: 0;
    border: 0.5px solid rgba(0, 0, 0, 0.12);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .traffic-close {
    background: #ff5f57;
    color: rgba(77, 0, 0, 0.85);
    font-size: 10px;
    font-weight: 700;
    line-height: 1;
  }

  .traffic-glyph {
    opacity: 0;
    transform: translateY(-0.5px);
    transition: opacity 120ms ease;
  }

  .traffic-close:hover .traffic-glyph,
  .traffic-close:focus-visible .traffic-glyph {
    opacity: 1;
  }

  .traffic-min {
    background: #febc2e;
  }

  .traffic-max {
    background: #28c840;
  }

  .settings-nav {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .settings-nav-item {
    display: flex;
    align-items: center;
    gap: 9px;
    height: 34px;
    padding: 0 9px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--fg-primary);
    font-size: 0.8125rem;
    font-weight: 500;
    text-align: left;
    white-space: nowrap;
    transition: background-color 120ms var(--ease-smooth);
  }

  .settings-nav-item:hover {
    background: var(--list-row-hover);
  }

  .settings-nav-item.active {
    background: var(--accent);
    color: var(--accent-fg);
  }

  .nav-badge {
    width: 22px;
    height: 22px;
    border-radius: 6px;
    color: #ffffff;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.25);
  }

  .settings-nav-item.active .nav-badge {
    background: rgba(255, 255, 255, 0.22) !important;
  }

  .nav-label {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* 右侧内容区：苹果系统设置标准「微灰底 + 纯白圆角分组卡」层次 */
  .settings-pane {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: oklch(0.958 0.004 248);
  }

  :global(:root[data-theme='dark']) .settings-pane {
    background: oklch(0.195 0.011 262);
  }

  .settings-pane-head {
    flex-shrink: 0;
    padding: 14px 24px 11px;
    background: oklch(0.968 0.004 248 / 0.92);
    border-bottom: 1px solid oklch(0.30 0.015 248 / 0.08);
  }

  :global(:root[data-theme='dark']) .settings-pane-head {
    background: oklch(0.205 0.011 262 / 0.92);
    border-bottom-color: oklch(1 0 0 / 0.08);
  }

  .settings-pane-head h2 {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.0625rem;
    font-weight: 600;
    letter-spacing: -0.015em;
    color: var(--fg-primary);
  }

  .settings-pane-body {
    flex: 1;
    overflow-y: auto;
    overflow-x: hidden;
    padding: 16px 24px 24px;
    display: flex;
    flex-direction: column;
    gap: 15px;
  }

  .mac-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .sec-head-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .mac-sec-title {
    margin: 0 2px;
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--fg-secondary);
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .mac-group {
    border-radius: 12px;
    background: #ffffff;
    border: 1px solid oklch(0.30 0.015 248 / 0.08);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
    overflow: hidden;
  }

  :global(:root[data-theme='dark']) .mac-group {
    background: oklch(0.238 0.012 262);
    border-color: oklch(1 0 0 / 0.08);
    box-shadow: none;
  }

  .mac-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 9px 14px;
    min-width: 0;
    flex-wrap: wrap;
  }

  .mac-row + .mac-row {
    border-top: 1px solid var(--list-divider);
  }

  .mac-row-stack {
    flex-direction: column;
    align-items: stretch;
    gap: 7px;
  }

  .mac-row-meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1;
  }

  .mac-row-title {
    font-size: 0.84375rem;
    font-weight: 500;
    color: var(--fg-primary);
  }

  .mac-row-sub {
    font-size: 0.75rem;
    color: var(--fg-muted);
    line-height: 1.4;
  }

  .mac-hint {
    margin: 0;
    font-size: 0.71875rem;
    line-height: 1.45;
    color: var(--fg-muted);
  }

  .mac-hint code {
    font-family: var(--font-mono);
    color: var(--fg-secondary);
  }

  .mac-badge {
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--fg-secondary);
  }

  .inline-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .btn-sm {
    height: 30px;
    padding: 0 11px;
    font-size: 0.78125rem;
    border-radius: 8px;
  }

  .sec-tag {
    font-size: 0.6875rem;
    padding: 2px 7px;
    border-radius: var(--r-pill);
    background: var(--bg-subtle);
    color: var(--fg-muted);
    border: 1px solid var(--border-hairline);
  }

  /* macOS / iOS 风格 Switch 开关 */
  .mac-switch {
    position: relative;
    width: 40px;
    height: 24px;
    flex-shrink: 0;
    border-radius: 999px;
    border: none;
    padding: 2px;
    background: oklch(0.55 0.015 255 / 0.28);
    transition: background-color 180ms var(--ease-smooth);
    display: inline-flex;
    align-items: center;
  }

  .mac-switch.is-on {
    background: #0a84ff;
  }

  .mac-switch-thumb {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: #ffffff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22);
    transform: translateX(0);
    transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .mac-switch.is-on .mac-switch-thumb {
    transform: translateX(16px);
  }

  /* 主题卡片 */
  .theme-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .theme-card {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 5px;
    padding: 10px;
    border-radius: 12px;
    border: 1px solid var(--border-hairline);
    background: var(--bg-elevated);
    text-align: left;
    transition: border-color var(--dur-mid) var(--ease-out);
  }

  .theme-card:hover {
    border-color: var(--border-strong);
  }

  .theme-card.active {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }

  .swatch-preview {
    width: 100%;
    height: 28px;
    border-radius: 7px;
    border: 1px solid rgba(128, 128, 128, 0.22);
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 8px;
  }

  .swatch-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }

  .swatch-bar {
    flex: 1;
    height: 4px;
    border-radius: 99px;
    opacity: 0.45;
  }

  .theme-name {
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--fg-primary);
  }

  .theme-sub {
    font-size: 0.6875rem;
    color: var(--fg-muted);
    line-height: 1.3;
  }

  /* 分段控制 */
  .segmented {
    display: grid;
    grid-template-columns: 1fr 1fr;
    padding: 2px;
    border-radius: 9px;
    background: var(--bg-subtle);
    border: 1px solid var(--border-hairline);
  }

  .compact-seg {
    flex-shrink: 0;
    min-width: 168px;
  }

  .segmented button {
    height: 28px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: var(--fg-secondary);
    font-size: 0.78125rem;
    font-weight: 500;
    padding: 0 10px;
    white-space: nowrap;
  }

  .segmented button.active {
    background: var(--bg-elevated);
    color: var(--fg-primary);
    box-shadow: var(--shadow-tile);
  }

  .engine-segmented {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .engine-segmented button {
    font-size: 0.75rem;
    padding: 0 4px;
    min-width: 0;
  }

  /* 滑块 */
  .wp-sliders {
    gap: 10px;
  }

  .slider-row {
    display: flex;
    flex-direction: column;
    gap: 5px;
    font-size: 0.78125rem;
    color: var(--fg-secondary);
  }

  .slider-row span {
    display: flex;
    justify-content: space-between;
  }

  .slider-row input[type='range'] {
    width: 100%;
    accent-color: var(--accent);
  }

  .accent-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-top: 6px;
    border-top: 1px solid var(--list-divider);
  }

  .accent-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.75rem;
    color: var(--fg-secondary);
  }

  .accent-dot {
    width: 11px;
    height: 11px;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.35);
  }

  .wp-clear-btn {
    color: var(--fg-secondary);
  }

  .kbd-pair {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  /* Gist 指引 & 快照 */
  .guide-toggle {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    border: none;
    background: transparent;
    padding: 2px 0;
    color: var(--accent);
    font-size: 0.75rem;
    font-weight: 500;
  }

  .settings-pane-body :global(.field-input::placeholder) {
    font-family: var(--font-sans);
    font-size: 0.8125rem;
    font-weight: 400;
  }

  .pat-guide {
    margin: 2px 0 0;
    padding-left: 18px;
    font-size: 0.71875rem;
    line-height: 1.55;
    color: var(--fg-secondary);
  }

  .pat-guide code {
    font-family: var(--font-mono);
    font-weight: 500;
    font-size: 0.6875rem;
    color: var(--fg-primary);
  }

  .sync-status {
    font-size: 0.71875rem;
    color: var(--fg-muted);
  }

  .link-btn {
    border: none;
    background: transparent;
    color: var(--accent);
    font-size: 0.75rem;
    font-weight: 500;
    padding: 0;
  }

  .snap-row {
    padding: 8px 14px;
    font-size: 0.78125rem;
  }

  .snap-date {
    color: var(--fg-primary);
  }

  .snap-meta {
    flex: 1;
    color: var(--fg-muted);
  }

  .snap-restore {
    border: none;
    background: transparent;
    color: var(--accent);
    font-size: 0.75rem;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 6px;
  }

  .snap-restore:hover {
    background: var(--accent-soft);
  }

  /* 自定义 CSS */
  .custom-css-details {
    border: 1px solid var(--border-hairline);
    border-radius: 12px;
    background: var(--bg-elevated);
    overflow: hidden;
  }

  .custom-css-details summary {
    padding: 11px 14px;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--fg-secondary);
    cursor: pointer;
    user-select: none;
  }

  .custom-css-body {
    padding: 0 14px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .custom-css-input {
    height: auto;
    min-height: 88px;
    padding: 8px 10px;
    font-size: 0.75rem;
    line-height: 1.45;
    resize: vertical;
  }

  .custom-css-actions {
    display: flex;
    justify-content: flex-end;
  }

  /* 关于 */
  .about-hero {
    flex-direction: row;
    align-items: center;
    gap: 14px;
    padding: 6px 2px 8px;
  }

  .about-icon {
    width: 52px;
    height: 52px;
    background: linear-gradient(150deg, #3c78f6 0%, #5e5ce6 100%);
    color: #ffffff;
    font-family: var(--font-display);
    font-size: 1.5rem;
    font-weight: 600;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: var(--shadow-tile);
    flex-shrink: 0;
  }

  .about-meta h3 {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    color: var(--fg-primary);
  }

  .about-meta p {
    margin: 3px 0 0;
    font-size: 0.75rem;
    color: var(--fg-muted);
  }

  /* 重置危险按钮 */
  .reset-btn {
    width: 100%;
    color: var(--danger);
    background: transparent;
    border-color: color-mix(in srgb, var(--danger) 28%, transparent);
    box-shadow: none;
  }

  .reset-btn:hover {
    background: var(--danger-soft);
    border-color: color-mix(in srgb, var(--danger) 48%, transparent);
    color: var(--danger);
  }

  .greeting-name-input {
    width: 160px;
    max-width: 100%;
    flex-shrink: 0;
  }

  .reset-btn.btn-danger {
    background: var(--danger);
    border-color: transparent;
    color: var(--accent-fg);
  }

  @media (max-width: 680px) {
    .settings-backdrop {
      padding: 12px;
    }

    .settings-window {
      width: 100%;
      max-width: 480px;
      height: min(86vh, 660px);
      grid-template-columns: 1fr;
      grid-template-rows: auto minmax(0, 1fr);
    }

    .settings-sidebar {
      border-right: none;
      border-bottom: 1px solid var(--border-hairline);
      padding: 10px 10px 8px;
      gap: 10px;
    }

    .settings-nav {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 4px;
    }

    .settings-nav-item {
      height: auto;
      min-width: 0;
      flex-direction: column;
      justify-content: center;
      text-align: center;
      padding: 6px 2px;
      font-size: 0.65625rem;
      gap: 4px;
    }

    .nav-badge {
      width: 20px;
      height: 20px;
    }

    .nav-label {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .settings-pane-head {
      padding: 12px 16px 10px;
    }

    .settings-pane-body {
      padding: 14px 16px 24px;
    }

    .compact-seg {
      min-width: 0;
      width: 100%;
    }

    .greeting-name-row {
      flex-direction: column;
      align-items: stretch;
      gap: 8px;
    }

    .greeting-name-input {
      width: 100%;
    }
  }
</style>
