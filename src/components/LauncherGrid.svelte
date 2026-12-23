<script lang="ts">
  import Plus from 'lucide-svelte/icons/plus';
  import { ensurePinyinMatcher, isPinyinReady, matchesPinyinOrText } from '$lib/search';
  import { store } from '$lib/store.svelte';
  import type { ContextMenuAction, Folder, Group, ShortcutItem } from '$lib/types';
  import AppBrandIcon from './AppBrandIcon.svelte';

  type DndAdapter = typeof import('@atlaskit/pragmatic-drag-and-drop/element/adapter');
  type DndCombine = typeof import('@atlaskit/pragmatic-drag-and-drop/combine');
  interface DndBundle {
    draggable: DndAdapter['draggable'];
    dropTargetForElements: DndAdapter['dropTargetForElements'];
    monitorForElements: DndAdapter['monitorForElements'];
    combine: DndCombine['combine'];
  }

  type TopEntry =
    | { kind: 'shortcut'; id: string; order: number; groupId: string; data: ShortcutItem }
    | { kind: 'folder'; id: string; order: number; groupId: string; data: Folder; items: ShortcutItem[] };

  interface Props {
    shortcutsDisabled?: boolean;
    filterQuery?: string;
    onAddShortcut: (groupId?: string) => void;
    onEditShortcut: (item: ShortcutItem) => void;
    onOpenFolder: (folder: Folder) => void;
    onOpenContextMenu: (x: number, y: number, actions: ContextMenuAction[]) => void;
    onConfirmOpenGroup: (groupId: string, groupName: string, count: number) => void;
    onRenameGroup: (group: Group) => void;
    onCreateGroup: () => void;
    onRenameFolder: (folder: Folder) => void;
  }

  let {
    shortcutsDisabled = false,
    filterQuery = '',
    onAddShortcut,
    onEditShortcut,
    onOpenFolder,
    onOpenContextMenu,
    onConfirmOpenGroup,
    onRenameGroup,
    onCreateGroup,
    onRenameFolder,
  }: Props = $props();

  let altPeeking = $state(false);
  let lastWheelAt = 0;

  let draggingKey = $state<string | null>(null);
  let hoverTargetKey = $state<string | null>(null);
  let hoverMode = $state<'before' | 'after' | 'merge' | null>(null);
  let hoverGroupId = $state<string | null>(null);
  let dwellTimer: ReturnType<typeof setTimeout> | null = null;
  let dwellTargetKey: string | null = null;

  let dndMod = $state<DndBundle | null>(null);
  let dndLoading: Promise<void> | null = null;

  function ensureDnd(): void {
    if (dndMod || dndLoading) return;
    dndLoading = Promise.all([
      import('@atlaskit/pragmatic-drag-and-drop/element/adapter'),
      import('@atlaskit/pragmatic-drag-and-drop/combine'),
    ])
      .then(([adapter, comb]) => {
        dndMod = {
          draggable: adapter.draggable,
          dropTargetForElements: adapter.dropTargetForElements,
          monitorForElements: adapter.monitorForElements,
          combine: comb.combine,
        };
      })
      .catch(() => {
        dndLoading = null;
      });
  }

  $effect(() => {
    if (dndMod || typeof window === 'undefined') return;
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
      const id = ric(() => ensureDnd(), { timeout: 1200 });
      return () => cancelRic?.(id);
    }
    const timer = window.setTimeout(ensureDnd, 900);
    return () => window.clearTimeout(timer);
  });

  // 无障碍键盘排序状态
  let kbPickKey = $state<string | null>(null);
  let kbBackupOrder: Array<{ kind: 'shortcut' | 'folder'; id: string; order: number }> = [];
  let kbAnnouncement = $state('');

  function cancelKeyboardSort(): void {
    if (kbPickKey === null) return;
    store.restoreOrderSnapshot(kbBackupOrder);
    kbPickKey = null;
    kbAnnouncement = '已取消移动并恢复原位';
  }

  $effect(() => {
    if (kbPickKey === null || typeof window === 'undefined') return;
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancelKeyboardSort();
      }
    };
    const onGlobalPointer = () => {
      cancelKeyboardSort();
    };
    window.addEventListener('keydown', onGlobalKey, true);
    window.addEventListener('pointerdown', onGlobalPointer, true);
    return () => {
      window.removeEventListener('keydown', onGlobalKey, true);
      window.removeEventListener('pointerdown', onGlobalPointer, true);
    };
  });

  let orderedGroups = $derived(
    [...store.data.groups].sort((a, b) => a.order - b.order)
  );

  let groupBarEl = $state<HTMLDivElement | null>(null);
  let sliderStyle = $state({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
    barWidth: 0,
    barHeight: 0,
    ready: false,
    animated: false,
  });

  let activeClipPath = $derived.by(() => {
    if (!sliderStyle.ready || sliderStyle.barWidth === 0 || sliderStyle.barHeight === 0) {
      return 'inset(0px 100% 0px 0px round 999px)';
    }
    const right = Math.max(0, sliderStyle.barWidth - (sliderStyle.left + sliderStyle.width));
    const bottom = Math.max(0, sliderStyle.barHeight - (sliderStyle.top + sliderStyle.height));
    return `inset(${sliderStyle.top}px ${right}px ${bottom}px ${sliderStyle.left}px round 999px)`;
  });

  function measureActiveGroupPill() {
    if (!groupBarEl || groupBarEl.offsetWidth === 0) return;
    const activeBtn = groupBarEl.querySelector<HTMLElement>('.group-pill.active');
    if (!activeBtn || activeBtn.offsetWidth === 0) return;
    const barRect = groupBarEl.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    const cs = getComputedStyle(groupBarEl);
    const bLeft = parseFloat(cs.borderLeftWidth) || 0;
    const bRight = parseFloat(cs.borderRightWidth) || 0;
    const bTop = parseFloat(cs.borderTopWidth) || 0;
    const bBottom = parseFloat(cs.borderBottomWidth) || 0;
    const nextLeft = btnRect.left - barRect.left - bLeft;
    const nextTop = btnRect.top - barRect.top - bTop;
    const nextWidth = btnRect.width;
    const nextHeight = btnRect.height;
    const nextBarWidth = Math.max(0, barRect.width - bLeft - bRight);
    const nextBarHeight = Math.max(0, barRect.height - bTop - bBottom);
    const wasReady = sliderStyle.ready;

    sliderStyle.left = nextLeft;
    sliderStyle.top = nextTop;
    sliderStyle.width = nextWidth;
    sliderStyle.height = nextHeight;
    sliderStyle.barWidth = nextBarWidth;
    sliderStyle.barHeight = nextBarHeight;
    sliderStyle.ready = true;
    if (!wasReady) {
      requestAnimationFrame(() => {
        sliderStyle.animated = true;
      });
    }
  }

  let hasSwitchedGroup = $state(false);
  let prevGroupId: string | null = null;

  $effect(() => {
    const active = store.data.settings.activeGroupId;
    if (prevGroupId === null) {
      prevGroupId = active;
    } else if (active !== prevGroupId) {
      hasSwitchedGroup = true;
      prevGroupId = active;
    }
    const _count = orderedGroups.length;
    const _el = groupBarEl;
    if (!_el) return;
    queueMicrotask(measureActiveGroupPill);
  });

  $effect(() => {
    const el = groupBarEl;
    if (!el || typeof window === 'undefined') return;
    const onResize = () => measureActiveGroupPill();
    window.addEventListener('resize', onResize);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onResize);
      ro.observe(el, { box: 'border-box' });
    }
    return () => {
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
    };
  });

  function getEntriesForGroup(groupId: string): TopEntry[] {
    const scList: TopEntry[] = store.data.shortcuts
      .filter((s) => !s.folderId && (groupId === 'all' || s.groupId === groupId))
      .map((s) => ({
        kind: 'shortcut' as const,
        id: s.id,
        order: s.order,
        groupId: s.groupId,
        data: s,
      }));

    const fldList: TopEntry[] = store.data.folders
      .filter((f) => groupId === 'all' || f.groupId === groupId)
      .map((f) => ({
        kind: 'folder' as const,
        id: f.id,
        order: f.order,
        groupId: f.groupId,
        data: f,
        items: store.data.shortcuts
          .filter((s) => s.folderId === f.id)
          .sort((a, b) => a.order - b.order),
      }));

    return [...scList, ...fldList].sort((a, b) => a.order - b.order);
  }

  let pinyinReady = $state(isPinyinReady());
  let normalizedFilter = $derived(filterQuery.trim().toLowerCase());
  let isFiltering = $derived(normalizedFilter.length > 0);

  $effect(() => {
    if (!isFiltering || pinyinReady) return;
    void ensurePinyinMatcher().then((ok) => {
      if (ok) pinyinReady = true;
    });
  });

  function shortcutMatchesQuery(s: ShortcutItem, q: string): boolean {
    if (matchesPinyinOrText(s.title, q)) return true;
    if (s.alias && s.alias.toLowerCase().includes(q)) return true;
    if (s.url && s.url.toLowerCase().includes(q)) return true;
    if (Array.isArray(s.keywords)) {
      for (const kw of s.keywords) {
        if (matchesPinyinOrText(kw, q)) return true;
      }
    }
    return false;
  }

  let visibleEntries = $derived.by<TopEntry[]>(() => {
    const _py = pinyinReady;
    void _py;
    if (!isFiltering) {
      return getEntriesForGroup(store.data.settings.activeGroupId);
    }
    const allEntries = getEntriesForGroup('all');
    const matched: TopEntry[] = [];
    for (const entry of allEntries) {
      if (entry.kind === 'shortcut') {
        if (shortcutMatchesQuery(entry.data, normalizedFilter)) {
          matched.push(entry);
        }
      } else {
        if (
          matchesPinyinOrText(entry.data.name, normalizedFilter) ||
          entry.items.some((child) => shortcutMatchesQuery(child, normalizedFilter))
        ) {
          matched.push(entry);
        }
      }
    }
    return matched;
  });

  export function openFirstVisible(): boolean {
    const first = visibleEntries[0];
    if (!first) return false;
    if (first.kind === 'folder') {
      onOpenFolder(first.data);
    } else {
      store.openUrl(first.data.url, { newTab: false, shortcutId: first.data.id });
    }
    return true;
  }

  function clearDwell() {
    if (dwellTimer) {
      clearTimeout(dwellTimer);
      dwellTimer = null;
    }
    dwellTargetKey = null;
  }

  function resetDragState() {
    clearDwell();
    draggingKey = null;
    hoverTargetKey = null;
    hoverMode = null;
    hoverGroupId = null;
  }

  $effect(() => {
    const mod = dndMod;
    if (!mod) return;
    return mod.monitorForElements({
      onDragStart({ source }) {
        const d = source.data;
        if (typeof d.kind === 'string' && typeof d.id === 'string') {
          draggingKey = `${d.kind}:${d.id}`;
        }
      },
      onDrop({ source, location }) {
        const srcKind = source.data.kind as 'shortcut' | 'folder' | undefined;
        const srcId = source.data.id as string | undefined;
        const capturedMode = hoverMode;
        const dropTarget = location.current.dropTargets[0];

        if (!srcKind || !srcId || !dropTarget) {
          // 拖至非法区域自动事务回滚，不修改任何状态
          resetDragState();
          return;
        }

        const tType = dropTarget.data.targetType;
        if (tType === 'group') {
          const targetGroupId = dropTarget.data.groupId as string;
          if (targetGroupId && targetGroupId !== 'all') {
            store.moveEntryToGroup(srcKind, srcId, targetGroupId);
          }
          resetDragState();
          return;
        }

        if (tType === 'entry') {
          const tgtKind = dropTarget.data.kind as 'shortcut' | 'folder';
          const tgtId = dropTarget.data.id as string;
          if (srcKind === tgtKind && srcId === tgtId) {
            resetDragState();
            return;
          }

          if (capturedMode === 'merge' && srcKind === 'shortcut') {
            store.mergeIntoFolder(srcId, tgtId, tgtKind);
          } else {
            const edge: 'before' | 'after' =
              capturedMode === 'after' ? 'after' : 'before';
            store.reorderTopLevel(srcKind, srcId, tgtKind, tgtId, edge);
          }
        }

        resetDragState();
      },
    });
  });

  function entryDnD(
    node: HTMLElement,
    params: { kind: 'shortcut' | 'folder'; id: string; dnd: DndBundle | null }
  ) {
    let current = params;
    let cleanup: (() => void) | null = null;
    const key = () => `${current.kind}:${current.id}`;

    function bind(mod: DndBundle | null) {
      if (!mod) {
        cleanup?.();
        cleanup = null;
        return;
      }
      if (cleanup) return;
      cleanup = mod.combine(
        mod.draggable({
          element: node,
          getInitialData: () => ({ kind: current.kind, id: current.id }),
        }),
        mod.dropTargetForElements({
          element: node,
          getData: () => ({
            targetType: 'entry',
            kind: current.kind,
            id: current.id,
          }),
          onDragEnter() {
            hoverTargetKey = key();
          },
          onDrag({ location, source }) {
            const srcKind = source.data.kind;
            const srcId = source.data.id;
            if (srcKind === current.kind && srcId === current.id) return;

            const rect = node.getBoundingClientRect();
            const relX =
              (location.current.input.clientX - rect.left) / Math.max(1, rect.width);
            hoverTargetKey = key();

            // 中心区域（28% - 72%）且源为快捷方式时，停顿 350ms 高亮合并文件夹
            if (srcKind === 'shortcut' && relX > 0.28 && relX < 0.72) {
              if (dwellTargetKey !== key()) {
                clearDwell();
                dwellTargetKey = key();
                hoverMode = relX < 0.5 ? 'before' : 'after';
                dwellTimer = setTimeout(() => {
                  if (hoverTargetKey === key()) {
                    hoverMode = 'merge';
                  }
                }, 350);
              }
            } else {
              clearDwell();
              hoverMode = relX >= 0.5 ? 'after' : 'before';
            }
          },
          onDragLeave() {
            if (hoverTargetKey === key()) {
              clearDwell();
              hoverTargetKey = null;
              hoverMode = null;
            }
          },
        })
      );
    }

    bind(params.dnd);

    return {
      update(next: { kind: 'shortcut' | 'folder'; id: string; dnd: DndBundle | null }) {
        current = next;
        bind(next.dnd);
      },
      destroy() {
        clearDwell();
        cleanup?.();
        cleanup = null;
      },
    };
  }

  function groupDropTarget(
    node: HTMLElement,
    params: { groupId: string; dnd: DndBundle | null }
  ) {
    let currentId = params.groupId;
    let cleanup: (() => void) | null = null;

    function bind(mod: DndBundle | null) {
      if (!mod || cleanup) return;
      cleanup = mod.dropTargetForElements({
        element: node,
        getData: () => ({ targetType: 'group', groupId: currentId }),
        onDragEnter() {
          if (currentId !== 'all') hoverGroupId = currentId;
        },
        onDragLeave() {
          if (hoverGroupId === currentId) hoverGroupId = null;
        },
      });
    }

    bind(params.dnd);

    return {
      update(next: { groupId: string; dnd: DndBundle | null }) {
        currentId = next.groupId;
        bind(next.dnd);
      },
      destroy() {
        cleanup?.();
        cleanup = null;
      },
    };
  }

  // 无障碍键盘排序：Space 拾起 -> 方向键移位 -> Space/Enter 落位 / Esc 取消
  function handleEntryKeydown(e: KeyboardEvent, entry: TopEntry) {
    const key = `${entry.kind}:${entry.id}`;

    if (kbPickKey === null) {
      if (e.key === ' ') {
        e.preventDefault();
        kbPickKey = key;
        kbBackupOrder = [
          ...store.data.shortcuts.map((s) => ({
            kind: 'shortcut' as const,
            id: s.id,
            order: s.order,
          })),
          ...store.data.folders.map((f) => ({
            kind: 'folder' as const,
            id: f.id,
            order: f.order,
          })),
        ];
        const name = entry.kind === 'shortcut' ? entry.data.title : entry.data.name;
        kbAnnouncement = `已拾起「${name}」，使用方向键移动，按空格确认，Esc 取消`;
      }
      return;
    }

    if (kbPickKey !== key) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancelKeyboardSort();
      return;
    }

    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      kbPickKey = null;
      kbAnnouncement = '已放置新位置';
      store.showToast('已完成键盘排序（Ctrl+Z 可撤销）');
      return;
    }

    const idx = visibleEntries.findIndex(
      (item) => `${item.kind}:${item.id}` === key
    );
    if (idx === -1) return;

    let delta = 0;
    if (e.key === 'ArrowLeft') delta = -1;
    else if (e.key === 'ArrowRight') delta = 1;
    else if (e.key === 'ArrowUp') delta = -4;
    else if (e.key === 'ArrowDown') delta = 4;

    if (delta !== 0) {
      e.preventDefault();
      const targetIdx = Math.max(
        0,
        Math.min(visibleEntries.length - 1, idx + delta)
      );
      if (targetIdx !== idx) {
        const tgt = visibleEntries[targetIdx];
        store.reorderTopLevel(
          entry.kind,
          entry.id,
          tgt.kind,
          tgt.id,
          delta > 0 ? 'after' : 'before'
        );
        kbAnnouncement = `已移动到第 ${targetIdx + 1} 位`;
      }
    }
  }

  function handleGroupContext(e: MouseEvent, group: Group) {
    e.preventDefault();
    const count = store.data.shortcuts.filter((s) => s.groupId === group.id).length;
    const actions: ContextMenuAction[] = [
      {
        id: 'open-all',
        label: `打开整组所有链接 (${count})`,
        disabled: count === 0,
        onSelect: () => {
          if (count > 8) {
            onConfirmOpenGroup(group.id, group.name, count);
          } else {
            store.openGroupLinks(group.id);
          }
        },
      },
      {
        id: 'rename',
        label: '重命名分组',
        dividerBefore: true,
        onSelect: () => onRenameGroup(group),
      },
      {
        id: 'delete',
        label: '删除分组',
        danger: true,
        disabled: store.data.groups.length <= 1,
        onSelect: () => store.deleteGroup(group.id),
      },
    ];
    onOpenContextMenu(e.clientX, e.clientY, actions);
  }

  function handleTileContext(e: MouseEvent, item: ShortcutItem) {
    e.preventDefault();
    const actions: ContextMenuAction[] = [
      {
        id: 'open-new',
        label: '新标签页打开',
        onSelect: () => store.openUrl(item.url, { newTab: true, shortcutId: item.id }),
      },
    ];

    if (item.altUrl) {
      actions.push({
        id: 'open-alt',
        label: '打开备用 / 本地地址',
        onSelect: () =>
          store.openUrl(item.altUrl!, { newTab: true, shortcutId: item.id }),
      });
    }

    const isPinned = store.isPinnedToDock(item.id);
    actions.push(
      {
        id: 'toggle-dock-pin',
        label: isPinned ? '从桌面移除' : '固定到桌面',
        dividerBefore: true,
        onSelect: () => {
          store.togglePinToDock(item.id);
        },
      },
      {
        id: 'refresh-icon',
        label: '刷新高清图标',
        onSelect: () => void store.refreshShortcutIcon(item.id, false),
      },
      {
        id: 'edit',
        label: '编辑快捷方式',
        onSelect: () => onEditShortcut(item),
      }
    );

    for (const grp of orderedGroups) {
      if (grp.id === item.groupId) continue;
      actions.push({
        id: `move-${grp.id}`,
        label: `移至「${grp.name}」`,
        onSelect: () => store.moveEntryToGroup('shortcut', item.id, grp.id),
      });
    }

    actions.push({
      id: 'delete',
      label: '删除',
      danger: true,
      dividerBefore: true,
      onSelect: () => store.deleteShortcut(item.id),
    });

    onOpenContextMenu(e.clientX, e.clientY, actions);
  }

  function handleFolderContext(e: MouseEvent, folder: Folder) {
    e.preventDefault();
    const actions: ContextMenuAction[] = [
      {
        id: 'open',
        label: '展开文件夹',
        onSelect: () => onOpenFolder(folder),
      },
      {
        id: 'rename',
        label: '重命名文件夹',
        dividerBefore: true,
        onSelect: () => onRenameFolder(folder),
      },
    ];

    for (const grp of orderedGroups) {
      if (grp.id === folder.groupId) continue;
      actions.push({
        id: `move-fld-${grp.id}`,
        label: `移至「${grp.name}」`,
        onSelect: () => store.moveEntryToGroup('folder', folder.id, grp.id),
      });
    }

    actions.push({
      id: 'dissolve',
      label: '解散文件夹',
      danger: true,
      dividerBefore: true,
      onSelect: () => store.dissolveFolder(folder.id),
    });

    onOpenContextMenu(e.clientX, e.clientY, actions);
  }

  function handleTileClick(e: MouseEvent, item: ShortcutItem) {
    e.preventDefault();
    if (kbPickKey !== null) return;
    const useAlt = e.ctrlKey && e.shiftKey && item.altUrl;
    const targetUrl = useAlt ? item.altUrl! : item.url;
    const newTab = e.ctrlKey || e.metaKey;
    store.openUrl(targetUrl, { newTab, shortcutId: item.id });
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

  function handleAltKeydown(e: KeyboardEvent) {
    if (shortcutsDisabled || isEditableTarget(e.target)) {
      altPeeking = false;
      return;
    }

    if (e.key === 'Alt' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      altPeeking = true;
      return;
    }

    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      let digit = 0;
      if (e.code >= 'Digit1' && e.code <= 'Digit9') {
        digit = Number(e.code.slice(5));
      } else if (e.key >= '1' && e.key <= '9') {
        digit = Number(e.key);
      }
      if (digit >= 1 && digit <= 9) {
        const entry = visibleEntries[digit - 1];
        if (!entry) return;
        e.preventDefault();
        altPeeking = false;
        if (entry.kind === 'folder') {
          onOpenFolder(entry.data);
        } else {
          store.openUrl(entry.data.url, { newTab: false, shortcutId: entry.data.id });
        }
      }
    }
  }

  function handleAltKeyup(e: KeyboardEvent) {
    if (e.key === 'Alt' && !shortcutsDisabled && !isEditableTarget(e.target)) {
      e.preventDefault();
    }
    if (e.key === 'Alt' || !e.altKey) {
      altPeeking = false;
    }
  }

  function handleLauncherWheel(e: WheelEvent) {
    if (shortcutsDisabled || e.ctrlKey || e.metaKey) return;
    // 避开触摸板横向滚动或极轻微抖动
    if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    if (Math.abs(e.deltaY) < 16) return;

    const target = e.target as HTMLElement | null;
    const inGroupBar = Boolean(target?.closest('.group-bar'));
    const pageHasScroll =
      typeof document !== 'undefined' &&
      document.documentElement.scrollHeight > window.innerHeight + 24;
    if (pageHasScroll && !inGroupBar) return;

    const now = Date.now();
    if (now - lastWheelAt < 260) return;

    const ids = ['all', ...orderedGroups.map((g) => g.id)];
    if (ids.length <= 1) return;
    const curIdx = Math.max(0, ids.indexOf(store.data.settings.activeGroupId));
    const step = e.deltaY > 0 ? 1 : -1;
    const nextIdx = (curIdx + step + ids.length) % ids.length;
    if (nextIdx !== curIdx) {
      e.preventDefault();
      lastWheelAt = now;
      store.setActiveGroup(ids[nextIdx]);
    }
  }
</script>

<svelte:window
  onkeydown={handleAltKeydown}
  onkeyup={handleAltKeyup}
  onblur={() => {
    altPeeking = false;
  }}
/>

<svelte:document
  onvisibilitychange={() => {
    if (document.hidden) altPeeking = false;
  }}
/>

<section
  class="launcher"
  aria-label="快捷方式启动墙"
  onwheel={handleLauncherWheel}
  onpointerdown={ensureDnd}
>
  <span class="sr-only" aria-live="polite">{kbAnnouncement}</span>

  {#if !isFiltering}
    <div class="group-bar" role="tablist" aria-label="分组筛选" bind:this={groupBarEl}>
    <span
      class="group-slider"
      class:animated={sliderStyle.animated}
      style:transform={`translate3d(${sliderStyle.left}px, ${sliderStyle.top}px, 0)`}
      style:width={`${sliderStyle.width}px`}
      style:height={`${sliderStyle.height}px`}
      style:opacity={sliderStyle.ready ? 1 : 0}
      aria-hidden="true"
    ></span>
    <button
      type="button"
      role="tab"
      class="group-pill"
      class:active={store.data.settings.activeGroupId === 'all'}
      aria-selected={store.data.settings.activeGroupId === 'all'}
      onclick={() => store.setActiveGroup('all')}
    >
      全部
    </button>

    {#each orderedGroups as grp (grp.id)}
      <button
        type="button"
        role="tab"
        class="group-pill"
        class:active={store.data.settings.activeGroupId === grp.id}
        class:is-drop-group={hoverGroupId === grp.id}
        aria-selected={store.data.settings.activeGroupId === grp.id}
        use:groupDropTarget={{ groupId: grp.id, dnd: dndMod }}
        onclick={() => store.setActiveGroup(grp.id)}
        oncontextmenu={(e) => handleGroupContext(e, grp)}
        title="右键管理分组；拖拽磁贴到此可跨组移动"
      >
        {grp.name}
      </button>
    {/each}

    <button
      type="button"
      class="group-pill group-add"
      onclick={onCreateGroup}
      aria-label="新建分组"
      title="新建分组"
    >
      <Plus size={14} strokeWidth={1.75} />
    </button>

    <div
      class="group-active-layer"
      class:animated={sliderStyle.animated}
      style:clip-path={activeClipPath}
      style:opacity={sliderStyle.ready ? 1 : 0}
      aria-hidden="true"
    >
      <span class="group-pill-mirror">全部</span>
      {#each orderedGroups as grp (grp.id)}
        <span class="group-pill-mirror">{grp.name}</span>
      {/each}
      <span class="group-pill-mirror group-add-spacer"></span>
    </div>
  </div>
  {:else}
    <p class="filter-meta" role="status">
      找到 {visibleEntries.length} 个匹配「{filterQuery.trim()}」的应用
    </p>
  {/if}

  <div class="tile-grid-stage">
    {#if isFiltering && visibleEntries.length === 0}
      <p class="filter-empty">未找到匹配「{filterQuery.trim()}」的应用，换个关键词或按 Enter 添加</p>
    {:else}
    {#key store.data.settings.activeGroupId}
      <div
        class="tile-grid"
        class:is-micro-depth={hasSwitchedGroup}
      >
        {#each visibleEntries as entry, idx (`${entry.kind}:${entry.id}`)}
          {@const eKey = `${entry.kind}:${entry.id}`}
          {@const isTarget = hoverTargetKey === eKey && draggingKey !== eKey}
          {#if entry.kind === 'shortcut'}
            {@const item = entry.data}
            <a
              href={item.url}
              class="tile"
              class:is-dragging={draggingKey === eKey}
              class:is-picked={kbPickKey === eKey}
              class:drop-before={isTarget && hoverMode === 'before'}
              class:drop-after={isTarget && hoverMode === 'after'}
              class:drop-merge={isTarget && hoverMode === 'merge'}
              use:entryDnD={{ kind: 'shortcut', id: item.id, dnd: dndMod }}
              onclick={(e) => handleTileClick(e, item)}
              oncontextmenu={(e) => handleTileContext(e, item)}
              onkeydown={(e) => handleEntryKeydown(e, entry)}
              title={item.alias ? `${item.title} · 短码: ${item.alias}` : item.title}
            >
              <span class="tile-icon squircle">
                <AppBrandIcon
                  title={item.title}
                  url={item.url}
                  iconMode={item.iconMode}
                  builtinIcon={item.builtinIcon}
                  iconCacheKey={item.iconCacheKey}
                  normalizedMode={item.normalizedMode}
                  iconNeedsLightPlate={item.iconNeedsLightPlate}
                  iconNeedsDarkPlate={item.iconNeedsDarkPlate}
                  badgeColor={item.badgeColor}
                  badgeText={item.badgeText}
                  size={store.data.settings.iconSize === 'compact' ? 24 : 28}
                />
                {#if idx < 9}
                  <span class="tile-peek-num mono" class:visible={altPeeking} aria-hidden="true">
                    {idx + 1}
                  </span>
                {/if}
                {#if item.alias}
                  <span class="tile-alias mono" aria-hidden="true">{item.alias}</span>
                {/if}
              </span>
              <span class="tile-label">{item.title}</span>
            </a>
          {:else}
            {@const fld = entry.data}
            <button
              type="button"
              class="tile tile-folder"
              class:is-dragging={draggingKey === eKey}
              class:is-picked={kbPickKey === eKey}
              class:drop-before={isTarget && hoverMode === 'before'}
              class:drop-after={isTarget && hoverMode === 'after'}
              class:drop-merge={isTarget && hoverMode === 'merge'}
              use:entryDnD={{ kind: 'folder', id: fld.id, dnd: dndMod }}
              onclick={() => {
                if (kbPickKey === null) onOpenFolder(fld);
              }}
              oncontextmenu={(e) => handleFolderContext(e, fld)}
              onkeydown={(e) => handleEntryKeydown(e, entry)}
              title={`文件夹「${fld.name}」· ${entry.items.length} 项`}
            >
              <span class="tile-icon folder-box squircle">
                <span class="folder-mini-grid">
                  {#each entry.items.slice(0, 4) as mini (mini.id)}
                    <span class="mini-cell">
                      <AppBrandIcon
                        title={mini.title}
                        url={mini.url}
                        iconMode={mini.iconMode}
                        builtinIcon={mini.builtinIcon}
                        iconCacheKey={mini.iconCacheKey}
                        normalizedMode={mini.normalizedMode}
                        iconNeedsLightPlate={mini.iconNeedsLightPlate}
                        iconNeedsDarkPlate={mini.iconNeedsDarkPlate}
                        badgeColor={mini.badgeColor}
                        badgeText={mini.badgeText}
                        size={12}
                      />
                    </span>
                  {/each}
                </span>
                {#if idx < 9}
                  <span class="tile-peek-num mono" class:visible={altPeeking} aria-hidden="true">
                    {idx + 1}
                  </span>
                {/if}
              </span>
              <span class="tile-label">{fld.name}</span>
            </button>
          {/if}
        {/each}

        <button
          type="button"
          class="tile tile-add"
          onclick={() =>
            onAddShortcut(
              store.data.settings.activeGroupId === 'all'
                ? undefined
                : store.data.settings.activeGroupId
            )}
        >
          <span class="tile-icon tile-icon-dashed squircle">
            <Plus size={22} strokeWidth={1.75} />
          </span>
          <span class="tile-label">添加</span>
        </button>
      </div>
    {/key}
    {/if}
  </div>

  {#if kbPickKey !== null}
    <div class="kb-sort-banner" role="status">
      键盘排序模式：方向键移动 · <kbd class="kbd">Space</kbd> 放置 · <kbd class="kbd">Esc</kbd> 取消
    </div>
  {/if}
</section>

<style>
  .launcher {
    width: 100%;
    max-width: 1020px;
    margin-top: 22px;
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .group-bar {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 4px;
    margin-bottom: 24px;
  }

  .group-slider {
    position: absolute;
    top: 0;
    left: 0;
    border-radius: var(--r-pill);
    background: var(--bg-active-pill);
    border: 1px solid var(--card-border);
    box-shadow: var(--shadow-pill);
    pointer-events: none;
    z-index: 2;
    opacity: 0;
  }

  .group-slider.animated {
    transition: transform 380ms cubic-bezier(0.4, 0, 0.2, 1),
      width 380ms cubic-bezier(0.4, 0, 0.2, 1),
      opacity 180ms var(--ease-smooth);
  }

  .group-active-layer {
    position: absolute;
    inset: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: inherit;
    pointer-events: none;
    z-index: 3;
    opacity: 0;
  }

  .group-active-layer.animated {
    transition: clip-path 380ms cubic-bezier(0.4, 0, 0.2, 1),
      opacity 180ms var(--ease-smooth);
  }

  .group-pill-mirror {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 30px;
    padding: 0 13px;
    border-radius: var(--r-pill);
    border: 1px solid transparent;
    color: var(--fg-active-pill);
    font-size: 0.8125rem;
    font-weight: 500;
    line-height: 1;
    text-align: center;
    white-space: nowrap;
  }

  .group-add-spacer {
    width: 30px;
    padding: 0;
  }

  :global(:root[data-theme='atmosphere']) .group-slider {
    background: oklch(1 0 0 / 0.96);
    border: var(--glass-border);
    box-shadow: var(--glass-pill-shadow);
  }

  :global(:root[data-wallpaper='on']) .group-slider {
    background: oklch(1 0 0 / 0.96);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    border: var(--glass-border);
    box-shadow: var(--glass-pill-shadow);
  }

  :global(:root[data-theme='dark'][data-wallpaper='on']) .group-slider {
    background: oklch(0.28 0.016 262 / 0.96);
  }

  :global(:root[data-wallpaper='on']) .group-bar {
    padding: 4px 6px;
    border-radius: var(--r-pill);
    background: rgba(8, 14, 28, 0.22);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
  }

  :global(:root[data-wallpaper='on'][data-wallpaper-tone='light']) .group-bar {
    background: oklch(1 0 0 / 0.36);
    border: 1px solid oklch(1 0 0 / 0.48);
  }

  :global(:root[data-wallpaper='on']) .group-pill {
    color: var(--fg-on-wallpaper-sub);
    text-shadow: var(--wallpaper-text-shadow);
  }

  :global(:root[data-wallpaper='on']) .group-pill:not(.active):hover {
    color: var(--fg-on-wallpaper);
  }

  .group-pill {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 30px;
    padding: 0 13px;
    border-radius: var(--r-pill);
    border: 1px solid transparent;
    background: transparent;
    color: var(--fg-secondary);
    font-size: 0.8125rem;
    font-weight: 500;
    line-height: 1;
    text-align: center;
    white-space: nowrap;
    transition: color 180ms var(--ease-smooth),
      background-color 180ms var(--ease-smooth),
      transform 120ms var(--ease-smooth);
  }

  .group-pill:active {
    transform: scale(0.975);
  }

  .group-pill:not(.active):hover {
    background: var(--list-row-hover);
    color: var(--fg-primary);
  }

  .group-pill.is-drop-group {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent);
  }

  .group-add {
    width: 30px;
    padding: 0;
    border-color: transparent;
    color: var(--fg-muted);
    opacity: 0.72;
  }

  .group-add:hover {
    opacity: 1;
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  .filter-meta {
    margin: 0 0 24px;
    height: 30px;
    display: inline-flex;
    align-items: center;
    padding: 0 14px;
    border-radius: var(--r-pill);
    background: var(--bg-subtle);
    color: var(--fg-secondary);
    font-size: 0.8125rem;
    font-weight: 500;
  }

  :global(:root[data-wallpaper='on']) .filter-meta {
    color: var(--fg-on-wallpaper);
    background: oklch(1 0 0 / 0.14);
    text-shadow: var(--wallpaper-text-shadow);
  }

  .filter-empty {
    margin: 64px auto;
    text-align: center;
    font-size: 0.875rem;
    color: var(--fg-muted);
  }

  :global(:root[data-wallpaper='on']) .filter-empty {
    color: var(--fg-on-wallpaper-sub);
    text-shadow: var(--wallpaper-text-shadow);
  }

  /* 原地微景深切换：固定最小两行高度钉死顶部锚点，零横滑裁切空气墙 */
  .tile-grid-stage {
    width: 100%;
    min-height: 280px;
    padding: 6px 0 12px;
  }

  .tile-grid {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(126px, 1fr));
    justify-items: center;
    align-content: start;
    gap: 18px 8px;
    transform-origin: center 30%;
  }

  .tile-grid.is-micro-depth {
    animation: group-micro-depth 380ms cubic-bezier(0.4, 0, 0.2, 1) backwards;
  }

  @keyframes group-micro-depth {
    from {
      transform: scale(0.958);
    }
    to {
      transform: scale(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .tile-grid.is-micro-depth {
      animation: none !important;
    }

    .group-slider.animated,
    .group-active-layer.animated {
      transition: none !important;
    }
  }

  .tile {
    position: relative;
    width: 100%;
    max-width: 136px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 9px;
    padding: 10px 4px;
    border-radius: 16px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--fg-primary);
    text-decoration: none;
    transition: transform var(--dur-mid) var(--ease-out),
      background-color var(--dur-mid) var(--ease-out),
      border-color var(--dur-mid) var(--ease-out);
  }

  .tile:hover {
    transform: translateY(-2px);
  }

  .tile:active {
    transform: scale(0.975);
  }

  .tile.is-dragging {
    opacity: 0.38;
  }

  .tile.is-picked {
    border-color: var(--accent);
    background: var(--accent-soft);
    box-shadow: var(--shadow-tile-hover);
  }

  .tile.drop-before::before,
  .tile.drop-after::after {
    content: '';
    position: absolute;
    top: 12px;
    bottom: 12px;
    width: 3px;
    border-radius: 99px;
    background: var(--accent);
  }

  .tile.drop-before::before {
    left: -2px;
  }

  .tile.drop-after::after {
    right: -2px;
  }

  .tile.drop-merge .tile-icon {
    box-shadow: 0 0 0 3px var(--accent), var(--shadow-tile-hover);
    transform: scale(1.06);
  }

  .tile-icon {
    position: relative;
    width: var(--tile-size);
    height: var(--tile-size);
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: var(--shadow-tile);
    transition: box-shadow var(--dur-mid) var(--ease-out),
      transform var(--dur-mid) var(--ease-out);
  }

  .tile:hover .tile-icon {
    box-shadow: var(--shadow-tile-hover);
  }

  .folder-box {
    background: var(--bg-subtle);
    border: 1px solid var(--border-strong);
    padding: 7px;
  }

  .folder-mini-grid {
    width: 100%;
    height: 100%;
    display: grid;
    grid-template-columns: 1fr 1fr;
    grid-template-rows: 1fr 1fr;
    gap: 4px;
  }

  .mini-cell {
    border-radius: 5px;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .tile-peek-num {
    position: absolute;
    left: -5px;
    top: -5px;
    min-width: 17px;
    height: 17px;
    padding: 0 4px;
    border-radius: 6px;
    background: var(--bg-elevated);
    border: 1px solid var(--border-strong);
    color: var(--fg-primary);
    font-size: 0.625rem;
    font-weight: 600;
    line-height: 15px;
    text-align: center;
    opacity: 0;
    pointer-events: none;
    transition: opacity 120ms var(--ease-smooth);
  }

  .tile-peek-num.visible {
    opacity: 0.88;
  }

  .tile-alias {
    position: absolute;
    right: -5px;
    bottom: -5px;
    padding: 1px 5px;
    border-radius: 6px;
    background: var(--bg-elevated);
    border: 1px solid var(--border-strong);
    color: var(--fg-secondary);
    font-size: 0.625rem;
    font-weight: 500;
    line-height: 1.3;
    opacity: 0;
    transition: opacity var(--dur-mid) var(--ease-out);
  }

  .tile:hover .tile-alias,
  .tile:focus-visible .tile-alias {
    opacity: 1;
  }

  .tile-label {
    max-width: var(--tile-label-max);
    font-size: 0.8125rem;
    font-weight: 500;
    line-height: 1.3;
    color: var(--fg-primary);
    text-align: center;
    white-space: nowrap;
  }

  :global(:root[data-wallpaper='on']) .tile-label {
    color: var(--fg-on-wallpaper);
    text-shadow: var(--wallpaper-text-shadow);
  }

  .tile-icon-dashed {
    background: transparent;
    border: 1.5px dashed var(--border-strong);
    color: var(--fg-muted);
    box-shadow: none;
  }

  .tile-add:hover .tile-icon-dashed {
    border-color: var(--accent);
    color: var(--accent);
    background: var(--accent-soft);
    box-shadow: none;
  }

  .tile-add .tile-label {
    color: var(--fg-muted);
  }

  :global(:root[data-wallpaper='on']) .tile-add .tile-label {
    color: var(--fg-on-wallpaper-sub);
  }

  :global(:root[data-wallpaper='on']) .tile-icon-dashed {
    border-color: oklch(1 0 0 / 0.42);
    color: var(--fg-on-wallpaper-sub);
    background: oklch(1 0 0 / 0.10);
  }

  .tile-add:hover .tile-label {
    color: var(--accent);
  }

  .kb-sort-banner {
    margin-top: 18px;
    padding: 8px 14px;
    border-radius: var(--r-pill);
    background: var(--bg-elevated);
    border: 1px solid var(--border-strong);
    color: var(--fg-secondary);
    font-size: 0.78125rem;
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  @media (max-width: 720px) {
    .tile-grid {
      grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
      gap: 14px 6px;
    }

    .tile-label {
      font-size: 0.78125rem;
      white-space: normal;
      word-break: break-word;
    }
  }
</style>
