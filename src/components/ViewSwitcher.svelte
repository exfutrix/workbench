<script lang="ts">
  import { store } from '$lib/store.svelte';

  interface Props {
    compact?: boolean;
  }

  let { compact = false }: Props = $props();
</script>

<nav class="view-switcher" class:compact aria-label="视图切换">
  <button
    type="button"
    class="view-tab"
    class:active={store.data.settings.activeView === 'launcher'}
    aria-current={store.data.settings.activeView === 'launcher' ? 'page' : undefined}
    onclick={() => store.setActiveView('launcher', true)}
  >
    启动页
  </button>
  <button
    type="button"
    class="view-tab"
    class:active={store.data.settings.activeView === 'workspace'}
    aria-current={store.data.settings.activeView === 'workspace' ? 'page' : undefined}
    onclick={() => store.setActiveView('workspace', true)}
  >
    工作台
  </button>
</nav>

<style>
  /* 无外框双态纯文字切换器：仅选中项呈纯白悬浮胶囊 */
  .view-switcher {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    background: transparent;
    border: none;
    padding: 0;
  }

  /* 高频 Tab 切换严格 0ms 无动画 */
  .view-tab {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 34px;
    padding: 0 18px;
    border-radius: var(--r-pill);
    border: 1px solid transparent;
    background: transparent;
    color: var(--fg-secondary);
    font-size: 0.875rem;
    font-weight: 500;
    transition: none;
  }

  .view-switcher.compact .view-tab {
    height: 32px;
    padding: 0 16px;
    font-size: 0.84375rem;
  }

  .view-tab:hover {
    color: var(--fg-primary);
  }

  .view-tab.active {
    background: var(--bg-active-pill);
    color: var(--fg-active-pill);
    border-color: var(--card-border);
    box-shadow: var(--shadow-pill);
  }

  @media (max-width: 540px) {
    .view-tab {
      padding: 0 16px;
    }
  }
</style>
