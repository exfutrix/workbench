<script lang="ts">
  import { store } from '$lib/store.svelte';
</script>

<nav class="view-switcher" aria-label="视图切换">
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
  <span
    class="active-thumb"
    class:is-workspace={store.data.settings.activeView === 'workspace'}
    aria-hidden="true"
  ></span>
  <div
    class="view-active-layer"
    class:is-workspace={store.data.settings.activeView === 'workspace'}
    aria-hidden="true"
  >
    <span class="view-tab-mirror">启动页</span>
    <span class="view-tab-mirror">工作台</span>
  </div>
</nav>

<style>
  /* 全站唯一顶部居中毛玻璃分段轨道：零嵌套模糊，连续滑动选中胶囊 */
  .view-switcher {
    position: relative;
    display: inline-grid;
    grid-template-columns: 1fr 1fr;
    align-items: center;
    padding: 3px;
    border-radius: var(--r-pill);
    background: oklch(0.26 0.02 248 / 0.075);
    backdrop-filter: blur(18px) saturate(1.4);
    -webkit-backdrop-filter: blur(18px) saturate(1.4);
    border: 1px solid oklch(0.30 0.02 248 / 0.09);
    box-shadow:
      inset 0 1px 0 oklch(1 0 0 / 0.55),
      0 6px 20px -8px rgba(24, 39, 75, 0.14);
  }

  :global(:root[data-theme='dark']) .view-switcher {
    background: oklch(0.18 0.012 262 / 0.62);
    border-color: oklch(1 0 0 / 0.12);
    box-shadow:
      inset 0 1px 0 oklch(1 0 0 / 0.10),
      0 10px 24px -10px rgba(0, 0, 0, 0.52);
  }

  :global(:root[data-wallpaper='on']:not([data-theme='dark'])) .view-switcher {
    background: rgba(12, 18, 32, 0.24);
    border-color: oklch(1 0 0 / 0.22);
    box-shadow:
      inset 0 1px 0 oklch(1 0 0 / 0.22),
      0 8px 24px -10px rgba(6, 12, 24, 0.34);
  }

  :global(:root[data-wallpaper='on'][data-wallpaper-tone='light']) .view-switcher {
    background: oklch(1 0 0 / 0.44);
    border-color: oklch(1 0 0 / 0.58);
    box-shadow:
      inset 0 1px 0 oklch(1 0 0 / 0.72),
      0 8px 22px -10px rgba(15, 23, 42, 0.16);
  }

  .active-thumb {
    position: absolute;
    top: 3px;
    bottom: 3px;
    left: 3px;
    width: calc(50% - 3px);
    border-radius: var(--r-pill);
    background: oklch(1 0 0 / 0.96);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    border: 1px solid oklch(1 0 0 / 0.90);
    box-shadow:
      0 2px 10px -2px rgba(24, 39, 75, 0.14),
      0 1px 2px rgba(24, 39, 75, 0.06);
    pointer-events: none;
    z-index: 2;
    transition: transform 420ms cubic-bezier(0.4, 0, 0.2, 1);
  }

  .view-active-layer {
    position: absolute;
    inset: 0;
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-items: center;
    padding: 3px;
    pointer-events: none;
    z-index: 3;
    clip-path: inset(3px 50% 3px 3px round 999px);
    transition: clip-path 420ms cubic-bezier(0.4, 0, 0.2, 1);
  }

  .view-active-layer.is-workspace {
    clip-path: inset(3px 3px 3px 50% round 999px);
  }

  .view-tab-mirror {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 30px;
    padding: 0 20px;
    border-radius: var(--r-pill);
    color: var(--fg-active-pill);
    font-size: 0.84375rem;
    font-weight: 500;
    line-height: 1;
    text-align: center;
    white-space: nowrap;
  }

  :global(:root[data-theme='dark']) .active-thumb {
    background: oklch(0.30 0.016 262 / 0.96);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    border: 1px solid oklch(1 0 0 / 0.18);
    box-shadow:
      inset 0 1px 0 oklch(1 0 0 / 0.16),
      0 4px 14px -4px rgba(0, 0, 0, 0.48);
  }

  :global(:root[data-wallpaper='on']) .active-thumb {
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }

  :global(:root[data-wallpaper='on']:not([data-theme='dark'])) .active-thumb {
    background: oklch(1 0 0 / 0.96);
    border-color: oklch(1 0 0 / 0.95);
  }

  :global(:root[data-wallpaper='on']) .view-tab {
    color: var(--fg-on-wallpaper-sub);
    text-shadow: var(--wallpaper-text-shadow);
  }

  :global(:root[data-wallpaper='on']) .view-tab:not(.active):hover {
    color: var(--fg-on-wallpaper);
  }

  .active-thumb.is-workspace {
    transform: translate3d(100%, 0, 0);
  }

  .view-tab {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 30px;
    padding: 0 20px;
    border-radius: var(--r-pill);
    border: none;
    background: transparent;
    color: var(--fg-secondary);
    font-size: 0.84375rem;
    font-weight: 500;
    line-height: 1;
    text-align: center;
    white-space: nowrap;
    transition: color 180ms var(--ease-smooth),
      transform 120ms var(--ease-smooth);
  }

  .view-tab:hover {
    color: var(--fg-primary);
  }

  .view-tab:active {
    transform: scale(0.975);
  }

  @media (prefers-reduced-motion: reduce) {
    .active-thumb,
    .view-active-layer {
      transition: none !important;
    }
  }

  @media (max-width: 540px) {
    .view-tab,
    .view-tab-mirror {
      padding: 0 16px;
      font-size: 0.84375rem;
    }
  }
</style>
