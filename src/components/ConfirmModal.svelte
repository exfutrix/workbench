<script lang="ts">
  import { fadeSoft, popSoft } from '$lib/motion';
  import { focusTrap } from '$lib/focusTrap';

  interface Props {
    open: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    danger?: boolean;
    onConfirm: () => void;
    onCancel: () => void;
  }

  let {
    open,
    title,
    message,
    confirmLabel = '确认',
    danger = false,
    onConfirm,
    onCancel,
  }: Props = $props();
</script>

{#if open}
  <div
    class="modal-backdrop"
    role="presentation"
    transition:fadeSoft={{ duration: 220 }}
    onclick={(e) => {
      if (e.target === e.currentTarget) onCancel();
    }}
  >
    <div
      class="modal-card confirm-card"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
      use:focusTrap
      transition:popSoft={{ duration: 240, y: -4, scale: 0.97 }}
    >
      <h2 id="confirm-title" class="modal-title">{title}</h2>
      <p class="confirm-msg">{message}</p>
      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" onclick={onCancel}>取消</button>
        <button
          type="button"
          class="btn"
          class:btn-primary={!danger}
          class:btn-danger={danger}
          onclick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .confirm-card {
    max-width: 380px;
  }

  .confirm-msg {
    margin: 12px 0 0;
    font-size: 0.875rem;
    line-height: 1.55;
    color: var(--fg-secondary);
  }
</style>
