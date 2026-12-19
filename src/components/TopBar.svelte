<script lang="ts">
  import Focus from 'lucide-svelte/icons/focus';
  import Settings2 from 'lucide-svelte/icons/settings-2';
  import { store } from '$lib/store.svelte';

  interface Props {
    onOpenSettings: () => void;
  }

  let { onOpenSettings }: Props = $props();
</script>

<header class="topbar" class:is-focus={store.data.settings.focusMode}>
  <div class="topbar-spacer" aria-hidden="true"></div>

  {#if store.data.settings.focusMode}
    <div class="focus-indicator">禅意专注态 · 按 Esc 或 Z 返回</div>
  {:else}
    <div aria-hidden="true"></div>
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
    min-height: 36px;
  }

  .topbar-spacer {
    min-width: 1px;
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
    color: var(--fg-primary);
    opacity: 0.45;
    transition: opacity var(--dur-mid) var(--ease-out),
      background-color var(--dur-mid) var(--ease-out),
      color var(--dur-mid) var(--ease-out),
      transform 120ms var(--ease-out);
  }

  .icon-btn:hover,
  .icon-btn:focus-visible {
    opacity: 1;
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  .icon-btn:active {
    transform: scale(0.96);
  }

  .icon-btn[aria-pressed='true'] {
    opacity: 1;
    background: var(--accent-soft);
    color: var(--accent);
  }

  @media (max-width: 640px) {
    .focus-indicator {
      font-size: 0.75rem;
    }
  }
</style>
