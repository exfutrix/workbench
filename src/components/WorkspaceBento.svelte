<script lang="ts">
  import Flag from 'lucide-svelte/icons/flag';
  import Check from 'lucide-svelte/icons/check';
  import Plus from 'lucide-svelte/icons/plus';
  import Trash2 from 'lucide-svelte/icons/trash-2';
  import Copy from 'lucide-svelte/icons/copy';
  import Send from 'lucide-svelte/icons/send';
  import ChevronDown from 'lucide-svelte/icons/chevron-down';
  import ChevronRight from 'lucide-svelte/icons/chevron-right';
  import ExternalLink from 'lucide-svelte/icons/external-link';
  import Server from 'lucide-svelte/icons/server';
  import { store } from '$lib/store.svelte';
  import ViewSwitcher from './ViewSwitcher.svelte';

  interface Props {
    onEditMilestone: () => void;
  }

  let { onEditMilestone }: Props = $props();

  let newTodo = $state('');
  let snippetLabel = $state('');
  let snippetCmd = $state('');

  let milestoneStats = $derived.by(() => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const target = new Date(`${store.data.milestone.targetDate}T00:00:00`).getTime();
    const start = new Date(`${store.data.milestone.startDate}T00:00:00`).getTime();
    const remaining = Number.isNaN(target)
      ? 0
      : Math.ceil((target - today) / 86_400_000);
    const totalSpan = Math.max(1, target - start);
    const elapsed = Math.max(0, today - start);
    const pct = Math.min(100, Math.max(4, Math.round((elapsed / totalSpan) * 100)));
    return { remaining, pct };
  });

  let doneCount = $derived(store.data.todos.filter((t) => t.done).length);
  let projectLinks = $derived(
    store.data.shortcuts.filter((s) => s.groupId === 'dev' || s.altUrl)
  );

  function submitTodo(e: SubmitEvent) {
    e.preventDefault();
    if (!newTodo.trim()) return;
    store.addTodo(newTodo);
    newTodo = '';
  }

  function submitSnippet(e: SubmitEvent) {
    e.preventDefault();
    if (!snippetCmd.trim()) return;
    store.addSnippet(snippetLabel, snippetCmd);
    snippetLabel = '';
    snippetCmd = '';
  }
</script>

<div class="workspace-view">
  <div class="workspace-switcher">
    <ViewSwitcher compact />
  </div>

  <section class="bento" aria-label="个人工作台">
  <!-- 卡片 1：项目封板里程碑 -->
  <article class="card card-milestone">
    <div class="card-head">
      <div class="card-title-row">
        <Flag size={15} strokeWidth={1.75} />
        <h2>项目里程碑</h2>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" onclick={onEditMilestone}>
        修改
      </button>
    </div>

    <div class="milestone-body">
      <div class="milestone-number tabular">
        {Math.abs(milestoneStats.remaining)}
        <span class="milestone-unit">
          {milestoneStats.remaining >= 0 ? '天后' : '天前'}
        </span>
      </div>
      <div class="milestone-meta">
        <strong>{store.data.milestone.title}</strong>
        <span class="mono">{store.data.milestone.targetDate}</span>
      </div>
    </div>

    <div class="progress-track" aria-label="里程碑进度">
      <div class="progress-fill" style:width={`${milestoneStats.pct}%`}></div>
    </div>
  </article>

  <!-- 卡片 2：今日重点待办（零横向滚动条 + Obsidian 显式导出） -->
  <article class="card card-todos">
    <div class="card-head">
      <div class="card-title-row">
        <h2>今日重点待办</h2>
        <span class="count-badge mono">
          {doneCount}/{store.data.todos.length}
        </span>
      </div>
      <button
        type="button"
        class="btn btn-sm"
        onclick={() => store.sendTodosToObsidian()}
        title="通过 obsidian://advanced-uri 追加到日记"
      >
        <Send size={13} strokeWidth={1.75} />
        <span>发送至 Obsidian</span>
      </button>
    </div>

    <form class="inline-form" onsubmit={submitTodo}>
      <input
        type="text"
        class="field-input todo-input"
        placeholder="添加重点待办，按回车保存..."
        bind:value={newTodo}
      />
      <button type="submit" class="btn btn-primary btn-sm" aria-label="添加待办">
        <Plus size={14} strokeWidth={1.75} />
      </button>
    </form>

    <ul class="todo-list">
      {#if store.data.todos.length === 0}
        <li class="empty-hint">今天还没有待办，先记下一件最重要的事。</li>
      {:else}
        {#each store.data.todos as todo (todo.id)}
          <li class="todo-item" class:done={todo.done}>
            <button
              type="button"
              class="todo-check"
              aria-label={todo.done ? '标记未完成' : '标记已完成'}
              aria-pressed={todo.done}
              onclick={() => store.toggleTodo(todo.id)}
            >
              {#if todo.done}
                <Check size={12} strokeWidth={2.5} />
              {/if}
            </button>
            <span class="todo-text">{todo.text}</span>
            <button
              type="button"
              class="row-del"
              aria-label="删除待办"
              onclick={() => store.deleteTodo(todo.id)}
            >
              <Trash2 size={14} strokeWidth={1.75} />
            </button>
          </li>
        {/each}
      {/if}
    </ul>
  </article>

  <!-- 卡片 3：高频命令与 Prompt 片段库 -->
  <article class="card card-snippets">
    <div class="card-head">
      <div class="card-title-row">
        <h2>高频命令与 Prompt 片段</h2>
      </div>
      <span class="muted-meta mono">{store.data.snippets.length} 条</span>
    </div>

    <ul class="snippet-list">
      {#each store.data.snippets as sn (sn.id)}
        <li class="snippet-row">
          <div class="snippet-info">
            <span class="snippet-label">{sn.label}</span>
            <code class="snippet-code mono">{sn.command}</code>
          </div>
          <div class="snippet-actions">
            <button
              type="button"
              class="icon-action"
              title="复制片段"
              aria-label={`复制 ${sn.label}`}
              onclick={() => store.copyText(sn.command, `已复制：${sn.label}`)}
            >
              <Copy size={14} strokeWidth={1.75} />
            </button>
            <button
              type="button"
              class="icon-action danger"
              title="删除片段"
              aria-label={`删除 ${sn.label}`}
              onclick={() => store.deleteSnippet(sn.id)}
            >
              <Trash2 size={14} strokeWidth={1.75} />
            </button>
          </div>
        </li>
      {/each}
    </ul>

    <form class="snippet-form" onsubmit={submitSnippet}>
      <input
        type="text"
        class="field-input snippet-label-in"
        placeholder="标签（可选）"
        bind:value={snippetLabel}
      />
      <input
        type="text"
        class="field-input snippet-cmd-in mono"
        placeholder="新增命令或 Prompt 片段..."
        bind:value={snippetCmd}
      />
      <button type="submit" class="btn btn-sm" aria-label="添加片段">
        <Plus size={14} strokeWidth={1.75} />
      </button>
    </form>
  </article>

  <!-- 卡片 4：项目与服务快切（轻量可折叠） -->
  <article class="card card-services">
    <div class="card-head">
      <button
        type="button"
        class="collapse-trigger"
        aria-expanded={!store.data.settings.servicePanelCollapsed}
        onclick={() => store.toggleServicePanel()}
      >
        {#if store.data.settings.servicePanelCollapsed}
          <ChevronRight size={15} strokeWidth={1.75} />
        {:else}
          <ChevronDown size={15} strokeWidth={1.75} />
        {/if}
        <Server size={14} strokeWidth={1.75} />
        <h2>项目与服务快切</h2>
      </button>
    </div>

    {#if !store.data.settings.servicePanelCollapsed}
      <p class="service-note">主地址 / 备用开发地址一键切换</p>
      <ul class="service-list">
        {#each projectLinks as item (item.id)}
          <li class="service-row">
            <div class="service-name">
              <span class="status-dot" aria-hidden="true"></span>
              <span>{item.title}</span>
            </div>
            <div class="service-links">
              <button
                type="button"
                class="chip-link"
                onclick={() => store.openUrl(item.url, { newTab: true, shortcutId: item.id })}
              >
                主地址
                <ExternalLink size={11} strokeWidth={1.75} />
              </button>
              {#if item.altUrl}
                <button
                  type="button"
                  class="chip-link alt"
                  onclick={() => store.openUrl(item.altUrl!, { newTab: true, shortcutId: item.id })}
                >
                  备用地址
                  <ExternalLink size={11} strokeWidth={1.75} />
                </button>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  </article>
  </section>
</div>

<style>
  .workspace-view {
    width: 100%;
    max-width: 1060px;
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .workspace-switcher {
    margin-bottom: 22px;
    display: flex;
    justify-content: center;
  }

  .bento {
    width: 100%;
    max-width: 1060px;
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: 18px;
    align-items: stretch;
  }

  .card {
    display: flex;
    flex-direction: column;
    background: var(--bg-surface);
    border: 1px solid var(--card-border);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
    padding: 24px 26px;
    min-width: 0;
  }

  .card-milestone {
    grid-column: span 5;
  }

  .card-todos {
    grid-column: span 7;
    overflow-x: hidden;
  }

  .card-snippets {
    grid-column: span 7;
  }

  .card-services {
    grid-column: span 5;
  }

  .card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 16px;
  }

  .card-title-row {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--fg-primary);
  }

  h2 {
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 600;
    letter-spacing: -0.01em;
  }

  .btn-sm {
    height: 30px;
    padding: 0 10px;
    font-size: 0.78125rem;
    border-radius: 8px;
  }

  .count-badge,
  .muted-meta {
    font-size: 0.75rem;
    color: var(--fg-muted);
  }

  /* Milestone */
  .milestone-body {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 18px;
  }

  .milestone-number {
    font-family: var(--font-serif);
    font-size: 3.25rem;
    font-weight: 500;
    line-height: 1;
    color: var(--fg-primary);
  }

  .milestone-unit {
    font-family: var(--font-sans);
    font-size: 0.875rem;
    font-weight: 500;
    color: var(--fg-muted);
    margin-left: 4px;
  }

  .milestone-meta {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
    font-size: 0.8125rem;
    color: var(--fg-secondary);
  }

  .progress-track {
    margin-top: auto;
    width: 100%;
    height: 3px;
    border-radius: 999px;
    background: var(--bg-subtle);
    overflow: hidden;
  }

  .progress-fill {
    height: 100%;
    background: var(--accent);
    border-radius: 999px;
  }

  /* Todos（严格零横向滚动条） */
  .inline-form {
    display: flex;
    gap: 8px;
    margin-bottom: 12px;
  }

  .todo-input {
    flex: 1;
    min-width: 0;
    height: 36px;
    font-size: 0.84375rem;
    background: var(--bg-subtle);
    border-color: transparent;
  }

  .todo-list {
    flex: 1;
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 240px;
    overflow-y: auto;
    overflow-x: hidden;
  }

  .todo-item {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 10px;
    border-radius: 10px;
    border: none;
    min-width: 0;
    transition: background-color var(--dur-mid) var(--ease-out);
  }

  .todo-item:hover {
    background: var(--list-row-hover);
  }

  .todo-check {
    width: 18px;
    height: 18px;
    flex-shrink: 0;
    border-radius: 5px;
    border: 1.5px solid var(--border-strong);
    background: transparent;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--accent-fg);
    padding: 0;
  }

  .todo-item.done .todo-check {
    background: var(--accent);
    border-color: var(--accent);
  }

  .todo-text {
    flex: 1;
    min-width: 0;
    font-size: 0.875rem;
    color: var(--fg-primary);
    overflow-wrap: anywhere;
  }

  .todo-item.done .todo-text {
    color: var(--fg-muted);
    text-decoration: line-through;
  }

  .row-del {
    opacity: 0;
    border: none;
    background: transparent;
    color: var(--fg-muted);
    padding: 4px;
    border-radius: 6px;
    display: inline-flex;
    transition: opacity var(--dur-mid) var(--ease-out),
      color var(--dur-mid) var(--ease-out);
  }

  .todo-item:hover .row-del,
  .todo-item:focus-within .row-del {
    opacity: 1;
  }

  .row-del:hover {
    color: var(--danger);
  }

  .empty-hint {
    padding: 16px 8px;
    text-align: center;
    color: var(--fg-muted);
    font-size: 0.8125rem;
  }

  /* Snippets（无套娃灰框：透明行 + 发丝分割线） */
  .snippet-list {
    flex: 1;
    list-style: none;
    margin: 0 0 16px;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0;
  }

  .snippet-row {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 11px 10px;
    border-radius: 10px;
    background: transparent;
    border: none;
    min-width: 0;
    transition: background-color var(--dur-mid) var(--ease-out);
  }

  .snippet-row::after {
    content: '';
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 0;
    height: 1px;
    background: var(--list-divider);
    pointer-events: none;
  }

  .snippet-row:last-child::after,
  .snippet-row:hover::after {
    opacity: 0;
  }

  .snippet-row:hover {
    background: var(--list-row-hover);
  }

  .snippet-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .snippet-label {
    font-size: 0.75rem;
    color: var(--fg-muted);
    font-weight: 500;
  }

  .snippet-code {
    font-size: 0.8125rem;
    color: var(--fg-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .snippet-actions {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .icon-action {
    width: 28px;
    height: 28px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: var(--fg-secondary);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background-color var(--dur-mid) var(--ease-out),
      color var(--dur-mid) var(--ease-out);
  }

  .icon-action:hover {
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  .icon-action.danger:hover {
    color: var(--danger);
    background: var(--danger-soft);
  }

  .snippet-form {
    display: flex;
    gap: 8px;
  }

  .snippet-label-in {
    width: 112px;
    flex-shrink: 0;
    height: 36px;
    font-size: 0.8125rem;
    background: var(--bg-subtle);
    border-color: transparent;
  }

  .snippet-cmd-in {
    flex: 1;
    min-width: 0;
    height: 36px;
    font-size: 0.8125rem;
    background: var(--bg-subtle);
    border-color: transparent;
  }

  /* Services quick switch card（无套娃灰框：透明行 + 发丝分割线） */
  .collapse-trigger {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border: none;
    background: transparent;
    color: var(--fg-primary);
    padding: 0;
  }

  .service-note {
    margin: 0 0 10px;
    font-size: 0.78125rem;
    line-height: 1.5;
    color: var(--fg-muted);
  }

  .service-list {
    flex: 1;
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0;
  }

  .service-row {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 11px 10px;
    border-radius: 10px;
    border: none;
    background: transparent;
    transition: background-color var(--dur-mid) var(--ease-out);
  }

  .service-row::after {
    content: '';
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 0;
    height: 1px;
    background: var(--list-divider);
    pointer-events: none;
  }

  .service-row:last-child::after,
  .service-row:hover::after {
    opacity: 0;
  }

  .service-row:hover {
    background: var(--list-row-hover);
  }

  .service-name {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 0.8125rem;
    font-weight: 500;
    min-width: 0;
  }

  .status-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--fg-muted);
    opacity: 0.65;
    flex-shrink: 0;
  }

  .service-links {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex-shrink: 0;
  }

  .chip-link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 24px;
    padding: 0 8px;
    border-radius: 6px;
    border: 1px solid var(--border-hairline);
    background: transparent;
    color: var(--fg-secondary);
    font-size: 0.71875rem;
    font-weight: 500;
    transition: border-color var(--dur-mid) var(--ease-out),
      color var(--dur-mid) var(--ease-out);
  }

  .chip-link:hover {
    border-color: var(--accent);
    color: var(--accent);
  }

  .chip-link.alt {
    color: var(--accent);
    background: var(--accent-soft);
    border-color: transparent;
  }

  @media (max-width: 900px) {
    .card-milestone,
    .card-todos,
    .card-snippets,
    .card-services {
      grid-column: span 12;
    }

    .snippet-form {
      flex-wrap: wrap;
    }

    .snippet-label-in {
      width: 100%;
    }
  }
</style>
