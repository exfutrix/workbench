<script lang="ts">
  import ArrowLeft from 'lucide-svelte/icons/arrow-left';
  import Play from 'lucide-svelte/icons/play';
  import Pause from 'lucide-svelte/icons/pause';
  import RotateCcw from 'lucide-svelte/icons/rotate-ccw';
  import Volume2 from 'lucide-svelte/icons/volume-2';
  import VolumeX from 'lucide-svelte/icons/volume-x';
  import Waves from 'lucide-svelte/icons/waves';
  import Flame from 'lucide-svelte/icons/flame';
  import Droplets from 'lucide-svelte/icons/droplets';
  import Trees from 'lucide-svelte/icons/trees';
  import CloudDrizzle from 'lucide-svelte/icons/cloud-drizzle';
  import CloudRain from 'lucide-svelte/icons/cloud-rain';
  import AudioLines from 'lucide-svelte/icons/audio-lines';
  import Trash2 from 'lucide-svelte/icons/trash-2';
  import { popSoft } from '$lib/motion';
  import { spatial } from '$lib/state/spatial.svelte';
  import { store } from '$lib/store.svelte';
  import type { SoundId } from '$lib/types';
  import type RainOverlayType from './RainOverlay.svelte';

  interface Props {
    shortcutsDisabled?: boolean;
  }

  let { shortcutsDisabled = false }: Props = $props();

  const DEFAULT_TITLE = 'Workbench · 个人工作台';
  const ORIGINAL_TITLE =
    typeof document !== 'undefined' &&
    document.title &&
    !document.title.includes(' · 专注中')
      ? document.title
      : DEFAULT_TITLE;
  const DEFAULT_TRACK_VOL = 0.45;

  interface ScenePreset {
    id: string;
    label: string;
    tracks: Partial<Record<SoundId, number>>;
  }

  const SCENE_PRESETS: readonly ScenePreset[] = [
    {
      id: 'rain-campfire',
      label: '雨夜营火',
      tracks: { 'light-rain': 0.45, campfire: 0.35 },
    },
    {
      id: 'mountain-stream',
      label: '山间溪林',
      tracks: { jungle: 0.3, river: 0.4, droplets: 0.2 },
    },
    {
      id: 'ocean-drizzle',
      label: '听海微雨',
      tracks: { waves: 0.45, 'rain-on-leaves': 0.3 },
    },
  ];

  function restoreTitle(): void {
    const base = (store.data.settings.tabTitle || '').trim() || ORIGINAL_TITLE;
    if (typeof document !== 'undefined' && document.title !== base) {
      document.title = base;
    }
  }

  function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      target.isContentEditable
    );
  }

  function isInteractiveControl(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(
      target.closest(
        'button, a, summary, [role="button"], [role="tab"], [role="radio"], [role="menuitem"]'
      )
    );
  }

  interface SoundMeta {
    id: SoundId;
    label: string;
    group: 'nature' | 'rain';
  }

  const SOUND_LIST: readonly SoundMeta[] = [
    { id: 'river', label: '河流', group: 'nature' },
    { id: 'waves', label: '波浪', group: 'nature' },
    { id: 'campfire', label: '篝火', group: 'nature' },
    { id: 'droplets', label: '水滴', group: 'nature' },
    { id: 'jungle', label: '丛林', group: 'nature' },
    { id: 'light-rain', label: '小雨', group: 'rain' },
    { id: 'rain-on-leaves', label: '雨打树叶', group: 'rain' },
  ];

  const NATURE_SOUNDS = SOUND_LIST.filter((s) => s.group === 'nature');
  const RAIN_SOUNDS = SOUND_LIST.filter((s) => s.group === 'rain');

  type AmbientModule = typeof import('$lib/ambientAudio');
  let audioMod: AmbientModule | null = null;
  let mixerOpen = $state(false);
  let mixerRevealed = $state(false);
  let isPlaying = $state(false);
  let loadingTrack = $state<SoundId | null>(null);
  let mixerWrapEl = $state<HTMLDivElement | null>(null);
  let audioSeq = 0;
  let lastFocusReqId = 0;
  let lastAudioReqId = 0;

  let draft = $state('');
  let now = $state(new Date());

  // 专注态内置轻量番茄钟（支持任意自定义分钟数，仅存在于专注层）
  let pomoPreset = $state<25 | 45>(25);
  let pomoTotalSeconds = $state(25 * 60);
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

  // 退出 Layer 0 或页面卸载时自动淡出释放音频资源；捕获阶段优先处理 Esc 收起混音台
  $effect(() => {
    const onPageHide = () => {
      audioSeq++;
      isPlaying = false;
      audioMod?.disposeAll();
    };
    const onKeydownCapture = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || shortcutsDisabled) {
        return;
      }
      if (e.key === 'Escape' && mixerOpen) {
        e.preventDefault();
        e.stopPropagation();
        mixerOpen = false;
        return;
      }
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        isEditableTarget(e.target)
      ) {
        return;
      }
      if (e.code === 'Space' || e.key === ' ') {
        if (isInteractiveControl(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        togglePomodoro();
        return;
      }
      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        e.stopPropagation();
        mixerRevealed = true;
        if (hasConfiguredTracks) {
          void toggleMuteAll();
        } else {
          mixerOpen = !mixerOpen;
        }
      }
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('keydown', onKeydownCapture, true);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('keydown', onKeydownCapture, true);
      audioSeq++;
      isPlaying = false;
      audioMod?.pauseAll();
    };
  });

  let RainOverlayComp = $state<typeof RainOverlayType | null>(null);
  let rainMode = $state<'auto' | 'on' | 'off'>(
    (() => {
      try {
        const v = localStorage.getItem('workbench_rain_visual');
        return v === 'on' || v === 'off' ? v : 'auto';
      } catch {
        return 'auto';
      }
    })()
  );

  function cycleRainMode() {
    rainMode = rainMode === 'auto' ? 'on' : rainMode === 'on' ? 'off' : 'auto';
    try {
      localStorage.setItem('workbench_rain_visual', rainMode);
    } catch {
      // 忽略受限环境
    }
  }

  let rainIntensity = $derived.by(() => {
    if (!isPlaying) return 0;
    const t = store.data.settings.ambientSound?.tracks;
    if (!t) return 0;
    const maxRain = Math.max(t['light-rain'] ?? 0, t['rain-on-leaves'] ?? 0, (t.droplets ?? 0) * 0.75);
    if (maxRain <= 0) return 0;
    return Math.min(1, 0.3 + maxRain * 0.7);
  });

  let shouldShowRain = $derived(
    rainMode === 'on' || (rainMode === 'auto' && rainIntensity > 0)
  );
  let effectiveRainIntensity = $derived(rainIntensity > 0 ? rainIntensity : 0.55);
  let rainModeLabel = $derived(
    rainMode === 'auto' ? '雨景动画：自动（随雨声联动）' : rainMode === 'on' ? '雨景动画：常开' : '雨景动画：关闭'
  );

  $effect(() => {
    if (shouldShowRain && !RainOverlayComp) {
      void import('./RainOverlay.svelte').then((m) => (RainOverlayComp = m.default));
    }
  });

  let activeEntries = $derived(
    SOUND_LIST.filter((s) => (store.data.settings.ambientSound?.tracks?.[s.id] ?? 0) > 0)
  );
  let hasConfiguredTracks = $derived(activeEntries.length > 0);
  let capsuleSummary = $derived.by(() => {
    if (activeEntries.length === 0) return '环境音景';
    const first = activeEntries[0].label;
    const suffix = activeEntries.length > 1 ? ` +${activeEntries.length - 1}` : '';
    return isPlaying ? `${first}${suffix}` : `${first}${suffix} · 已静音`;
  });

  let pomoText = $derived.by(() => {
    const mins = String(Math.floor(pomoRemaining / 60)).padStart(2, '0');
    const secs = String(pomoRemaining % 60).padStart(2, '0');
    return `${mins}:${secs}`;
  });

  $effect(() => {
    spatial.audioPlaying = isPlaying;
  });

  // 响应外部命令（如 > focus 15）原位启动指定时长倒计时与环境音景
  $effect(() => {
    const req = spatial.focusRequest;
    if (!req || req.id === lastFocusReqId) return;
    lastFocusReqId = req.id;
    const totalSec = Math.max(60, Math.min(180 * 60, Math.round(req.minutes * 60)));
    pomoTotalSeconds = totalSec;
    pomoRemaining = totalSec;
    if (req.minutes === 25 || req.minutes === 45) {
      pomoPreset = req.minutes;
    }
    pomoRunning = req.autoStart;
    if (req.wakeAudio) {
      const configured = SOUND_LIST.some(
        (s) => (store.data.settings.ambientSound?.tracks?.[s.id] ?? 0) > 0
      );
      if (!configured) {
        store.setAmbientTracks(SCENE_PRESETS[0].tracks, true);
      }
      const seq = ++audioSeq;
      void ensureAudioModule().then(async (mod) => {
        if (!mod || seq !== audioSeq) return;
        const ok = await mod.syncActiveTracks(store.data.settings.ambientSound.tracks);
        if (seq !== audioSeq) return;
        if (ok) {
          isPlaying = true;
          store.setAmbientMuted(false);
        }
      });
    }
  });

  // 响应外部音频指令（如 > mix / > mute）保持混音状态同步
  $effect(() => {
    const req = spatial.audioRequest;
    if (!req || req.id === lastAudioReqId) return;
    lastAudioReqId = req.id;
    if (req.action === 'mute') {
      pauseAmbientPlayback();
      return;
    }
    if (req.action === 'mix') {
      void ensureAudioModule().then((mod) => {
        if (mod) isPlaying = mod.isAudioPlaying();
      });
    }
  });

  let isPomoDirty = $derived(pomoRemaining < pomoTotalSeconds);
  let showCountdownHero = $derived(pomoRunning || isPomoDirty);

  $effect(() => {
    if (!pomoRunning) {
      restoreTitle();
      return;
    }

    if (typeof document !== 'undefined') {
      document.title = `${pomoText} · 专注中 — Workbench`;
    }

    const tick = setInterval(() => {
      if (pomoRemaining <= 1) {
        pomoRunning = false;
        pomoRemaining = pomoTotalSeconds;
        pauseAmbientPlayback();
        void ensureAudioModule().then((mod) => mod?.playFocusCompleteChime());
        restoreTitle();
        store.showToast('本轮专注已完成，起身休息片刻');
        return;
      }
      pomoRemaining -= 1;
      if (typeof document !== 'undefined') {
        const mins = String(Math.floor(pomoRemaining / 60)).padStart(2, '0');
        const secs = String(pomoRemaining % 60).padStart(2, '0');
        document.title = `${mins}:${secs} · 专注中 — Workbench`;
      }
    }, 1000);

    return () => {
      clearInterval(tick);
      restoreTitle();
    };
  });

  async function ensureAudioModule(): Promise<AmbientModule | null> {
    if (audioMod) return audioMod;
    try {
      audioMod = await import('$lib/ambientAudio');
      return audioMod;
    } catch {
      return null;
    }
  }

  function pauseAmbientPlayback(): void {
    audioSeq++;
    isPlaying = false;
    loadingTrack = null;
    audioMod?.pauseAll();
  }

  async function toggleTrack(id: SoundId): Promise<void> {
    const curVol = store.data.settings.ambientSound?.tracks?.[id] ?? 0;
    if (curVol > 0 && isPlaying) {
      store.setAmbientTrack(id, 0);
      const mod = await ensureAudioModule();
      await mod?.setTrackVolume(id, 0);
      const stillAny = SOUND_LIST.some(
        (s) => (store.data.settings.ambientSound?.tracks?.[s.id] ?? 0) > 0
      );
      if (!stillAny) isPlaying = false;
      return;
    }

    const nextVol = curVol > 0 ? curVol : DEFAULT_TRACK_VOL;
    store.setAmbientTrack(id, nextVol);
    const seq = ++audioSeq;
    loadingTrack = id;
    const mod = await ensureAudioModule();
    if (!mod || seq !== audioSeq) {
      if (loadingTrack === id) loadingTrack = null;
      return;
    }
    const ok = await mod.syncActiveTracks(store.data.settings.ambientSound.tracks);
    if (loadingTrack === id) loadingTrack = null;
    if (seq !== audioSeq) return;
    if (!ok) {
      store.showToast('当前环境无法加载或播放音频素材');
      isPlaying = false;
      return;
    }
    isPlaying = true;
    store.setAmbientMuted(false);
  }

  async function handleTrackSlider(id: SoundId, e: Event): Promise<void> {
    const pct = Math.max(
      0,
      Math.min(100, Number((e.currentTarget as HTMLInputElement).value))
    );
    const vol = pct <= 0 ? 0 : Math.max(0.05, pct / 100);
    store.setAmbientTrack(id, vol);
    const mod = await ensureAudioModule();
    if (!mod) return;
    if (vol <= 0) {
      await mod.setTrackVolume(id, 0);
      if (
        !SOUND_LIST.some(
          (s) => (store.data.settings.ambientSound?.tracks?.[s.id] ?? 0) > 0
        )
      ) {
        isPlaying = false;
      }
      return;
    }
    if (isPlaying) {
      const ok = await mod.setTrackVolume(id, vol);
      if (!ok) {
        isPlaying = false;
      }
    }
  }

  async function toggleMuteAll(): Promise<void> {
    if (!hasConfiguredTracks) return;
    if (isPlaying) {
      pauseAmbientPlayback();
      store.setAmbientMuted(true);
      return;
    }
    const seq = ++audioSeq;
    const mod = await ensureAudioModule();
    if (!mod || seq !== audioSeq) return;
    const ok = await mod.syncActiveTracks(store.data.settings.ambientSound.tracks);
    if (seq !== audioSeq) return;
    if (!ok) {
      store.showToast('当前环境无法加载或播放音频素材');
      return;
    }
    isPlaying = true;
    store.setAmbientMuted(false);
  }

  function isPresetActive(preset: ScenePreset): boolean {
    const tracks = store.data.settings.ambientSound?.tracks;
    if (!tracks) return false;
    return SOUND_LIST.every((s) => {
      const cur = tracks[s.id] ?? 0;
      const target = preset.tracks[s.id] ?? 0;
      return Math.abs(cur - target) < 0.015;
    });
  }

  async function applyScenePreset(preset: ScenePreset): Promise<void> {
    store.setAmbientTracks(preset.tracks, true);
    const seq = ++audioSeq;
    const mod = await ensureAudioModule();
    if (!mod || seq !== audioSeq) return;
    const ok = await mod.syncActiveTracks(store.data.settings.ambientSound.tracks);
    if (seq !== audioSeq) return;
    if (!ok) {
      store.showToast('当前环境无法加载或播放音频素材');
      isPlaying = false;
      return;
    }
    isPlaying = true;
    store.setAmbientMuted(false);
  }

  function clearAllTracks(): void {
    pauseAmbientPlayback();
    store.clearAmbientTracks();
  }

  function selectPomoPreset(mins: 25 | 45) {
    pomoPreset = mins;
    pomoTotalSeconds = mins * 60;
    pomoRunning = false;
    pomoRemaining = mins * 60;
    pauseAmbientPlayback();
    restoreTitle();
  }

  function togglePomodoro() {
    pomoRunning = !pomoRunning;
    if (!pomoRunning) {
      pauseAmbientPlayback();
    }
  }

  function resetPomodoro() {
    pomoRunning = false;
    pomoRemaining = pomoTotalSeconds;
    pauseAmbientPlayback();
    restoreTitle();
  }

  function handleWindowPointerDown(e: PointerEvent) {
    if (
      mixerOpen &&
      mixerWrapEl &&
      e.target instanceof Node &&
      !mixerWrapEl.contains(e.target)
    ) {
      mixerOpen = false;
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
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      commitFocus();
      (e.currentTarget as HTMLInputElement).blur();
      store.showToast('今日核心焦点已保存');
    }
  }
</script>

<svelte:window onpointerdown={handleWindowPointerDown} />

<section class="focus-layer" aria-label="禅意专注态">
  {#if RainOverlayComp}
    <RainOverlayComp active={shouldShowRain} intensity={effectiveRainIntensity} />
  {/if}
  <div
    class="focus-clock-time tabular"
    class:is-countdown={showCountdownHero}
    aria-label={showCountdownHero ? `倒计时 ${pomoText}` : `当前时间 ${timeText}`}
  >
    {showCountdownHero ? pomoText : timeText}
  </div>
  <div class="focus-date-row">
    {#if showCountdownHero}
      <span class="tabular">{timeText}</span>
      <span class="meta-sep" aria-hidden="true">·</span>
    {/if}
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
      title={pomoRunning ? '暂停专注 (Space)' : '开始专注 (Space)'}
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

<!-- 底部热区渐进式显现：默认完全隐去，悬停底部热区或按 M 滑出 -->
<div
  class="ambient-dock-zone"
  class:is-revealed={mixerOpen || mixerRevealed}
  data-hotzone-revealed={mixerOpen || mixerRevealed ? 'on' : 'off'}
  role="region"
  aria-label="环境音景控制区"
  onmouseenter={() => (mixerRevealed = true)}
  onmouseleave={() => {
    if (!mixerOpen) mixerRevealed = false;
  }}
>
  <div class="ambient-wrap" bind:this={mixerWrapEl}>
    <div
      class="ambient-bar"
      data-audio-state={isPlaying ? 'playing' : 'off'}
      data-active-tracks={activeEntries.length}
    >
      <button
        type="button"
        class="ambient-trigger"
        class:is-playing={isPlaying}
        aria-expanded={mixerOpen}
        aria-label="打开环境音景混音台"
        title="环境音景混音台 (M 静音/恢复)"
        onclick={() => {
          mixerRevealed = true;
          mixerOpen = !mixerOpen;
        }}
      >
        <AudioLines size={13} strokeWidth={1.85} />
        <span>{capsuleSummary}</span>
        {#if isPlaying}
          <span class="playing-dot" aria-hidden="true"></span>
        {/if}
      </button>

      {#if hasConfiguredTracks}
        <span class="pomo-sep" aria-hidden="true"></span>
        <button
          type="button"
          class="ambient-mute-btn"
          aria-label={isPlaying ? '一键静音' : '恢复播放'}
          title={isPlaying ? '一键静音 (M)' : '恢复播放 (M)'}
          onclick={() => void toggleMuteAll()}
        >
          {#if isPlaying}
            <Volume2 size={13} strokeWidth={1.85} />
          {:else}
            <VolumeX size={13} strokeWidth={1.85} />
          {/if}
        </button>
      {/if}

      <span class="pomo-sep" aria-hidden="true"></span>
      <button
        type="button"
        class="ambient-mute-btn rain-visual-btn"
        class:is-active={shouldShowRain}
        class:is-off={rainMode === 'off'}
        aria-label={rainModeLabel}
        title={rainModeLabel}
        onclick={cycleRainMode}
      >
        <CloudRain size={13} strokeWidth={1.85} />
      </button>
    </div>

    {#if mixerOpen}
      <div class="mixer-anchor">
        <div
          class="mixer-popover"
          role="dialog"
          aria-label="7 轨环境音景混音台"
          transition:popSoft={{ duration: 200, y: 6, scale: 0.97 }}
        >
          <div class="mixer-presets" role="group" aria-label="一键场景预设">
            {#each SCENE_PRESETS as preset (preset.id)}
              <button
                type="button"
                class="mixer-preset-pill"
                class:active={isPresetActive(preset)}
                data-preset-id={preset.id}
                onclick={() => void applyScenePreset(preset)}
              >
                {preset.label}
              </button>
            {/each}
          </div>

          <div class="mixer-divider" aria-hidden="true"></div>

          <div class="mixer-section">
            <div class="mixer-kicker">自然</div>
            {#each NATURE_SOUNDS as s (s.id)}
              {@const vol = store.data.settings.ambientSound?.tracks?.[s.id] ?? 0}
              {@const pct = Math.round(vol * 100)}
              <div class="mixer-row" class:is-active={vol > 0 && isPlaying}>
                <button
                  type="button"
                  class="mixer-toggle"
                  class:active={vol > 0}
                  aria-pressed={vol > 0}
                  onclick={() => void toggleTrack(s.id)}
                >
                  <span class="mixer-icon">
                    {#if s.id === 'river'}
                      <Waves size={13} strokeWidth={1.8} />
                    {:else if s.id === 'waves'}
                      <AudioLines size={13} strokeWidth={1.8} />
                    {:else if s.id === 'campfire'}
                      <Flame size={13} strokeWidth={1.8} />
                    {:else if s.id === 'droplets'}
                      <Droplets size={13} strokeWidth={1.8} />
                    {:else}
                      <Trees size={13} strokeWidth={1.8} />
                    {/if}
                  </span>
                  <span class="mixer-name">{s.label}</span>
                  {#if loadingTrack === s.id}
                    <span class="mixer-loading mono">…</span>
                  {/if}
                </button>
                <input
                  type="range"
                  class="mixer-slider"
                  class:is-off={pct === 0}
                  min="0"
                  max="100"
                  step="1"
                  aria-label={`${s.label}音量`}
                  value={pct}
                  oninput={(e) => void handleTrackSlider(s.id, e)}
                />
                <span class="mixer-pct mono">{pct}%</span>
              </div>
            {/each}
          </div>

          <div class="mixer-divider" aria-hidden="true"></div>

          <div class="mixer-section">
            <div class="mixer-kicker">雨声</div>
            {#each RAIN_SOUNDS as s (s.id)}
              {@const vol = store.data.settings.ambientSound?.tracks?.[s.id] ?? 0}
              {@const pct = Math.round(vol * 100)}
              <div class="mixer-row" class:is-active={vol > 0 && isPlaying}>
                <button
                  type="button"
                  class="mixer-toggle"
                  class:active={vol > 0}
                  aria-pressed={vol > 0}
                  onclick={() => void toggleTrack(s.id)}
                >
                  <span class="mixer-icon">
                    {#if s.id === 'light-rain'}
                      <CloudDrizzle size={13} strokeWidth={1.8} />
                    {:else}
                      <CloudRain size={13} strokeWidth={1.8} />
                    {/if}
                  </span>
                  <span class="mixer-name">{s.label}</span>
                  {#if loadingTrack === s.id}
                    <span class="mixer-loading mono">…</span>
                  {/if}
                </button>
                <input
                  type="range"
                  class="mixer-slider"
                  class:is-off={pct === 0}
                  min="0"
                  max="100"
                  step="1"
                  aria-label={`${s.label}音量`}
                  value={pct}
                  oninput={(e) => void handleTrackSlider(s.id, e)}
                />
                <span class="mixer-pct mono">{pct}%</span>
              </div>
            {/each}
          </div>

          <div class="mixer-foot">
            <span class="mixer-count mono">
              {activeEntries.length}/7 轨已选
            </span>
            <button
              type="button"
              class="mixer-clear-btn"
              disabled={!hasConfiguredTracks}
              onclick={clearAllTracks}
            >
              <Trash2 size={12} strokeWidth={1.8} />
              <span>一键清空</span>
            </button>
          </div>
        </div>
      </div>
    {/if}
  </div>
</div>

<style>
  .focus-layer {
    position: relative;
    width: 100%;
    max-width: 560px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }

  .focus-layer > :not(:global(.wb-rain-canvas)) {
    position: relative;
    z-index: 1;
  }

  .focus-clock-time {
    font-family: var(--font-display);
    font-size: clamp(4.8rem, 8.6vw, 6.8rem);
    font-weight: 300;
    line-height: 0.98;
    letter-spacing: -0.025em;
    font-variant-numeric: tabular-nums;
    color: var(--fg-primary);
    user-select: none;
    transform: translate3d(0, 0, 0) scale(1);
    transform-origin: center center;
    transition: transform 320ms cubic-bezier(0.22, 1, 0.36, 1);
    animation: focus-clock-morph 320ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
  }

  .focus-clock-time.is-countdown {
    transform: translate3d(0, 0, 0) scale(1.06);
    letter-spacing: -0.03em;
  }

  @keyframes focus-clock-morph {
    from {
      transform: translate3d(0, 0, 0) scale(0.96);
    }
    to {
      transform: translate3d(0, 0, 0) scale(1);
    }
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
    background: var(--glass-bg);
    backdrop-filter: var(--glass-pill-blur);
    -webkit-backdrop-filter: var(--glass-pill-blur);
    border: var(--glass-border);
    box-shadow: var(--glass-pill-shadow);
  }

  :global(:root[data-theme='dark']) .pomo-capsule,
  :global(:root[data-theme='dark']) .ambient-bar,
  :global(:root[data-theme='dark']) .mixer-popover {
    background: oklch(0.20 0.015 265 / 0.72);
    backdrop-filter: blur(24px) saturate(1.35);
    -webkit-backdrop-filter: blur(24px) saturate(1.35);
    border-color: oklch(1 0 0 / 0.12);
    box-shadow:
      inset 0 1px 0 oklch(1 0 0 / 0.10),
      0 16px 38px -12px rgba(0, 0, 0, 0.56);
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

  /* 底部热区渐进式显现混音控制条（零父级 opacity 动画，杜绝毛玻璃闪透） */
  .ambient-dock-zone {
    position: fixed;
    left: 50%;
    bottom: 0;
    transform: translateX(-50%);
    z-index: 55;
    padding: 26px 20px max(20px, env(safe-area-inset-bottom, 0px));
    max-width: 100vw;
    display: flex;
    justify-content: center;
  }

  .ambient-wrap {
    position: relative;
    z-index: 50;
    display: inline-flex;
    justify-content: center;
  }

  .ambient-bar {
    height: 34px;
    padding: 0 6px;
    border-radius: var(--r-pill);
    display: inline-flex;
    align-items: center;
    gap: 4px;
    background: var(--glass-surface, var(--glass-bg));
    backdrop-filter: var(--glass-pill-blur);
    -webkit-backdrop-filter: var(--glass-pill-blur);
    border: var(--glass-border);
    box-shadow: var(--glass-pill-shadow);
    transform: translate3d(0, 0, 0);
    transition:
      transform 260ms cubic-bezier(0.22, 1, 0.36, 1),
      background-color 220ms cubic-bezier(0.22, 1, 0.36, 1),
      border-color 220ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .ambient-bar > * {
    transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  @media (hover: hover) {
    .ambient-dock-zone:not(:hover):not(:focus-within):not(.is-revealed) .ambient-bar {
      transform: translate3d(0, 12px, 0);
      background: transparent;
      border-color: transparent;
      box-shadow: none;
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }

    .ambient-dock-zone:not(:hover):not(:focus-within):not(.is-revealed) .ambient-bar > * {
      opacity: 0;
    }
  }

  :global(:root[data-wallpaper='on']) .pomo-capsule,
  :global(:root[data-wallpaper='on']) .ambient-bar {
    backdrop-filter: var(--glass-pill-blur);
    -webkit-backdrop-filter: var(--glass-pill-blur);
  }

  :global(:root[data-wallpaper='on']:not([data-theme='dark'])) .mixer-popover {
    background: oklch(1 0 0 / 0.64);
    border: var(--glass-border);
    box-shadow: var(--glass-shadow-hover);
  }

  :global(:root[data-wallpaper='on'][data-theme='dark']) .mixer-popover {
    background: oklch(0.16 0.015 255 / 0.62);
    border: var(--glass-border);
    box-shadow: var(--glass-shadow-hover);
  }

  :global(:root[data-wallpaper='on']) .focus-clock-time,
  :global(:root[data-wallpaper='on']) .focus-input,
  :global(:root[data-wallpaper='on']) .focus-exit {
    color: var(--fg-on-wallpaper);
    text-shadow: var(--wallpaper-text-shadow);
  }

  :global(:root[data-wallpaper='on']) .focus-date-row,
  :global(:root[data-wallpaper='on']) .focus-label,
  :global(:root[data-wallpaper='on']) .meta-sep {
    color: var(--fg-on-wallpaper-sub);
    text-shadow: var(--wallpaper-text-shadow);
  }

  :global(:root[data-wallpaper='on']) .focus-input {
    border-bottom-color: oklch(1 0 0 / 0.42);
  }

  :global(:root[data-wallpaper='on']) .focus-input::placeholder {
    color: oklch(0.95 0.005 245 / 0.68);
  }

  :global(:root[data-wallpaper='on'][data-wallpaper-tone='light']) .focus-input {
    border-bottom-color: oklch(0.18 0.02 250 / 0.34);
  }

  :global(:root[data-wallpaper='on'][data-wallpaper-tone='light']) .focus-input::placeholder {
    color: oklch(0.24 0.02 248 / 0.58);
  }

  .ambient-trigger {
    height: 24px;
    padding: 0 10px;
    border: none;
    border-radius: var(--r-pill);
    background: transparent;
    color: var(--fg-secondary);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.75rem;
    font-weight: 500;
    white-space: nowrap;
    transition:
      background-color 160ms var(--ease-smooth),
      color 160ms var(--ease-smooth);
  }

  .ambient-trigger:hover {
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  .ambient-trigger.is-playing {
    color: var(--accent);
  }

  .playing-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: oklch(0.68 0.15 156);
    animation: sound-breathe 2.2s ease-in-out infinite;
  }

  @keyframes sound-breathe {
    0%,
    100% {
      opacity: 1;
      transform: scale(1);
    }
    50% {
      opacity: 0.45;
      transform: scale(0.82);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .playing-dot {
      animation: none;
    }
  }

  .ambient-mute-btn.is-active {
    color: var(--accent);
  }

  .ambient-mute-btn.is-off {
    opacity: 0.45;
  }

  .ambient-mute-btn {
    width: 24px;
    height: 24px;
    border: none;
    border-radius: 50%;
    background: transparent;
    color: var(--fg-secondary);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
  }

  .ambient-mute-btn:hover {
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  .mixer-anchor {
    position: absolute;
    bottom: calc(100% + 10px);
    top: auto;
    left: 50%;
    transform: translateX(-50%);
    z-index: 80;
  }

  .mixer-popover {
    width: min(350px, calc(100vw - 32px));
    max-height: min(410px, calc(100dvh - 120px - env(safe-area-inset-bottom, 0px)));
    overflow-y: auto;
    padding: 10px 14px 9px;
    border-radius: 20px;
    background: oklch(1 0 0 / 0.80);
    backdrop-filter: var(--glass-blur);
    -webkit-backdrop-filter: var(--glass-blur);
    border: var(--glass-border);
    box-shadow: var(--glass-shadow-hover);
    text-align: left;
  }

  .mixer-presets {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 2px;
  }

  .mixer-preset-pill {
    flex: 1;
    min-width: 0;
    height: 26px;
    padding: 0 8px;
    border: 1px solid oklch(0.86 0.014 242 / 0.38);
    border-radius: var(--r-pill);
    background: oklch(0.965 0.008 242 / 0.62);
    color: var(--fg-secondary);
    font-size: 0.71875rem;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    box-shadow: inset 0 1px 0 oklch(1 0 0 / 0.75);
    transition:
      background-color 150ms var(--ease-smooth),
      border-color 150ms var(--ease-smooth),
      color 150ms var(--ease-smooth),
      transform 120ms var(--ease-smooth);
  }

  .mixer-preset-pill:hover {
    background: oklch(1 0 0 / 0.82);
    color: var(--fg-primary);
  }

  .mixer-preset-pill:active {
    transform: scale(0.97);
  }

  .mixer-preset-pill.active {
    background: var(--accent-soft);
    border-color: color-mix(in oklch, var(--accent) 32%, transparent);
    color: var(--accent);
    font-weight: 600;
    box-shadow: none;
  }

  :global(:root[data-theme='dark']) .mixer-preset-pill {
    background: oklch(1 0 0 / 0.06);
    border-color: oklch(1 0 0 / 0.10);
    color: var(--fg-secondary);
    box-shadow: none;
  }

  :global(:root[data-theme='dark']) .mixer-preset-pill:hover {
    background: oklch(1 0 0 / 0.11);
    color: var(--fg-primary);
  }

  :global(:root[data-theme='dark']) .mixer-preset-pill.active {
    background: var(--accent-soft);
    border-color: color-mix(in oklch, var(--accent) 42%, transparent);
    color: var(--accent);
  }

  .mixer-section {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .mixer-kicker {
    font-size: 0.6875rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    color: var(--fg-muted);
    padding: 0 4px 4px;
  }

  .mixer-divider {
    height: 1px;
    margin: 8px 4px;
    background: var(--list-divider);
  }

  .mixer-row {
    display: grid;
    grid-template-columns: 112px minmax(0, 1fr) 34px;
    align-items: center;
    gap: 8px;
    padding: 2px 4px;
    border-radius: 10px;
  }

  .mixer-toggle {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 28px;
    padding: 0 8px;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--fg-secondary);
    font-size: 0.78125rem;
    font-weight: 500;
    text-align: left;
    min-width: 0;
    transition:
      background-color 140ms var(--ease-smooth),
      border-color 140ms var(--ease-smooth),
      color 140ms var(--ease-smooth);
  }

  .mixer-toggle:hover {
    background: var(--bg-subtle);
    color: var(--fg-primary);
  }

  .mixer-toggle.active {
    background: var(--accent-soft);
    border-color: transparent;
    color: var(--accent);
  }

  .mixer-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .mixer-name {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mixer-loading {
    font-size: 0.7rem;
    opacity: 0.7;
  }

  .mixer-slider {
    width: 100%;
    min-width: 0;
    height: 3px;
    appearance: none;
    -webkit-appearance: none;
    border-radius: 999px;
    background: var(--border-strong);
    outline: none;
    cursor: pointer;
    padding: 0;
    border: none;
  }

  .mixer-slider::-webkit-slider-thumb {
    appearance: none;
    -webkit-appearance: none;
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: var(--accent);
    border: 1.5px solid var(--bg-surface);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
    transition: background-color 140ms var(--ease-smooth);
  }

  .mixer-slider.is-off::-webkit-slider-thumb {
    background: var(--fg-muted);
    opacity: 0.72;
  }

  .mixer-slider::-moz-range-thumb {
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: var(--accent);
    border: 1.5px solid var(--bg-surface);
    transition: background-color 140ms var(--ease-smooth);
  }

  .mixer-slider.is-off::-moz-range-thumb {
    background: var(--fg-muted);
    opacity: 0.72;
  }

  .mixer-pct {
    font-size: 0.65625rem;
    color: var(--fg-muted);
    text-align: right;
  }

  .mixer-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 10px;
    padding-top: 8px;
    border-top: 1px solid var(--list-divider);
  }

  .mixer-count {
    font-size: 0.6875rem;
    color: var(--fg-muted);
  }

  .mixer-clear-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 24px;
    padding: 0 8px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: var(--fg-muted);
    font-size: 0.71875rem;
    font-weight: 500;
  }

  .mixer-clear-btn:hover:not(:disabled) {
    background: var(--danger-soft);
    color: var(--danger);
  }

  .mixer-clear-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .focus-exit {
    margin-top: 18px;
    font-size: 0.8125rem;
  }

  @media (prefers-reduced-motion: reduce) {
    .focus-clock-time,
    .ambient-bar,
    .ambient-bar > * {
      animation: none !important;
      transition: none !important;
    }
  }
</style>
