<script lang="ts">
  import Cloud from 'lucide-svelte/icons/cloud';
  import { fadeSoft, popSoft } from '$lib/motion';
  import { focusTrap } from '$lib/focusTrap';
  import { store } from '$lib/store.svelte';
  import type { SyncResolution } from '$lib/types';

  interface Props {
    onResolve: (resolution: SyncResolution) => void;
    onCancel: () => void;
  }

  let { onResolve, onCancel }: Props = $props();

  function fmtTime(ts: number): string {
    if (!ts) return '未知时间';
    const d = new Date(ts);
    return d.toLocaleString('zh-CN', { hour12: false });
  }
</script>

{#if store.syncConflict}
  {@const sum = store.syncConflict.summary}
  <div
    class="modal-backdrop"
    role="presentation"
    transition:fadeSoft={{ duration: 220 }}
    onclick={(e) => {
      if (e.target === e.currentTarget) onCancel();
    }}
  >
    <div
      class="modal-card conflict-card"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="conflict-title"
      use:focusTrap
      transition:popSoft={{ duration: 240, y: -4, scale: 0.97 }}
    >
      <div class="modal-header">
        <div class="conflict-head">
          <Cloud size={18} strokeWidth={1.75} />
          <h2 id="conflict-title" class="modal-title">检测到双端同步冲突</h2>
        </div>
      </div>

      <p class="conflict-desc">
        本地与云端 Gist 均存在未同步变更。为避免误覆盖数据，请选择本次同步策略：
      </p>

      <div class="compare-grid">
        <div class="compare-col">
          <span class="col-label">本地设备</span>
          <span class="col-time mono">{fmtTime(sum.localUpdatedAt)}</span>
          <dl>
            <div><dt>分组</dt><dd class="mono">{sum.localCounts.groups}</dd></div>
            <div><dt>链接</dt><dd class="mono">{sum.localCounts.shortcuts}</dd></div>
            <div><dt>待办</dt><dd class="mono">{sum.localCounts.todos}</dd></div>
            <div><dt>片段</dt><dd class="mono">{sum.localCounts.snippets}</dd></div>
          </dl>
        </div>

        <div class="compare-col is-remote">
          <span class="col-label">云端 Gist</span>
          <span class="col-time mono">{fmtTime(sum.remoteUpdatedAt)}</span>
          <dl>
            <div><dt>分组</dt><dd class="mono">{sum.remoteCounts.groups}</dd></div>
            <div><dt>链接</dt><dd class="mono">{sum.remoteCounts.shortcuts}</dd></div>
            <div><dt>待办</dt><dd class="mono">{sum.remoteCounts.todos}</dd></div>
            <div><dt>片段</dt><dd class="mono">{sum.remoteCounts.snippets}</dd></div>
          </dl>
        </div>
      </div>

      <div class="conflict-actions">
        <button
          type="button"
          class="btn btn-primary"
          disabled={store.syncBusy}
          onclick={() => onResolve('smart-merge')}
        >
          智能合并（按 ID 去重保留较新条目）
        </button>
        <button
          type="button"
          class="btn"
          disabled={store.syncBusy}
          onclick={() => onResolve('pull-overwrite')}
        >
          拉取云端覆盖本地（自动先存一份本地快照）
        </button>
        <button
          type="button"
          class="btn"
          disabled={store.syncBusy}
          onclick={() => onResolve('push-overwrite')}
        >
          以本地覆盖云端
        </button>
        <button type="button" class="btn btn-ghost" onclick={onCancel}>
          暂不处理
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .conflict-card {
    max-width: 480px;
  }

  .conflict-head {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--accent);
  }

  .conflict-desc {
    margin: 0 0 14px;
    font-size: 0.84375rem;
    line-height: 1.55;
    color: var(--fg-secondary);
  }

  .compare-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin-bottom: 18px;
  }

  .compare-col {
    padding: 12px;
    border-radius: 12px;
    background: var(--bg-canvas);
    border: 1px solid var(--border-hairline);
  }

  .compare-col.is-remote {
    border-color: var(--accent-soft);
  }

  .col-label {
    display: block;
    font-size: 0.78125rem;
    font-weight: 600;
    color: var(--fg-primary);
  }

  .col-time {
    display: block;
    font-size: 0.6875rem;
    color: var(--fg-muted);
    margin: 3px 0 10px;
  }

  dl {
    margin: 0;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
    font-size: 0.75rem;
  }

  dl > div {
    display: flex;
    justify-content: space-between;
    padding: 4px 6px;
    border-radius: 6px;
    background: var(--bg-surface);
  }

  dt {
    color: var(--fg-muted);
  }

  dd {
    margin: 0;
    font-weight: 600;
    color: var(--fg-primary);
  }

  .conflict-actions {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
</style>
