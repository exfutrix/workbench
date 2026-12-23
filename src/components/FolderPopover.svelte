<script lang="ts">
  import X from 'lucide-svelte/icons/x';
  import FolderMinus from 'lucide-svelte/icons/folder-minus';
  import { fadeSoft, popSoft } from '$lib/motion';
  import { focusTrap } from '$lib/focusTrap';
  import { store } from '$lib/store.svelte';
  import type { ContextMenuAction, Folder, ShortcutItem } from '$lib/types';
  import AppBrandIcon from './AppBrandIcon.svelte';

  interface Props {
    folder: Folder | null;
    onClose: () => void;
    onEditShortcut: (item: ShortcutItem) => void;
    onOpenContextMenu: (x: number, y: number, actions: ContextMenuAction[]) => void;
  }

  let { folder, onClose, onEditShortcut, onOpenContextMenu }: Props = $props();

  let draftName = $state('');

  $effect(() => {
    if (folder) {
      draftName = folder.name;
    }
  });

  let children = $derived(
    folder
      ? [...store.data.shortcuts]
          .filter((s) => s.folderId === folder.id)
          .sort((a, b) => a.order - b.order)
      : []
  );

  function commitName() {
    if (folder && draftName.trim() && draftName.trim() !== folder.name) {
      store.renameFolder(folder.id, draftName);
    }
  }

  function handleItemContext(e: MouseEvent, item: ShortcutItem) {
    e.preventDefault();
    const isPinned = store.isPinnedToDock(item.id);
    const actions: ContextMenuAction[] = [
      {
        id: 'open-new',
        label: '新标签页打开',
        onSelect: () => store.openUrl(item.url, { newTab: true, shortcutId: item.id }),
      },
      {
        id: 'toggle-dock-pin',
        label: isPinned ? '从桌面移除' : '固定到桌面',
        dividerBefore: true,
        onSelect: () => {
          store.togglePinToDock(item.id);
        },
      },
      {
        id: 'eject',
        label: '移出文件夹',
        onSelect: () => store.ejectFromFolder(item.id),
      },
      {
        id: 'edit',
        label: '编辑快捷方式',
        onSelect: () => {
          onClose();
          onEditShortcut(item);
        },
      },
      {
        id: 'refresh-icon',
        label: '刷新高清图标',
        onSelect: () => void store.refreshShortcutIcon(item.id, false),
      },
      {
        id: 'delete',
        label: '删除',
        danger: true,
        dividerBefore: true,
        onSelect: () => store.deleteShortcut(item.id),
      },
    ];
    onOpenContextMenu(e.clientX, e.clientY, actions);
  }
</script>

{#if folder}
  <div
    class="modal-backdrop"
    role="presentation"
    transition:fadeSoft={{ duration: 220 }}
    onclick={(e) => {
      if (e.target === e.currentTarget) {
        commitName();
        onClose();
      }
    }}
  >
    <div
      class="modal-card folder-dialog"
      role="dialog"
      aria-modal="true"
      aria-label={`文件夹：${folder.name}`}
      use:focusTrap
      transition:popSoft={{ duration: 240, y: -4, scale: 0.97 }}
    >
      <div class="folder-head">
        <input
          class="folder-title-input"
          type="text"
          bind:value={draftName}
          maxlength="24"
          aria-label="文件夹名称"
          onblur={commitName}
          onkeydown={(e) => {
            if (e.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter') {
              commitName();
              (e.currentTarget as HTMLInputElement).blur();
            }
          }}
        />
        <div class="folder-head-actions">
          <button
            type="button"
            class="btn btn-ghost dissolve-btn"
            onclick={() => {
              store.dissolveFolder(folder.id);
              onClose();
            }}
            title="解散文件夹，保留全部快捷方式"
          >
            <FolderMinus size={14} strokeWidth={1.75} />
            <span>解散</span>
          </button>
          <button
            type="button"
            class="btn btn-ghost close-btn"
            onclick={() => {
              commitName();
              onClose();
            }}
            aria-label="关闭文件夹"
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {#if children.length === 0}
        <p class="folder-empty">该文件夹暂无条目，可将外部图标拖入合并。</p>
      {:else}
        <div class="folder-grid">
          {#each children as item (item.id)}
            <a
              href={item.url}
              class="folder-tile"
              onclick={(e) => {
                e.preventDefault();
                store.openUrl(item.url, {
                  newTab: e.ctrlKey || e.metaKey,
                  shortcutId: item.id,
                });
                onClose();
              }}
              oncontextmenu={(e) => handleItemContext(e, item)}
              title="点击打开，右键可移出或编辑"
            >
              <span class="folder-tile-icon squircle">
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
                  size={26}
                />
              </span>
              <span class="folder-tile-label">{item.title}</span>
            </a>
          {/each}
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .folder-dialog {
    max-width: 480px;
  }

  .folder-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 18px;
  }

  .folder-title-input {
    flex: 1;
    min-width: 0;
    border: none;
    background: transparent;
    padding: 4px 6px;
    border-radius: 8px;
    font-size: 1.0625rem;
    font-weight: 600;
    color: var(--fg-primary);
  }

  .folder-title-input:hover,
  .folder-title-input:focus {
    background: var(--bg-subtle);
    outline: none;
  }

  .folder-head-actions {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .dissolve-btn {
    height: 30px;
    padding: 0 10px;
    font-size: 0.78125rem;
  }

  .close-btn {
    width: 30px;
    height: 30px;
    padding: 0;
  }

  .folder-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
    gap: 14px 8px;
    justify-items: center;
  }

  .folder-tile {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 8px 4px;
    border-radius: 12px;
    text-decoration: none;
    color: var(--fg-primary);
    transition: background-color var(--dur-mid) var(--ease-out),
      transform var(--dur-mid) var(--ease-out);
  }

  .folder-tile:hover {
    background: var(--bg-subtle);
    transform: translateY(-2px);
  }

  .folder-tile-icon {
    width: 56px;
    height: 56px;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: var(--shadow-tile);
  }

  .folder-tile-label {
    font-size: 0.8125rem;
    font-weight: 500;
    text-align: center;
    max-width: 112px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .folder-empty {
    margin: 12px 0;
    text-align: center;
    color: var(--fg-muted);
    font-size: 0.84375rem;
  }
</style>
