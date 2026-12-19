<script lang="ts">
  import Search from 'lucide-svelte/icons/search';
  import Flag from 'lucide-svelte/icons/flag';
  import { store } from '$lib/store.svelte';

  interface Props {
    onOpenPalette: () => void;
    onEditMilestone: () => void;
  }

  let { onOpenPalette, onEditMilestone }: Props = $props();

  let now = $state(new Date());

  $effect(() => {
    const timer = setInterval(() => {
      now = new Date();
    }, 1000);
    return () => clearInterval(timer);
  });

  let timeText = $derived.by(() => {
    const h = String(now.getHours()).padStart(2, '0');
    const m = String(now.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  });

  let dateText = $derived.by(() => {
    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return `${now.getMonth() + 1} 月 ${now.getDate()} 日 · ${weekdays[now.getDay()]}`;
  });

  let greeting = $derived.by(() => {
    const h = now.getHours();
    if (h < 5) return '夜深了';
    if (h < 9) return '早上好';
    if (h < 12) return '上午好';
    if (h < 14) return '中午好';
    if (h < 18) return '下午好';
    if (h < 22) return '晚上好';
    return '夜深了';
  });

  let milestoneDays = $derived.by(() => {
    const target = new Date(`${store.data.milestone.targetDate}T00:00:00`);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.ceil((target.getTime() - today.getTime()) / 86_400_000);
  });

  let milestoneLabel = $derived.by(() => {
    const { targetDate, title } = store.data.milestone;
    if (Number.isNaN(milestoneDays)) return `${title} · ${targetDate}`;
    if (milestoneDays > 0) return `距 ${targetDate} ${title} ${milestoneDays} 天`;
    if (milestoneDays === 0) return `今日 ${title}`;
    return `${title} 已过 ${Math.abs(milestoneDays)} 天`;
  });
</script>

<section class="hero" aria-label="时间与全局搜索">
  <button
    type="button"
    class="clock-btn tabular"
    onclick={() => store.toggleFocusMode()}
    title={store.data.settings.focusMode ? '点击恢复启动页 (Z)' : '点击进入禅意专注态 (Z)'}
  >
    <span class="clock-time">{timeText}</span>
    <span class="clock-cue" aria-hidden="true">
      {store.data.settings.focusMode ? '点击返回启动页' : '点击进入专注态 · Z'}
    </span>
  </button>

  <div class="hero-meta">
    <span class="meta-date">{dateText}</span>
    <span class="meta-sep" aria-hidden="true">·</span>
    <span class="meta-greeting">{greeting}</span>
    <button
      type="button"
      class="milestone-pill tabular"
      onclick={onEditMilestone}
      title="点击编辑里程碑"
    >
      <Flag size={12} strokeWidth={1.75} />
      <span>{milestoneLabel}</span>
    </button>
  </div>

  <button
    type="button"
    class="search-trigger"
    onclick={onOpenPalette}
    aria-label="打开全局命令面板"
  >
    <Search size={17} strokeWidth={1.75} class="search-icon" />
    <span class="search-placeholder">
      输入短码、中文拼音、算式，或按 &gt; 执行命令...
    </span>
    <span class="search-keys" aria-hidden="true">
      <kbd class="kbd">/</kbd>
      <kbd class="kbd">Ctrl K</kbd>
    </span>
  </button>
</section>

<style>
  .hero {
    width: 100%;
    max-width: 660px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }

  .clock-btn {
    position: relative;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    border: none;
    background: transparent;
    padding: 4px 20px 18px;
    border-radius: 20px;
    color: var(--fg-primary);
    transition: background-color var(--dur-mid) var(--ease-out),
      transform 120ms var(--ease-out);
  }

  .clock-btn:hover {
    background: var(--bg-subtle);
  }

  .clock-btn:active {
    transform: scale(0.98);
  }

  .clock-time {
    font-family: var(--font-display);
    font-size: clamp(3.5rem, 6.2vw, 4.75rem);
    font-weight: 300;
    line-height: 1.02;
    letter-spacing: -0.035em;
    font-variant-numeric: tabular-nums;
  }

  .clock-cue {
    position: absolute;
    bottom: 4px;
    left: 50%;
    transform: translateX(-50%);
    white-space: nowrap;
    font-size: 0.7rem;
    color: var(--fg-muted);
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--dur-mid) var(--ease-out);
  }

  .clock-btn:hover .clock-cue,
  .clock-btn:focus-visible .clock-cue {
    opacity: 1;
  }

  .hero-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 8px 10px;
    margin-top: 2px;
    margin-bottom: 24px;
    font-size: 0.875rem;
    color: var(--fg-secondary);
  }

  .meta-sep {
    color: var(--fg-muted);
  }

  .milestone-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding: 0 11px;
    border-radius: var(--r-pill);
    border: 1px solid var(--border-hairline);
    background: var(--bg-surface);
    color: var(--fg-secondary);
    font-size: 0.78125rem;
    font-weight: 500;
    box-shadow: var(--inset-top);
    transition: border-color var(--dur-mid) var(--ease-out),
      color var(--dur-mid) var(--ease-out),
      transform 120ms var(--ease-out);
  }

  .milestone-pill:hover {
    border-color: var(--accent);
    color: var(--accent);
  }

  .milestone-pill:active {
    transform: scale(0.96);
  }

  .search-trigger {
    width: 100%;
    max-width: 580px;
    height: 50px;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 12px 0 18px;
    border-radius: var(--r-pill);
    border: 1px solid var(--border-hairline);
    background: var(--bg-surface);
    color: var(--fg-muted);
    box-shadow: var(--shadow-tile);
    text-align: left;
    transition: border-color var(--dur-mid) var(--ease-out),
      box-shadow var(--dur-mid) var(--ease-out),
      transform 120ms var(--ease-out);
  }

  .search-trigger:hover {
    border-color: var(--border-strong);
    box-shadow: var(--shadow-tile-hover);
    color: var(--fg-secondary);
  }

  .search-trigger:active {
    transform: scale(0.99);
  }

  .search-placeholder {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.90625rem;
  }

  .search-keys {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex-shrink: 0;
  }

  @media (max-width: 540px) {
    .search-keys {
      display: none;
    }

    .search-placeholder {
      font-size: 0.84375rem;
    }
  }
</style>
