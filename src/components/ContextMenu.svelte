<script lang="ts">
  import type { ContextMenuAction } from '$lib/types';

  interface Props {
    open: boolean;
    x: number;
    y: number;
    actions: ContextMenuAction[];
    onClose: () => void;
  }

  let { open, x, y, actions, onClose }: Props = $props();

  let menuEl = $state<HTMLDivElement | null>(null);
  let posX = $state(0);
  let posY = $state(0);

  $effect(() => {
    if (open) {
      posX = x;
      posY = y;
      queueMicrotask(() => {
        if (!menuEl) return;
        const rect = menuEl.getBoundingClientRect();
        const maxX = window.innerWidth - rect.width - 12;
        const maxY = window.innerHeight - rect.height - 12;
        posX = Math.max(12, Math.min(x, maxX));
        posY = Math.max(12, Math.min(y, maxY));
      });
    }
  });
</script>

{#if open}
  <div
    class="ctx-backdrop"
    role="presentation"
    onclick={onClose}
    oncontextmenu={(e) => {
      e.preventDefault();
      onClose();
    }}
  >
    <div
      bind:this={menuEl}
      class="ctx-menu"
      role="menu"
      style:left={`${posX}px`}
      style:top={`${posY}px`}
    >
      {#each actions as act (act.id)}
        {#if act.dividerBefore}
          <div class="ctx-divider" role="separator"></div>
        {/if}
        <button
          type="button"
          role="menuitem"
          class="ctx-item"
          class:danger={act.danger}
          disabled={act.disabled}
          onclick={() => {
            onClose();
            act.onSelect();
          }}
        >
          {act.label}
        </button>
      {/each}
    </div>
  </div>
{/if}

<style>
  .ctx-backdrop {
    position: fixed;
    inset: 0;
    z-index: 850;
  }

  .ctx-menu {
    position: fixed;
    min-width: 184px;
    padding: 5px;
    border-radius: 12px;
    background: var(--bg-elevated);
    border: 1px solid var(--border-strong);
    box-shadow: var(--shadow-float);
    animation: ctx-in 120ms var(--ease-out);
  }

  .ctx-item {
    width: 100%;
    height: 32px;
    padding: 0 10px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--fg-primary);
    font-size: 0.8125rem;
    font-weight: 500;
    text-align: left;
    display: flex;
    align-items: center;
    transition: background-color 100ms var(--ease-out);
  }

  .ctx-item:hover:not(:disabled) {
    background: var(--bg-subtle);
  }

  .ctx-item.danger {
    color: var(--danger);
  }

  .ctx-item.danger:hover:not(:disabled) {
    background: var(--danger-soft);
  }

  .ctx-item:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .ctx-divider {
    height: 1px;
    margin: 4px 6px;
    background: var(--border-hairline);
  }

  @keyframes ctx-in {
    from {
      opacity: 0;
      transform: scale(0.96);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }
</style>
