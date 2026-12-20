<script lang="ts">
  import { matchExclusiveBrandSpec } from '$lib/defaults';
  import { getCachedIconObjectUrl } from '$lib/icons/cache';
  import { getExtensionFaviconUrl } from '$lib/storage';
  import { store } from '$lib/store.svelte';
  import type { BuiltinIconId, IconMode } from '$lib/types';

  interface Props {
    title: string;
    url?: string;
    iconMode?: IconMode;
    builtinIcon?: BuiltinIconId;
    iconCacheKey?: string;
    normalizedMode?: 'full-bleed' | 'framed';
    iconNeedsLightPlate?: boolean;
    iconNeedsDarkPlate?: boolean;
    badgeColor?: string;
    badgeText?: string;
    size?: number;
  }

  let {
    title,
    url = '',
    iconMode = 'badge',
    builtinIcon,
    iconCacheKey,
    normalizedMode,
    iconNeedsLightPlate = false,
    iconNeedsDarkPlate = false,
    badgeColor = '#2d5a4c',
    badgeText = '',
    size = 28,
  }: Props = $props();

  let faviconFailed = $state(false);
  let cachedUrl = $state<string | null>(null);

  const ICON_BG: Record<BuiltinIconId, string> = {
    chatgpt: '#1c1f24',
    grok: '#16181d',
    deepseek: '#274c8f',
    claude: '#a85334',
    github: '#1c1f24',
    peaktome: '#2d5a4c',
    supportops: '#295377',
    obsidian: '#4a3d6b',
    youtube: '#b53128',
    bilibili: '#247ba0',
  };

  let exclusiveBrand = $derived(matchExclusiveBrandSpec({ title, url }));
  let effectiveBuiltinIcon = $derived<BuiltinIconId | undefined>(
    builtinIcon ?? (iconMode !== 'badge' ? exclusiveBrand?.builtinIcon : undefined)
  );
  let isBuiltin = $derived(
    (iconMode === 'builtin' && Boolean(builtinIcon)) ||
      (iconMode !== 'badge' && Boolean(exclusiveBrand))
  );
  let isBadge = $derived(iconMode === 'badge');

  $effect(() => {
    const _u = url;
    faviconFailed = false;
  });

  $effect(() => {
    const key = iconCacheKey;
    if (!key || isBuiltin || isBadge) {
      cachedUrl = null;
      return;
    }
    let alive = true;
    void getCachedIconObjectUrl(key).then((resolved) => {
      if (alive) cachedUrl = resolved;
    });
    return () => {
      alive = false;
    };
  });

  // 扩展环境下若无 IndexedDB 归一化缓存且非 builtin / badge，回退本地 /_favicon/
  let extFavicon = $derived(
    !isBuiltin &&
      !isBadge &&
      !cachedUrl &&
      (iconMode === 'auto' || iconMode === 'cover') &&
      url &&
      !faviconFailed
      ? getExtensionFaviconUrl(url)
      : null
  );

  // 修复 Bug：auto 模式下若已判定为 full-bleed，仍须直接铺满 Squircle，杜绝白框套彩框
  let isFullBleedCached = $derived(
    cachedUrl !== null &&
      (iconMode === 'cover' || normalizedMode === 'full-bleed')
  );

  let isDarkTheme = $derived(store.data.settings.theme === 'dark');

  let plateBg = $derived.by(() => {
    if (isBuiltin && effectiveBuiltinIcon) return ICON_BG[effectiveBuiltinIcon];
    if (isBadge) return badgeColor;
    if (isFullBleedCached) return 'transparent';
    if (cachedUrl && normalizedMode === 'framed') {
      if (isDarkTheme && iconNeedsLightPlate) return 'rgba(242, 244, 248, 0.90)';
      if (!isDarkTheme && iconNeedsDarkPlate) return 'rgba(28, 31, 38, 0.88)';
      return 'var(--bg-surface)';
    }
    if (extFavicon && iconMode === 'auto') return 'var(--bg-surface)';
    return badgeColor;
  });

  let monogram = $derived(
    (badgeText || title.slice(0, 2) || 'WB').slice(0, 2).toUpperCase()
  );
</script>

<span
  class="brand-icon-wrap squircle"
  class:is-framed={Boolean(!isBuiltin && !isBadge && cachedUrl && !isFullBleedCached)}
  style:background={plateBg}
>
  {#if isBuiltin && effectiveBuiltinIcon}
    <svg
      class="builtin-svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      preserveAspectRatio="xMidYMid meet"
      fill="none"
      stroke="#f7f6f2"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {#if effectiveBuiltinIcon === 'chatgpt'}
        <circle cx="12" cy="12" r="3" />
        <path d="M12 3a4.5 4.5 0 0 1 4.2 6" />
        <path d="M19.8 7.5a4.5 4.5 0 0 1-3.1 6.7" />
        <path d="M19.8 16.5a4.5 4.5 0 0 1-7.3 1" />
        <path d="M12 21a4.5 4.5 0 0 1-4.2-6" />
        <path d="M4.2 16.5a4.5 4.5 0 0 1 3.1-6.7" />
        <path d="M4.2 7.5a4.5 4.5 0 0 1 7.3-1" />
      {:else if effectiveBuiltinIcon === 'grok'}
        <circle cx="12" cy="12" r="8.2" />
        <path d="M6.8 17.2 17.6 6.4" stroke-width="2" />
      {:else if effectiveBuiltinIcon === 'deepseek'}
        <path d="M4 13.5c2.2-5 7.5-7 13-5.2 2 .7 3.2 2 3.2 3.7 0 2.8-2.6 5.2-6.8 5.2-3.4 0-5.4-1.3-6.6-2.8" />
        <path d="M17.5 11.2h.01" stroke-width="2.5" />
        <path d="M4 13.5c-1-1.6-.6-3.2.5-4" />
      {:else if effectiveBuiltinIcon === 'claude'}
        <path d="M12 4v16" />
        <path d="M4 12h16" />
        <path d="M6.3 6.3l11.4 11.4" />
        <path d="M17.7 6.3 6.3 17.7" />
      {:else if effectiveBuiltinIcon === 'github'}
        <path d="M9 19c-4.2 1.3-4.2-2.2-5.8-2.7" />
        <path d="M15 21v-3.5a3 3 0 0 0-.9-2.3c2.9-.3 5.9-1.4 5.9-6.3a4.9 4.9 0 0 0-1.3-3.4 4.5 4.5 0 0 0-.1-3.4s-1.1-.3-3.6 1.3a12.3 12.3 0 0 0-6 0C6.5 1.8 5.4 2.1 5.4 2.1a4.5 4.5 0 0 0-.1 3.4A4.9 4.9 0 0 0 4 8.9c0 4.9 3 6 5.9 6.3a3 3 0 0 0-.9 2.3V21" />
      {:else if effectiveBuiltinIcon === 'peaktome'}
        <path d="M3.8 15.8 9.6 6.4l3.6 5.3 2.5-3.2 4.5 7.3" />
        <path d="M3 18.8c3-1.2 6.2-1.2 9 .7 2.8-1.9 6-1.9 9-.7" />
      {:else if effectiveBuiltinIcon === 'supportops'}
        <path d="M4.5 13v-1a7.5 7.5 0 0 1 15 0v1" />
        <rect x="3" y="12" width="3.5" height="6" rx="1.5" />
        <rect x="17.5" y="12" width="3.5" height="6" rx="1.5" />
        <path d="M19 18v1a2.5 2.5 0 0 1-2.5 2.5H13" />
      {:else if effectiveBuiltinIcon === 'obsidian'}
        <polygon points="12 3 19 8.5 16.5 19.5 10.5 21 5 14 7.5 6.5" />
        <path d="M12 3 9.5 11.5 16.5 19.5" />
        <path d="M9.5 11.5 5 14" />
        <path d="M9.5 11.5 19 8.5" />
      {:else if effectiveBuiltinIcon === 'youtube'}
        <rect x="3" y="5.5" width="18" height="13" rx="3.5" />
        <polygon points="10.2 9.4 15.5 12 10.2 14.6" fill="#f7f6f2" stroke="none" />
      {:else if effectiveBuiltinIcon === 'bilibili'}
        <path d="m8 4 3 3" />
        <path d="m16 4-3 3" />
        <rect x="3.5" y="7" width="17" height="12" rx="3" />
        <path d="M8.5 12v2" stroke-width="2" />
        <path d="M15.5 12v2" stroke-width="2" />
      {/if}
    </svg>
  {:else if isBadge}
    <span class="monogram">{monogram}</span>
  {:else if cachedUrl}
    <img
      src={cachedUrl}
      alt=""
      loading="lazy"
      class:cover-img={isFullBleedCached}
      class:framed-img={!isFullBleedCached}
    />
  {:else if extFavicon}
    <img
      src={extFavicon}
      alt=""
      loading="lazy"
      class:cover-img={iconMode === 'cover'}
      class:contain-img={iconMode !== 'cover'}
      onerror={() => {
        faviconFailed = true;
      }}
    />
  {:else}
    <span class="monogram">{monogram}</span>
  {/if}
</span>

<style>
  .brand-icon-wrap {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    color: #f7f6f2;
    user-select: none;
  }

  :global(:root[data-theme='dark']) .brand-icon-wrap {
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
  }

  .brand-icon-wrap.is-framed {
    border: 1px solid var(--border-hairline);
  }

  .builtin-svg {
    display: block;
    flex-shrink: 0;
  }

  .cover-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  /* 96x96 归一化透明图标内部已按严格等比 60% 光学居中，直接 contain 贴合不二次缩放 */
  .framed-img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    display: block;
  }

  .contain-img {
    width: 60%;
    height: 60%;
    object-fit: contain;
    display: block;
  }

  .monogram {
    font-family: var(--font-display);
    font-weight: 600;
    font-size: 1rem;
    letter-spacing: -0.02em;
    line-height: 1;
    color: #f7f6f2;
  }
</style>
