<script lang="ts">
  import { onMount } from 'svelte';
  import { popSoft } from '$lib/motion';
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
  import DockBar from '../../components/DockBar.svelte';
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

  let paletteOpen = $state(false);
  let paletteInitialQuery = $state('');
  let launchpadOpen = $state(false);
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
    if (paletteOpen) ensureCommandPalette();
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

    // 空闲时静默预取 Launchpad、工作台、专注态与设置抽屉，确保交互零竞态
    const prefetchViews = () => {
      ensureLaunchpad();
      ensureWorkspaceBento();
      ensureFocusLayer();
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
    paletteInitialQuery = initial;
    paletteOpen = true;
  }

  function closePalette() {
    paletteOpen = false;
    paletteInitialQuery = '';
  }

  function isModalOverlayOpen(): boolean {
    return (
      paletteOpen ||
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
    if (commandId === 'cmd-focus') {
      store.toggleFocusMode();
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

  function handleGlobalKeydown(e: KeyboardEvent) {
    // Ctrl/Cmd + K：启动页原地聚焦搜索框；工作台唤起 Spotlight 浮层
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (paletteOpen) {
        closePalette();
      } else if (isLauncherVisible() && !isModalOverlayOpen()) {
        ctxState.open = false;
        launchpadOpen = false;
        heroRef?.toggleSearchFocus();
      } else if (!isOverlayOpen()) {
        openPalette('');
      }
      return;
    }

    // Escape：优先关闭最顶层弹窗 / 面板 / 右键菜单 / 专注态
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      if (ctxState.open) {
        ctxState.open = false;
        return;
      }
      if (paletteOpen) {
        closePalette();
        return;
      }
      if (confirmState.open) {
        confirmState.open = false;
        return;
      }
      if (shortcutModalOpen) {
        shortcutModalOpen = false;
        return;
      }
      if (milestoneOpen) {
        milestoneOpen = false;
        return;
      }
      if (groupModalOpen) {
        groupModalOpen = false;
        return;
      }
      if (openFolderId !== null) {
        openFolderId = null;
        return;
      }
      if (store.syncConflict !== null) {
        store.syncConflict = null;
        return;
      }
      if (settingsOpen) {
        settingsOpen = false;
        return;
      }
      if (launchpadOpen) {
        launchpadOpen = false;
        return;
      }
      if (isLauncherVisible() && heroRef?.isSearchOpen()) {
        heroRef.closeSearch();
        return;
      }
      if (store.data.settings.focusMode) {
        if (
          document.activeElement instanceof HTMLElement &&
          document.activeElement.id === 'wb-daily-focus'
        ) {
          document.activeElement.blur();
          return;
        }
        store.toggleFocusMode(false);
        return;
      }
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

<svelte:window onkeydown={handleGlobalKeydown} />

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
      style:--wp-scale={store.data.settings.wallpaper.blur > 0
        ? (1 + store.data.settings.wallpaper.blur * 0.006).toFixed(3)
        : '1'}
    />
    <div
      class="wb-wallpaper-scrim"
      style:--wp-dim={(store.data.settings.wallpaper.dim / 100).toFixed(3)}
    ></div>
  </div>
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
      <!-- visionOS 原地微景深切换：零横滑空气墙、零空屏帧、零父级 opacity 闪透 -->
      <div class="view-stage">
        {#if WorkspaceBentoComp}
          <section
            class="view-pane is-workspace-pane"
            class:is-hidden={currentMode !== 'workspace'}
            data-motion={hasSwitchedView ? 'enter' : 'idle'}
            aria-label="工作台"
            aria-hidden={currentMode !== 'workspace'}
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

<!-- 底部无底托悬浮常用快捷图标列（脱离带 transform 的视图容器，固定视口底部） -->
{#if currentMode === 'launcher'}
  <DockBar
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
    open={paletteOpen}
    initialQuery={paletteInitialQuery}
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
    padding-top: clamp(24px, 5.5vh, 64px);
    padding-bottom: clamp(118px, 16vh, 176px);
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
