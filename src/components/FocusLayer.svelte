<script lang="ts">
  import ArrowLeft from 'lucide-svelte/icons/arrow-left';
  import Play from 'lucide-svelte/icons/play';
  import Pause from 'lucide-svelte/icons/pause';
  import RotateCcw from 'lucide-svelte/icons/rotate-ccw';
  import { store } from '$lib/store.svelte';

  const DEFAULT_TITLE = 'Workbench · 个人工作台';

  let draft = $state('');
  let now = $state(new Date());

  // 专注态内置轻量番茄钟（仅存在于 Layer 0，不影响启动页/工作台）
  let pomoPreset = $state<25 | 45>(25);
  let pomoRemaining = $state(25 * 60);
  let pomoRunning = $state(false);

  $effect(() => {
    draft = store.data.dailyFocus;
  });

  $effect(() => {
    const timer = setInterval(() => {
      now = new Date();
    }, 1000);
    return () => clearInterval(timer);
  });

  let pomoText = $derived.by(() => {
    const mins = String(Math.floor(pomoRemaining / 60)).padStart(2, '0');
    const secs = String(pomoRemaining % 60).padStart(2, '0');
    return `${mins}:${secs}`;
  });

  let isPomoDirty = $derived(pomoRemaining < pomoPreset * 60);

  $effect(() => {
    if (!pomoRunning) {
      if (typeof document !== 'undefined' && document.title !== DEFAULT_TITLE) {
        document.title = DEFAULT_TITLE;
      }
      return;
    }

    if (typeof document !== 'undefined') {
      document.title = `${pomoText} · 专注中`;
    }

    const tick = setInterval(() => {
      if (pomoRemaining <= 1) {
        pomoRunning = false;
        pomoRemaining = pomoPreset * 60;
        if (typeof document !== 'undefined') {
          document.title = DEFAULT_TITLE;
        }
        store.showToast('本轮专注已完成，起身休息片刻');
        return;
      }
      pomoRemaining -= 1;
      if (typeof document !== 'undefined') {
        const mins = String(Math.floor(pomoRemaining / 60)).padStart(2, '0');
        const secs = String(pomoRemaining % 60).padStart(2, '0');
        document.title = `${mins}:${secs} · 专注中`;
      }
    }, 1000);

    return () => {
      clearInterval(tick);
      if (typeof document !== 'undefined') {
        document.title = DEFAULT_TITLE;
      }
    };
  });

  function selectPomoPreset(mins: 25 | 45) {
    pomoPreset = mins;
    pomoRunning = false;
    pomoRemaining = mins * 60;
    if (typeof document !== 'undefined') {
      document.title = DEFAULT_TITLE;
    }
  }

  function togglePomodoro() {
    pomoRunning = !pomoRunning;
  }

  function resetPomodoro() {
    pomoRunning = false;
    pomoRemaining = pomoPreset * 60;
    if (typeof document !== 'undefined') {
      document.title = DEFAULT_TITLE;
    }
  }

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

  <div class="pomo-capsule" aria-label="专注番茄钟">
    <div class="pomo-presets" role="group" aria-label="时长预设">
      <button
        type="button"
        class="pomo-preset"
        class:active={pomoPreset === 25}
        onclick={() => selectPomoPreset(25)}
      >
        25
      </button>
      <button
        type="button"
        class="pomo-preset"
        class:active={pomoPreset === 45}
        onclick={() => selectPomoPreset(45)}
      >
        45
      </button>
    </div>
    <span class="pomo-sep" aria-hidden="true"></span>
    <button
      type="button"
      class="pomo-toggle tabular"
      class:running={pomoRunning}
      onclick={togglePomodoro}
    >
      {#if pomoRunning}
        <Pause size={13} strokeWidth={2} />
      {:else}
        <Play size={13} strokeWidth={2} />
      {/if}
      <span class="mono">{pomoText}</span>
      <span>{pomoRunning ? '暂停' : isPomoDirty ? '继续专注' : '开始专注'}</span>
    </button>
    {#if pomoRunning || isPomoDirty}
      <button
        type="button"
        class="pomo-reset"
        onclick={resetPomodoro}
        aria-label="重置番茄钟"
        title="重置"
      >
        <RotateCcw size={13} strokeWidth={1.75} />
      </button>
    {/if}
  </div>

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

  .pomo-capsule {
    margin-top: 28px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 36px;
    padding: 0 6px;
    border-radius: var(--r-pill);
    background: var(--bg-surface);
    border: 1px solid var(--card-border);
    box-shadow: var(--shadow-pill);
  }

  .pomo-presets {
    display: inline-flex;
    align-items: center;
    gap: 2px;
  }

  .pomo-preset {
    height: 24px;
    padding: 0 8px;
    border: none;
    border-radius: var(--r-pill);
    background: transparent;
    color: var(--fg-muted);
    font-family: var(--font-mono);
    font-size: 0.71875rem;
    font-weight: 500;
    transition: background-color 140ms var(--ease-smooth),
      color 140ms var(--ease-smooth);
  }

  .pomo-preset:hover {
    color: var(--fg-primary);
  }

  .pomo-preset.active {
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  .pomo-sep {
    width: 1px;
    height: 14px;
    background: var(--border-hairline);
  }

  .pomo-toggle {
    height: 26px;
    padding: 0 10px;
    border: none;
    border-radius: var(--r-pill);
    background: transparent;
    color: var(--fg-primary);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.78125rem;
    font-weight: 500;
    transition: background-color 140ms var(--ease-smooth),
      color 140ms var(--ease-smooth),
      transform 120ms var(--ease-smooth);
  }

  .pomo-toggle:hover {
    background: var(--bg-subtle);
  }

  .pomo-toggle:active {
    transform: scale(0.975);
  }

  .pomo-toggle.running {
    color: var(--accent);
    background: var(--accent-soft);
  }

  .pomo-reset {
    width: 26px;
    height: 26px;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: var(--fg-muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background-color 140ms var(--ease-smooth),
      color 140ms var(--ease-smooth);
  }

  .pomo-reset:hover {
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  .focus-exit {
    margin-top: 18px;
    font-size: 0.8125rem;
  }
</style>
