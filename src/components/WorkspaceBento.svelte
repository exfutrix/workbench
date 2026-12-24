<script lang="ts">
  import { tick } from 'svelte';
  import Flag from 'lucide-svelte/icons/flag';
  import Check from 'lucide-svelte/icons/check';
  import Plus from 'lucide-svelte/icons/plus';
  import Trash2 from 'lucide-svelte/icons/trash-2';
  import Copy from 'lucide-svelte/icons/copy';
  import Send from 'lucide-svelte/icons/send';
  import Server from 'lucide-svelte/icons/server';
  import FileText from 'lucide-svelte/icons/file-text';
  import Pencil from 'lucide-svelte/icons/pencil';
  import ArrowUpRight from 'lucide-svelte/icons/arrow-up-right';
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import Terminal from 'lucide-svelte/icons/terminal';
  import X from 'lucide-svelte/icons/x';
  import AppBrandIcon from './AppBrandIcon.svelte';
  import {
    fetchFeedBriefing,
    fetchGithub14DayActivity,
    isLocalServiceUrl,
    probeLocalServices,
    readCachedFeedBriefing,
    readCachedGithubActivity,
    readCachedServiceHealth,
    requestFeedOriginPermission,
    type FeedBriefing,
    type GithubActivitySummary,
    type ServiceHealth,
  } from '$lib/liveData';
  import { popSoft } from '$lib/motion';
  import { store } from '$lib/store.svelte';
  import type { SnippetItem, SnippetKind } from '$lib/types';

  interface Props {
    onEditMilestone: () => void;
  }

  type SnippetFilter = 'all' | SnippetKind;

  let { onEditMilestone }: Props = $props();

  // 待办状态（默认隐藏输入框）
  let todoComposerOpen = $state(false);
  let newTodo = $state('');
  let todoInputEl = $state<HTMLInputElement | null>(null);

  // 草稿纸状态（防抖自动持久化 + 失焦/销毁冲刷）
  let scratchpadDraft = $state(store.data.scratchpad);
  let scratchpadFocused = $state(false);
  let scratchpadTimer: number | null = null;
  let scratchpadCopied = $state(false);
  let scratchpadCopyTimer: number | null = null;

  // 片段库状态（筛选 + 默认隐藏新增/编辑表单 + 行内复制闪现）
  let snippetFilter = $state<SnippetFilter>('all');
  let snippetComposerOpen = $state(false);
  let editingSnippetId = $state<string | null>(null);
  let snippetKind = $state<SnippetKind>('command');
  let snippetLabel = $state('');
  let snippetCmd = $state('');
  let snippetLabelEl = $state<HTMLInputElement | null>(null);
  let snippetCmdEl = $state<HTMLTextAreaElement | null>(null);
  let copiedSnippetId = $state<string | null>(null);
  let copiedTimer: number | null = null;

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
  let hasScratchpadText = $derived(scratchpadDraft.trim().length > 0);

  // 活数据状态（SWR 缓存瞬显 + 后台静默刷新）：本地服务探测 + GitHub 14 天热力 + 编辑风 RSS 简报
  let serviceTab = $state<'services' | 'briefing'>('services');
  let serviceHealth = $state<Record<string, ServiceHealth>>(readCachedServiceHealth());
  let probingServices = $state(false);
  let githubActivity = $state<GithubActivitySummary | null>(
    store.data.settings.githubUsername
      ? readCachedGithubActivity(store.data.settings.githubUsername)
      : null
  );
  let feedBriefing = $state<FeedBriefing | null>(
    store.data.settings.rssFeedUrl
      ? readCachedFeedBriefing(store.data.settings.rssFeedUrl)
      : null
  );
  let feedNeedsPermission = $state(false);
  let feedError = $state('');
  let feedLoading = $state(false);
  let probeController: AbortController | null = null;
  let feedController: AbortController | null = null;

  let projectLinks = $derived(
    store.data.shortcuts
      .filter((s) => s.groupId === 'dev' || Boolean(s.altUrl))
      .sort((a, b) => a.order - b.order)
  );

  let localServiceTargets = $derived.by(() =>
    projectLinks
      .map((item) => {
        const probeUrl = isLocalServiceUrl(item.altUrl)
          ? item.altUrl!
          : isLocalServiceUrl(item.url)
            ? item.url
            : null;
        return probeUrl ? { id: item.id, url: probeUrl } : null;
      })
      .filter((x): x is { id: string; url: string } => x !== null)
  );

  let localServiceIdSet = $derived(new Set(localServiceTargets.map((t) => t.id)));
  let localServiceTargetKey = $derived(
    localServiceTargets.map((t) => `${t.id}:${t.url}`).join('|')
  );

  async function runServiceProbe() {
    probeController?.abort();
    const targets = localServiceTargets;
    if (targets.length === 0) {
      serviceHealth = {};
      probingServices = false;
      return;
    }
    const ctrl = new AbortController();
    probeController = ctrl;
    probingServices = true;
    try {
      const res = await probeLocalServices(targets, ctrl.signal);
      if (ctrl.signal.aborted) return;
      serviceHealth = res;
    } finally {
      if (!ctrl.signal.aborted) {
        probingServices = false;
      }
    }
  }

  $effect(() => {
    const _key = localServiceTargetKey;
    void _key;
    void runServiceProbe();
    return () => {
      probeController?.abort();
    };
  });

  let lastGithubUser = '';
  $effect(() => {
    const username = (store.data.settings.githubUsername || '').trim();
    if (!username) {
      lastGithubUser = '';
      githubActivity = null;
      return;
    }
    if (lastGithubUser.toLowerCase() !== username.toLowerCase()) {
      githubActivity = readCachedGithubActivity(username);
      lastGithubUser = username;
    }
    const ctrl = new AbortController();
    void fetchGithub14DayActivity(username, ctrl.signal).then((summary) => {
      if (!ctrl.signal.aborted) {
        githubActivity = summary;
      }
    });
    return () => {
      ctrl.abort();
    };
  });

  async function runFeedFetch(feedUrl: string) {
    feedController?.abort();
    const clean = feedUrl.trim();
    if (!clean) {
      feedBriefing = null;
      feedNeedsPermission = false;
      feedError = '';
      feedLoading = false;
      return;
    }
    feedBriefing = readCachedFeedBriefing(clean) ?? feedBriefing;
    const ctrl = new AbortController();
    feedController = ctrl;
    feedLoading = true;
    feedError = '';
    try {
      const res = await fetchFeedBriefing(clean, ctrl.signal);
      if (ctrl.signal.aborted) return;
      feedNeedsPermission = Boolean(res.needsPermission);
      feedError = res.error || '';
      if (res.briefing) feedBriefing = res.briefing;
    } finally {
      if (!ctrl.signal.aborted) feedLoading = false;
    }
  }

  async function handleAuthorizeFeed() {
    const feedUrl = (store.data.settings.rssFeedUrl || '').trim();
    if (!feedUrl) return;
    const ok = await requestFeedOriginPermission(feedUrl);
    if (ok) {
      feedNeedsPermission = false;
      await runFeedFetch(feedUrl);
    }
  }

  $effect(() => {
    const feedUrl = (store.data.settings.rssFeedUrl || '').trim();
    void runFeedFetch(feedUrl);
    return () => {
      feedController?.abort();
    };
  });

  let filteredSnippets = $derived.by(() => {
    if (snippetFilter === 'all') return store.data.snippets;
    return store.data.snippets.filter((sn) => {
      const normalized: SnippetKind = sn.kind === 'prompt' ? 'prompt' : 'command';
      return normalized === snippetFilter;
    });
  });

  function formatHostHint(url: string, altUrl?: string): string {
    if (altUrl) {
      const portMatch = altUrl.match(/:(\d+)/);
      if (portMatch) return `:${portMatch[1]}`;
    }
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'obsidian:') return 'Vault';
      return parsed.hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  }

  // 同步外部存储变化（例如 Undo / Gist 同步拉取）到草稿纸
  $effect(() => {
    const ext = store.data.scratchpad;
    if (!scratchpadFocused && ext !== scratchpadDraft) {
      scratchpadDraft = ext;
    }
  });

  // 卸载前清理定时器并冲刷未写入的草稿
  $effect(() => {
    return () => {
      if (scratchpadTimer !== null) {
        window.clearTimeout(scratchpadTimer);
        scratchpadTimer = null;
        if (scratchpadDraft !== store.data.scratchpad) {
          store.setScratchpad(scratchpadDraft);
        }
      }
      if (copiedTimer !== null) window.clearTimeout(copiedTimer);
      if (scratchpadCopyTimer !== null) window.clearTimeout(scratchpadCopyTimer);
    };
  });

  function handleScratchpadInput(e: Event) {
    const value = (e.currentTarget as HTMLTextAreaElement).value;
    scratchpadDraft = value;
    if (scratchpadTimer !== null) window.clearTimeout(scratchpadTimer);
    scratchpadTimer = window.setTimeout(() => {
      scratchpadTimer = null;
      store.setScratchpad(scratchpadDraft);
    }, 280);
  }

  function flushScratchpad() {
    scratchpadFocused = false;
    if (scratchpadTimer !== null) {
      window.clearTimeout(scratchpadTimer);
      scratchpadTimer = null;
    }
    if (scratchpadDraft !== store.data.scratchpad) {
      store.setScratchpad(scratchpadDraft);
    }
  }

  async function copyScratchpad() {
    if (!hasScratchpadText) return;
    flushScratchpad();
    await store.copyText(scratchpadDraft, '已复制草稿内容');
    scratchpadCopied = true;
    if (scratchpadCopyTimer !== null) window.clearTimeout(scratchpadCopyTimer);
    scratchpadCopyTimer = window.setTimeout(() => {
      scratchpadCopied = false;
      scratchpadCopyTimer = null;
    }, 1400);
  }

  function sendScratchpad() {
    if (!hasScratchpadText) return;
    flushScratchpad();
    store.sendScratchpadToObsidian();
  }

  async function toggleTodoComposer() {
    todoComposerOpen = !todoComposerOpen;
    if (todoComposerOpen) {
      await tick();
      todoInputEl?.focus();
    } else {
      newTodo = '';
    }
  }

  function closeTodoComposer() {
    todoComposerOpen = false;
    newTodo = '';
  }

  function submitTodo(e: SubmitEvent) {
    e.preventDefault();
    if (!newTodo.trim()) return;
    store.addTodo(newTodo);
    newTodo = '';
    todoInputEl?.focus();
  }

  function handleTodoKeydown(e: KeyboardEvent) {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeTodoComposer();
    }
  }

  async function openNewSnippetComposer() {
    if (snippetComposerOpen && editingSnippetId === null) {
      closeSnippetComposer();
      return;
    }
    editingSnippetId = null;
    snippetKind = snippetFilter === 'prompt' ? 'prompt' : 'command';
    snippetLabel = '';
    snippetCmd = '';
    snippetComposerOpen = true;
    await tick();
    snippetLabelEl?.focus();
  }

  async function openEditSnippet(sn: SnippetItem) {
    editingSnippetId = sn.id;
    snippetKind = sn.kind === 'prompt' ? 'prompt' : 'command';
    snippetLabel = sn.label;
    snippetCmd = sn.command;
    snippetComposerOpen = true;
    await tick();
    snippetCmdEl?.focus();
  }

  function closeSnippetComposer() {
    snippetComposerOpen = false;
    editingSnippetId = null;
    snippetLabel = '';
    snippetCmd = '';
  }

  function submitSnippet(e?: SubmitEvent) {
    e?.preventDefault();
    if (!snippetCmd.trim()) return;
    if (editingSnippetId) {
      store.updateSnippet(editingSnippetId, {
        label: snippetLabel,
        command: snippetCmd,
        kind: snippetKind,
      });
    } else {
      store.addSnippet(snippetLabel, snippetCmd, snippetKind);
    }
    closeSnippetComposer();
  }

  function handleSnippetComposerKeydown(e: KeyboardEvent) {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeSnippetComposer();
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitSnippet();
    }
  }

  async function copySnippetRow(sn: SnippetItem) {
    await store.copyText(sn.command, `已复制：${sn.label}`);
    copiedSnippetId = sn.id;
    if (copiedTimer !== null) window.clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => {
      copiedSnippetId = null;
      copiedTimer = null;
    }, 1400);
  }
</script>

<section class="bento" aria-label="个人工作台">
  <!-- 左栏：项目里程碑（情绪主卡）+ 项目与服务快切（2 列磁贴） -->
  <div class="bento-col bento-col-left">
    <article class="card card-milestone" style:--stagger="0ms">
      <div class="card-head compact-head">
        <div class="card-title-row">
          <Flag size={13} strokeWidth={1.85} />
          <h2>项目里程碑</h2>
        </div>
        <button
          type="button"
          class="milestone-edit-btn"
          onclick={onEditMilestone}
        >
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
          <strong class="milestone-title">{store.data.milestone.title}</strong>
          <span class="milestone-date mono">{store.data.milestone.targetDate}</span>
        </div>
      </div>

      <div class="milestone-foot">
        <div class="progress-track" aria-label="里程碑进度">
          <div class="progress-fill" style:width={`${milestoneStats.pct}%`}></div>
        </div>
        <div class="progress-meta mono">
          <span>已推进</span>
          <span>{milestoneStats.pct}%</span>
        </div>
      </div>

      {#if store.data.settings.githubUsername && githubActivity}
        <div class="gh-heatmap" aria-label="GitHub 近 14 天公开活跃度">
          <div class="gh-meta mono">
            <span class="gh-user">@{githubActivity.username} · 近 14 天</span>
            <span class="gh-total">{githubActivity.total} 次</span>
          </div>
          <div class="gh-cells">
            {#each githubActivity.days as day (day.date)}
              <span
                class="gh-cell"
                data-level={day.level}
                title={`${day.date} · ${day.count} 次公开动态`}
              ></span>
            {/each}
          </div>
        </div>
      {/if}
    </article>

    <article class="card card-services" style:--stagger="40ms">
      <div class="card-head compact-head">
        <div class="card-title-row">
          <Server size={13} strokeWidth={1.85} />
          <h2>{serviceTab === 'services' ? '项目与服务快切' : '编辑简报'}</h2>
        </div>
        <div class="head-actions">
          <div class="editorial-switch" role="tablist" aria-label="服务与简报切换">
            <button
              type="button"
              role="tab"
              class="editorial-tab"
              class:active={serviceTab === 'services'}
              aria-selected={serviceTab === 'services'}
              onclick={() => (serviceTab = 'services')}
            >
              服务
            </button>
            <button
              type="button"
              role="tab"
              class="editorial-tab"
              class:active={serviceTab === 'briefing'}
              aria-selected={serviceTab === 'briefing'}
              onclick={() => (serviceTab = 'briefing')}
            >
              简报
            </button>
          </div>
          {#if serviceTab === 'services' && localServiceTargets.length > 0}
            <button
              type="button"
              class="mini-icon-btn service-refresh-btn"
              class:is-spinning={probingServices}
              aria-label="刷新本地服务状态"
              title="刷新本地服务状态"
              onclick={() => void runServiceProbe()}
            >
              <RefreshCw size={12} strokeWidth={1.9} />
            </button>
          {:else if serviceTab === 'briefing' && store.data.settings.rssFeedUrl}
            <button
              type="button"
              class="mini-icon-btn service-refresh-btn"
              class:is-spinning={feedLoading}
              aria-label="刷新简报"
              title="刷新简报"
              onclick={() => void runFeedFetch(store.data.settings.rssFeedUrl || '')}
            >
              <RefreshCw size={12} strokeWidth={1.9} />
            </button>
          {/if}
        </div>
      </div>

      {#if serviceTab === 'briefing'}
        <div class="briefing-list" aria-label="RSS 订阅简报">
          {#if !store.data.settings.rssFeedUrl}
            <p class="empty-hint">
              尚未配置订阅源，可在设置「通用 → 订阅简报」填入 RSS / Atom 地址。
            </p>
          {:else if feedNeedsPermission}
            <div class="empty-state">
              <span class="empty-state-text">需要按需授权该订阅源域名访问权限</span>
              <button
                type="button"
                class="mini-action-btn empty-state-btn"
                onclick={() => void handleAuthorizeFeed()}
              >
                <span>授权读取简报</span>
              </button>
            </div>
          {:else if feedBriefing && feedBriefing.items.length > 0}
            <ul class="briefing-ul">
              {#each feedBriefing.items as entry (entry.link)}
                <li class="briefing-item">
                  <button
                    type="button"
                    class="briefing-link"
                    onclick={() => store.openUrl(entry.link, { newTab: true })}
                  >
                    <span class="briefing-title">{entry.title}</span>
                    <span class="briefing-meta mono">
                      {entry.publishedAt || entry.source}
                    </span>
                  </button>
                </li>
              {/each}
            </ul>
          {:else if feedLoading}
            <p class="empty-hint mono">正在静默更新简报...</p>
          {:else}
            <p class="empty-hint">
              {feedError || '暂无可读条目，稍后将自动重试。'}
            </p>
          {/if}
        </div>
      {:else}
        <div class="service-grid">
        {#each projectLinks as item (item.id)}
          <div class="service-tile" class:has-alt={Boolean(item.altUrl)}>
            {#if localServiceIdSet.has(item.id)}
              <span
                class="service-status-dot"
                class:is-up={serviceHealth[item.id] === 'up'}
                class:is-down={serviceHealth[item.id] !== 'up'}
                title={serviceHealth[item.id] === 'up'
                  ? '本地服务在线'
                  : '本地服务未启动或演示环境已跳过探测'}
                aria-label={serviceHealth[item.id] === 'up' ? '服务在线' : '服务离线'}
              ></span>
            {/if}
            <button
              type="button"
              class="service-main"
              onclick={() =>
                store.openUrl(item.url, { newTab: true, shortcutId: item.id })}
              title={`打开 ${item.title} 主地址`}
            >
              <span class="service-icon" aria-hidden="true">
                <AppBrandIcon
                  title={item.title}
                  url={item.url}
                  iconMode={item.iconMode}
                  builtinIcon={item.builtinIcon}
                  iconCacheKey={item.iconCacheKey}
                  normalizedMode={item.normalizedMode}
                  iconNeedsLightPlate={item.iconNeedsLightPlate}
                  iconNeedsDarkPlate={item.iconNeedsDarkPlate}
                  badgeColor={item.badgeColor}
                  badgeText={item.badgeText}
                  size={20}
                />
              </span>
              <span class="service-copy">
                <span class="service-name">{item.title}</span>
                <span class="service-host mono">
                  {formatHostHint(item.url, item.altUrl)}
                </span>
              </span>
            </button>

            {#if item.altUrl}
              <button
                type="button"
                class="service-alt-btn"
                onclick={() =>
                  store.openUrl(item.altUrl!, { newTab: true, shortcutId: item.id })}
                title={`打开备用地址 ${item.altUrl}`}
                aria-label={`打开 ${item.title} 备用地址`}
              >
                <span>备址</span>
                <ArrowUpRight size={10} strokeWidth={2} />
              </button>
            {/if}
          </div>
        {/each}
        </div>
      {/if}
    </article>
  </div>

  <!-- 中栏：今日重点待办 + 随手草稿纸 Scratchpad -->
  <div class="bento-col bento-col-center">
    <article class="card card-todos" style:--stagger="80ms">
      <div class="card-head">
        <div class="card-title-row">
          <h2>今日重点待办</h2>
          <span class="count-pill mono">
            {doneCount}/{store.data.todos.length}
          </span>
        </div>
        <div class="head-actions">
          <button
            type="button"
            class="mini-action-btn"
            onclick={() => store.sendTodosToObsidian()}
            disabled={store.data.todos.length === 0}
            title="通过 obsidian://advanced-uri 追加到日记"
            aria-label="发送至 Obsidian"
          >
            <Send size={12} strokeWidth={1.85} />
            <span>发至 OB</span>
          </button>
          <button
            type="button"
            class="mini-icon-btn"
            class:is-open={todoComposerOpen}
            onclick={toggleTodoComposer}
            aria-label="添加待办"
            aria-expanded={todoComposerOpen}
            title={todoComposerOpen ? '收起输入框 (Esc)' : '添加待办'}
          >
            {#if todoComposerOpen}
              <X size={14} strokeWidth={1.9} />
            {:else}
              <Plus size={14} strokeWidth={2} />
            {/if}
          </button>
        </div>
      </div>

      {#if todoComposerOpen}
        <form
          class="todo-composer"
          onsubmit={submitTodo}
          transition:popSoft={{ duration: 180, y: -4, scale: 0.985 }}
        >
          <input
            bind:this={todoInputEl}
            type="text"
            class="field-input todo-input"
            placeholder="输入重点待办，回车保存，Esc 收起..."
            bind:value={newTodo}
            onkeydown={handleTodoKeydown}
          />
          <button type="submit" class="btn btn-primary btn-xs" aria-label="保存待办">
            添加
          </button>
        </form>
      {/if}

      <ul class="todo-list">
        {#if store.data.todos.length === 0}
          <li class="empty-state">
            <span class="empty-state-text">暂无待办，记下一件今天最重要的事</span>
            <button
              type="button"
              class="mini-action-btn empty-state-btn"
              onclick={toggleTodoComposer}
            >
              <Plus size={12} strokeWidth={2} />
              <span>新建待办</span>
            </button>
          </li>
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
                  <Check size={11} strokeWidth={2.6} />
                {/if}
              </button>
              <span class="todo-text">{todo.text}</span>
              <button
                type="button"
                class="row-del"
                aria-label="删除待办"
                onclick={() => store.deleteTodo(todo.id)}
              >
                <Trash2 size={13} strokeWidth={1.8} />
              </button>
            </li>
          {/each}
        {/if}
      </ul>
    </article>

    <article class="card card-scratchpad" style:--stagger="120ms">
      <div class="card-head compact-head">
        <div class="card-title-row">
          <FileText size={13} strokeWidth={1.85} />
          <h2>随手草稿纸</h2>
        </div>
        <div class="head-actions">
          <span class="char-count mono">{scratchpadDraft.length} 字</span>
          <button
            type="button"
            class="mini-icon-btn"
            onclick={copyScratchpad}
            disabled={!hasScratchpadText}
            title="一键复制草稿"
            aria-label="复制草稿"
          >
            {#if scratchpadCopied}
              <Check size={13} strokeWidth={2.2} />
            {:else}
              <Copy size={13} strokeWidth={1.8} />
            {/if}
          </button>
          <button
            type="button"
            class="mini-action-btn"
            onclick={sendScratchpad}
            disabled={!hasScratchpadText}
            title="发送草稿至 Obsidian 日记"
            aria-label="发送草稿至 Obsidian"
          >
            <Send size={12} strokeWidth={1.85} />
            <span>发至 OB</span>
          </button>
        </div>
      </div>

      <textarea
        class="scratchpad-input mono"
        rows="5"
        placeholder="随手粘贴报错日志、临时想法或代码片段，自动保存..."
        value={scratchpadDraft}
        oninput={handleScratchpadInput}
        onfocus={() => (scratchpadFocused = true)}
        onblur={flushScratchpad}
      ></textarea>
    </article>
  </div>

  <!-- 右栏：整列高频命令与 Prompt 片段库 -->
  <div class="bento-col bento-col-right">
    <article class="card card-snippets" style:--stagger="160ms">
      <div class="card-head compact-head">
        <div class="card-title-row">
          <Terminal size={13} strokeWidth={1.85} />
          <h2>命令与片段</h2>
          <span class="count-pill mono">{filteredSnippets.length}</span>
        </div>
        <button
          type="button"
          class="mini-icon-btn"
          class:is-open={snippetComposerOpen}
          onclick={openNewSnippetComposer}
          aria-label="新增片段"
          aria-expanded={snippetComposerOpen}
          title={snippetComposerOpen ? '收起表单 (Esc)' : '新增片段'}
        >
          {#if snippetComposerOpen}
            <X size={14} strokeWidth={1.9} />
          {:else}
            <Plus size={14} strokeWidth={2} />
          {/if}
        </button>
      </div>
      <div class="snippet-filter-row">
        <div class="snippet-filter" role="tablist" aria-label="片段分类筛选">
          {#each [
            { id: 'all', label: '全部' },
            { id: 'command', label: '命令' },
            { id: 'prompt', label: 'Prompt' },
          ] as tab (tab.id)}
            <button
              type="button"
              role="tab"
              class="filter-pill"
              class:active={snippetFilter === tab.id}
              aria-selected={snippetFilter === tab.id}
              onclick={() => (snippetFilter = tab.id as SnippetFilter)}
            >
              {tab.label}
            </button>
          {/each}
        </div>
      </div>

      {#if snippetComposerOpen}
        <form
          class="snippet-composer"
          onsubmit={submitSnippet}
          transition:popSoft={{ duration: 180, y: -4, scale: 0.985 }}
        >
          <div class="composer-top-row">
            <div class="kind-switch" role="group" aria-label="片段类型">
              <button
                type="button"
                class="kind-pill"
                class:active={snippetKind === 'command'}
                onclick={() => (snippetKind = 'command')}
              >
                命令
              </button>
              <button
                type="button"
                class="kind-pill"
                class:active={snippetKind === 'prompt'}
                onclick={() => (snippetKind = 'prompt')}
              >
                Prompt
              </button>
            </div>
            <input
              bind:this={snippetLabelEl}
              type="text"
              class="field-input snippet-label-in"
              placeholder="标题标签"
              bind:value={snippetLabel}
              onkeydown={handleSnippetComposerKeydown}
            />
          </div>
          <textarea
            bind:this={snippetCmdEl}
            class="field-input snippet-cmd-in mono"
            rows="2"
            placeholder={snippetKind === 'prompt'
              ? '输入 Prompt 内容，Enter 保存 / Shift+Enter 换行...'
              : '输入命令，Enter 保存...'}
            bind:value={snippetCmd}
            onkeydown={handleSnippetComposerKeydown}
          ></textarea>
          <div class="composer-foot">
            <span class="composer-hint">Esc 取消</span>
            <div class="composer-btns">
              <button
                type="button"
                class="btn btn-ghost btn-xs"
                onclick={closeSnippetComposer}
              >
                取消
              </button>
              <button type="submit" class="btn btn-primary btn-xs">
                {editingSnippetId ? '保存' : '添加'}
              </button>
            </div>
          </div>
        </form>
      {/if}

      <ul class="snippet-list">
        {#if filteredSnippets.length === 0}
          <li class="empty-hint">
            当前分类暂无片段，点击右上角 + 添加一条。
          </li>
        {:else}
          {#each filteredSnippets as sn (sn.id)}
            <li
              class="snippet-row"
              class:is-copied={copiedSnippetId === sn.id}
            >
              <button
                type="button"
                class="snippet-copy-hit"
                onclick={() => copySnippetRow(sn)}
                title={`点击复制：${sn.label}`}
              >
                <span class="snippet-meta">
                  <span class="snippet-label">{sn.label}</span>
                  {#if copiedSnippetId === sn.id}
                    <span class="copied-badge">✓ 已复制</span>
                  {:else}
                    <span class="kind-dot mono">
                      {sn.kind === 'prompt' ? 'PROMPT' : 'CMD'}
                    </span>
                  {/if}
                </span>
                <code class="snippet-code mono">{sn.command}</code>
              </button>
              <div class="snippet-hover-actions">
                <button
                  type="button"
                  class="icon-action"
                  title="编辑片段"
                  aria-label={`编辑 ${sn.label}`}
                  onclick={() => openEditSnippet(sn)}
                >
                  <Pencil size={12} strokeWidth={1.85} />
                </button>
                <button
                  type="button"
                  class="icon-action danger"
                  title="删除片段"
                  aria-label={`删除 ${sn.label}`}
                  onclick={() => store.deleteSnippet(sn.id)}
                >
                  <Trash2 size={12} strokeWidth={1.85} />
                </button>
              </div>
            </li>
          {/each}
        {/if}
      </ul>
    </article>
  </div>
</section>

<style>
  .bento {
    width: 100%;
    max-width: 1160px;
    display: grid;
    grid-template-columns: minmax(256px, 3.35fr) minmax(350px, 5fr) minmax(276px, 3.65fr);
    gap: 14px;
    align-items: stretch;
  }

  .bento-col {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
  }

  .bento-col-right {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  /* 编辑风去卡片化统一玻璃层（共享 --glass-surface + 1px 极细分割线 + 40ms GPU 交错浮现） */
  .card {
    display: flex;
    flex-direction: column;
    background: var(--glass-surface, var(--glass-bg));
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    border: 1px solid var(--glass-border-color, var(--border-hairline));
    border-radius: 16px;
    box-shadow: var(--glass-specular), 0 12px 32px -16px rgba(15, 23, 42, 0.14);
    padding: 18px 20px;
    min-width: 0;
    overflow: hidden;
    animation: editorial-rise 340ms cubic-bezier(0.22, 1, 0.36, 1) var(--stagger, 0ms) backwards;
  }

  @keyframes editorial-rise {
    from {
      transform: translate3d(0, 18px, 0);
    }
    to {
      transform: translate3d(0, 0, 0);
    }
  }

  :global(:root[data-theme='dark']) .card {
    background: var(--glass-surface, oklch(0.20 0.015 265 / 0.62));
    backdrop-filter: blur(24px) saturate(1.35);
    -webkit-backdrop-filter: blur(24px) saturate(1.35);
    border-color: rgba(255, 255, 255, 0.08);
    box-shadow:
      inset 0 1px 0 oklch(1 0 0 / 0.08),
      0 16px 38px -14px rgba(0, 0, 0, 0.48);
  }

  :global(:root[data-theme='dark'][data-wallpaper='on']) .card {
    background: var(--glass-surface, var(--glass-bg));
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    border-color: var(--glass-border-color, rgba(255, 255, 255, 0.08));
    box-shadow: var(--glass-shadow);
  }

  :global(:root[data-wallpaper='on']:not([data-theme='dark'])) .card-milestone,
  :global(:root[data-theme='dark'][data-wallpaper='on']) .card-milestone {
    background: var(--glass-surface, var(--glass-bg));
    border-color: var(--glass-border-color, rgba(255, 255, 255, 0.08));
    box-shadow: var(--glass-shadow);
  }

  :global(:root[data-wallpaper='on']:not([data-theme='dark'])) .service-tile,
  :global(:root[data-wallpaper='on']:not([data-theme='dark'])) .scratchpad-input {
    background: oklch(1 0 0 / 0.38);
    border-color: oklch(1 0 0 / 0.46);
  }

  :global(:root[data-wallpaper='on']:not([data-theme='dark'])) .service-tile:hover {
    background: oklch(1 0 0 / 0.56);
    border-color: oklch(1 0 0 / 0.66);
  }

  :global(:root[data-wallpaper='on']:not([data-theme='dark'])) .service-alt-btn {
    background: oklch(0.20 0.03 248 / 0.14);
    color: oklch(0.16 0.04 248);
  }

  :global(:root[data-theme='dark'][data-wallpaper='on']) .service-alt-btn {
    background: oklch(1 0 0 / 0.16);
    color: oklch(0.97 0.01 245);
  }

  :global(:root[data-wallpaper='on']:not([data-theme='dark'])) .scratchpad-input:focus {
    background: oklch(1 0 0 / 0.56);
  }

  :global(:root[data-theme='paper']) .card {
    background: oklch(0.99 0.005 82 / 0.72);
    border-color: oklch(1 0 0 / 0.66);
  }

  :global(:root[data-theme='apple']) .card {
    background: oklch(1 0 0 / 0.70);
    border-color: oklch(1 0 0 / 0.78);
  }

  /* 左上里程碑：去卡片化编辑风统一玻璃层 + 等宽大字阶 */
  .card-milestone {
    flex: 0 0 auto;
    position: relative;
  }

  :global(:root[data-theme='dark']) .card-milestone {
    background: var(--glass-surface, oklch(0.20 0.015 265 / 0.62));
    border-color: rgba(255, 255, 255, 0.08);
  }

  :global(:root[data-theme='paper']) .card-milestone {
    background: oklch(0.99 0.005 82 / 0.72);
    border-color: oklch(1 0 0 / 0.66);
  }

  :global(:root[data-theme='apple']) .card-milestone {
    background: oklch(1 0 0 / 0.70);
    border-color: oklch(1 0 0 / 0.78);
  }

  .editorial-switch {
    display: inline-flex;
    align-items: center;
    padding: 2px;
    border-radius: 7px;
    background: var(--bg-subtle);
    gap: 2px;
  }

  .editorial-tab {
    height: 20px;
    padding: 0 8px;
    border: none;
    border-radius: 5px;
    background: transparent;
    color: var(--fg-muted);
    font-size: 0.6875rem;
    font-weight: 500;
    white-space: nowrap;
  }

  .editorial-tab.active {
    background: var(--bg-active-pill);
    color: var(--fg-active-pill);
  }

  .briefing-list {
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    min-height: 0;
  }

  .briefing-ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }

  .briefing-item {
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }

  :global(:root:not([data-theme='dark'])) .briefing-item {
    border-bottom-color: var(--list-divider);
  }

  .briefing-item:last-child {
    border-bottom: none;
  }

  .briefing-link {
    width: 100%;
    border: none;
    background: transparent;
    padding: 8px 4px;
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    text-align: left;
    color: var(--fg-primary);
    transition: background-color 140ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .briefing-link:hover {
    background: var(--list-row-hover);
  }

  .briefing-title {
    flex: 1;
    min-width: 0;
    font-size: 0.8125rem;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .briefing-meta {
    flex-shrink: 0;
    font-size: 0.6875rem;
    color: var(--fg-muted);
    font-variant-numeric: tabular-nums;
  }

  @media (prefers-reduced-motion: reduce) {
    .card {
      animation: none !important;
    }
  }

  .card-services {
    flex: 1 1 auto;
  }

  .card-todos {
    flex: 0 0 auto;
  }

  .card-scratchpad {
    flex: 1 1 auto;
  }

  .card-snippets {
    flex: 1 1 auto;
  }

  .card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 12px;
    flex-shrink: 0;
  }

  .compact-head {
    margin-bottom: 10px;
  }

  .card-title-row {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--fg-muted);
    min-width: 0;
  }

  /* 杂志编辑风眉标（Kicker） */
  h2 {
    margin: 0;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    color: var(--fg-secondary);
    white-space: nowrap;
  }

  .count-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 18px;
    min-width: 20px;
    padding: 0 6px;
    border-radius: var(--r-pill);
    background: oklch(1 0 0 / 0.52);
    border: 1px solid var(--border-hairline);
    color: var(--fg-muted);
    font-size: 0.65625rem;
    font-weight: 600;
  }

  :global(:root[data-theme='dark']) .count-pill {
    background: oklch(1 0 0 / 0.07);
    border-color: oklch(1 0 0 / 0.08);
  }

  .head-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .mini-action-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 26px;
    padding: 0 9px;
    border: 1px solid var(--border-hairline);
    border-radius: 7px;
    background: transparent;
    color: var(--fg-secondary);
    font-size: 0.71875rem;
    font-weight: 500;
    white-space: nowrap;
    transition:
      background-color var(--dur-mid) var(--ease-smooth),
      border-color var(--dur-mid) var(--ease-smooth),
      color var(--dur-mid) var(--ease-smooth),
      transform 120ms var(--ease-smooth);
  }

  .mini-action-btn:hover:not(:disabled) {
    background: var(--bg-subtle);
    border-color: var(--border-strong);
    color: var(--fg-primary);
  }

  .mini-action-btn:active:not(:disabled) {
    transform: scale(0.97);
  }

  .mini-action-btn:disabled {
    opacity: 0.56;
    cursor: not-allowed;
  }

  .mini-icon-btn {
    width: 26px;
    height: 26px;
    border: 1px solid transparent;
    border-radius: 7px;
    background: var(--bg-subtle);
    color: var(--fg-secondary);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    flex-shrink: 0;
    transition:
      background-color var(--dur-mid) var(--ease-smooth),
      color var(--dur-mid) var(--ease-smooth),
      border-color var(--dur-mid) var(--ease-smooth),
      transform 120ms var(--ease-smooth);
  }

  .mini-icon-btn:hover:not(:disabled) {
    background: var(--bg-hover);
    color: var(--fg-primary);
  }

  .mini-icon-btn.is-open {
    background: var(--accent-soft);
    color: var(--accent);
    border-color: transparent;
  }

  .mini-icon-btn:active:not(:disabled) {
    transform: scale(0.95);
  }

  .mini-icon-btn:disabled {
    opacity: 0.52;
    cursor: not-allowed;
  }

  .btn-xs {
    height: 28px;
    padding: 0 11px;
    font-size: 0.75rem;
    border-radius: 7px;
    white-space: nowrap;
  }

  /* 1. 里程碑情绪主卡 */
  .milestone-edit-btn {
    height: 24px;
    padding: 0 9px;
    border: none;
    border-radius: var(--r-pill);
    background: rgba(255, 255, 255, 0.56);
    color: var(--fg-secondary);
    font-size: 0.71875rem;
    font-weight: 500;
    opacity: 0;
    transition:
      opacity var(--dur-mid) var(--ease-smooth),
      background-color var(--dur-mid) var(--ease-smooth),
      color var(--dur-mid) var(--ease-smooth);
  }

  :global(:root[data-theme='dark']) .milestone-edit-btn {
    background: rgba(255, 255, 255, 0.10);
    color: var(--fg-primary);
  }

  .card-milestone:hover .milestone-edit-btn,
  .card-milestone:focus-within .milestone-edit-btn {
    opacity: 1;
  }

  @media (hover: none) {
    .milestone-edit-btn {
      opacity: 1;
    }
  }

  .milestone-edit-btn:hover {
    background: var(--bg-surface);
    color: var(--fg-primary);
  }

  .milestone-body {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    margin: 4px 0 16px;
  }

  .milestone-number {
    font-family: var(--font-display);
    font-size: 3.5rem;
    font-weight: 300;
    line-height: 1;
    letter-spacing: -0.04em;
    color: var(--fg-primary);
    display: inline-flex;
    align-items: baseline;
    gap: 7px;
  }

  .milestone-unit {
    font-family: var(--font-sans);
    font-size: 0.8125rem;
    font-weight: 500;
    letter-spacing: 0.01em;
    color: var(--fg-secondary);
  }

  .milestone-meta {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 5px;
    min-width: 0;
    text-align: right;
  }

  .milestone-title {
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--fg-primary);
    letter-spacing: -0.01em;
    max-width: 140px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .milestone-date {
    display: inline-flex;
    align-items: center;
    height: 19px;
    padding: 0 7px;
    border-radius: var(--r-pill);
    background: oklch(1 0 0 / 0.46);
    border: 1px solid oklch(1 0 0 / 0.62);
    font-size: 0.6875rem;
    color: var(--fg-secondary);
  }

  :global(:root[data-theme='dark']) .milestone-date {
    background: oklch(1 0 0 / 0.07);
    border-color: oklch(1 0 0 / 0.10);
  }

  .milestone-foot {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }

  .progress-track {
    width: 100%;
    height: 4px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.08);
    overflow: hidden;
  }

  :global(:root[data-theme='dark']) .progress-track {
    background: rgba(255, 255, 255, 0.11);
  }

  .progress-fill {
    height: 100%;
    background: var(--accent);
    border-radius: 999px;
    transition: width 320ms var(--ease-smooth);
  }

  .progress-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.6875rem;
    color: var(--fg-muted);
  }

  /* 2. 项目与服务快切：紧凑 2 列浅玻璃磁贴 */
  .service-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 9px;
    align-content: start;
    overflow-y: auto;
  }

  .service-tile {
    position: relative;
    border-radius: 14px;
    border: 1px solid oklch(0.85 0.015 242 / 0.42);
    background: oklch(0.962 0.009 242 / 0.62);
    box-shadow:
      inset 0 1px 2px oklch(0.32 0.025 245 / 0.055),
      inset 0 -1px 0 oklch(1 0 0 / 0.72);
    min-width: 0;
    transition:
      background-color var(--dur-mid) var(--ease-smooth),
      border-color var(--dur-mid) var(--ease-smooth),
      box-shadow var(--dur-mid) var(--ease-smooth);
  }

  :global(:root[data-theme='dark']) .service-tile {
    background: oklch(1 0 0 / 0.045);
    border-color: oklch(1 0 0 / 0.08);
    box-shadow: inset 0 1px 0 oklch(1 0 0 / 0.06);
  }

  .service-tile:hover {
    background: oklch(1 0 0 / 0.86);
    border-color: var(--glass-border-hover);
    box-shadow:
      var(--glass-specular-hover),
      0 1px 2px oklch(0.28 0.025 245 / 0.05),
      0 8px 20px -8px oklch(0.32 0.035 245 / 0.10);
  }

  :global(:root[data-theme='dark']) .service-tile:hover {
    background: oklch(1 0 0 / 0.085);
    border-color: oklch(1 0 0 / 0.15);
    box-shadow:
      inset 0 1px 0 oklch(1 0 0 / 0.12),
      0 8px 20px -8px rgba(0, 0, 0, 0.45);
  }

  .service-main {
    width: 100%;
    border: none;
    background: transparent;
    padding: 10px 10px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    text-align: left;
    color: var(--fg-primary);
    min-width: 0;
  }

  .service-tile.has-alt .service-main {
    padding-bottom: 12px;
  }

  .service-main:active {
    transform: scale(0.975);
  }

  .service-icon {
    width: 34px;
    height: 34px;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .service-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 100%;
    min-width: 0;
  }

  .service-name {
    font-size: 0.78125rem;
    font-weight: 600;
    color: var(--fg-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .service-host {
    font-size: 0.65625rem;
    color: var(--fg-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    padding-right: 42px;
  }

  .service-alt-btn {
    position: absolute;
    right: 7px;
    bottom: 7px;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    height: 20px;
    padding: 0 6px;
    border-radius: 6px;
    border: none;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 0.65625rem;
    font-weight: 600;
    line-height: 1;
    transition:
      background-color var(--dur-mid) var(--ease-smooth),
      color var(--dur-mid) var(--ease-smooth),
      transform 120ms var(--ease-smooth);
  }

  :global(:root[data-theme='dark']) .service-alt-btn {
    background: oklch(1 0 0 / 0.10);
    color: var(--fg-secondary);
  }

  .service-alt-btn:hover {
    background: var(--accent);
    color: var(--accent-fg);
  }

  .service-alt-btn:active {
    transform: scale(0.94);
  }

  /* 本地服务存活呼吸绿点（仅本地地址显示） */
  .service-status-dot {
    position: absolute;
    top: 9px;
    right: 9px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    pointer-events: none;
    z-index: 2;
  }

  .service-status-dot.is-up {
    background: oklch(0.68 0.16 154);
  }

  .service-status-dot.is-up::after {
    content: '';
    position: absolute;
    inset: -3px;
    border-radius: 50%;
    background: oklch(0.68 0.16 154 / 0.38);
    transform: scale(0.75);
    opacity: 0.7;
    animation: status-breathe 2.4s ease-in-out infinite;
    pointer-events: none;
  }

  .service-status-dot.is-down {
    background: var(--fg-muted);
    opacity: 0.34;
  }

  @keyframes status-breathe {
    0%,
    100% {
      transform: scale(0.75);
      opacity: 0.65;
    }
    50% {
      transform: scale(1.45);
      opacity: 0;
    }
  }

  .service-refresh-btn.is-spinning :global(svg) {
    animation: spin-soft 720ms linear infinite;
  }

  @keyframes spin-soft {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .service-status-dot.is-up,
    .service-refresh-btn.is-spinning :global(svg) {
      animation: none;
    }
  }

  /* GitHub 14 天活跃微热力条 */
  .gh-heatmap {
    margin-top: 10px;
    padding-top: 9px;
    border-top: 1px solid var(--list-divider);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .gh-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 0.65625rem;
    color: var(--fg-muted);
  }

  .gh-user {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .gh-total {
    flex-shrink: 0;
  }

  .gh-cells {
    display: grid;
    grid-template-columns: repeat(14, minmax(0, 1fr));
    gap: 3px;
  }

  .gh-cell {
    height: 9px;
    border-radius: 3px;
    background: oklch(0.2 0.02 260 / 0.07);
    border: 1px solid oklch(1 0 0 / 0.48);
  }

  .gh-cell[data-level='1'] {
    background: oklch(0.76 0.07 240 / 0.42);
  }

  .gh-cell[data-level='2'] {
    background: oklch(0.66 0.11 245 / 0.56);
  }

  .gh-cell[data-level='3'] {
    background: oklch(0.56 0.13 258 / 0.72);
  }

  .gh-cell[data-level='4'] {
    background: oklch(0.49 0.145 272 / 0.88);
  }

  :global(:root[data-theme='dark']) .gh-cell {
    background: oklch(1 0 0 / 0.07);
    border-color: oklch(1 0 0 / 0.06);
  }

  :global(:root[data-theme='dark']) .gh-cell[data-level='1'] {
    background: oklch(0.52 0.08 240 / 0.45);
  }

  :global(:root[data-theme='dark']) .gh-cell[data-level='2'] {
    background: oklch(0.60 0.10 245 / 0.62);
  }

  :global(:root[data-theme='dark']) .gh-cell[data-level='3'] {
    background: oklch(0.68 0.11 255 / 0.78);
  }

  :global(:root[data-theme='dark']) .gh-cell[data-level='4'] {
    background: oklch(0.76 0.10 268 / 0.92);
  }

  /* 3. 今日重点待办（默认隐藏输入框） */
  .todo-composer {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 10px;
    flex-shrink: 0;
  }

  .todo-input {
    flex: 1;
    min-width: 0;
    height: 32px;
    font-size: 0.8125rem;
    background: var(--bg-subtle);
    border-color: var(--border-hairline);
    padding: 0 10px;
  }

  .todo-list {
    flex: 1;
    min-height: 0;
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    max-height: 220px;
    overflow-y: auto;
    overflow-x: hidden;
  }

  .todo-item {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 8px;
    border-radius: 12px;
    min-width: 0;
    transition: background-color var(--dur-mid) var(--ease-out);
  }

  .todo-item::after {
    content: '';
    position: absolute;
    left: 6px;
    right: 6px;
    bottom: 0;
    height: 1px;
    background: var(--list-divider);
    pointer-events: none;
  }

  .todo-item:last-child::after,
  .todo-item:hover::after {
    opacity: 0;
  }

  .todo-item:hover {
    background: var(--list-row-hover);
  }

  .todo-check {
    width: 17px;
    height: 17px;
    flex-shrink: 0;
    border-radius: 5px;
    border: 1.5px solid var(--border-strong);
    background: transparent;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--accent-fg);
    padding: 0;
    transition:
      background-color var(--dur-mid) var(--ease-smooth),
      border-color var(--dur-mid) var(--ease-smooth);
  }

  .todo-item.done .todo-check {
    background: var(--accent);
    border-color: var(--accent);
  }

  .todo-text {
    flex: 1;
    min-width: 0;
    font-size: 0.875rem;
    font-weight: 500;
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
    flex-shrink: 0;
    transition:
      opacity var(--dur-mid) var(--ease-out),
      color var(--dur-mid) var(--ease-out),
      background-color var(--dur-mid) var(--ease-out);
  }

  .todo-item:hover .row-del,
  .todo-item:focus-within .row-del {
    opacity: 1;
  }

  .row-del:hover {
    color: var(--danger);
    background: var(--danger-soft);
  }

  /* 4. 随手草稿纸 Scratchpad */
  .char-count {
    font-size: 0.6875rem;
    color: var(--fg-muted);
    white-space: nowrap;
  }

  .scratchpad-input {
    flex: 1 1 auto;
    width: 100%;
    min-height: 112px;
    max-height: 260px;
    resize: none;
    border-radius: 12px;
    border: 1px solid oklch(0.86 0.014 242 / 0.35);
    outline: none;
    background: oklch(0.965 0.008 242 / 0.58);
    color: var(--fg-primary);
    font-size: 0.8125rem;
    line-height: 1.65;
    padding: 10px 12px;
    box-shadow: inset 0 1px 2px oklch(0.32 0.02 245 / 0.04);
    transition:
      background-color var(--dur-mid) var(--ease-smooth),
      border-color var(--dur-mid) var(--ease-smooth);
  }

  .scratchpad-input:focus {
    background: oklch(1 0 0 / 0.78);
    border-color: color-mix(in oklch, var(--accent) 38%, oklch(0.86 0.014 242 / 0.4));
  }

  :global(:root[data-theme='dark']) .scratchpad-input {
    background: oklch(1 0 0 / 0.045);
    border-color: oklch(1 0 0 / 0.08);
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.22);
    padding: 10px 12px;
  }

  :global(:root[data-theme='dark']) .scratchpad-input:focus {
    background: oklch(1 0 0 / 0.075);
    border-color: color-mix(in oklch, var(--accent) 42%, oklch(1 0 0 / 0.14));
  }

  .scratchpad-input::placeholder {
    color: var(--fg-muted);
    opacity: 0.85;
  }

  /* 5. 右栏整列：高频命令与 Prompt 片段库 */
  .snippet-filter {
    display: inline-flex;
    align-items: center;
    padding: 2px;
    border-radius: 9px;
    background: var(--bg-subtle);
    gap: 2px;
  }

  .filter-pill {
    height: 24px;
    padding: 0 10px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: var(--fg-muted);
    font-size: 0.75rem;
    font-weight: 500;
    white-space: nowrap;
    transition:
      background-color var(--dur-mid) var(--ease-smooth),
      color var(--dur-mid) var(--ease-smooth),
      box-shadow var(--dur-mid) var(--ease-smooth);
  }

  .filter-pill:hover {
    color: var(--fg-primary);
  }

  .filter-pill.active {
    background: var(--bg-active-pill);
    color: var(--fg-active-pill);
    box-shadow: var(--shadow-pill);
  }

  .snippet-composer {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    margin-bottom: 12px;
    border-radius: 12px;
    background: var(--bg-subtle);
    border: 1px solid var(--border-hairline);
    flex-shrink: 0;
  }

  .composer-top-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .kind-switch {
    display: inline-flex;
    padding: 2px;
    border-radius: 7px;
    background: var(--bg-surface);
    border: 1px solid var(--border-hairline);
    flex-shrink: 0;
  }

  .kind-pill {
    height: 22px;
    padding: 0 8px;
    border: none;
    border-radius: 5px;
    background: transparent;
    color: var(--fg-muted);
    font-size: 0.6875rem;
    font-weight: 500;
    white-space: nowrap;
  }

  .kind-pill.active {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .snippet-label-in {
    flex: 1;
    min-width: 0;
    height: 28px;
    font-size: 0.78125rem;
    background: var(--bg-surface);
    border-color: var(--border-hairline);
    padding: 0 9px;
  }

  .snippet-cmd-in {
    width: 100%;
    min-width: 0;
    min-height: 60px;
    resize: vertical;
    font-size: 0.78125rem;
    line-height: 1.5;
    background: var(--bg-surface);
    border-color: var(--border-hairline);
    padding: 8px 10px;
  }

  .composer-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .composer-hint {
    font-size: 0.6875rem;
    color: var(--fg-muted);
  }

  .composer-btns {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .snippet-list {
    flex: 1;
    min-height: 0;
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    max-height: 440px;
    overflow-y: auto;
    overflow-x: hidden;
  }

  .snippet-row {
    position: relative;
    display: flex;
    align-items: center;
    border-radius: 12px;
    min-width: 0;
    transition:
      background-color var(--dur-mid) var(--ease-out),
      box-shadow var(--dur-mid) var(--ease-smooth);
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
  .snippet-row:hover::after,
  .snippet-row.is-copied::after {
    opacity: 0;
  }

  .snippet-row:hover {
    background: var(--list-row-hover);
  }

  .snippet-row.is-copied {
    background: oklch(0.76 0.08 242 / 0.16);
    box-shadow: inset 0 0 0 1px oklch(0.66 0.11 245 / 0.28);
  }

  :global(:root[data-theme='dark']) .snippet-row.is-copied {
    background: oklch(0.66 0.10 242 / 0.20);
    box-shadow: inset 0 0 0 1px oklch(0.74 0.095 240 / 0.34);
  }

  .snippet-copy-hit {
    width: 100%;
    min-width: 0;
    border: none;
    background: transparent;
    padding: 8px 10px;
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 3px;
    color: var(--fg-primary);
    cursor: pointer;
  }

  .snippet-copy-hit:active {
    transform: scale(0.99);
  }

  .snippet-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .snippet-row:hover .kind-dot,
  .snippet-row:focus-within .kind-dot {
    opacity: 0;
  }

  .snippet-row:hover .copied-badge,
  .snippet-row:focus-within .copied-badge {
    padding-right: 54px;
  }

  .snippet-label {
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--fg-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .kind-dot {
    display: inline-flex;
    align-items: center;
    height: 17px;
    padding: 0 6px;
    border-radius: var(--r-pill);
    background: oklch(1 0 0 / 0.50);
    border: 1px solid var(--border-hairline);
    font-size: 0.6rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    color: var(--fg-muted);
    flex-shrink: 0;
    transition: opacity var(--dur-mid) var(--ease-smooth);
  }

  :global(:root[data-theme='dark']) .kind-dot {
    background: oklch(1 0 0 / 0.065);
    border-color: oklch(1 0 0 / 0.08);
  }

  .copied-badge {
    font-size: 0.6875rem;
    font-weight: 600;
    color: var(--accent);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .snippet-code {
    font-size: 0.8125rem;
    font-weight: 500;
    line-height: 1.48;
    color: var(--fg-primary);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
  }

  .snippet-hover-actions {
    position: absolute;
    top: 7px;
    right: 7px;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    opacity: 0;
    padding: 2px;
    border-radius: 7px;
    background: var(--bg-surface);
    box-shadow: var(--shadow-pill);
    transition: opacity var(--dur-mid) var(--ease-smooth);
  }

  .snippet-row:hover .snippet-hover-actions,
  .snippet-row:focus-within .snippet-hover-actions {
    opacity: 1;
  }

  @media (hover: none) {
    .snippet-hover-actions {
      opacity: 1;
    }

    .snippet-meta {
      padding-right: 54px;
    }

    .row-del {
      opacity: 1;
    }
  }

  .icon-action {
    width: 24px;
    height: 24px;
    border: none;
    border-radius: 5px;
    background: transparent;
    color: var(--fg-muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    transition:
      background-color var(--dur-mid) var(--ease-smooth),
      color var(--dur-mid) var(--ease-smooth),
      transform 120ms var(--ease-smooth);
  }

  .icon-action:hover {
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  .icon-action.danger:hover {
    color: var(--danger);
    background: var(--danger-soft);
  }

  .icon-action:active {
    transform: scale(0.94);
  }

  .empty-hint {
    padding: 20px 8px;
    text-align: center;
    color: var(--fg-muted);
    font-size: 0.78125rem;
  }

  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 24px 12px;
    text-align: center;
  }

  .empty-state-text {
    color: var(--fg-muted);
    font-size: 0.78125rem;
  }

  .empty-state-btn {
    color: var(--fg-primary);
  }

  .snippet-filter-row {
    margin-bottom: 10px;
    flex-shrink: 0;
  }

  /* 响应式：平板 2 栏，移动端 1 栏 */
  @media (max-width: 1119px) {
    .bento {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .bento-col-right {
      grid-column: 1 / -1;
    }

    .card-snippets {
      min-height: 280px;
    }

    .snippet-list {
      max-height: 360px;
    }
  }

  @media (max-width: 767px) {
    .bento {
      grid-template-columns: minmax(0, 1fr);
    }

    .bento-col-right {
      grid-column: auto;
    }

    .card {
      padding: 18px;
    }

    .card-todos,
    .card-scratchpad,
    .card-services,
    .card-snippets {
      flex: 0 0 auto;
      min-height: auto;
    }

    .todo-list {
      flex: 0 0 auto;
      max-height: 280px;
    }

    .scratchpad-input {
      flex: 0 0 auto;
      min-height: 140px;
    }
  }
</style>
