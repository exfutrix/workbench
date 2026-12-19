<script lang="ts">
  import ArrowLeft from 'lucide-svelte/icons/arrow-left';
  import { store } from '$lib/store.svelte';

  let draft = $state('');
  let now = $state(new Date());

  $effect(() => {
    draft = store.data.dailyFocus;
  });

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

  function commitFocus() {
    if (draft !== store.data.dailyFocus) {
      store.setDailyFocus(draft.trim());
    }
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitFocus();
      (e.currentTarget as HTMLInputElement).blur();
      store.showToast('今日核心焦点已保存');
    }
  }
</script>

<section class="focus-layer" aria-label="禅意专注态">
  <div class="focus-clock-time tabular" aria-label={`当前时间 ${timeText}`}>
    {timeText}
  </div>
  <div class="focus-date-row">
    <span>{dateText}</span>
    <span class="meta-sep" aria-hidden="true">·</span>
    <span>{greeting}</span>
  </div>

  <label class="focus-label" for="wb-daily-focus">今日唯一核心焦点</label>
  <input
    id="wb-daily-focus"
    class="focus-input"
    type="text"
    placeholder="写下今天最重要的那一件事..."
    maxlength="80"
    bind:value={draft}
    onblur={commitFocus}
    onkeydown={handleKeydown}
  />
  <button
    type="button"
    class="btn btn-ghost focus-exit"
    onclick={() => store.toggleFocusMode(false)}
  >
    <ArrowLeft size={14} strokeWidth={1.75} />
    <span>恢复启动页</span>
  </button>
</section>

<style>
  .focus-layer {
    width: 100%;
    max-width: 560px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }

  .focus-clock-time {
    font-family: var(--font-display);
    font-size: clamp(4rem, 7vw, 5.4rem);
    font-weight: 350;
    line-height: 1.02;
    letter-spacing: -0.04em;
    font-variant-numeric: tabular-nums;
    color: var(--fg-primary);
    user-select: none;
  }

  .focus-date-row {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin-top: 10px;
    margin-bottom: 44px;
    font-size: 0.90625rem;
    color: var(--fg-secondary);
  }

  .meta-sep {
    color: var(--fg-muted);
    opacity: 0.7;
  }

  .focus-label {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--fg-muted);
    letter-spacing: 0.04em;
    margin-bottom: 8px;
  }

  .focus-input {
    width: 100%;
    border: none;
    border-bottom: 1px solid var(--border-strong);
    background: transparent;
    padding: 10px 8px;
    text-align: center;
    font-family: var(--font-serif);
    font-size: 1.5rem;
    font-weight: 500;
    color: var(--fg-primary);
    transition: border-color var(--dur-mid) var(--ease-smooth);
  }

  .focus-input::placeholder {
    color: var(--fg-muted);
    opacity: 0.7;
    font-family: var(--font-sans);
    font-size: 1.0625rem;
    font-weight: 400;
  }

  .focus-input:focus {
    outline: none;
    border-bottom-color: var(--accent);
    box-shadow: none;
  }

  .focus-exit {
    margin-top: 22px;
    font-size: 0.8125rem;
  }
</style>
