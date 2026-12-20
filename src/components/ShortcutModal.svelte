<script lang="ts">
  import X from 'lucide-svelte/icons/x';
  import RefreshCw from 'lucide-svelte/icons/refresh-cw';
  import ChevronDown from 'lucide-svelte/icons/chevron-down';
  import ChevronRight from 'lucide-svelte/icons/chevron-right';
  import { BADGE_PALETTE } from '$lib/defaults';
  import { fadeSoft, popSoft } from '$lib/motion';
  import { focusTrap } from '$lib/focusTrap';
  import { store } from '$lib/store.svelte';
  import type { IconMode, ShortcutItem } from '$lib/types';

  interface Props {
    open: boolean;
    editing: ShortcutItem | null;
    defaultGroupId?: string;
    onClose: () => void;
  }

  let { open, editing, defaultGroupId, onClose }: Props = $props();

  let url = $state('');
  let title = $state('');
  let groupId = $state('');
  let alias = $state('');
  let altUrl = $state('');
  let isSearchTemplate = $state(false);
  let iconMode = $state<IconMode>('badge');
  let badgeColor = $state(BADGE_PALETTE[0]);
  let badgeText = $state('');
  let showMore = $state(false);
  let errorMsg = $state('');
  let urlInputEl = $state<HTMLInputElement | null>(null);

  $effect(() => {
    if (open) {
      errorMsg = '';
      if (editing) {
        url = editing.url;
        title = editing.title;
        groupId = editing.groupId;
        alias = editing.alias;
        altUrl = editing.altUrl || '';
        isSearchTemplate = Boolean(editing.isSearchTemplate);
        iconMode = editing.iconMode;
        badgeColor = editing.badgeColor;
        badgeText = editing.badgeText;
        showMore = Boolean(editing.alias || editing.altUrl || editing.isSearchTemplate);
      } else {
        url = '';
        title = '';
        groupId = defaultGroupId || store.data.groups[0]?.id || 'ai';
        alias = '';
        altUrl = '';
        isSearchTemplate = false;
        iconMode = 'badge';
        badgeColor = BADGE_PALETTE[Math.floor(Math.random() * BADGE_PALETTE.length)];
        badgeText = '';
        showMore = false;
      }
      queueMicrotask(() => urlInputEl?.focus());
    }
  });

  function handleSubmit(e: SubmitEvent) {
    e.preventDefault();
    const res = store.saveShortcut({
      id: editing?.id,
      url,
      title,
      groupId,
      alias,
      altUrl,
      isSearchTemplate,
      iconMode,
      badgeColor,
      badgeText,
    });
    if (!res.ok) {
      errorMsg = res.error || '保存失败';
      return;
    }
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
      aria-labelledby="shortcut-modal-title"
      use:focusTrap
      transition:popSoft={{ duration: 240, y: -4, scale: 0.97 }}
    >
      <div class="modal-header">
        <h2 id="shortcut-modal-title" class="modal-title">
          {editing ? '编辑快捷方式' : '添加快捷方式'}
        </h2>
        <button type="button" class="btn btn-ghost close-btn" onclick={onClose} aria-label="关闭">
          <X size={16} strokeWidth={1.75} />
        </button>
      </div>

      <form class="modal-form" onsubmit={handleSubmit}>
        <div class="modal-scroll">
          <div class="field">
            <label class="field-label" for="sc-url">网址</label>
            <input
              bind:this={urlInputEl}
              id="sc-url"
              class="field-input"
              type="text"
              placeholder="https://github.com 或 http://localhost:3000"
              bind:value={url}
              required
            />
          </div>

          <div class="field">
            <label class="field-label" for="sc-title">名称</label>
            <input
              id="sc-title"
              class="field-input"
              type="text"
              placeholder="留空则自动从网址提取"
              bind:value={title}
            />
          </div>

          <div class="field">
            <label class="field-label" for="sc-group">分组</label>
            <select id="sc-group" class="field-select" bind:value={groupId}>
              {#each store.data.groups as grp (grp.id)}
                <option value={grp.id}>{grp.name}</option>
              {/each}
            </select>
          </div>

          <button
            type="button"
            class="more-toggle"
            aria-expanded={showMore}
            onclick={() => (showMore = !showMore)}
          >
            {#if showMore}
              <ChevronDown size={14} strokeWidth={1.75} />
            {:else}
              <ChevronRight size={14} strokeWidth={1.75} />
            {/if}
            <span>更多选项</span>
          </button>

          {#if showMore}
            <div class="more-panel">
              <div class="field-row">
                <div class="field">
                  <label class="field-label" for="sc-alias">短码 (alias)</label>
                  <input
                    id="sc-alias"
                    class="field-input mono"
                    type="text"
                    placeholder="如 pt"
                    maxlength="12"
                    bind:value={alias}
                  />
                </div>
                <div class="field">
                  <label class="field-label" for="sc-badge-text">徽章文字</label>
                  <input
                    id="sc-badge-text"
                    class="field-input"
                    type="text"
                    placeholder="最多 2 字"
                    maxlength="2"
                    bind:value={badgeText}
                  />
                </div>
              </div>

              <div class="field">
                <label class="field-label" for="sc-alt-url">备用 / 本地开发地址</label>
                <input
                  id="sc-alt-url"
                  class="field-input"
                  type="text"
                  placeholder="http://localhost:5173（命令面板 Ctrl+↵ 打开）"
                  bind:value={altUrl}
                />
              </div>

              <div class="field">
                <label class="field-label" for="sc-icon-mode">图标模式</label>
                <div class="icon-mode-row">
                  <select id="sc-icon-mode" class="field-select" bind:value={iconMode}>
                    {#if editing?.builtinIcon}
                      <option value="builtin">内置矢量图标</option>
                    {/if}
                    <option value="auto">智能归一化图标（缓存离线）</option>
                    <option value="cover">强制满幅圆角（cover）</option>
                    <option value="badge">纯色字母徽章</option>
                  </select>
                  {#if editing}
                    <button
                      type="button"
                      class="btn refresh-icon-btn"
                      title="重新执行四级图标归一化管线"
                      onclick={() => void store.refreshShortcutIcon(editing.id, false)}
                    >
                      <RefreshCw size={14} strokeWidth={1.75} />
                      <span>刷新</span>
                    </button>
                  {/if}
                </div>
              </div>

              <div class="field">
                <span class="field-label">徽章底色</span>
                <div class="swatches">
                  {#each BADGE_PALETTE as color}
                    <button
                      type="button"
                      class="swatch"
                      class:selected={badgeColor === color}
                      style:background-color={color}
                      aria-label={`选择颜色 ${color}`}
                      onclick={() => (badgeColor = color)}
                    ></button>
                  {/each}
                </div>
              </div>

              <label class="check-row">
                <input type="checkbox" bind:checked={isSearchTemplate} />
                <span>设为 <code>%s</code> 搜索模板（输入「短码 空格 关键词」直搜）</span>
              </label>
            </div>
          {/if}

          {#if errorMsg}
            <p class="field-error" role="alert">{errorMsg}</p>
          {/if}
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" onclick={onClose}>取消</button>
          <button type="submit" class="btn btn-primary">
            {editing ? '保存修改' : '添加'}
          </button>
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

  .more-toggle {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    border: none;
    background: transparent;
    padding: 4px 0;
    color: var(--fg-secondary);
    font-size: 0.8125rem;
    font-weight: 500;
  }

  .more-toggle:hover {
    color: var(--fg-primary);
  }

  .modal-form {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    min-width: 0;
  }

  .modal-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    padding-right: 2px;
    padding-bottom: 8px;
  }

  .modal-form .modal-footer {
    margin-top: 12px;
    padding-top: 14px;
    border-top: 1px solid var(--border-hairline);
  }

  .more-panel {
    margin-top: 8px;
    padding: 12px;
    border-radius: 12px;
    background: var(--bg-canvas);
    border: 1px solid var(--border-hairline);
    overflow-x: hidden;
    box-sizing: border-box;
  }

  .modal-scroll .field {
    margin-bottom: 10px;
  }

  .more-panel .field {
    margin-bottom: 9px;
    gap: 5px;
  }

  .more-panel .field-input,
  .more-panel .field-select {
    height: 34px;
    font-size: 0.84375rem;
  }

  .more-panel .refresh-icon-btn {
    height: 34px;
  }

  .field-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    min-width: 0;
  }

  .swatches {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .swatch {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    border: 2px solid transparent;
    padding: 0;
  }

  .swatch.selected {
    box-shadow: 0 0 0 2px var(--bg-canvas), 0 0 0 4px var(--fg-primary);
  }

  .check-row {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 0.78125rem;
    color: var(--fg-secondary);
    cursor: pointer;
  }

  .check-row code {
    font-family: var(--font-mono);
    color: var(--fg-primary);
  }

  .icon-mode-row {
    display: flex;
    gap: 8px;
  }

  .icon-mode-row .field-select {
    flex: 1;
    min-width: 0;
  }

  .refresh-icon-btn {
    height: 38px;
    padding: 0 12px;
    flex-shrink: 0;
  }
</style>
