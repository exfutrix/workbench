<script lang="ts">
  import LayoutGrid from 'lucide-svelte/icons/layout-grid';
  import Briefcase from 'lucide-svelte/icons/briefcase';
  import Focus from 'lucide-svelte/icons/focus';
  import Search from 'lucide-svelte/icons/search';
  import Settings2 from 'lucide-svelte/icons/settings-2';
  import { store } from '$lib/store.svelte';

  interface Props {
    onOpenPalette: () => void;
    onOpenSettings: () => void;
  }

  let { onOpenPalette, onOpenSettings }: Props = $props();
</script>

<header class="topbar" class:is-focus={store.data.settings.focusMode}>
  <div class="topbar-brand" aria-hidden="true">
    <span class="brand-dot"></span>
    <span class="brand-name">Workbench</span>
  </div>

  {#if !store.data.settings.focusMode}
    <nav class="view-tabs" aria-label="视图切换">
      <button
        type="button"
        class="view-tab"
        class:active={store.data.settings.activeView === 'launcher'}
        aria-current={store.data.settings.activeView === 'launcher' ? 'page' : undefined}
        onclick={() => store.setActiveView('launcher', true)}
      >
        <LayoutGrid size={14} strokeWidth={1.75} />
        <span>启动页</span>
        <span class="tab-key">1</span>
      </button>
      <button
        type="button"
        class="view-tab"
        class:active={store.data.settings.activeView === 'workspace'}
        aria-current={store.data.settings.activeView === 'workspace' ? 'page' : undefined}
        onclick={() => store.setActiveView('workspace', true)}
      >
        <Briefcase size={14} strokeWidth={1.75} />
        <span>工作台</span>
        <span class="tab-key">2</span>
      </button>
    </nav>
  {:else}
    <div class="focus-indicator">禅意专注态 · 按 Esc 或 Z 返回</div>
  {/if}

  <div class="topbar-actions">
    <button
      type="button"
      class="icon-btn"
      title={store.data.settings.focusMode ? '退出专注态 (Z)' : '进入禅意专注态 (Z)'}
      aria-label={store.data.settings.focusMode ? '退出专注态' : '进入禅意专注态'}
      aria-pressed={store.data.settings.focusMode}
      onclick={() => store.toggleFocusMode()}
    >
      <Focus size={16} strokeWidth={1.75} />
    </button>
    <button
      type="button"
      class="icon-btn"
      title="全局命令面板 (Ctrl+K)"
      aria-label="打开全局命令面板"
      onclick={onOpenPalette}
    >
      <Search size={16} strokeWidth={1.75} />
    </button>
    <button
      type="button"
      class="icon-btn"
      title="偏好设置"
      aria-label="打开偏好设置"
      onclick={onOpenSettings}
    >
      <Settings2 size={16} strokeWidth={1.75} />
    </button>
  </div>
</header>

<style>
  .topbar {
    width: 100%;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 12px;
    min-height: 40px;
  }

  .topbar-brand {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    justify-self: start;
    color: var(--fg-secondary);
    font-size: 0.8125rem;
    font-weight: 500;
    letter-spacing: -0.01em;
    user-select: none;
  }

  .brand-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent);
  }

  .view-tabs {
    justify-self: center;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 3px;
    border-radius: var(--r-pill);
    background: var(--bg-subtle);
    border: 1px solid var(--border-hairline);
    box-shadow: var(--inset-top);
  }

  /* 高频 Tab 切换严格 0ms 无动画 */
  .view-tab {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 12px;
    border: none;
    border-radius: var(--r-pill);
    background: transparent;
    color: var(--fg-secondary);
    font-size: 0.8125rem;
    font-weight: 500;
    transition: none;
  }

  .view-tab:hover {
    color: var(--fg-primary);
  }

  .view-tab.active {
    background: var(--bg-elevated);
    color: var(--fg-primary);
    box-shadow: var(--shadow-tile);
  }

  .tab-key {
    font-family: var(--font-mono);
    font-size: 0.6875rem;
    color: var(--fg-muted);
    font-variant-numeric: tabular-nums;
  }

  .view-tab.active .tab-key {
    color: var(--accent);
  }

  .focus-indicator {
    justify-self: center;
    font-size: 0.78125rem;
    color: var(--fg-muted);
    letter-spacing: 0.01em;
  }

  .topbar-actions {
    justify-self: end;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .icon-btn {
    width: 34px;
    height: 34px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 10px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--fg-secondary);
    transition: background-color var(--dur-mid) var(--ease-out),
      color var(--dur-mid) var(--ease-out),
      transform 120ms var(--ease-out);
  }

  .icon-btn:hover {
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  .icon-btn:active {
    transform: scale(0.96);
  }

  .icon-btn[aria-pressed='true'] {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .topbar.is-focus .topbar-brand {
    opacity: 0.55;
  }

  @media (max-width: 640px) {
    .topbar {
      grid-template-columns: auto 1fr auto;
    }

    .brand-name,
    .tab-key {
      display: none;
    }

    .view-tab {
      padding: 0 10px;
    }

    .focus-indicator {
      font-size: 0.75rem;
    }
  }
</style>
