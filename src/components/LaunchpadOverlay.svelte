<script lang="ts">
  import X from 'lucide-svelte/icons/x';
  import { focusTrap } from '$lib/focusTrap';
  import type { ContextMenuAction, Folder, Group, ShortcutItem } from '$lib/types';
  import LauncherGrid from './LauncherGrid.svelte';

  interface Props {
    open: boolean;
    shortcutsDisabled?: boolean;
    onClose: () => void;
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
    open,
    shortcutsDisabled = false,
    onClose,
    onAddShortcut,
    onEditShortcut,
    onOpenFolder,
    onOpenContextMenu,
    onConfirmOpenGroup,
    onRenameGroup,
    onCreateGroup,
    onRenameFolder,
  }: Props = $props();

  let searchQuery = $state('');
  let gridRef = $state<LauncherGrid | null>(null);
  let overlayEl = $state<HTMLDivElement | null>(null);

  $effect(() => {
    if (!open) {
      searchQuery = '';
      if (typeof document !== 'undefined') {
        document.documentElement.removeAttribute('data-launchpad');
      }
      return;
    }
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-launchpad', 'on');
    }
    queueMicrotask(() => {
      overlayEl?.focus({ preventScroll: true });
    });
    return () => {
      if (typeof document !== 'undefined') {
        document.documentElement.removeAttribute('data-launchpad');
      }
    };
  });

  function handleBackdropClick(e: MouseEvent) {
    if (e.target === e.currentTarget) {
      onClose();
    }
  }

  function handleSearchKeydown(e: KeyboardEvent) {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      if (searchQuery.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        searchQuery = '';
      }
      return;
    }
    if (e.key === 'Enter' && searchQuery.trim().length > 0) {
      e.preventDefault();
      gridRef?.openFirstVisible();
    }
  }
</script>

{#if open}
  <!-- 严禁对包裹 backdrop-filter 元素的父容器施加 opacity 动画：纯 GPU scale 微景深保证第 1 帧零闪透 -->
  <div
    bind:this={overlayEl}
    class="launchpad-overlay"
    role="dialog"
    aria-modal="true"
    aria-label="全部应用与分组"
    tabindex="-1"
    use:focusTrap
  >
    <div class="launchpad-scroll" role="presentation" onclick={handleBackdropClick}>
      <div class="launchpad-stage" role="presentation" onclick={handleBackdropClick}>
        <div class="launchpad-head">
          <div class="launchpad-search-wrap">
            <svg
              class="launchpad-search-icon"
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              type="text"
              class="launchpad-search-input"
              placeholder="搜索应用…"
              aria-label="搜索应用"
              autocomplete="off"
              spellcheck="false"
              bind:value={searchQuery}
              onkeydown={handleSearchKeydown}
            />
            {#if searchQuery.length > 0}
              <button
                type="button"
                class="launchpad-search-clear"
                aria-label="清空搜索"
                onclick={() => (searchQuery = '')}
              >
                <X size={13} strokeWidth={2} />
              </button>
            {/if}
          </div>

          <button
            type="button"
            class="launchpad-close-btn"
            onclick={onClose}
            aria-label="关闭全部应用"
            title="收起 (Esc)"
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        <LauncherGrid
          bind:this={gridRef}
          filterQuery={searchQuery}
          {shortcutsDisabled}
          {onAddShortcut}
          {onEditShortcut}
          {onOpenFolder}
          {onOpenContextMenu}
          {onConfirmOpenGroup}
          {onRenameGroup}
          {onCreateGroup}
          {onRenameFolder}
        />
      </div>
    </div>
  </div>
{/if}

<style>
  .launchpad-overlay {
    position: fixed;
    inset: 0;
    z-index: 45;
    background: oklch(0.976 0.006 244 / 0.80);
    backdrop-filter: blur(28px) saturate(1.45);
    -webkit-backdrop-filter: blur(28px) saturate(1.45);
  }

  :global(:root[data-theme='paper']) .launchpad-overlay {
    background: oklch(0.962 0.009 82 / 0.88);
  }

  :global(:root[data-theme='apple']) .launchpad-overlay {
    background: oklch(0.968 0.004 255 / 0.86);
  }

  :global(:root[data-theme='dark']) .launchpad-overlay {
    background: oklch(0.13 0.012 262 / 0.82);
    backdrop-filter: blur(28px) saturate(1.35);
    -webkit-backdrop-filter: blur(28px) saturate(1.35);
  }

  :global(:root[data-wallpaper='on']:not([data-theme='dark'])) .launchpad-overlay {
    background: rgba(10, 16, 28, 0.50);
    backdrop-filter: blur(32px) saturate(1.35);
    -webkit-backdrop-filter: blur(32px) saturate(1.35);
  }

  :global(:root[data-wallpaper='on'][data-wallpaper-tone='light']) .launchpad-overlay {
    background: oklch(0.97 0.006 244 / 0.56);
    backdrop-filter: blur(30px) saturate(1.45);
    -webkit-backdrop-filter: blur(30px) saturate(1.45);
  }

  :global(:root[data-theme='dark'][data-wallpaper='on']) .launchpad-overlay {
    background: rgba(8, 12, 22, 0.58);
    backdrop-filter: blur(30px) saturate(1.35);
    -webkit-backdrop-filter: blur(30px) saturate(1.35);
  }

  .launchpad-scroll {
    width: 100%;
    height: 100%;
    overflow-y: auto;
    overflow-x: hidden;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: clamp(68px, 10vh, 104px) 28px 120px;
  }

  .launchpad-stage {
    width: 100%;
    max-width: 1020px;
    display: flex;
    flex-direction: column;
    align-items: center;
    transform-origin: center 42%;
    animation: launchpad-depth-in 240ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
  }

  @keyframes launchpad-depth-in {
    from {
      transform: scale(0.98);
    }
    to {
      transform: scale(1);
    }
  }

  .launchpad-head {
    position: relative;
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0 42px;
    margin-bottom: 6px;
  }

  .launchpad-search-wrap {
    width: min(300px, 100%);
    height: 36px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 12px;
    border-radius: var(--r-pill);
    background: oklch(1 0 0 / 0.66);
    border: 1px solid oklch(0.30 0.02 248 / 0.12);
    box-shadow:
      inset 0 1px 0 oklch(1 0 0 / 0.82),
      0 4px 14px -6px rgba(24, 39, 75, 0.14);
    color: var(--fg-primary);
    transition:
      background-color 180ms var(--ease-smooth),
      border-color 180ms var(--ease-smooth),
      box-shadow 180ms var(--ease-smooth);
  }

  .launchpad-search-wrap:focus-within {
    background: oklch(1 0 0 / 0.72);
    border-color: var(--accent);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }

  :global(:root[data-theme='dark']) .launchpad-search-wrap,
  :global(:root[data-wallpaper='on']:not([data-wallpaper-tone='light'])) .launchpad-search-wrap {
    background: oklch(1 0 0 / 0.14);
    border-color: oklch(1 0 0 / 0.22);
    color: oklch(0.97 0.005 245);
  }

  :global(:root[data-theme='dark']) .launchpad-search-wrap:focus-within,
  :global(:root[data-wallpaper='on']:not([data-wallpaper-tone='light'])) .launchpad-search-wrap:focus-within {
    background: oklch(1 0 0 / 0.22);
    border-color: oklch(1 0 0 / 0.44);
    box-shadow: 0 0 0 3px oklch(1 0 0 / 0.14);
  }

  .launchpad-search-icon {
    flex-shrink: 0;
    opacity: 0.65;
  }

  .launchpad-search-input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: none;
    background: transparent;
    color: inherit;
    font-size: 0.84375rem;
    outline: none;
    box-shadow: none;
  }

  .launchpad-search-input::placeholder {
    color: inherit;
    opacity: 0.56;
  }

  .launchpad-search-input:focus-visible {
    box-shadow: none;
  }

  .launchpad-search-clear {
    width: 20px;
    height: 20px;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: none;
    border-radius: 50%;
    background: oklch(0.5 0 0 / 0.18);
    color: inherit;
    padding: 0;
  }

  .launchpad-close-btn {
    position: absolute;
    right: 4px;
    width: 34px;
    height: 34px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--r-pill);
    border: 1px solid var(--border-hairline);
    background: var(--bg-subtle);
    color: var(--fg-secondary);
    transition:
      background-color var(--dur-mid) var(--ease-smooth),
      color var(--dur-mid) var(--ease-smooth),
      transform 120ms var(--ease-smooth);
  }

  .launchpad-close-btn:hover {
    background: var(--bg-hover);
    color: var(--fg-primary);
  }

  .launchpad-close-btn:active {
    transform: scale(0.95);
  }

  :global(:root[data-wallpaper='on']:not([data-wallpaper-tone='light'])) .launchpad-close-btn {
    background: oklch(1 0 0 / 0.14);
    border-color: oklch(1 0 0 / 0.22);
    color: oklch(0.96 0.005 245);
  }

  :global(:root[data-wallpaper='on']:not([data-wallpaper-tone='light'])) .launchpad-close-btn:hover {
    background: oklch(1 0 0 / 0.24);
  }

  @media (max-width: 768px) {
    .launchpad-scroll {
      padding: 62px 16px 104px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .launchpad-stage {
      animation: none !important;
    }
  }
</style>
