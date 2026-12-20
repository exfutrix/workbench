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
    opacity: 0.78;
    filter: drop-shadow(0 1px 4px rgba(8, 14, 28, 0.35));
  }

  :global(:root[data-wallpaper='on']) .icon-btn:hover,
  :global(:root[data-wallpaper='on']) .icon-btn:focus-visible {
    opacity: 1;
    background: oklch(1 0 0 / 0.16);
  }

  @media (max-width: 540px) {
    .topbar-actions {
      top: 14px;
      right: 14px;
    }
  }
</style>
