<script lang="ts">
  import { onMount } from 'svelte';
  import { fadeSoft, popSoft } from '$lib/motion';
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
  import ViewSwitcher from '../../components/ViewSwitcher.svelte';
  import HeroHeader from '../../components/HeroHeader.svelte';
  import FocusLayer from '../../components/FocusLayer.svelte';
  import LauncherGrid from '../../components/LauncherGrid.svelte';
  import WorkspaceBento from '../../components/WorkspaceBento.svelte';
  import CommandPalette from '../../components/CommandPalette.svelte';
  import ShortcutModal from '../../components/ShortcutModal.svelte';
  import MilestoneModal from '../../components/MilestoneModal.svelte';
  import GroupModal from '../../components/GroupModal.svelte';
  import FolderPopover from '../../components/FolderPopover.svelte';
  import ConfirmModal from '../../components/ConfirmModal.svelte';
  import SyncConflictModal from '../../components/SyncConflictModal.svelte';
  import ContextMenu from '../../components/ContextMenu.svelte';
  import SettingsDrawer from '../../components/SettingsDrawer.svelte';

  let paletteOpen = $state(false);
  let paletteInitialQuery = $state('');
  let heroRef = $state<HeroHeader | null>(null);
  let settingsOpen = $state(false);
  let settingsInitialTab = $state<'basic' | 'full'>('basic');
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

  onMount(() => {
    void store.init();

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
        settingsInitialTab = 'full';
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

  function isOverlayOpen(): boolean {
    return (
      paletteOpen ||
      settingsOpen ||
      milestoneOpen ||
      shortcutModalOpen ||
      groupModalOpen ||
      openFolderId !== null ||
      store.syncConflict !== null ||
      confirmState.open
    );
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
      settingsInitialTab = 'basic';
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
      if (isLauncherVisible() && !isOverlayOpen()) {
        ctxState.open = false;
        heroRef?.toggleSearchFocus();
      } else if (paletteOpen) {
        closePalette();
      } else {
        openPalette('');
      }
      return;
    }

    // Escape：优先关闭最顶层弹窗 / 面板 / 右键菜单 / 专注态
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
      if (store.data.settings.focusMode) {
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
</script>

<svelte:window onkeydown={handleGlobalKeydown} />

{#if store.data.settings.wallpaper.enabled && store.wallpaperUrl}
  <div
    class="wb-wallpaper-layer"
    style:background-image={`url("${store.wallpaperUrl}")`}
    aria-hidden="true"
  ></div>
{/if}

<!-- 独立视口右上角固定控制层：脱离一切带 transform 的容器，永不闪跳 -->
<TopBar onOpenSettings={() => (settingsOpen = true)} />

<div class="wb-shell">
  <!-- 全站唯一固定顶部居中切换器（无外框，切换时不销毁重建） -->
  <header class="wb-top-nav">
    {#if store.data.settings.focusMode}
      <div
        class="top-nav-slot focus-indicator"
        in:fadeSoft={{ duration: 160, delay: 70 }}
        out:fadeSoft={{ duration: 75 }}
      >
        禅意专注态 · 按 Esc 或 Z 返回
      </div>
    {:else}
      <div
        class="top-nav-slot"
        in:fadeSoft={{ duration: 160, delay: 70 }}
        out:fadeSoft={{ duration: 75 }}
      >
        <ViewSwitcher />
      </div>
    {/if}
  </header>

  <main class="wb-main">
    <div class="view-stage">
      {#if currentMode === 'workspace'}
        <div
          class="view-pane is-workspace-pane"
          in:popSoft={{ duration: 180, delay: 70, y: 6, scale: 0.994 }}
          out:fadeSoft={{ duration: 75 }}
        >
          <WorkspaceBento onEditMilestone={() => (milestoneOpen = true)} />
        </div>
      {:else if currentMode === 'focus'}
        <div
          class="view-pane is-focus-pane"
          in:popSoft={{ duration: 220, delay: 70, y: 0, scale: 0.985 }}
          out:fadeSoft={{ duration: 75 }}
        >
          <FocusLayer />
        </div>
      {:else}
        <div
          class="view-pane is-launcher-pane"
          in:popSoft={{ duration: 180, delay: 70, y: 6, scale: 0.994 }}
          out:fadeSoft={{ duration: 75 }}
        >
          <HeroHeader
            bind:this={heroRef}
            onEditMilestone={() => (milestoneOpen = true)}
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

          <LauncherGrid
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
        </div>
      {/if}
    </div>
  </main>
</div>

<!-- Layer 3：0ms 全局命令面板 -->
<CommandPalette
  open={paletteOpen}
  initialQuery={paletteInitialQuery}
  onClose={closePalette}
  onRunCommand={handleRunCommand}
/>

<!-- 弹窗与抽屉 -->
<ShortcutModal
  open={shortcutModalOpen}
  editing={editingShortcut}
  defaultGroupId={shortcutDefaultGroup}
  onClose={() => (shortcutModalOpen = false)}
/>

<MilestoneModal
  open={milestoneOpen}
  onClose={() => (milestoneOpen = false)}
/>

<GroupModal
  open={groupModalOpen}
  mode={groupModalMode}
  editingGroup={editingGroup}
  editingFolder={editingFolder}
  onClose={() => (groupModalOpen = false)}
/>

<FolderPopover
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

<ConfirmModal
  open={confirmState.open}
  title={confirmState.title}
  message={confirmState.message}
  confirmLabel={confirmState.confirmLabel}
  danger={confirmState.danger}
  onConfirm={confirmState.onConfirm}
  onCancel={() => (confirmState.open = false)}
/>

<ContextMenu
  open={ctxState.open}
  x={ctxState.x}
  y={ctxState.y}
  actions={ctxState.actions}
  onClose={() => (ctxState.open = false)}
/>

<SettingsDrawer
  open={settingsOpen}
  initialTab={settingsInitialTab}
  onClose={() => (settingsOpen = false)}
  onTriggerSync={() => triggerCloudSync()}
/>

<SyncConflictModal
  onResolve={(resolution) => void triggerCloudSync(resolution)}
  onCancel={() => (store.syncConflict = null)}
/>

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

  .view-stage {
    width: 100%;
    display: grid;
    justify-items: center;
    align-items: start;
  }

  .view-pane {
    grid-area: 1 / 1;
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .is-launcher-pane {
    padding-top: clamp(14px, 4.5vh, 48px);
  }

  .is-workspace-pane {
    padding-top: 10px;
  }

  .is-focus-pane {
    min-height: calc(100vh - 120px);
    justify-content: center;
    padding-bottom: 8vh;
  }
</style>
