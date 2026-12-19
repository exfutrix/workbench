<script lang="ts">
  import { onMount } from 'svelte';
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

  function isLauncherVisible(): boolean {
    return store.data.settings.activeView !== 'workspace' || store.data.settings.focusMode;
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

<div class="wb-shell">
  <TopBar onOpenSettings={() => (settingsOpen = true)} />

  <main
    class="wb-main"
    class:is-focus={store.data.settings.focusMode}
    class:is-workspace={store.data.settings.activeView === 'workspace' &&
      !store.data.settings.focusMode}
  >
    {#if store.data.settings.activeView === 'workspace' && !store.data.settings.focusMode}
      <WorkspaceBento onEditMilestone={() => (milestoneOpen = true)} />
    {:else}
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

      {#if store.data.settings.focusMode}
        <FocusLayer />
      {:else}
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
      {/if}
    {/if}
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
  <div class="wb-toast" role="status" aria-live="polite">
    {store.toast.text}
  </div>
{/if}
