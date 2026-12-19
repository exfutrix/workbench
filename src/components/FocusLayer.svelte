<script lang="ts">
  import ArrowLeft from 'lucide-svelte/icons/arrow-left';
  import { store } from '$lib/store.svelte';

  let draft = $state('');

  $effect(() => {
    draft = store.data.dailyFocus;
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

<section class="focus-layer" aria-label="今日唯一核心焦点">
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
    max-width: 540px;
    margin-top: 40px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    text-align: center;
  }

  .focus-label {
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--fg-muted);
    letter-spacing: 0.04em;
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
    transition: border-color var(--dur-mid) var(--ease-out);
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
    margin-top: 12px;
    font-size: 0.8125rem;
  }
</style>
