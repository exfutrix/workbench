<script lang="ts">
  import X from 'lucide-svelte/icons/x';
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
  import { SEARCH_ENGINES, THEME_META } from '$lib/defaults';
  import { fadeSoft, slideRight } from '$lib/motion';
  import { focusTrap } from '$lib/focusTrap';
  import { isExtensionEnvironment } from '$lib/storage';
  import { store } from '$lib/store.svelte';

  interface Props {
    open: boolean;
    initialTab?: 'basic' | 'full';
    onClose: () => void;
    onTriggerSync: () => Promise<void>;
  }

  let { open, initialTab = 'basic', onClose, onTriggerSync }: Props = $props();

  let activeTab = $state<'basic' | 'full'>('basic');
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

  // GitHub Gist 云同步状态（仅在切换到完整页时懒加载凭证模块）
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
      if (initialTab === 'full') {
        void loadSyncFieldsLazy();
        void loadTeleportStatusLazy();
      }
    }
  });

  $effect(() => {
    if (open && activeTab === 'full') {
      if (!syncLoaded) void loadSyncFieldsLazy();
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
</script>

{#if open}
  <div
    class="drawer-backdrop"
    style:pointer-events={open ? 'auto' : 'none'}
    role="presentation"
    transition:fadeSoft={{ duration: 240 }}
    onclick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div
      class="drawer"
      role="dialog"
      aria-modal="true"
      aria-label="偏好设置"
      use:focusTrap
      transition:slideRight={{ duration: 260, x: 28 }}
    >
      <div class="drawer-head">
        <h2>偏好设置</h2>
        <button type="button" class="btn btn-ghost close-btn" onclick={onClose} aria-label="关闭设置">
          <X size={16} strokeWidth={1.75} />
        </button>
      </div>

      <!-- 双层设置切换：精简 / 完整（0ms 切换） -->
      <div class="drawer-tabs" role="tablist" aria-label="设置层级">
        <button
          type="button"
          role="tab"
          class:active={activeTab === 'basic'}
          aria-selected={activeTab === 'basic'}
          onclick={() => (activeTab = 'basic')}
        >
          精简
        </button>
        <button
          type="button"
          role="tab"
          class:active={activeTab === 'full'}
          aria-selected={activeTab === 'full'}
          onclick={() => (activeTab = 'full')}
        >
          完整
        </button>
      </div>

      <div class="drawer-body">
        {#if activeTab === 'basic'}
          <!-- 4 套 OKLCH 主题 -->
          <section class="setting-sec">
            <h3>视觉主题</h3>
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
          </section>

          <!-- 图标密度 -->
          <section class="setting-sec">
            <h3>图标磁贴密度</h3>
            <div class="segmented">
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
          </section>

          <!-- 极简同色图标模式 -->
          <section class="setting-sec">
            <h3>图标色彩风格</h3>
            <div class="segmented" role="radiogroup" aria-label="图标色彩风格">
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
          </section>

          <!-- 本地自定义壁纸 -->
          <section class="setting-sec">
            <div class="sec-head-row">
              <h3>背景壁纸</h3>
              <span class="sec-tag mono">IndexedDB</span>
            </div>
            <p class="sec-hint">
              本地图片存储于 IndexedDB，不同步至云端；搭配液态玻璃呈现通透折射层次。
            </p>
            <div class="btn-row">
              <button
                type="button"
                class="btn"
                disabled={wpBusy}
                onclick={() => wpInput?.click()}
              >
                <ImagePlus size={14} strokeWidth={1.75} />
                {wpBusy ? '保存中...' : store.wallpaperUrl ? '更换壁纸' : '选择本地壁纸'}
              </button>
              {#if store.wallpaperUrl || store.data.settings.wallpaper.enabled}
                <button
                  type="button"
                  class="btn wp-clear-btn"
                  onclick={() => void store.removeWallpaper()}
                >
                  <Trash2 size={14} strokeWidth={1.75} />
                  恢复纯光影底
                </button>
              {/if}
              <input
                bind:this={wpInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                class="sr-only"
                onchange={handleWallpaperUpload}
              />
            </div>

            {#if store.wallpaperUrl || store.data.settings.wallpaper.enabled}
              <div class="wp-sliders">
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
          </section>
        {:else}
          <!-- 默认搜索引擎（4 等分胶囊点选） -->
          <section class="setting-sec">
            <h3>默认搜索引擎</h3>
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
            <p class="engine-hint">
              快捷前缀：<code>g</code> 搜 Google · <code>gh</code> 搜 GitHub · <code>b</code> 搜哔哩哔哩
            </p>
          </section>

          <!-- Chrome 书签导入与 JSON 备份 -->
          <section class="setting-sec">
            <h3>数据备份与迁移</h3>
            <div class="btn-row">
              <button type="button" class="btn" onclick={() => store.exportJson()}>
                <Download size={14} strokeWidth={1.75} />
                导出 JSON
              </button>
              <button type="button" class="btn" onclick={() => fileInput?.click()}>
                <Upload size={14} strokeWidth={1.75} />
                导入 JSON
              </button>
              <input
                bind:this={fileInput}
                type="file"
                accept="application/json"
                class="sr-only"
                onchange={handleImport}
              />
            </div>
            <button
              type="button"
              class="btn full bm-btn"
              onclick={() => bmInput?.click()}
            >
              <Bookmark size={14} strokeWidth={1.75} />
              一键导入 Chrome 书签（bookmarks.html）
            </button>
            <input
              bind:this={bmInput}
              type="file"
              accept=".html,text/html"
              class="sr-only"
              onchange={handleBookmarksImport}
            />
          </section>

          <!-- 90 天 IndexedDB 本地自动快照 -->
          <section class="setting-sec">
            <div class="sec-head-row">
              <h3>
                <History size={14} strokeWidth={1.75} />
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
            {#if store.snapshots.length === 0}
              <p class="sec-hint">数据变更后将自动按日保存本地 IndexedDB 快照。</p>
            {:else}
              <ul class="snap-list">
                {#each visibleSnapshots as snap (snap.date)}
                  <li class="snap-row">
                    <span class="mono">{snap.date}</span>
                    <span class="snap-meta">{snap.shortcutCount} 条链接</span>
                    <button
                      type="button"
                      class="snap-restore"
                      onclick={() => store.restoreSnapshot(snap.date)}
                    >
                      回滚
                    </button>
                  </li>
                {/each}
              </ul>
            {/if}
          </section>

          <!-- GitHub Gist 免服务器跨端同步 -->
          <section class="setting-sec sync-sec">
            <div class="sec-head-row">
              <h3>
                <Cloud size={14} strokeWidth={1.75} />
                GitHub Gist 云同步
              </h3>
              <span class="sec-tag mono">Secret Gist</span>
            </div>

            <div class="field">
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
            </div>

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

            <div class="field sync-gap">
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

            <div class="field">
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

            <label class="sync-check">
              <input
                type="checkbox"
                bind:checked={syncAutoIdle}
                onchange={() => void saveSyncFieldsLazy(true)}
              />
              <span>启动后空闲静默检查更新（默认关闭）</span>
            </label>

            <div class="sync-footer">
              <button
                type="button"
                class="btn btn-primary"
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
              <span class="sync-status mono">
                {formatSyncTime(syncLastAt)}{syncEtag ? ' · ETag 已缓存' : ''}
              </span>
            </div>
          </section>

          <!-- 工作台与活数据 -->
          <section class="setting-sec">
            <h3>工作台与活数据</h3>
            <div class="field">
              <label class="field-label" for="gh-username">GitHub 用户名（可选 · 14 天活跃微热力条）</label>
              <input
                id="gh-username"
                class="field-input mono"
                type="text"
                placeholder="例如：exfutrix（留空关闭）"
                bind:value={githubUsername}
                onblur={saveGithubUsername}
              />
              <p class="sec-hint">
                无需 Token，仅拉取公开动态并本地缓存 30 分钟；接口限流或离线时静默降级。
              </p>
            </div>
            {#if teleportSupported}
              <div class="teleport-row">
                <div class="teleport-meta">
                  <span class="teleport-title">开启标签页与书签瞬移</span>
                  <span class="sec-hint">按需申请 tabs / bookmarks 可选权限</span>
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
          </section>

          <!-- Obsidian 配置 -->
          <section class="setting-sec">
            <h3>Obsidian Advanced URI</h3>
            <div class="field">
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
            <div class="field">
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
          </section>

          <!-- 存储占用与运行诊断 -->
          <section class="setting-sec">
            <h3>
              <HardDrive size={14} strokeWidth={1.75} />
              本地存储与环境信息
            </h3>
            <dl class="diag-grid">
              <div>
                <dt>运行模式</dt>
                <dd class="mono">{isExtensionEnvironment() ? 'Chrome MV3' : 'Web Static'}</dd>
              </div>
              <div>
                <dt>缓存图标</dt>
                <dd class="mono">{store.iconCacheCount} 个</dd>
              </div>
              <div>
                <dt>已用存储</dt>
                <dd class="mono">{formatBytes(store.storageEstimate.usageBytes)}</dd>
              </div>
              <div>
                <dt>壁纸状态</dt>
                <dd class="mono">{store.data.settings.wallpaper.enabled ? '已启用' : '关闭'}</dd>
              </div>
            </dl>
          </section>

          <!-- 极客折叠式自定义 CSS 逃生舱 -->
          <section class="setting-sec">
            <details class="custom-css-details">
              <summary>高级：自定义 CSS</summary>
              <div class="custom-css-body">
                <p class="sec-hint">
                  实时注入 <code>&lt;style id="wb-custom-css"&gt;</code> 并参与备份/Gist 同步。
                </p>
                <textarea
                  class="field-input custom-css-input mono"
                  rows="5"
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
          </section>

          <section class="setting-sec">
            <button
              type="button"
              class="btn reset-btn"
              class:btn-danger={resetArmed}
              onclick={handleReset}
            >
              <RotateCcw size={14} strokeWidth={1.75} />
              {resetArmed ? '再次点击确认恢复默认' : '恢复初始预置数据'}
            </button>
          </section>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .drawer-backdrop {
    position: fixed;
    inset: 0;
    z-index: 750;
    background: var(--drawer-backdrop);
    backdrop-filter: blur(2px);
    display: flex;
    justify-content: flex-end;
  }

  .drawer {
    width: min(396px, calc(100vw - 16px));
    height: calc(100% - 20px);
    margin: 10px 10px 10px 0;
    border-radius: 20px;
    background: color-mix(in oklch, var(--bg-elevated) 92%, transparent);
    backdrop-filter: blur(24px) saturate(1.4);
    -webkit-backdrop-filter: blur(24px) saturate(1.4);
    border: 1px solid var(--border-strong);
    box-shadow: var(--shadow-float);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .wp-clear-btn {
    color: var(--fg-secondary);
  }

  .drawer-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 20px 12px;
  }

  .drawer-head h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
  }

  .close-btn {
    width: 30px;
    height: 30px;
    padding: 0;
  }

  /* 0ms 切换精简/完整层级 */
  .drawer-tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    margin: 0 20px 12px;
    padding: 3px;
    border-radius: 10px;
    background: var(--bg-subtle);
    border: 1px solid var(--border-hairline);
  }

  .drawer-tabs button {
    height: 30px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: var(--fg-secondary);
    font-size: 0.8125rem;
    font-weight: 500;
    transition: none;
  }

  .drawer-tabs button.active {
    background: var(--bg-elevated);
    color: var(--fg-primary);
    box-shadow: var(--shadow-tile);
  }

  .drawer-body {
    flex: 1;
    overflow-y: auto;
    padding: 14px 20px 32px;
    border-top: 1px solid var(--border-hairline);
    display: flex;
    flex-direction: column;
    gap: 22px;
  }

  .sec-head-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 10px;
  }

  .sec-head-row h3 {
    margin: 0;
  }

  .setting-sec h3 {
    margin: 0 0 10px;
    font-size: 0.78125rem;
    font-weight: 600;
    color: var(--fg-secondary);
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .sec-tag {
    font-size: 0.6875rem;
    padding: 2px 7px;
    border-radius: var(--r-pill);
    background: var(--bg-subtle);
    color: var(--fg-muted);
    border: 1px solid var(--border-hairline);
  }

  .theme-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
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
    background: var(--bg-canvas);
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

  .segmented {
    display: grid;
    grid-template-columns: 1fr 1fr;
    padding: 3px;
    border-radius: 10px;
    background: var(--bg-subtle);
    border: 1px solid var(--border-hairline);
  }

  .segmented button {
    height: 30px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: var(--fg-secondary);
    font-size: 0.8125rem;
    font-weight: 500;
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
    white-space: nowrap;
  }

  .engine-hint {
    margin: 8px 0 0;
    font-size: 0.71875rem;
    line-height: 1.45;
    color: var(--fg-muted);
  }

  .engine-hint code {
    font-family: var(--font-mono);
    color: var(--fg-secondary);
  }

  .full {
    width: 100%;
  }

  .sec-hint {
    margin: 0 0 10px;
    font-size: 0.78125rem;
    line-height: 1.5;
    color: var(--fg-muted);
  }

  .sec-hint code {
    font-family: var(--font-mono);
    color: var(--fg-secondary);
  }

  .wp-sliders {
    margin-top: 12px;
    padding: 12px;
    border-radius: 10px;
    background: var(--bg-canvas);
    border: 1px solid var(--border-hairline);
    display: flex;
    flex-direction: column;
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

  .bm-btn {
    margin-top: 8px;
  }

  .link-btn {
    border: none;
    background: transparent;
    color: var(--accent);
    font-size: 0.75rem;
    font-weight: 500;
    padding: 0;
  }

  .snap-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 220px;
    overflow-y: auto;
  }

  .snap-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 10px;
    border-radius: 8px;
    background: var(--bg-canvas);
    border: 1px solid var(--border-hairline);
    font-size: 0.78125rem;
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
    padding: 2px 6px;
    border-radius: 5px;
  }

  .snap-restore:hover {
    background: var(--accent-soft);
  }

  .diag-grid {
    margin: 0;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .diag-grid > div {
    padding: 9px 10px;
    border-radius: 9px;
    background: var(--bg-canvas);
    border: 1px solid var(--border-hairline);
  }

  .diag-grid dt {
    font-size: 0.6875rem;
    color: var(--fg-muted);
    margin-bottom: 2px;
  }

  .diag-grid dd {
    margin: 0;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--fg-primary);
  }

  .btn-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .accent-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-top: 6px;
    border-top: 1px solid var(--border-hairline);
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

  .custom-css-details {
    border: 1px solid var(--border-hairline);
    border-radius: 12px;
    background: var(--bg-canvas);
    overflow: hidden;
  }

  .custom-css-details summary {
    padding: 10px 12px;
    font-size: 0.78125rem;
    font-weight: 600;
    color: var(--fg-secondary);
    cursor: pointer;
    user-select: none;
  }

  .custom-css-body {
    padding: 0 12px 12px;
  }

  .custom-css-input {
    height: auto;
    min-height: 96px;
    padding: 8px 10px;
    font-size: 0.75rem;
    line-height: 1.45;
    resize: vertical;
  }

  .custom-css-actions {
    display: flex;
    justify-content: flex-end;
    margin-top: 6px;
  }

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

  .reset-btn.btn-danger {
    background: var(--danger);
    border-color: transparent;
    color: var(--accent-fg);
  }

  .reset-btn.btn-danger:hover {
    background: var(--danger);
    border-color: transparent;
    color: var(--accent-fg);
  }

  .sync-sec {
    padding: 12px;
    border-radius: 12px;
    background: var(--bg-canvas);
    border: 1px solid var(--border-hairline);
  }

  .sync-gap {
    margin-top: 8px;
  }

  .guide-toggle {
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

  .pat-guide {
    margin: 6px 0 8px;
    padding-left: 18px;
    font-size: 0.71875rem;
    line-height: 1.5;
    color: var(--fg-secondary);
  }

  .pat-guide code {
    font-family: var(--font-mono);
    color: var(--fg-primary);
  }

  .sync-check {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 4px 0 12px;
    font-size: 0.75rem;
    color: var(--fg-secondary);
    cursor: pointer;
  }

  .sync-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .sync-status {
    font-size: 0.6875rem;
    color: var(--fg-muted);
  }

  .teleport-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-top: 10px;
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--bg-subtle);
    border: 1px solid var(--border-hairline);
  }

  .teleport-meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .teleport-title {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--fg-primary);
  }

  .teleport-meta .sec-hint {
    margin: 0;
  }
</style>
