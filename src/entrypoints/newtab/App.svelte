<script lang="ts">
  import { onMount } from 'svelte';
  import { popSoft } from '$lib/motion';
  import { spatial } from '$lib/state/spatial.svelte';
  import { SYNC_IDLE_FLAG_KEY } from '$lib/storage';
  import { store } from '$lib/store.svelte';
  import type {
    ContextMenuAction,
    Folder,
    Group,
    ShortcutItem,
    SyncResolution,
    ThemeId,
  } from '$lib/types';
  import TopBar from '../../components/TopBar.svelte';
  import HeroHeader from '../../components/HeroHeader.svelte';
  import type DockBarType from '../../components/DockBar.svelte';
  import type LaunchpadOverlayType from '../../components/LaunchpadOverlay.svelte';
  import type FocusLayerType from '../../components/FocusLayer.svelte';
  import type WorkspaceBentoType from '../../components/WorkspaceBento.svelte';
  import type CommandPaletteType from '../../components/CommandPalette.svelte';
  import type ShortcutModalType from '../../components/ShortcutModal.svelte';
  import type MilestoneModalType from '../../components/MilestoneModal.svelte';
  import type GroupModalType from '../../components/GroupModal.svelte';
  import type FolderPopoverType from '../../components/FolderPopover.svelte';
  import type ConfirmModalType from '../../components/ConfirmModal.svelte';
  import type SyncConflictModalType from '../../components/SyncConflictModal.svelte';
  import type ContextMenuType from '../../components/ContextMenu.svelte';
  import type SettingsDrawerType from '../../components/SettingsDrawer.svelte';
  import type { SettingsTabId } from '../../components/SettingsDrawer.svelte';

  // 首屏非必需重组件全部动态懒加载，确保 MV3 newtab 首屏稳压 <= 72 KB gz
  let DockBarComp = $state<typeof DockBarType | null>(null);
  let LaunchpadOverlayComp = $state<typeof LaunchpadOverlayType | null>(null);
  let FocusLayerComp = $state<typeof FocusLayerType | null>(null);
  let WorkspaceBentoComp = $state<typeof WorkspaceBentoType | null>(null);
  let CommandPaletteComp = $state<typeof CommandPaletteType | null>(null);
  let ShortcutModalComp = $state<typeof ShortcutModalType | null>(null);
  let MilestoneModalComp = $state<typeof MilestoneModalType | null>(null);
  let GroupModalComp = $state<typeof GroupModalType | null>(null);
  let FolderPopoverComp = $state<typeof FolderPopoverType | null>(null);
  let ConfirmModalComp = $state<typeof ConfirmModalType | null>(null);
  let SyncConflictModalComp = $state<typeof SyncConflictModalType | null>(null);
  let ContextMenuComp = $state<typeof ContextMenuType | null>(null);
  let SettingsDrawerComp = $state<typeof SettingsDrawerType | null>(null);

  const ensureDockBar = () => {
    if (!DockBarComp) {
      void import('../../components/DockBar.svelte').then((m) => (DockBarComp = m.default));
    }
  };
  const ensureLaunchpad = () => {
    if (!LaunchpadOverlayComp) {
      void import('../../components/LaunchpadOverlay.svelte').then(
        (m) => (LaunchpadOverlayComp = m.default)
      );
    }
  };
  const ensureFocusLayer = () => {
    if (!FocusLayerComp) {
      void import('../../components/FocusLayer.svelte').then((m) => (FocusLayerComp = m.default));
    }
  };
  const ensureWorkspaceBento = () => {
    if (!WorkspaceBentoComp) {
      void import('../../components/WorkspaceBento.svelte').then(
        (m) => (WorkspaceBentoComp = m.default)
      );
    }
  };
  const ensureCommandPalette = () => {
    if (!CommandPaletteComp) {
      void import('../../components/CommandPalette.svelte').then(
        (m) => (CommandPaletteComp = m.default)
      );
    }
  };
  const ensureShortcutModal = () => {
    if (!ShortcutModalComp) {
      void import('../../components/ShortcutModal.svelte').then(
        (m) => (ShortcutModalComp = m.default)
      );
    }
  };
  const ensureMilestoneModal = () => {
    if (!MilestoneModalComp) {
      void import('../../components/MilestoneModal.svelte').then(
        (m) => (MilestoneModalComp = m.default)
      );
    }
  };
  const ensureGroupModal = () => {
    if (!GroupModalComp) {
      void import('../../components/GroupModal.svelte').then((m) => (GroupModalComp = m.default));
    }
  };
  const ensureFolderPopover = () => {
    if (!FolderPopoverComp) {
      void import('../../components/FolderPopover.svelte').then(
        (m) => (FolderPopoverComp = m.default)
      );
    }
  };
  const ensureConfirmModal = () => {
    if (!ConfirmModalComp) {
      void import('../../components/ConfirmModal.svelte').then(
        (m) => (ConfirmModalComp = m.default)
      );
    }
  };
  const ensureSyncConflictModal = () => {
    if (!SyncConflictModalComp) {
      void import('../../components/SyncConflictModal.svelte').then(
        (m) => (SyncConflictModalComp = m.default)
      );
    }
  };
  const ensureContextMenu = () => {
    if (!ContextMenuComp) {
      void import('../../components/ContextMenu.svelte').then((m) => (ContextMenuComp = m.default));
    }
  };
  const ensureSettingsDrawer = () => {
    if (!SettingsDrawerComp) {
      void import('../../components/SettingsDrawer.svelte').then(
        (m) => (SettingsDrawerComp = m.default)
      );
    }
  };

  let launchpadOpen = $state(false);
  let imeComposing = false;
  let heroRef = $state<HeroHeader | null>(null);
  let settingsOpen = $state(false);
  let settingsInitialTab = $state<SettingsTabId>('appearance');
  let milestoneOpen = $state(false);

  let shortcutModalOpen = $state(false);
  let editingShortcut = $state<ShortcutItem | null>(null);
  let shortcutDefaultGroup = $state<string | undefined>(undefined);

  let groupModalOpen = $state(false);
  let groupModalMode = $state<'group' | 'folder'>('group');
  let editingGroup = $state<Group | null>(null);
  let editingFolder = $state<Folder | null>(null);
  let openFolderId = $state<string | null>(null);

  let activeFolder = $derived(
    openFolderId
      ? store.data.folders.find((f) => f.id === openFolderId) ?? null
      : null
  );

  let confirmState = $state<{
    open: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    danger: boolean;
    onConfirm: () => void;
  }>({
    open: false,
    title: '',
    message: '',
    confirmLabel: '确认',
    danger: false,
    onConfirm: () => {},
  });

  let ctxState = $state<{
    open: boolean;
    x: number;
    y: number;
    actions: ContextMenuAction[];
  }>({
    open: false,
    x: 0,
    y: 0,
    actions: [],
  });

  let hasSwitchedView = $state(false);
  let lastObservedMode = $state<'launcher' | 'workspace' | 'focus' | null>(null);

  $effect(() => {
    const mode = store.data.settings.focusMode
      ? 'focus'
      : store.data.settings.activeView;
    spatial.syncFromStore(
      store.data.settings.activeView,
      store.data.settings.focusMode
    );
    if (lastObservedMode === null) {
      lastObservedMode = mode;
      return;
    }
    if (mode !== lastObservedMode) {
      hasSwitchedView = true;
      lastObservedMode = mode;
    }
  });

  $effect(() => {
    if (store.data.settings.showDockShortcuts) ensureDockBar();
  });
  $effect(() => {
    if (launchpadOpen) ensureLaunchpad();
  });
  $effect(() => {
    if (currentMode !== 'launcher' && launchpadOpen) {
      launchpadOpen = false;
    }
  });
  $effect(() => {
    if (store.data.settings.focusMode) ensureFocusLayer();
    else if (store.data.settings.activeView === 'workspace') ensureWorkspaceBento();
  });
  $effect(() => {
    if (spatial.paletteOpen) ensureCommandPalette();
  });
  $effect(() => {
    if (shortcutModalOpen) ensureShortcutModal();
  });
  $effect(() => {
    if (milestoneOpen) ensureMilestoneModal();
  });
  $effect(() => {
    if (groupModalOpen) ensureGroupModal();
  });
  $effect(() => {
    if (openFolderId !== null) ensureFolderPopover();
  });
  $effect(() => {
    if (confirmState.open) ensureConfirmModal();
  });
  $effect(() => {
    if (store.syncConflict !== null) ensureSyncConflictModal();
  });
  $effect(() => {
    if (ctxState.open) ensureContextMenu();
  });
  $effect(() => {
    if (settingsOpen) ensureSettingsDrawer();
  });

  onMount(() => {
    void store.init();

    // 空闲时仅预取启动页轻量浮层，严格按需加载专注态与第二屏仪表盘（零首屏网络请求）
    const prefetchViews = () => {
      ensureLaunchpad();
      ensureSettingsDrawer();
    };
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(prefetchViews);
    } else {
      setTimeout(prefetchViews, 900);
    }

    // 仅当用户显式开启“空闲静默检查”时，才延迟懒加载 gist 模块检查 ETag
    try {
      if (localStorage.getItem(SYNC_IDLE_FLAG_KEY) === '1') {
        const schedule = () => {
          setTimeout(async () => {
            const mod = await import('$lib/sync/gist');
            const hasUpdate = await mod.checkRemoteUpdateOnly();
            if (hasUpdate) {
              store.showToast('检测到云端 Gist 有更新，输入 > 立即同步云端');
            }
          }, 3500);
        };
        if (typeof requestIdleCallback === 'function') {
          requestIdleCallback(schedule);
        } else {
          schedule();
        }
      }
    } catch {
      // 忽略受限存储环境
    }
  });

  async function triggerCloudSync(resolution?: SyncResolution) {
    if (store.syncBusy) return;
    store.syncBusy = true;
    try {
      const mod = await import('$lib/sync/gist');
      const res = await mod.runGistSync(
        store.data,
        resolution,
        store.syncConflict ?? undefined
      );

      if (res.status === 'missing-token') {
        store.showToast(res.message);
        settingsInitialTab = 'sync';
        settingsOpen = true;
        return;
      }

      if (res.status === 'conflict') {
        store.syncConflict = res.conflict;
        store.showToast(res.message);
        return;
      }

      if (res.status === 'pulled') {
        await store.applySyncedState(res.state, { saveSnapshotFirst: true });
        store.syncConflict = null;
        store.showToast(res.message);
        return;
      }

      if (res.status === 'merged') {
        await store.applySyncedState(res.state, { saveSnapshotFirst: true });
        store.syncConflict = null;
        store.showToast(res.message);
        return;
      }

      store.syncConflict = null;
      store.showToast(res.message);
    } finally {
      store.syncBusy = false;
    }
  }

  function openPalette(initial = '') {
    ctxState.open = false;
    ensureCommandPalette();
    spatial.openPalette(initial);
  }

  function closePalette() {
    spatial.closePalette();
  }

  function isModalOverlayOpen(): boolean {
    return (
      spatial.paletteOpen ||
      settingsOpen ||
      milestoneOpen ||
      shortcutModalOpen ||
      groupModalOpen ||
      openFolderId !== null ||
      store.syncConflict !== null ||
      confirmState.open ||
      ctxState.open
    );
  }

  function isOverlayOpen(): boolean {
    return launchpadOpen || isModalOverlayOpen();
  }

  function isEditableTarget(el: EventTarget | null): boolean {
    if (!(el instanceof HTMLElement)) return false;
    const tag = el.tagName.toLowerCase();
    return (
      tag === 'input' ||
      tag === 'textarea' ||
      tag === 'select' ||
      el.isContentEditable
    );
  }

  function handleRunCommand(commandId: string) {
    if (commandId === 'cmd-add-shortcut') {
      editingShortcut = null;
      shortcutDefaultGroup = undefined;
      shortcutModalOpen = true;
      return;
    }
    if (commandId === 'cmd-toggle-dock') {
      const next = !store.data.settings.showDockShortcuts;
      if (next) ensureDockBar();
      store.setShowDockShortcuts(next);
      store.showToast(next ? '已显示桌面快捷方式 (D)' : '已隐藏桌面快捷方式 (D)');
      return;
    }
    if (commandId === 'cmd-focus') {
      ensureFocusLayer();
      spatial.toggleFocus();
      return;
    }
    if (commandId.startsWith('cmd-focus-run:')) {
      const mins = Math.max(1, Math.min(180, Number(commandId.slice('cmd-focus-run:'.length)) || 25));
      ensureFocusLayer();
      spatial.enterFocus({ minutes: mins, autoStart: true, wakeAudio: true });
      store.showToast(`已开启 ${mins} 分钟专注`);
      return;
    }
    if (commandId.startsWith('cmd-mix:')) {
      const [, soundIdRaw, pctRaw] = commandId.split(':');
      const soundId = soundIdRaw as import('$lib/types').SoundId;
      const pct = Math.max(0, Math.min(100, Number(pctRaw) || 0));
      const vol = pct / 100;
      store.setAmbientTrack(soundId, vol);
      void import('$lib/ambientAudio').then(async (mod) => {
        const ok = await mod.setTrackVolume(soundId, vol);
        spatial.audioPlaying = mod.isAudioPlaying();
        spatial.dispatchAudioCommand({ action: 'mix', trackId: soundId, volume: vol });
        if (ok || vol === 0) {
          store.showToast(`音轨已调至 ${pct}%`);
        } else {
          store.showToast('当前环境无法播放音频素材');
        }
      });
      return;
    }
    if (commandId === 'cmd-mute') {
      store.setAmbientMuted(true);
      spatial.audioPlaying = false;
      spatial.dispatchAudioCommand({ action: 'mute' });
      void import('$lib/ambientAudio').then((mod) => mod.pauseAll());
      store.showToast('环境音景已静音');
      return;
    }
    if (commandId.startsWith('cmd-ws:')) {
      const groupId = commandId.slice('cmd-ws:'.length);
      store.setActiveGroup(groupId);
      const grpName =
        groupId === 'all'
          ? '全部'
          : store.data.groups.find((g) => g.id === groupId)?.name || groupId;
      store.showToast(`已切换工作区分组：${grpName}`);
      return;
    }
    if (commandId === 'cmd-view-launcher') {
      store.setActiveView('launcher', true);
      return;
    }
    if (commandId === 'cmd-view-workspace') {
      store.setActiveView('workspace', true);
      return;
    }
    if (commandId === 'cmd-settings') {
      settingsInitialTab = 'appearance';
      settingsOpen = true;
      return;
    }
    if (commandId === 'cmd-sync-now') {
      void triggerCloudSync();
      return;
    }
    if (commandId === 'cmd-export') {
      store.exportJson();
      return;
    }
    if (commandId === 'cmd-undo') {
      store.undo();
      return;
    }
    if (commandId.startsWith('cmd-theme-')) {
      const theme = commandId.replace('cmd-theme-', '') as ThemeId;
      store.setTheme(theme);
      store.showToast('主题已切换');
    }
  }

  let currentMode = $derived<'focus' | 'workspace' | 'launcher'>(
    store.data.settings.focusMode
      ? 'focus'
      : store.data.settings.activeView
  );

  function isLauncherVisible(): boolean {
    return store.data.settings.activeView === 'launcher' && !store.data.settings.focusMode;
  }

  function hasScrollableAncestor(target: EventTarget | null, deltaY: number): boolean {
    let el = target instanceof HTMLElement ? target : null;
    while (el && el !== document.body && el !== document.documentElement) {
      const style = getComputedStyle(el);
      const overflowY = style.overflowY;
      if (
        (overflowY === 'auto' || overflowY === 'scroll') &&
        el.scrollHeight > el.clientHeight + 2
      ) {
        if (deltaY > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 2) {
          return true;
        }
        if (deltaY < 0 && el.scrollTop > 1) {
          return true;
        }
      }
      el = el.parentElement;
    }
    return false;
  }

  function handleGlobalWheel(e: WheelEvent) {
    if (isOverlayOpen()) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (hasScrollableAncestor(e.target, e.deltaY)) return;
    const scrollTop =
      typeof window !== 'undefined'
        ? window.scrollY || document.documentElement.scrollTop || 0
        : 0;
    const switched = spatial.handleWheel(e.deltaY, scrollTop, {
      overlayOpen: isOverlayOpen(),
    });
    if (switched === 'dashboard') {
      ensureWorkspaceBento();
    }
  }

  function handleGlobalKeydown(e: KeyboardEvent) {
    // 严格守卫中文输入法组合态：防止误触 Ctrl/Cmd+K、/、Esc 与直接打字
    if (e.isComposing || e.keyCode === 229 || imeComposing) return;

    // Ctrl/Cmd + K：全局正交神经中枢命令面板（不打断专注计时/细雨/混音）
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (spatial.paletteOpen) {
        closePalette();
      } else if (!isModalOverlayOpen()) {
        openPalette('');
      }
      return;
    }

    // Escape：通过空间状态机逐层安全回退（命令面板 → 顶层浮层 → 专注/仪表盘 → 玄关态）
    if (e.key === 'Escape') {
      spatial.unwind(() => {
        if (ctxState.open) {
          ctxState.open = false;
          return true;
        }
        if (confirmState.open) {
          confirmState.open = false;
          return true;
        }
        if (shortcutModalOpen) {
          shortcutModalOpen = false;
          return true;
        }
        if (milestoneOpen) {
          milestoneOpen = false;
          return true;
        }
        if (groupModalOpen) {
          groupModalOpen = false;
          return true;
        }
        if (openFolderId !== null) {
          openFolderId = null;
          return true;
        }
        if (store.syncConflict !== null) {
          store.syncConflict = null;
          return true;
        }
        if (settingsOpen) {
          settingsOpen = false;
          return true;
        }
        if (launchpadOpen) {
          launchpadOpen = false;
          return true;
        }
        if (isLauncherVisible() && heroRef?.isSearchOpen()) {
          heroRef.closeSearch();
          return true;
        }
        if (
          spatial.layer === 'focus' &&
          document.activeElement instanceof HTMLElement &&
          document.activeElement.id === 'wb-daily-focus'
        ) {
          document.activeElement.blur();
          return true;
        }
        return false;
      });
      return;
    }

    // 输入态或弹窗打开时不劫持普通键
    if (isEditableTarget(e.target)) return;

    // Ctrl+Z：撤销删除/移动/编辑
    if (
      (e.ctrlKey || e.metaKey) &&
      !e.shiftKey &&
      e.key.toLowerCase() === 'z' &&
      !isOverlayOpen()
    ) {
      e.preventDefault();
      store.undo();
      return;
    }

    // G 在启动页一键切换 Launchpad 分组视图（开闭均生效，不与其他弹窗冲突）
    if (
      e.key.toLowerCase() === 'g' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      isLauncherVisible() &&
      !isModalOverlayOpen()
    ) {
      e.preventDefault();
      ensureLaunchpad();
      launchpadOpen = !launchpadOpen;
      return;
    }

    if (isOverlayOpen()) return;

    // / 呼出搜索（启动页原地聚焦，工作台唤起 Spotlight）
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if (isLauncherVisible()) {
        heroRef?.focusSearch('');
      } else {
        openPalette('');
      }
      return;
    }

    // D 在启动页一键显示 / 隐藏底部桌面快捷方式（默认隐藏，保持纯净玄关）
    if (
      e.key.toLowerCase() === 'd' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      isLauncherVisible()
    ) {
      e.preventDefault();
      const next = !store.data.settings.showDockShortcuts;
      if (next) ensureDockBar();
      store.setShowDockShortcuts(next);
      store.showToast(next ? '已显示桌面快捷方式 (D)' : '已隐藏桌面快捷方式 (D)');
      return;
    }

    // Z 切换禅意专注态
    if (e.key.toLowerCase() === 'z' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      store.toggleFocusMode();
      return;
    }

    // 1 / 2 切换启动页与工作台
    if (e.key === '1' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      store.setActiveView('launcher', true);
      return;
    }
    if (e.key === '2' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      store.setActiveView('workspace', true);
      return;
    }

    // Layer 1 直接打字原地进入搜索胶囊（无遮罩弹窗）
    if (
      store.data.settings.activeView === 'launcher' &&
      !store.data.settings.focusMode &&
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      e.key !== ' '
    ) {
      e.preventDefault();
      heroRef?.focusSearch(e.key);
    }
  }
  function handleDesktopDoubleClick(e: MouseEvent) {
    if (!isLauncherVisible() || isOverlayOpen()) return;
    if (
      e.target instanceof Element &&
      e.target.closest('button, a, input, textarea, select, [role="button"], .search-capsule-wrap')
    ) {
      return;
    }
    heroRef?.focusSearch('');
  }
</script>

<svelte:window
  onkeydown={handleGlobalKeydown}
  onwheel={handleGlobalWheel}
  oncompositionstart={() => {
    imeComposing = true;
  }}
  oncompositionend={() => {
    imeComposing = false;
  }}
/>

<!-- 轻量内联 SVG 光学折射滤镜（渐进增强：仅用于有壁纸态的小面积 pill 元素） -->
<svg
  class="wb-svg-defs"
  width="0"
  height="0"
  aria-hidden="true"
  focusable="false"
>
  <defs>
    <filter
      id="wb-liquid-refract"
      x="0%"
      y="0%"
      width="100%"
      height="100%"
      color-interpolation-filters="sRGB"
    >
      <feTurbulence
        type="fractalNoise"
        baseFrequency="0.012 0.018"
        numOctaves="2"
        seed="3"
        result="noise"
      />
      <feGaussianBlur in="noise" stdDeviation="1.2" result="softNoise" />
      <feDisplacementMap
        in="SourceGraphic"
        in2="softNoise"
        scale="2.5"
        xChannelSelector="R"
        yChannelSelector="G"
      />
    </filter>
  </defs>
</svg>

{#if store.data.settings.wallpaper.enabled && store.wallpaperUrl}
  <div class="wb-wallpaper-stage" aria-hidden="true">
    <img
      class="wb-wallpaper-img"
      src={store.wallpaperUrl}
      alt=""
      decoding="async"
      style:--wp-blur={`${store.data.settings.wallpaper.blur}px`}
      style:--wp-brightness={((store.data.settings.wallpaper.brightness ?? 100) / 100).toFixed(2)}
      style:--wp-scale={store.data.settings.wallpaper.blur > 0
        ? (1 + store.data.settings.wallpaper.blur * 0.005).toFixed(3)
        : '1'}
    />
    <div
      class="wb-wallpaper-scrim"
      style:--wp-dim={(store.data.settings.wallpaper.dim / 100).toFixed(3)}
    ></div>
    {#if store.data.settings.wallpaper.texture && store.data.settings.wallpaper.texture !== 'none'}
      <div class="wb-wallpaper-texture" data-texture={store.data.settings.wallpaper.texture}></div>
    {/if}
  </div>
  {#if currentMode === 'launcher' && store.data.settings.wallpaper.source === 'daily' && store.data.settings.wallpaper.dailyPhotoCredit}
    <span class="wp-credit">图片来自 {store.data.settings.wallpaper.dailyPhotoCredit}</span>
  {/if}
{/if}

<!-- 独立视口固定控制层：启动页位于右下角半隐形纯线框，工作台与专注态位于右上角 -->
<TopBar
  mode={currentMode}
  {launchpadOpen}
  showHomeButton={currentMode === 'workspace'}
  onGoHome={() => store.setActiveView('launcher', true)}
  onToggleLaunchpad={() => {
    ensureLaunchpad();
    launchpadOpen = !launchpadOpen;
  }}
  onOpenWorkspace={() => {
    launchpadOpen = false;
    ensureWorkspaceBento();
    store.setActiveView('workspace', true);
  }}
  onToggleFocus={() => {
    launchpadOpen = false;
    ensureFocusLayer();
    store.toggleFocusMode();
  }}
  onOpenSettings={() => {
    ctxState.open = false;
    ensureSettingsDrawer();
    settingsInitialTab = 'appearance';
    settingsOpen = true;
  }}
/>

<div class="wb-shell">
  {#if store.data.settings.focusMode}
    <header class="wb-top-nav">
      <div class="top-nav-slot focus-indicator">
        禅意专注态 · 按 Esc 或 Z 返回
      </div>
    </header>
  {/if}

  <main class="wb-main">
    {#if currentMode === 'focus' && FocusLayerComp}
      <div class="view-pane is-focus-pane">
        <FocusLayerComp shortcutsDisabled={isOverlayOpen()} />
      </div>
    {:else}
      <!-- visionOS 原地微景深切换：仪表盘严格按需挂载，确保 Layer 0 零后台网络请求 -->
      <div class="view-stage">
        {#if currentMode === 'workspace' && WorkspaceBentoComp}
          <section
            class="view-pane is-workspace-pane"
            data-motion={hasSwitchedView ? 'enter' : 'idle'}
            aria-label="工作台"
          >
            <WorkspaceBentoComp onEditMilestone={() => (milestoneOpen = true)} />
          </section>
        {/if}

        <section
          class="view-pane is-launcher-pane"
          class:is-hidden={currentMode !== 'launcher'}
          data-motion={hasSwitchedView ? 'enter' : 'idle'}
          aria-label="启动页"
          aria-hidden={currentMode !== 'launcher'}
          ondblclick={handleDesktopDoubleClick}
        >
          <HeroHeader
            bind:this={heroRef}
            onAddShortcut={() => {
              editingShortcut = null;
              shortcutDefaultGroup =
                store.data.settings.activeGroupId === 'all'
                  ? undefined
                  : store.data.settings.activeGroupId;
              shortcutModalOpen = true;
            }}
            onRunCommand={handleRunCommand}
          />
        </section>
      </div>
    {/if}
  </main>
</div>

<!-- 底部无底托悬浮常用快捷图标列（默认隐藏，按 D 键或设置按需懒加载唤出） -->
{#if currentMode === 'launcher' && store.data.settings.showDockShortcuts && DockBarComp}
  <DockBarComp
    onEditShortcut={(item) => {
      editingShortcut = item;
      shortcutDefaultGroup = item.groupId;
      shortcutModalOpen = true;
    }}
    onOpenContextMenu={(x, y, actions) => {
      ctxState = { open: true, x, y, actions };
    }}
  />
{/if}

<!-- 按需唤出全屏轻磨砂 Launchpad 分组视图（动态懒加载，零首屏膨胀） -->
{#if LaunchpadOverlayComp}
  <LaunchpadOverlayComp
    open={launchpadOpen && currentMode === 'launcher'}
    shortcutsDisabled={isModalOverlayOpen()}
    onClose={() => {
      launchpadOpen = false;
    }}
    onAddShortcut={(groupId) => {
      editingShortcut = null;
      shortcutDefaultGroup = groupId;
      shortcutModalOpen = true;
    }}
    onEditShortcut={(item) => {
      editingShortcut = item;
      shortcutDefaultGroup = item.groupId;
      shortcutModalOpen = true;
    }}
    onOpenFolder={(fld) => {
      openFolderId = fld.id;
    }}
    onOpenContextMenu={(x, y, actions) => {
      ctxState = { open: true, x, y, actions };
    }}
    onConfirmOpenGroup={(groupId, groupName, count) => {
      confirmState = {
        open: true,
        title: '确认打开整组链接',
        message: `分组「${groupName}」包含 ${count} 个链接（超过 8 条），确定一次性在新标签页中全部打开吗？`,
        confirmLabel: `打开 ${count} 个`,
        danger: false,
        onConfirm: () => {
          confirmState.open = false;
          store.openGroupLinks(groupId);
        },
      };
    }}
    onRenameGroup={(grp) => {
      groupModalMode = 'group';
      editingGroup = grp;
      editingFolder = null;
      groupModalOpen = true;
    }}
    onCreateGroup={() => {
      groupModalMode = 'group';
      editingGroup = null;
      editingFolder = null;
      groupModalOpen = true;
    }}
    onRenameFolder={(fld) => {
      groupModalMode = 'folder';
      editingFolder = fld;
      editingGroup = null;
      groupModalOpen = true;
    }}
  />
{/if}

<!-- Layer 3：Spotlight 浮层（按需懒加载） -->
{#if CommandPaletteComp}
  <CommandPaletteComp
    open={spatial.paletteOpen}
    initialQuery={spatial.paletteInitialQuery}
    onClose={closePalette}
    onRunCommand={handleRunCommand}
  />
{/if}

<!-- 弹窗与抽屉（全部按需懒加载） -->
{#if ShortcutModalComp}
  <ShortcutModalComp
    open={shortcutModalOpen}
    editing={editingShortcut}
    defaultGroupId={shortcutDefaultGroup}
    onClose={() => (shortcutModalOpen = false)}
  />
{/if}

{#if MilestoneModalComp}
  <MilestoneModalComp
    open={milestoneOpen}
    onClose={() => (milestoneOpen = false)}
  />
{/if}

{#if GroupModalComp}
  <GroupModalComp
    open={groupModalOpen}
    mode={groupModalMode}
    editingGroup={editingGroup}
    editingFolder={editingFolder}
    onClose={() => (groupModalOpen = false)}
  />
{/if}

{#if FolderPopoverComp}
  <FolderPopoverComp
    folder={activeFolder}
    onClose={() => (openFolderId = null)}
    onEditShortcut={(item) => {
      editingShortcut = item;
      shortcutDefaultGroup = item.groupId;
      shortcutModalOpen = true;
    }}
    onOpenContextMenu={(x, y, actions) => {
      ctxState = { open: true, x, y, actions };
    }}
  />
{/if}

{#if ConfirmModalComp}
  <ConfirmModalComp
    open={confirmState.open}
    title={confirmState.title}
    message={confirmState.message}
    confirmLabel={confirmState.confirmLabel}
    danger={confirmState.danger}
    onConfirm={confirmState.onConfirm}
    onCancel={() => (confirmState.open = false)}
  />
{/if}

{#if ContextMenuComp}
  <ContextMenuComp
    open={ctxState.open}
    x={ctxState.x}
    y={ctxState.y}
    actions={ctxState.actions}
    onClose={() => (ctxState.open = false)}
  />
{/if}

{#if SettingsDrawerComp}
  <SettingsDrawerComp
    open={settingsOpen}
    initialTab={settingsInitialTab}
    onClose={() => (settingsOpen = false)}
    onTriggerSync={() => triggerCloudSync()}
  />
{/if}

{#if SyncConflictModalComp}
  <SyncConflictModalComp
    onResolve={(resolution) => void triggerCloudSync(resolution)}
    onCancel={() => (store.syncConflict = null)}
  />
{/if}

{#if store.toast}
  <div class="wb-toast-wrap" role="status" aria-live="polite">
    <div
      class="wb-toast"
      transition:popSoft={{ duration: 220, y: 8, scale: 0.97 }}
    >
      {store.toast.text}
    </div>
  </div>
{/if}

<style>
  .wb-top-nav {
    height: 36px;
    width: 100%;
    display: grid;
    place-items: center;
    position: relative;
    z-index: 40;
  }

  .top-nav-slot {
    grid-area: 1 / 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .focus-indicator {
    font-size: 0.78125rem;
    color: var(--fg-muted);
    letter-spacing: 0.01em;
    white-space: nowrap;
  }

  :global(:root[data-wallpaper='on']) .focus-indicator {
    color: var(--fg-on-wallpaper-sub);
    text-shadow: var(--wallpaper-text-shadow);
  }

  .view-stage {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .view-pane {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    transform-origin: center 35%;
  }

  .view-pane.is-hidden {
    display: none;
  }

  .view-pane[data-motion='enter'] {
    animation: view-micro-depth 420ms cubic-bezier(0.4, 0, 0.2, 1) backwards;
  }

  @keyframes view-micro-depth {
    from {
      transform: scale(0.968);
    }
    to {
      transform: scale(1);
    }
  }

  .is-launcher-pane {
    min-height: calc(100dvh - 56px);
    justify-content: center;
    padding-top: clamp(20px, 4.5vh, 52px);
    padding-bottom: clamp(64px, 10vh, 110px);
  }

  @media (max-height: 760px) {
    .is-launcher-pane {
      padding-top: clamp(12px, 3vh, 24px);
      padding-bottom: clamp(92px, 13vh, 118px);
    }
  }

  .is-workspace-pane {
    padding-top: 10px;
  }

  .is-focus-pane {
    min-height: calc(100vh - 120px);
    justify-content: center;
    padding-bottom: 8vh;
  }

  @media (prefers-reduced-motion: reduce) {
    .view-pane[data-motion='enter'] {
      animation: none !important;
    }
  }
</style>
