<script lang="ts">
  import Focus from 'lucide-svelte/icons/focus';
  import Settings2 from 'lucide-svelte/icons/settings-2';
  import { store } from '$lib/store.svelte';

  interface Props {
    mode?: 'launcher' | 'workspace' | 'focus';
    launchpadOpen?: boolean;
    showHomeButton?: boolean;
    onGoHome?: () => void;
    onToggleLaunchpad?: () => void;
    onOpenWorkspace?: () => void;
    onToggleFocus?: () => void;
    onOpenSettings: () => void;
  }

  let {
    mode = 'workspace',
    launchpadOpen = false,
    showHomeButton = false,
    onGoHome,
    onToggleLaunchpad,
    onOpenWorkspace,
    onToggleFocus,
    onOpenSettings,
  }: Props = $props();
</script>

{#if mode === 'launcher'}
  <!-- 启动页右下角极简收敛控制组：默认仅显现齿轮剪影，悬停/聚焦柔滑展开其余入口 -->
  <div
    class="corner-actions"
    class:is-auto-hide={Boolean(store.data.settings.hideCornerIcons)}
    class:is-expanded={launchpadOpen}
    aria-label="快捷控制"
  >
    <div class="corner-secondary">
      <button
        type="button"
        class="corner-btn dock-launchpad-btn"
        class:is-active={launchpadOpen}
        title={launchpadOpen ? '收起全部应用 (Esc)' : '全部应用与分组 (G)'}
        aria-label="全部应用与分组"
        aria-expanded={launchpadOpen}
        onclick={() => onToggleLaunchpad?.()}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <rect x="4" y="4" width="6.5" height="6.5" rx="1.6" />
          <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6" />
          <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6" />
          <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6" />
        </svg>
      </button>
      <button
        type="button"
        class="corner-btn dock-workspace-btn"
        title="工作台 (2)"
        aria-label="进入工作台"
        onclick={() => onOpenWorkspace?.()}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <rect x="3.5" y="4" width="7" height="7.5" rx="1.6" />
          <rect x="3.5" y="14.5" width="7" height="5.5" rx="1.6" />
          <rect x="13.5" y="4" width="7" height="16" rx="1.6" />
        </svg>
      </button>
      <button
        type="button"
        class="corner-btn dock-focus-btn"
        title="进入专注态 (Z)"
        aria-label="进入专注态"
        aria-pressed={store.data.settings.focusMode}
        onclick={() => (onToggleFocus ? onToggleFocus() : store.toggleFocusMode())}
      >
        <Focus size={16} strokeWidth={1.65} />
      </button>
    </div>
    <button
      type="button"
      class="corner-btn dock-settings-btn"
      title="偏好设置"
      aria-label="打开偏好设置"
      onclick={onOpenSettings}
    >
      <Settings2 size={16} strokeWidth={1.65} />
    </button>
  </div>
{:else}
  <!-- 工作台与专注态：独立视口右上角固定层 -->
  <div class="topbar-actions" aria-label="快捷控制">
    {#if showHomeButton}
      <button
        type="button"
        class="icon-btn"
        title="返回桌面 (1)"
        aria-label="返回启动页"
        onclick={() => onGoHome?.()}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M3 10.5 12 3l9 7.5" />
          <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
        </svg>
      </button>
    {/if}
    <button
      type="button"
      class="icon-btn"
      title={store.data.settings.focusMode ? '退出专注态 (Z)' : '进入专注态 (Z)'}
      aria-label={store.data.settings.focusMode ? '退出专注态' : '进入专注态'}
      aria-pressed={store.data.settings.focusMode}
      onclick={() => (onToggleFocus ? onToggleFocus() : store.toggleFocusMode())}
    >
      <Focus size={16} strokeWidth={1.75} />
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
{/if}

<style>
  .corner-actions {
    position: fixed;
    right: 22px;
    bottom: 20px;
    z-index: 60;
    width: auto;
    padding: 10px;
    margin: -10px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    transition: opacity 220ms cubic-bezier(0.22, 1, 0.36, 1);
    animation: corner-micro-shift 280ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
  }

  .corner-secondary {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    opacity: 0;
    transform: translate3d(8px, 0, 0);
    transition:
      opacity 200ms cubic-bezier(0.22, 1, 0.36, 1),
      transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .corner-actions:hover .corner-secondary,
  .corner-actions:focus-within .corner-secondary,
  .corner-actions.is-expanded .corner-secondary {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }

  .corner-actions.is-auto-hide {
    opacity: 0;
  }

  .corner-actions.is-auto-hide:hover,
  .corner-actions.is-auto-hide:focus-within,
  .corner-actions.is-auto-hide.is-expanded {
    opacity: 1;
  }

  @keyframes corner-micro-shift {
    from {
      transform: translate3d(12px, 0, 0);
    }
    to {
      transform: translate3d(0, 0, 0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .corner-actions {
      animation: none !important;
    }
  }

  .corner-btn {
    width: 34px;
    height: 34px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 10px;
    border: none;
    background: transparent;
    color: var(--fg-primary);
    opacity: 0.48;
    transition:
      opacity 180ms var(--ease-smooth),
      background-color 180ms var(--ease-smooth),
      color 180ms var(--ease-smooth),
      transform 140ms var(--ease-smooth);
  }

  :global(:root[data-theme='dark']) .corner-btn {
    opacity: 0.54;
  }

  :global(:root[data-wallpaper='on']) .corner-btn {
    color: var(--fg-on-wallpaper);
    opacity: 0.56;
    filter: drop-shadow(0 1px 6px rgba(0, 0, 0, 0.32));
  }

  :global(:root[data-wallpaper='on'][data-wallpaper-tone='light']) .corner-btn {
    filter: drop-shadow(0 1px 4px rgba(255, 255, 255, 0.36));
  }

  .corner-btn:hover,
  .corner-btn:focus-visible,
  .corner-btn.is-active {
    opacity: 1;
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  :global(:root[data-wallpaper='on']) .corner-btn:hover,
  :global(:root[data-wallpaper='on']) .corner-btn:focus-visible,
  :global(:root[data-wallpaper='on']) .corner-btn.is-active {
    opacity: 1;
    color: var(--fg-on-wallpaper);
    background: oklch(1 0 0 / 0.16);
  }

  :global(:root[data-wallpaper='on'][data-wallpaper-tone='light']) .corner-btn:hover,
  :global(:root[data-wallpaper='on'][data-wallpaper-tone='light']) .corner-btn:focus-visible,
  :global(:root[data-wallpaper='on'][data-wallpaper-tone='light']) .corner-btn.is-active {
    background: oklch(0 0 0 / 0.08);
  }

  .corner-btn:active {
    transform: scale(0.95);
  }

  @media (max-width: 820px) {
    .corner-actions {
      top: 14px;
      right: 14px;
      bottom: auto;
    }
  }

  .topbar-actions {
    position: fixed;
    top: 18px;
    right: 24px;
    z-index: 60;
    width: auto;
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
    color: var(--fg-primary);
    opacity: 0.45;
    transition: opacity var(--dur-mid) var(--ease-smooth),
      background-color var(--dur-mid) var(--ease-smooth),
      color var(--dur-mid) var(--ease-smooth),
      transform 120ms var(--ease-smooth);
  }

  .icon-btn:hover,
  .icon-btn:focus-visible {
    opacity: 1;
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  .icon-btn:active {
    transform: scale(0.975);
  }

  .icon-btn[aria-pressed='true'] {
    opacity: 1;
    background: var(--accent-soft);
    color: var(--accent);
  }

  :global(:root[data-wallpaper='on']) .icon-btn {
    color: var(--fg-on-wallpaper);
    opacity: 0.86;
    background: rgba(10, 16, 30, 0.20);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border-color: oklch(1 0 0 / 0.16);
  }

  :global(:root[data-wallpaper='on']) .icon-btn:hover,
  :global(:root[data-wallpaper='on']) .icon-btn:focus-visible {
    opacity: 1;
    background: rgba(10, 16, 30, 0.34);
  }

  :global(:root[data-wallpaper='on'][data-wallpaper-tone='light']) .icon-btn {
    color: var(--fg-on-wallpaper);
    background: oklch(1 0 0 / 0.42);
    border-color: oklch(1 0 0 / 0.56);
    box-shadow: 0 2px 10px -4px rgba(15, 23, 42, 0.14);
  }

  :global(:root[data-wallpaper='on'][data-wallpaper-tone='light']) .icon-btn:hover,
  :global(:root[data-wallpaper='on'][data-wallpaper-tone='light']) .icon-btn:focus-visible {
    background: oklch(1 0 0 / 0.68);
  }

  @media (max-width: 540px) {
    .topbar-actions {
      top: 14px;
      right: 14px;
    }
  }
</style>
