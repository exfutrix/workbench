<script lang="ts">
  import X from 'lucide-svelte/icons/x';
  import { fadeSoft, popSoft } from '$lib/motion';
  import { focusTrap } from '$lib/focusTrap';
  import { store } from '$lib/store.svelte';

  interface Props {
    open: boolean;
    onClose: () => void;
  }

  let { open, onClose }: Props = $props();

  let title = $state('');
  let targetDate = $state('');

  $effect(() => {
    if (open) {
      title = store.data.milestone.title;
      targetDate = store.data.milestone.targetDate;
    }
  });

  function handleSubmit(e: SubmitEvent) {
    e.preventDefault();
    store.updateMilestone(title, targetDate);
    onClose();
  }
</script>

{#if open}
  <div
    class="modal-backdrop"
    role="presentation"
    transition:fadeSoft={{ duration: 220 }}
    onclick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div
      class="modal-card"
      role="dialog"
      aria-modal="true"
      aria-labelledby="milestone-modal-title"
      use:focusTrap
      transition:popSoft={{ duration: 240, y: -4, scale: 0.97 }}
    >
      <div class="modal-header">
        <h2 id="milestone-modal-title" class="modal-title">编辑里程碑倒计时</h2>
        <button type="button" class="btn btn-ghost close-btn" onclick={onClose} aria-label="关闭">
          <X size={16} strokeWidth={1.75} />
        </button>
      </div>

      <form onsubmit={handleSubmit}>
        <div class="field">
          <label class="field-label" for="ms-title">里程碑名称</label>
          <input
            id="ms-title"
            class="field-input"
            type="text"
            placeholder="例如：封板 / 上线"
            bind:value={title}
            required
          />
        </div>
        <div class="field">
          <label class="field-label" for="ms-date">目标日期</label>
          <input
            id="ms-date"
            class="field-input mono"
            type="date"
            bind:value={targetDate}
            required
          />
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" onclick={onClose}>取消</button>
          <button type="submit" class="btn btn-primary">保存</button>
        </div>
      </form>
    </div>
  </div>
{/if}

<style>
  .close-btn {
    width: 30px;
    height: 30px;
    padding: 0;
  }
</style>
