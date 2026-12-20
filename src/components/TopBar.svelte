<script lang="ts">
  import Focus from 'lucide-svelte/icons/focus';
  import Settings2 from 'lucide-svelte/icons/settings-2';
  import { store } from '$lib/store.svelte';

  interface Props {
    onOpenSettings: () => void;
  }

  let { onOpenSettings }: Props = $props();
</script>

<!-- 独立视口右上角固定层：脱离一切带 transform 的容器，零抖动零闪跳 -->
<div class="topbar-actions" aria-label="快捷控制">
  <button
    type="button"
    class="icon-btn"
    title={store.data.settings.focusMode ? '退出专注态 (Z)' : '进入专注态 (Z)'}
    aria-label={store.data.settings.focusMode ? '退出专注态' : '进入专注态'}
    aria-pressed={store.data.settings.focusMode}
    onclick={() => store.toggleFocusMode()}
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

<style>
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
