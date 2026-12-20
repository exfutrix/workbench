<script lang="ts">
  import { onMount } from 'svelte';
  import Check from 'lucide-svelte/icons/check';
  import Search from 'lucide-svelte/icons/search';
  import BookmarkPlus from 'lucide-svelte/icons/bookmark-plus';
  import PanelRightOpen from 'lucide-svelte/icons/panel-right-open';
  import { generateOklchBadge } from '$lib/icons/badge';
  import { fetchAndNormalizeIcon } from '$lib/icons/pipeline';
  import {
    detectSearchTemplate,
    type DetectedSearchTemplate,
  } from '$lib/searchTemplate';
  import {
    cloneState,
    getExtensionFaviconUrl,
    isSafeUrl,
    loadState,
    normalizeUrl,
    saveState,
  } from '$lib/storage';
  import type { Group, ShortcutItem, ThemeId } from '$lib/types';

  let groups = $state<Group[]>([]);
  let title = $state('');
  let rawUrl = $state('');
  let groupId = $state('ai');
  let alias = $state('');
  let useTemplate = $state(false);
  let detectedTemplate = $state<DetectedSearchTemplate | null>(null);
  let theme = $state<ThemeId>('atmosphere');
  let previewFavicon = $state<string | null>(null);
  let badgeColor = $state('#2d5a4c');
  let badgeText = $state('WB');
  let errorMsg = $state('');
  let saved = $state(false);
  let saving = $state(false);
  let loading = $state(true);
  let activeWindowId = $state<number | undefined>(undefined);
  let titleInputEl = $state<HTMLInputElement | null>(null);

  let effectiveUrl = $derived(
    useTemplate && detectedTemplate ? detectedTemplate.templateUrl : rawUrl
  );

  onMount(async () => {
    const state = await loadState();
    groups = [...state.groups].sort((a, b) => a.order - b.order);
    theme = state.settings.theme;
    document.documentElement.setAttribute('data-theme', theme);
    groupId =
      groups.find((g) => g.id === state.settings.lastPopupGroupId)?.id ||
      groups[0]?.id ||
      'ai';

    if (typeof chrome !== 'undefined' && chrome.tabs?.query) {
      try {
        const [tab] = await chrome.tabs.query({
          active: true,
          currentWindow: true,
        });
        if (tab?.windowId !== undefined) {
          activeWindowId = tab.windowId;
        }
        if (tab?.url && isSafeUrl(tab.url)) {
          rawUrl = tab.url;
          title = (tab.title || '').trim();
          previewFavicon = getExtensionFaviconUrl(tab.url);
          const tpl = detectSearchTemplate(tab.url);
          if (tpl) {
            detectedTemplate = tpl;
            alias = tpl.suggestedAlias;
          }
        }
      } catch {
        // 忽略受限页面（如 chrome://）读取错误
      }
    }

    const badge = generateOklchBadge(rawUrl, title);
    badgeColor = badge.badgeColor;
    badgeText = badge.badgeText;
    loading = false;

    queueMicrotask(() => {
      titleInputEl?.focus();
      titleInputEl?.select();
    });
  });

  async function handleSave(e: SubmitEvent) {
    e.preventDefault();
    if (saving || saved) return;

    const cleanUrl = normalizeUrl(effectiveUrl);
    if (!cleanUrl) {
      errorMsg = '当前页面地址不支持收藏（仅支持 http/https/obsidian 等协议）';
      return;
    }

    saving = true;
    errorMsg = '';

    const cleanTitle = title.trim() || new URL(cleanUrl).hostname.replace(/^www\./, '');
    const cleanAlias = alias.trim().toLowerCase();
    const state = await loadState();
    const next = cloneState(state);
    const badge = generateOklchBadge(cleanUrl, cleanTitle);
    const maxOrder = next.shortcuts.reduce((acc, s) => Math.max(acc, s.order), -1);

    const newItem: ShortcutItem = {
      id: `sc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      groupId,
      folderId: null,
      title: cleanTitle,
      url: cleanUrl,
      altUrl: '',
      alias: cleanAlias,
      isSearchTemplate: useTemplate && Boolean(detectedTemplate),
      iconMode: 'badge',
      badgeColor: badge.badgeColor,
      badgeText: badge.badgeText,
      keywords: [],
      visitTimestamps: [],
      visitCount: 0,
      lastVisitedAt: null,
      order: maxOrder + 1,
    };

    next.shortcuts.push(newItem);
    next.settings.lastPopupGroupId = groupId;
    next.updatedAt = Date.now();
    await saveState(next);

    // 轻量后台归一化图标（最多等待 2.2s，不阻塞秒级关闭体验）
    await Promise.race([
      (async () => {
        try {
          const res = await fetchAndNormalizeIcon(
            cleanUrl,
            cleanTitle,
            theme,
            newItem.id
          );
          const fresh = await loadState();
          const target = fresh.shortcuts.find((s) => s.id === newItem.id);
          if (target && res.iconCacheKey) {
            target.iconCacheKey = res.iconCacheKey;
            target.normalizedMode = res.normalizedMode;
            target.iconNeedsLightPlate = res.iconNeedsLightPlate;
            target.iconNeedsDarkPlate = res.iconNeedsDarkPlate;
            target.badgeColor = res.badgeColor;
            target.badgeText = res.badgeText;
            fresh.updatedAt = Date.now();
            await saveState(fresh);
          }
        } catch {
          // 离线或超时静默保留确定性 OKLCH 徽章
        }
      })(),
      new Promise((resolve) => setTimeout(resolve, 1800)),
    ]);

    saved = true;
    saving = false;
    setTimeout(() => {
      window.close();
    }, 600);
  }
</script>

<div class="popup-shell">
  <header class="popup-head">
    <span class="popup-icon squircle" style:background={badgeColor}>
      {#if previewFavicon}
        <img
          src={previewFavicon}
          alt=""
          width="24"
          height="24"
          onerror={() => {
            previewFavicon = null;
          }}
        />
      {:else}
        <span>{badgeText}</span>
      {/if}
    </span>
    <div class="popup-head-text">
      <h1>收藏到 Workbench</h1>
      <p class="popup-url mono">{effectiveUrl || '未检测到可收藏页面'}</p>
    </div>
    <button
      type="button"
      class="sidepanel-trigger"
      title="打开侧边栏整理标签"
      aria-label="打开侧边栏整理标签"
      onclick={async () => {
        if (
          typeof chrome !== 'undefined' &&
          chrome.sidePanel?.open &&
          activeWindowId !== undefined
        ) {
          try {
            await chrome.sidePanel.open({ windowId: activeWindowId });
          } catch {
            // 忽略窗口受限异常
          }
          window.close();
        }
      }}
    >
      <PanelRightOpen size={16} strokeWidth={1.75} />
    </button>
  </header>

  {#if saved}
    <div class="saved-state" role="status">
      <span class="saved-badge">
        <Check size={18} strokeWidth={2.25} />
      </span>
      <p>已收藏至「{groups.find((g) => g.id === groupId)?.name || '分组'}」</p>
    </div>
  {:else if !loading && !rawUrl}
    <div class="restricted-state" role="status">
      <p>当前页面（如浏览器内置页或扩展页）不支持直接收藏。</p>
      <p class="restricted-sub">可在普通网页使用 <code>Alt+Shift+S</code> 一键收藏，或点击右上角打开侧边栏整理标签。</p>
    </div>
  {:else if !loading}
    <form class="popup-form" onsubmit={handleSave}>
      <div class="field">
        <label class="field-label" for="pop-title">名称（回车一秒收藏）</label>
        <input
          bind:this={titleInputEl}
          id="pop-title"
          class="field-input"
          type="text"
          bind:value={title}
          placeholder="输入快捷方式名称"
          required
        />
      </div>

      <div class="popup-row">
        <div class="field">
          <label class="field-label" for="pop-group">目标分组</label>
          <select id="pop-group" class="field-select" bind:value={groupId}>
            {#each groups as grp (grp.id)}
              <option value={grp.id}>{grp.name}</option>
            {/each}
          </select>
        </div>
        <div class="field alias-field">
          <label class="field-label" for="pop-alias">短码（可选）</label>
          <input
            id="pop-alias"
            class="field-input mono"
            type="text"
            maxlength="12"
            bind:value={alias}
            placeholder="如 pt"
          />
        </div>
      </div>

      {#if detectedTemplate}
        <label class="tpl-toggle">
          <input type="checkbox" bind:checked={useTemplate} />
          <Search size={13} strokeWidth={1.75} />
          <span>保存为 <code>%s</code> 快捷搜索（检测到参数 <code>{detectedTemplate.paramName}=</code>）</span>
        </label>
      {/if}

      {#if errorMsg}
        <p class="field-error" role="alert">{errorMsg}</p>
      {/if}

      <div class="popup-actions">
        <span class="kbd-hint"><kbd class="kbd">↵</kbd> 保存</span>
        <button type="submit" class="btn btn-primary" disabled={saving}>
          <BookmarkPlus size={14} strokeWidth={1.75} />
          {saving ? '保存中...' : '立即收藏'}
        </button>
      </div>
    </form>
  {/if}
</div>

<style>
  .popup-shell {
    width: 360px;
    padding: 16px;
    background: var(--bg-elevated);
    color: var(--fg-primary);
  }

  .popup-head {
    display: flex;
    align-items: center;
    gap: 11px;
    margin-bottom: 14px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--border-hairline);
  }

  .popup-icon {
    width: 38px;
    height: 38px;
    flex-shrink: 0;
    border-radius: 10px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    color: #f7f6f2;
    font-size: 0.875rem;
    font-weight: 600;
  }

  .popup-icon img {
    width: 24px;
    height: 24px;
    object-fit: contain;
  }

  .popup-head-text {
    min-width: 0;
    flex: 1;
  }

  h1 {
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 600;
    letter-spacing: -0.01em;
  }

  .popup-url {
    margin: 2px 0 0;
    font-size: 0.71875rem;
    color: var(--fg-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .sidepanel-trigger {
    width: 30px;
    height: 30px;
    flex-shrink: 0;
    border: 1px solid var(--border-hairline);
    border-radius: 8px;
    background: var(--bg-surface);
    color: var(--fg-secondary);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .sidepanel-trigger:hover {
    border-color: var(--accent);
    color: var(--accent);
  }

  .popup-form .field {
    margin-bottom: 10px;
  }

  .popup-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 112px);
    gap: 8px;
    min-width: 0;
  }

  .tpl-toggle {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 10px;
    margin-bottom: 10px;
    border-radius: 9px;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 0.75rem;
    font-weight: 500;
    cursor: pointer;
  }

  .tpl-toggle code {
    font-family: var(--font-mono);
    font-weight: 600;
  }

  .popup-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 12px;
  }

  .kbd-hint {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 0.75rem;
    color: var(--fg-muted);
  }

  .saved-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 20px 8px;
    text-align: center;
  }

  .saved-badge {
    width: 38px;
    height: 38px;
    border-radius: 50%;
    background: var(--success-soft);
    color: var(--success);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .saved-state p {
    margin: 0;
    font-size: 0.875rem;
    font-weight: 500;
  }

  .restricted-state {
    padding: 16px 6px 8px;
    text-align: center;
    font-size: 0.8125rem;
    color: var(--fg-secondary);
  }

  .restricted-state p {
    margin: 0 0 8px;
  }

  .restricted-sub {
    font-size: 0.75rem;
    color: var(--fg-muted);
    line-height: 1.5;
  }

  .restricted-sub code {
    font-family: var(--font-mono);
    font-size: 0.71875rem;
  }
</style>
