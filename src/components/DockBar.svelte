<script lang="ts">
  import { store } from '$lib/store.svelte';
  import type { ContextMenuAction, ShortcutItem } from '$lib/types';
  import AppBrandIcon from './AppBrandIcon.svelte';

  interface Props {
    onEditShortcut: (item: ShortcutItem) => void;
    onOpenContextMenu: (x: number, y: number, actions: ContextMenuAction[]) => void;
  }

  let { onEditShortcut, onOpenContextMenu }: Props = $props();

  let isNarrow = $state(false);

  $effect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 640px)');
    const sync = () => {
      isNarrow = mq.matches;
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  });

  let dockItems = $derived.by(() => {
    const all = store.getDockShortcuts();
    return isNarrow ? all.slice(0, Math.min(6, all.length)) : all;
  });
  let showLabels = $derived(store.data.settings.dockStyle === 'icon-label');

  function handleShortcutClick(e: MouseEvent, item: ShortcutItem) {
    e.preventDefault();
    const useAlt = e.ctrlKey && e.shiftKey && Boolean(item.altUrl);
    const targetUrl = useAlt ? item.altUrl! : item.url;
    const newTab =
      e.ctrlKey || e.metaKey || Boolean(store.data.settings.openLinksInNewTab);
    store.openUrl(targetUrl, { newTab, shortcutId: item.id });
  }

  function handleShortcutContext(e: MouseEvent, item: ShortcutItem) {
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

    actions.push(
      {
        id: 'toggle-dock-pin',
        label: '从桌面移除',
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
      },
      {
        id: 'delete',
        label: '删除',
        danger: true,
        dividerBefore: true,
        onSelect: () => store.deleteShortcut(item.id),
      }
    );

    onOpenContextMenu(e.clientX, e.clientY, actions);
  }
</script>

<aside class="dock-wrap" aria-label="桌面快捷方式">
  <div
    class="dock-bar"
    class:has-labels={showLabels}
    role="toolbar"
    tabindex="-1"
    aria-label="常用快捷方式"
  >
    {#each dockItems as item (item.id)}
      <a
        href={item.url}
        class="dock-item dock-shortcut"
        aria-label={item.title}
        onclick={(e) => handleShortcutClick(e, item)}
        oncontextmenu={(e) => handleShortcutContext(e, item)}
      >
        {#if !showLabels}
          <span class="dock-tooltip" aria-hidden="true">{item.title}</span>
        {/if}
        <span class="dock-icon dock-squircle">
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
            size={24}
          />
        </span>
        {#if showLabels}
          <span class="dock-label">{item.title}</span>
        {/if}
      </a>
    {/each}
  </div>
</aside>

<style>
  .dock-wrap {
    position: fixed;
    left: 50%;
    bottom: clamp(22px, 3.6vh, 36px);
    transform: translate3d(-50%, 0, 0);
    z-index: 40;
    pointer-events: none;
    max-width: calc(100vw - 32px);
    animation: dock-micro-shift 280ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
  }

  @keyframes dock-micro-shift {
    from {
      transform: translate3d(-50%, 12px, 0);
    }
    to {
      transform: translate3d(-50%, 0, 0);
    }
  }

  /* Bonjourr 纯净无底托悬浮快捷图标列 */
  .dock-bar {
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 14px;
    padding: 4px 6px;
    background: transparent;
    border: none;
    box-shadow: none;
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }

  .dock-item.dock-shortcut {
    position: relative;
    min-width: 46px;
    min-height: 46px;
    flex-shrink: 0;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 5px;
    text-decoration: none;
    border-radius: var(--dock-radius, 13px);
    outline: none;
  }

  .dock-label {
    max-width: 62px;
    font-size: 0.6875rem;
    font-weight: 400;
    line-height: 1.2;
    color: var(--fg-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  :global(:root[data-wallpaper='on']) .dock-label {
    color: var(--fg-on-wallpaper-sub);
    text-shadow: var(--wallpaper-text-shadow);
  }

  .dock-icon.dock-squircle {
    width: 46px;
    height: 46px;
    border-radius: var(--dock-radius, 13px);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: oklch(1 0 0 / 0.78);
    border: 1px solid oklch(1 0 0 / 0.72);
    box-shadow:
      0 6px 18px -6px rgba(15, 23, 42, 0.16),
      0 1px 3px rgba(15, 23, 42, 0.08);
    transition:
      transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
      box-shadow 220ms cubic-bezier(0.22, 1, 0.36, 1),
      background-color 180ms ease;
  }

  :global(:root[data-theme='dark']) .dock-icon.dock-squircle {
    background: oklch(0.24 0.014 260 / 0.72);
    border-color: oklch(1 0 0 / 0.12);
    box-shadow:
      0 4px 10px -6px rgba(0, 0, 0, 0.30),
      inset 0 1px 0 oklch(1 0 0 / 0.08);
  }

  :global(:root[data-wallpaper='on']) .dock-icon.dock-squircle {
    background: oklch(1 0 0 / 0.18);
    border-color: oklch(1 0 0 / 0.28);
    backdrop-filter: blur(14px) saturate(1.4);
    -webkit-backdrop-filter: blur(14px) saturate(1.4);
    box-shadow: 0 8px 22px -6px rgba(0, 0, 0, 0.30);
  }

  :global(:root[data-wallpaper='on'][data-wallpaper-tone='light']) .dock-icon.dock-squircle {
    background: oklch(1 0 0 / 0.56);
    border-color: oklch(1 0 0 / 0.72);
    box-shadow: 0 6px 18px -6px rgba(15, 23, 42, 0.16);
  }

  .dock-shortcut:hover .dock-icon,
  .dock-shortcut:focus-visible .dock-icon {
    transform: translate3d(0, -4px, 0) scale(1.06);
    box-shadow:
      0 12px 24px -8px rgba(15, 23, 42, 0.24),
      0 2px 6px rgba(15, 23, 42, 0.10);
  }

  :global(:root[data-theme='dark']) .dock-shortcut:hover .dock-icon,
  :global(:root[data-theme='dark']) .dock-shortcut:focus-visible .dock-icon {
    background: oklch(0.30 0.016 260 / 0.82);
    box-shadow: 0 12px 26px -8px rgba(0, 0, 0, 0.55);
  }

  :global(:root[data-wallpaper='on']) .dock-shortcut:hover .dock-icon,
  :global(:root[data-wallpaper='on']) .dock-shortcut:focus-visible .dock-icon {
    background: oklch(1 0 0 / 0.28);
  }

  :global(:root[data-wallpaper='on'][data-wallpaper-tone='light']) .dock-shortcut:hover .dock-icon,
  :global(:root[data-wallpaper='on'][data-wallpaper-tone='light']) .dock-shortcut:focus-visible .dock-icon {
    background: oklch(1 0 0 / 0.78);
  }

  .dock-shortcut:focus-visible .dock-icon {
    box-shadow: 0 0 0 2px var(--accent), 0 10px 22px -8px rgba(15, 23, 42, 0.20);
  }

  .dock-tooltip {
    position: absolute;
    left: 50%;
    bottom: calc(100% + 9px);
    transform: translate3d(-50%, 3px, 0);
    padding: 3px 8px;
    border-radius: 7px;
    font-size: 0.75rem;
    font-weight: 450;
    line-height: 1.3;
    white-space: nowrap;
    color: var(--fg-primary);
    background: oklch(1 0 0 / 0.82);
    box-shadow: 0 4px 12px -4px rgba(15, 23, 42, 0.16);
    opacity: 0;
    pointer-events: none;
    transition:
      opacity 160ms var(--ease-smooth),
      transform 160ms var(--ease-smooth);
  }

  :global(:root[data-theme='dark']) .dock-tooltip {
    color: oklch(0.96 0.005 250);
    background: oklch(0.18 0.012 260 / 0.84);
    box-shadow: 0 6px 16px -4px rgba(0, 0, 0, 0.45);
  }

  :global(:root[data-wallpaper='on']) .dock-tooltip {
    color: var(--fg-on-wallpaper);
    background: transparent;
    box-shadow: none;
    text-shadow: var(--wallpaper-text-shadow);
    padding: 2px 4px;
  }

  .dock-shortcut:hover .dock-tooltip,
  .dock-shortcut:focus-visible .dock-tooltip {
    opacity: 1;
    transform: translate3d(-50%, 0, 0);
  }

  @media (max-width: 640px) {
    .dock-wrap {
      bottom: clamp(16px, 3vh, 24px);
      max-width: calc(100vw - 24px);
    }

    .dock-bar {
      gap: 10px;
      padding: 2px 4px;
    }

    .dock-item.dock-shortcut,
    .dock-icon.dock-squircle {
      width: 40px;
      height: 40px;
      border-radius: 11px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .dock-wrap {
      animation: none !important;
    }

    .dock-icon.dock-squircle,
    .dock-tooltip {
      transition: none !important;
    }

    .dock-shortcut:hover .dock-icon,
    .dock-shortcut:focus-visible .dock-icon {
      transform: none;
    }
  }
</style>
