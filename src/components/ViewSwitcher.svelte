<script lang="ts">
  import { store } from '$lib/store.svelte';
</script>

<nav class="view-switcher" aria-label="视图切换">
  <span
    class="active-thumb"
    class:is-workspace={store.data.settings.activeView === 'workspace'}
    aria-hidden="true"
  ></span>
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
  /* 全站唯一顶部居中无外框纯文字切换器：连续滑动纯白悬浮底托（240ms） */
  .view-switcher {
    position: relative;
    display: inline-grid;
    grid-template-columns: 1fr 1fr;
    align-items: center;
    background: transparent;
    border: none;
    padding: 0;
  }

  .active-thumb {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: 50%;
    border-radius: var(--r-pill);
    background: var(--bg-active-pill);
    border: 1px solid var(--card-border);
    box-shadow: var(--shadow-pill);
    pointer-events: none;
    z-index: 0;
    transition: transform 240ms var(--ease-smooth);
  }

  .active-thumb.is-workspace {
    transform: translateX(100%);
  }

  .view-tab {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 34px;
    padding: 0 20px;
    border-radius: var(--r-pill);
    border: none;
    background: transparent;
    color: var(--fg-secondary);
    font-size: 0.875rem;
    font-weight: 500;
    white-space: nowrap;
    transition: color 200ms var(--ease-smooth),
      transform 120ms var(--ease-smooth);
  }

  .view-tab:hover {
    color: var(--fg-primary);
  }

  .view-tab:active {
    transform: scale(0.975);
  }

  .view-tab.active {
    color: var(--fg-active-pill);
  }

  @media (max-width: 540px) {
    .view-tab {
      padding: 0 16px;
      font-size: 0.84375rem;
    }
  }
</style>
