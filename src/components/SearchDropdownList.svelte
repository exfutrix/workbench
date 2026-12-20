<script lang="ts">
  import Terminal from 'lucide-svelte/icons/terminal';
  import Calculator from 'lucide-svelte/icons/calculator';
  import Globe from 'lucide-svelte/icons/globe';
  import ArrowUpRight from 'lucide-svelte/icons/arrow-up-right';
  import Layers from 'lucide-svelte/icons/layers';
  import Bookmark from 'lucide-svelte/icons/bookmark';
  import Sparkles from 'lucide-svelte/icons/sparkles';
  import type { PaletteItem } from '$lib/types';
  import AppBrandIcon from './AppBrandIcon.svelte';

  interface Props {
    items: PaletteItem[];
    activeIndex: number;
    listboxId?: string;
    showTeleportPrompt?: boolean;
    onEnableTeleport?: () => void;
    onHover: (idx: number) => void;
    onSelect: (item: PaletteItem, useAlt: boolean, newTab: boolean) => void;
  }

  let {
    items,
    activeIndex,
    listboxId = 'palette-listbox',
    showTeleportPrompt = false,
    onEnableTeleport,
    onHover,
    onSelect,
  }: Props = $props();

  let listEl = $state<HTMLDivElement | null>(null);

  $effect(() => {
    const _idx = activeIndex;
    if (!listEl || _idx < 0) return;
    queueMicrotask(() => {
      listEl?.querySelector('.dd-row.is-active')?.scrollIntoView({ block: 'nearest' });
    });
  });
</script>

<div bind:this={listEl} id={listboxId} class="search-dropdown" role="listbox">
  {#if items.length === 0}
    <div class="dd-empty">
      未找到匹配项 · 试试短码、拼音或 <code>&gt;</code> 命令
    </div>
  {:else}
    {#each items as item, idx (item.id)}
      <div
        id={`palette-opt-${item.id}`}
        class="dd-row"
        class:is-active={idx === activeIndex}
        role="option"
        tabindex="-1"
        aria-selected={idx === activeIndex}
        onmouseenter={() => onHover(idx)}
        onmousedown={(e) => {
          // 阻止输入框失焦导致点击失效
          e.preventDefault();
        }}
        onclick={(e) =>
          onSelect(
            item,
            e.ctrlKey && Boolean(item.altUrl),
            e.ctrlKey || e.metaKey
          )}
        onkeydown={() => {}}
      >
        <span class="dd-icon">
          {#if item.kind === 'shortcut'}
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
              size={14}
            />
          {:else if item.kind === 'open-tab'}
            <Layers size={14} strokeWidth={1.75} />
          {:else if item.kind === 'bookmark'}
            <Bookmark size={14} strokeWidth={1.75} />
          {:else if item.kind === 'command'}
            <Terminal size={14} strokeWidth={1.75} />
          {:else if item.kind === 'math'}
            <Calculator size={14} strokeWidth={1.75} />
          {:else if item.kind === 'direct-url'}
            <ArrowUpRight size={14} strokeWidth={1.75} />
          {:else}
            <Globe size={14} strokeWidth={1.75} />
          {/if}
        </span>

        <span class="dd-title">{item.title}</span>

        {#if item.kind === 'open-tab'}
          <span class="dd-tag is-accent">已打开 · 切换</span>
        {:else if item.kind === 'bookmark'}
          <span class="dd-tag is-bookmark">书签</span>
        {:else if item.kind === 'math'}
          <span class="dd-tag is-accent">回车复制</span>
        {:else if item.kind === 'command'}
          <span class="dd-tag">命令</span>
        {:else if item.kind === 'bang-search' || item.kind === 'template-search' || item.kind === 'fallback-search'}
          <span class="dd-tag">搜索</span>
        {:else if item.kind === 'direct-url'}
          <span class="dd-tag">直达</span>
        {:else if item.kind === 'shortcut' && item.isExactAlias}
          <span class="dd-tag is-accent mono">{item.alias || '精确'}</span>
        {:else if item.kind === 'shortcut' && item.alias}
          <span class="dd-tag mono">{item.alias}</span>
        {:else if item.kind === 'shortcut' && item.folderName}
          <span class="dd-tag">{item.folderName}</span>
        {/if}
      </div>
    {/each}
  {/if}

  {#if showTeleportPrompt && onEnableTeleport}
    <button
      type="button"
      class="dd-teleport-bar"
      onmousedown={(e) => e.preventDefault()}
      onclick={onEnableTeleport}
    >
      <span class="dd-tp-left">
        <Sparkles size={12} strokeWidth={1.85} />
        <span>开启标签页与书签瞬移</span>
      </span>
      <span class="dd-tp-badge">按需授权</span>
    </button>
  {/if}
</div>

<style>
  /* 6 行自然完整可见：6 * 44px + 5 * 2px + 16px = 290px，杜绝半行截断 */
  .search-dropdown {
    width: 100%;
    max-height: 290px;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    border-radius: 20px;
    background: var(--bg-surface);
    border: 1px solid var(--card-border);
    box-shadow: var(--shadow-float);
    overflow-y: auto;
    overflow-x: hidden;
    scroll-padding-block: 8px;
    text-align: left;
  }

  /* 高频方向键选行严格 0ms 无动画 */
  .dd-row {
    height: 44px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 12px;
    border-radius: 12px;
    cursor: pointer;
    transition: none;
  }

  .dd-row.is-active {
    background: var(--bg-subtle);
  }

  .dd-icon {
    width: 24px;
    height: 24px;
    border-radius: 7px;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--bg-subtle);
    color: var(--fg-secondary);
    overflow: hidden;
  }

  .dd-row.is-active .dd-icon {
    color: var(--accent);
  }

  .dd-title {
    flex: 1;
    min-width: 0;
    font-size: 0.875rem;
    font-weight: 500;
    color: var(--fg-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .dd-tag {
    flex-shrink: 0;
    font-size: 0.71875rem;
    line-height: 1.2;
    color: var(--fg-muted);
    opacity: 0.85;
    padding: 2px 7px;
    border-radius: 6px;
    background: transparent;
  }

  .dd-tag.is-accent {
    background: var(--accent-soft);
    color: var(--accent);
    opacity: 1;
  }

  .dd-tag.is-bookmark {
    background: var(--bg-subtle);
    color: var(--fg-secondary);
    opacity: 1;
  }

  .dd-teleport-bar {
    margin-top: 4px;
    padding: 8px 12px;
    width: 100%;
    border: none;
    border-top: 1px solid var(--list-divider);
    border-radius: 0 0 12px 12px;
    background: transparent;
    color: var(--fg-secondary);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 0.75rem;
    cursor: pointer;
    transition:
      background-color var(--dur-mid) var(--ease-smooth),
      color var(--dur-mid) var(--ease-smooth);
  }

  .dd-teleport-bar:hover {
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  .dd-tp-left {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .dd-tp-badge {
    font-size: 0.6875rem;
    padding: 2px 7px;
    border-radius: var(--r-pill);
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 500;
  }

  .dd-empty {
    padding: 16px 14px;
    text-align: center;
    color: var(--fg-muted);
    font-size: 0.8125rem;
  }

  .dd-empty code {
    font-family: var(--font-mono);
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }
</style>
