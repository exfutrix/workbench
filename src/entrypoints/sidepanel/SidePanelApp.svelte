<script lang="ts">
  import { onMount } from 'svelte';
  import Layers from 'lucide-svelte/icons/layers';
  import CheckSquare from 'lucide-svelte/icons/check-square';
  import Terminal from 'lucide-svelte/icons/terminal';
  import ShieldCheck from 'lucide-svelte/icons/shield-check';
  import Archive from 'lucide-svelte/icons/archive';
  import Check from 'lucide-svelte/icons/check';
  import Plus from 'lucide-svelte/icons/plus';
  import Trash2 from 'lucide-svelte/icons/trash-2';
  import Copy from 'lucide-svelte/icons/copy';
  import Send from 'lucide-svelte/icons/send';
  import {
    draggable,
    dropTargetForElements,
    monitorForElements,
  } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
  import { getExtensionFaviconUrl, isSafeUrl } from '$lib/storage';
  import { store } from '$lib/store.svelte';
  import type { OpenTabInfo } from '$lib/types';

  type PanelTab = 'tabs' | 'todos' | 'snippets';

  let activeTab = $state<PanelTab>('tabs');
  let hasTabsPerm = $state(false);
  let checkingPerm = $state(true);
  let openTabs = $state<OpenTabInfo[]>([]);
  let selectedIds = $state<number[]>([]);
  let lastClickedIdx = $state<number | null>(null);
  let targetGroupId = $state('ai');
  let hoverGroupId = $state<string | null>(null);
  let draggingTabIds = $state<number[]>([]);

  let focusDraft = $state('');
  let newTodo = $state('');
  let snippetLabel = $state('');
  let snippetCmd = $state('');

  let orderedGroups = $derived(
    [...store.data.groups].sort((a, b) => a.order - b.order)
  );
  let doneCount = $derived(store.data.todos.filter((t) => t.done).length);

  $effect(() => {
    focusDraft = store.data.dailyFocus;
  });

  $effect(() => {
    if (!orderedGroups.some((g) => g.id === targetGroupId) && orderedGroups[0]) {
      targetGroupId = orderedGroups[0].id;
    }
  });

  function isArchivableUrl(raw?: string): boolean {
    if (!raw) return false;
    return (
      (raw.startsWith('https://') || raw.startsWith('http://')) &&
      isSafeUrl(raw)
    );
  }

  function extractHost(url: string): string {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return url;
    }
  }

  async function refreshOpenTabs() {
    if (typeof chrome === 'undefined' || !chrome.tabs?.query) return;
    try {
      const list = await chrome.tabs.query({ currentWindow: true });
      const filtered: OpenTabInfo[] = list
        .filter((t) => typeof t.id === 'number' && isArchivableUrl(t.url))
        .map((t) => ({
          id: t.id!,
          windowId: t.windowId,
          title: (t.title || t.url || '').trim(),
          url: t.url!,
        }));
      openTabs = filtered;
      const aliveIds = new Set(filtered.map((t) => t.id));
      selectedIds = selectedIds.filter((id) => aliveIds.has(id));
    } catch {
      openTabs = [];
    }
  }

  async function checkTabsPermission() {
    checkingPerm = true;
    if (typeof chrome === 'undefined' || !chrome.permissions?.contains) {
      hasTabsPerm = false;
      checkingPerm = false;
      return;
    }
    try {
      hasTabsPerm = await chrome.permissions.contains({ permissions: ['tabs'] });
      if (hasTabsPerm) {
        await refreshOpenTabs();
      }
    } catch {
      hasTabsPerm = false;
    } finally {
      checkingPerm = false;
    }
  }

  async function requestTabsPermission() {
    if (typeof chrome === 'undefined' || !chrome.permissions?.request) return;
    try {
      const granted = await chrome.permissions.request({ permissions: ['tabs'] });
      hasTabsPerm = granted;
      if (granted) {
        await refreshOpenTabs();
        bindTabListeners();
      }
    } catch {
      store.showToast('未获得标签页读取授权');
    }
  }

  let tabListenersBound = false;
  const onTabsChanged = () => void refreshOpenTabs();

  function bindTabListeners() {
    if (tabListenersBound || typeof chrome === 'undefined' || !chrome.tabs) return;
    tabListenersBound = true;
    chrome.tabs.onCreated?.addListener(onTabsChanged);
    chrome.tabs.onRemoved?.addListener(onTabsChanged);
    chrome.tabs.onUpdated?.addListener(onTabsChanged);
    chrome.tabs.onMoved?.addListener(onTabsChanged);
  }

  function unbindTabListeners() {
    if (!tabListenersBound || typeof chrome === 'undefined' || !chrome.tabs) return;
    tabListenersBound = false;
    chrome.tabs.onCreated?.removeListener(onTabsChanged);
    chrome.tabs.onRemoved?.removeListener(onTabsChanged);
    chrome.tabs.onUpdated?.removeListener(onTabsChanged);
    chrome.tabs.onMoved?.removeListener(onTabsChanged);
  }

  onMount(() => {
    const onPermChanged = () => {
      void checkTabsPermission().then(() => {
        if (hasTabsPerm) {
          bindTabListeners();
        } else {
          unbindTabListeners();
          openTabs = [];
          selectedIds = [];
        }
      });
    };
    type PermEventLike = {
      addListener?: (cb: () => void) => void;
      removeListener?: (cb: () => void) => void;
    };
    const permOnAdded =
      typeof chrome !== 'undefined'
        ? (chrome.permissions?.onAdded as unknown as PermEventLike | undefined)
        : undefined;
    const permOnRemoved =
      typeof chrome !== 'undefined'
        ? (chrome.permissions?.onRemoved as unknown as PermEventLike | undefined)
        : undefined;
    permOnAdded?.addListener?.(onPermChanged);
    permOnRemoved?.addListener?.(onPermChanged);

    void (async () => {
      await store.init({ loadWallpaper: false });
      targetGroupId =
        store.data.groups.find((g) => g.id === store.data.settings.lastPopupGroupId)?.id ||
        store.data.groups[0]?.id ||
        'ai';
      await checkTabsPermission();
      if (hasTabsPerm) bindTabListeners();
    })();

    return () => {
      unbindTabListeners();
      permOnAdded?.removeListener?.(onPermChanged);
      permOnRemoved?.removeListener?.(onPermChanged);
    };
  });

  // Pragmatic DnD 监听：支持拖拽单/多选标签丢入顶部分组胶囊归档
  $effect(() => {
    return monitorForElements({
      onDragStart({ source }) {
        const ids = source.data.tabIds as number[] | undefined;
        if (Array.isArray(ids)) {
          draggingTabIds = ids;
        }
      },
      onDrop({ source, location }) {
        const ids = source.data.tabIds as number[] | undefined;
        const dropTarget = location.current.dropTargets[0];
        if (ids && ids.length > 0 && dropTarget?.data.targetType === 'group') {
          const grpId = dropTarget.data.groupId as string;
          if (grpId) {
            void archiveByIds(ids, grpId);
          }
        }
        draggingTabIds = [];
        hoverGroupId = null;
      },
    });
  });

  function tabDragAction(node: HTMLElement, tabId: number) {
    let currentId = tabId;
    const cleanup = draggable({
      element: node,
      getInitialData: () => ({
        targetType: 'tab',
        tabIds: selectedIds.includes(currentId) ? [...selectedIds] : [currentId],
      }),
    });
    return {
      update(nextId: number) {
        currentId = nextId;
      },
      destroy: cleanup,
    };
  }

  function groupDropAction(node: HTMLElement, groupId: string) {
    let currentId = groupId;
    const cleanup = dropTargetForElements({
      element: node,
      getData: () => ({ targetType: 'group', groupId: currentId }),
      onDragEnter() {
        hoverGroupId = currentId;
      },
      onDragLeave() {
        if (hoverGroupId === currentId) hoverGroupId = null;
      },
    });
    return {
      update(nextId: string) {
        currentId = nextId;
      },
      destroy: cleanup,
    };
  }

  function toggleTabSelection(e: MouseEvent, idx: number, tabId: number) {
    if (e.shiftKey && lastClickedIdx !== null) {
      const start = Math.min(lastClickedIdx, idx);
      const end = Math.max(lastClickedIdx, idx);
      const rangeIds = openTabs.slice(start, end + 1).map((t) => t.id);
      selectedIds = Array.from(new Set([...selectedIds, ...rangeIds]));
      return;
    }
    lastClickedIdx = idx;
    if (selectedIds.includes(tabId)) {
      selectedIds = selectedIds.filter((id) => id !== tabId);
    } else {
      selectedIds = [...selectedIds, tabId];
    }
  }

  async function archiveByIds(ids: number[], groupId: string) {
    const items = openTabs.filter((t) => ids.includes(t.id));
    if (items.length === 0) return;

    const res = store.archiveTabsToGroup(
      items.map((t) => ({ title: t.title, url: t.url })),
      groupId
    );
    selectedIds = [];
    lastClickedIdx = null;

    if (
      res.added > 0 &&
      store.data.settings.closeTabsAfterArchive &&
      typeof chrome !== 'undefined' &&
      chrome.tabs?.remove
    ) {
      try {
        // 保护窗口最后一个标签页，避免归档后直接关闭整个浏览器窗口
        const winTabs =
          typeof chrome.tabs.query === 'function'
            ? await chrome.tabs.query({ currentWindow: true })
            : [];
        const closingIds = new Set(items.map((t) => t.id));
        if (winTabs.length > 0 && winTabs.every((t) => t.id !== undefined && closingIds.has(t.id))) {
          const toClose = items.slice(0, -1).map((t) => t.id);
          if (toClose.length > 0) await chrome.tabs.remove(toClose);
          store.showToast('已保留窗口最后一个标签页');
        } else {
          await chrome.tabs.remove(items.map((t) => t.id));
        }
      } catch {
        // 忽略受保护标签关闭失败
      }
    }
  }

  function handleWindowKeydown(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      store.undo();
    }
  }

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

<svelte:window onkeydown={handleWindowKeydown} />

<div class="sp-shell">
  <header class="sp-header">
    <div class="sp-tabs" role="tablist" aria-label="侧边栏工作区">
      <button
        type="button"
        role="tab"
        class:active={activeTab === 'tabs'}
        aria-selected={activeTab === 'tabs'}
        onclick={() => (activeTab = 'tabs')}
      >
        <Layers size={14} strokeWidth={1.75} />
        <span>整理标签</span>
      </button>
      <button
        type="button"
        role="tab"
        class:active={activeTab === 'todos'}
        aria-selected={activeTab === 'todos'}
        onclick={() => (activeTab = 'todos')}
      >
        <CheckSquare size={14} strokeWidth={1.75} />
        <span>待办焦点</span>
      </button>
      <button
        type="button"
        role="tab"
        class:active={activeTab === 'snippets'}
        aria-selected={activeTab === 'snippets'}
        onclick={() => (activeTab = 'snippets')}
      >
        <Terminal size={14} strokeWidth={1.75} />
        <span>常用片段</span>
      </button>
    </div>
  </header>

  <main class="sp-body">
    {#if activeTab === 'tabs'}
      {#if checkingPerm}
        <p class="sp-muted">正在检查标签页权限...</p>
      {:else if !hasTabsPerm}
        <div class="perm-card">
          <span class="perm-icon">
            <ShieldCheck size={22} strokeWidth={1.75} />
          </span>
          <h2>按需授权读取标签页</h2>
          <p>
            Workbench 默认不申请 <code>tabs</code> 权限。仅在你点击授权后，才会读取当前窗口的标签页列表用于快速整理与防重复跳转。
          </p>
          <button type="button" class="btn btn-primary" onclick={requestTabsPermission}>
            授权读取当前窗口标签页
          </button>
        </div>
      {:else}
        <div class="group-drop-bar" aria-label="拖拽标签到此分组归档">
          {#each orderedGroups as grp (grp.id)}
            <button
              type="button"
              class="grp-chip"
              class:is-target={hoverGroupId === grp.id}
              class:is-selected={targetGroupId === grp.id}
              use:groupDropAction={grp.id}
              onclick={() => (targetGroupId = grp.id)}
              title={`拖拽标签到此处归档至「${grp.name}」`}
            >
              {grp.name}
            </button>
          {/each}
        </div>

        <div class="list-toolbar">
          <span class="sp-count mono">{openTabs.length} 个网页标签</span>
          <div class="toolbar-links">
            <button
              type="button"
              class="mini-link"
              onclick={() => {
                selectedIds =
                  selectedIds.length === openTabs.length
                    ? []
                    : openTabs.map((t) => t.id);
              }}
            >
              {selectedIds.length === openTabs.length && openTabs.length > 0
                ? '取消全选'
                : '全选'}
            </button>
            {#if selectedIds.length > 0}
              <button type="button" class="mini-link" onclick={() => (selectedIds = [])}>
                清空
              </button>
            {/if}
          </div>
        </div>

        <ul class="tab-list">
          {#if openTabs.length === 0}
            <li class="sp-empty">当前窗口暂无可归档的 HTTP/HTTPS 标签页。</li>
          {:else}
            {#each openTabs as tab, idx (tab.id)}
              {@const checked = selectedIds.includes(tab.id)}
              {@const fav = getExtensionFaviconUrl(tab.url)}
              <li
                class="tab-row"
                class:selected={checked}
                class:dragging={draggingTabIds.includes(tab.id)}
                use:tabDragAction={tab.id}
              >
                <button
                  type="button"
                  class="tab-select-btn"
                  onclick={(e) => toggleTabSelection(e, idx, tab.id)}
                  aria-pressed={checked}
                >
                  <span class="check-box" class:checked>
                    {#if checked}
                      <Check size={11} strokeWidth={2.5} />
                    {/if}
                  </span>
                  {#if fav}
                    <img class="tab-fav" src={fav} alt="" width="16" height="16" />
                  {/if}
                  <span class="tab-info">
                    <span class="tab-title">{tab.title}</span>
                    <span class="tab-host mono">{extractHost(tab.url)}</span>
                  </span>
                </button>
              </li>
            {/each}
          {/if}
        </ul>
      {/if}
    {:else if activeTab === 'todos'}
      <section class="sp-section">
        <label class="field-label" for="sp-focus">今日唯一核心焦点</label>
        <input
          id="sp-focus"
          class="field-input focus-in"
          type="text"
          placeholder="写下今天最重要的一件事..."
          bind:value={focusDraft}
          onblur={() => {
            if (focusDraft !== store.data.dailyFocus) {
              store.setDailyFocus(focusDraft.trim());
            }
          }}
          onkeydown={(e) => {
            if (e.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter') {
              store.setDailyFocus(focusDraft.trim());
              store.showToast('核心焦点已保存');
              (e.currentTarget as HTMLInputElement).blur();
            }
          }}
        />
      </section>

      <section class="sp-section">
        <div class="sec-row">
          <h2>今日重点待办 <span class="sp-count mono">{doneCount}/{store.data.todos.length}</span></h2>
          <button type="button" class="btn btn-sm" onclick={() => store.sendTodosToObsidian()}>
            <Send size={12} strokeWidth={1.75} />
            <span>Obsidian</span>
          </button>
        </div>

        <form class="inline-form" onsubmit={submitTodo}>
          <input
            type="text"
            class="field-input"
            placeholder="添加待办，回车保存..."
            bind:value={newTodo}
          />
          <button type="submit" class="btn btn-primary btn-sm" aria-label="添加待办">
            <Plus size={14} strokeWidth={1.75} />
          </button>
        </form>

        <ul class="todo-list">
          {#if store.data.todos.length === 0}
            <li class="sp-empty">暂无待办条目。</li>
          {:else}
            {#each store.data.todos as todo (todo.id)}
              <li class="todo-row" class:done={todo.done}>
                <button
                  type="button"
                  class="check-box"
                  class:checked={todo.done}
                  aria-label={todo.done ? '标记未完成' : '标记完成'}
                  onclick={() => store.toggleTodo(todo.id)}
                >
                  {#if todo.done}
                    <Check size={11} strokeWidth={2.5} />
                  {/if}
                </button>
                <span class="todo-text">{todo.text}</span>
                <button
                  type="button"
                  class="icon-del"
                  aria-label="删除待办"
                  onclick={() => store.deleteTodo(todo.id)}
                >
                  <Trash2 size={13} strokeWidth={1.75} />
                </button>
              </li>
            {/each}
          {/if}
        </ul>
      </section>
    {:else}
      <section class="sp-section">
        <h2>常用命令与 Prompt 片段</h2>
        <ul class="snippet-list">
          {#each store.data.snippets as sn (sn.id)}
            <li class="snippet-row">
              <div class="snippet-info">
                <span class="snippet-label">{sn.label}</span>
                <code class="snippet-code mono">{sn.command}</code>
              </div>
              <button
                type="button"
                class="icon-act"
                title="复制片段"
                aria-label={`复制 ${sn.label}`}
                onclick={() => store.copyText(sn.command, `已复制：${sn.label}`)}
              >
                <Copy size={13} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                class="icon-act danger"
                title="删除片段"
                aria-label={`删除 ${sn.label}`}
                onclick={() => store.deleteSnippet(sn.id)}
              >
                <Trash2 size={13} strokeWidth={1.75} />
              </button>
            </li>
          {/each}
        </ul>

        <form class="snippet-form" onsubmit={submitSnippet}>
          <input
            type="text"
            class="field-input"
            placeholder="标签（可选）"
            bind:value={snippetLabel}
          />
          <input
            type="text"
            class="field-input mono"
            placeholder="输入命令或 Prompt..."
            bind:value={snippetCmd}
          />
          <button type="submit" class="btn btn-primary btn-sm">
            <Plus size={14} strokeWidth={1.75} />
            <span>添加片段</span>
          </button>
        </form>
      </section>
    {/if}
  </main>

  {#if activeTab === 'tabs' && hasTabsPerm}
    <footer class="archive-bar">
      <label class="close-opt">
        <input
          type="checkbox"
          checked={store.data.settings.closeTabsAfterArchive}
          onchange={(e) =>
            store.setCloseTabsAfterArchive(
              (e.currentTarget as HTMLInputElement).checked
            )}
        />
        <span>归档后关闭原标签页</span>
      </label>
      <div class="archive-controls">
        <select class="field-select" bind:value={targetGroupId} aria-label="目标分组">
          {#each orderedGroups as grp (grp.id)}
            <option value={grp.id}>{grp.name}</option>
          {/each}
        </select>
        <button
          type="button"
          class="btn btn-primary"
          disabled={selectedIds.length === 0}
          onclick={() => void archiveByIds(selectedIds, targetGroupId)}
        >
          <Archive size={14} strokeWidth={1.75} />
          <span>归档所选 ({selectedIds.length})</span>
        </button>
      </div>
    </footer>
  {/if}
</div>

{#if store.toast}
  <div class="wb-toast sp-toast" role="status" aria-live="polite">
    {store.toast.text}
  </div>
{/if}

<style>
  .sp-shell {
    height: 100vh;
    display: flex;
    flex-direction: column;
    background: var(--bg-canvas);
    color: var(--fg-primary);
    overflow: hidden;
  }

  .sp-header {
    padding: 12px 12px 10px;
    border-bottom: 1px solid var(--border-hairline);
    background: var(--bg-surface);
    flex-shrink: 0;
  }

  /* 0ms 无动画三段式切换 */
  .sp-tabs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 2px;
    padding: 3px;
    border-radius: 10px;
    background: var(--bg-subtle);
    border: 1px solid var(--border-hairline);
  }

  .sp-tabs button {
    height: 30px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: var(--fg-secondary);
    font-size: 0.78125rem;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    transition: none;
  }

  .sp-tabs button.active {
    background: var(--bg-elevated);
    color: var(--fg-primary);
    box-shadow: var(--shadow-tile);
  }

  .sp-body {
    flex: 1;
    overflow-y: auto;
    overflow-x: hidden;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .perm-card {
    margin-top: 24px;
    padding: 22px 18px;
    border-radius: var(--r-panel);
    background: var(--bg-surface);
    border: 1px solid var(--border-hairline);
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }

  .perm-icon {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    background: var(--accent-soft);
    color: var(--accent);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .perm-card h2 {
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 600;
  }

  .perm-card p {
    margin: 0 0 6px;
    font-size: 0.8125rem;
    line-height: 1.55;
    color: var(--fg-secondary);
  }

  .perm-card code {
    font-family: var(--font-mono);
    color: var(--fg-primary);
  }

  .group-drop-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .grp-chip {
    height: 26px;
    padding: 0 10px;
    border-radius: var(--r-pill);
    border: 1px solid var(--border-hairline);
    background: var(--bg-surface);
    color: var(--fg-secondary);
    font-size: 0.75rem;
    font-weight: 500;
    transition: none;
  }

  .grp-chip.is-selected {
    border-color: var(--border-strong);
    color: var(--fg-primary);
  }

  .grp-chip.is-target {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent);
  }

  .list-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.75rem;
  }

  .sp-count {
    color: var(--fg-muted);
    font-size: 0.75rem;
  }

  .toolbar-links {
    display: inline-flex;
    gap: 10px;
  }

  .mini-link {
    border: none;
    background: transparent;
    color: var(--accent);
    font-size: 0.75rem;
    font-weight: 500;
    padding: 0;
  }

  .tab-list,
  .todo-list,
  .snippet-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .tab-row {
    border-radius: 10px;
    border: 1px solid var(--border-hairline);
    background: var(--bg-surface);
    overflow: hidden;
  }

  .tab-row.selected {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  .tab-row.dragging {
    opacity: 0.45;
  }

  .tab-select-btn {
    width: 100%;
    padding: 8px 10px;
    border: none;
    background: transparent;
    display: flex;
    align-items: center;
    gap: 8px;
    text-align: left;
  }

  .check-box {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    border-radius: 4px;
    border: 1.5px solid var(--border-strong);
    background: transparent;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--accent-fg);
    padding: 0;
  }

  .check-box.checked {
    background: var(--accent);
    border-color: var(--accent);
  }

  .tab-fav {
    flex-shrink: 0;
    border-radius: 3px;
  }

  .tab-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .tab-title {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--fg-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .tab-host {
    font-size: 0.6875rem;
    color: var(--fg-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .archive-bar {
    flex-shrink: 0;
    padding: 10px 12px 12px;
    border-top: 1px solid var(--border-hairline);
    background: var(--bg-surface);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .close-opt {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.75rem;
    color: var(--fg-secondary);
    cursor: pointer;
  }

  .archive-controls {
    display: flex;
    gap: 8px;
  }

  .archive-controls .field-select {
    flex: 1;
    min-width: 0;
    height: 36px;
  }

  .sp-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .sp-section h2 {
    margin: 0;
    font-size: 0.875rem;
    font-weight: 600;
  }

  .sec-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .focus-in {
    width: 100%;
  }

  .inline-form {
    display: flex;
    gap: 6px;
  }

  .inline-form .field-input {
    flex: 1;
    min-width: 0;
    height: 34px;
  }

  .btn-sm {
    height: 30px;
    padding: 0 10px;
    font-size: 0.75rem;
    border-radius: 8px;
  }

  .todo-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 9px;
    background: var(--bg-surface);
    border: 1px solid var(--border-hairline);
  }

  .todo-text {
    flex: 1;
    min-width: 0;
    font-size: 0.8125rem;
    overflow-wrap: anywhere;
  }

  .todo-row.done .todo-text {
    color: var(--fg-muted);
    text-decoration: line-through;
  }

  .icon-del,
  .icon-act {
    width: 26px;
    height: 26px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--fg-muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .icon-act:hover {
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  .icon-del:hover,
  .icon-act.danger:hover {
    background: var(--danger-soft);
    color: var(--danger);
  }

  .snippet-row {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 10px;
    border-radius: 9px;
    background: var(--bg-surface);
    border: 1px solid var(--border-hairline);
  }

  .snippet-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .snippet-label {
    font-size: 0.71875rem;
    color: var(--fg-muted);
  }

  .snippet-code {
    font-size: 0.78125rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .snippet-form {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 4px;
  }

  .sp-empty,
  .sp-muted {
    margin: 12px 0;
    text-align: center;
    font-size: 0.8125rem;
    color: var(--fg-muted);
  }

  .sp-toast {
    bottom: 72px;
    font-size: 0.75rem;
    padding: 7px 14px;
  }
</style>
