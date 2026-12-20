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
    background: var(--glass-bg);
    backdrop-filter: var(--glass-pill-blur);
    -webkit-backdrop-filter: var(--glass-pill-blur);
    border: var(--glass-border);
    box-shadow: var(--glass-pill-shadow);
    pointer-events: none;
    z-index: 0;
    transition: transform 240ms var(--ease-smooth);
  }

  :global(:root[data-theme='dark']) .active-thumb {
    background: oklch(0.26 0.016 265 / 0.64);
    backdrop-filter: blur(24px) saturate(1.35);
    -webkit-backdrop-filter: blur(24px) saturate(1.35);
    border: 1px solid oklch(1 0 0 / 0.12);
    box-shadow:
      inset 0 1px 0 oklch(1 0 0 / 0.14),
      0 10px 26px -8px rgba(0, 0, 0, 0.56);
  }

  :global(:root[data-wallpaper='on']) .active-thumb {
    backdrop-filter: var(--glass-pill-blur);
    -webkit-backdrop-filter: var(--glass-pill-blur);
  }

  :global(:root[data-wallpaper='on']) .view-tab:not(.active) {
    color: var(--fg-on-wallpaper-sub);
    text-shadow: var(--wallpaper-text-shadow);
  }

  :global(:root[data-wallpaper='on']) .view-tab:not(.active):hover {
    color: var(--fg-on-wallpaper);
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
