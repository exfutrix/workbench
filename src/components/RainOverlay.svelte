<script lang="ts">
  import { onMount } from 'svelte';

  interface Props {
    active?: boolean;
    intensity?: number;
  }

  let { active = false, intensity = 0.55 }: Props = $props();

  interface RainDrop {
    x: number;
    y: number;
    len: number;
    speed: number;
    alpha: number;
    width: number;
    near: boolean;
  }

  const WIND_SIN = 0.1736; // ~10° 柔和风向倾角
  const WIND_COS = 0.9848;
  const MIN_DROPS = 45;
  const MAX_DROPS = 85;
  const MAX_DPR = 1.75;

  let canvasEl = $state<HTMLCanvasElement | null>(null);
  let reducedMotion = $state(false);
  let isLightBackdrop = $state(false);

  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = 0;
  let lastTs = 0;
  let drops: RainDrop[] = [];
  let running = false;

  function detectPolarity(): boolean {
    if (typeof document === 'undefined') return false;
    const root = document.documentElement;
    const theme = root.getAttribute('data-theme');
    const wpOn = root.getAttribute('data-wallpaper') === 'on';
    const wpTone = root.getAttribute('data-wallpaper-tone');
    if (wpOn) {
      return wpTone === 'light';
    }
    return theme !== 'dark';
  }

  function clampIntensity(val: number): number {
    if (!Number.isFinite(val)) return 0.55;
    return Math.max(0.25, Math.min(1, val));
  }

  function targetDropCount(val: number): number {
    const t = (clampIntensity(val) - 0.25) / 0.75;
    return Math.round(MIN_DROPS + t * (MAX_DROPS - MIN_DROPS));
  }

  function createDrop(randomY = true): RainDrop {
    const near = Math.random() > 0.52;
    const len = near ? 26 + Math.random() * 18 : 14 + Math.random() * 12;
    const speed = near ? 430 + Math.random() * 180 : 250 + Math.random() * 120;
    const alpha = near ? 0.24 + Math.random() * 0.14 : 0.10 + Math.random() * 0.08;
    const widthPx = near ? 1.1 : 0.72;
    return {
      x: Math.random() * (width + 160) - 80,
      y: randomY ? Math.random() * (height + len) - len : -len - Math.random() * 80,
      len,
      speed,
      alpha,
      width: widthPx,
      near,
    };
  }

  function syncDropPool(count: number): void {
    while (drops.length < count) {
      drops.push(createDrop(true));
    }
    if (drops.length > count) {
      drops.length = count;
    }
  }

  function resizeCanvas(): void {
    if (!canvasEl || typeof window === 'undefined') return;
    dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    width = Math.max(1, window.innerWidth);
    height = Math.max(1, window.innerHeight);
    canvasEl.width = Math.round(width * dpr);
    canvasEl.height = Math.round(height * dpr);
    canvasEl.style.width = `${width}px`;
    canvasEl.style.height = `${height}px`;
  }

  function clearCanvas(): void {
    if (!canvasEl) return;
    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
  }

  function stopLoop(): void {
    running = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastTs = 0;
  }

  function renderFrame(ts: number): void {
    if (!running || !canvasEl) return;
    const ctx = canvasEl.getContext('2d');
    if (!ctx) {
      stopLoop();
      return;
    }

    if (lastTs === 0) {
      lastTs = ts;
    }
    const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
    lastTs = ts;

    const eff = clampIntensity(intensity);
    syncDropPool(targetDropCount(eff));

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = 'round';

    const speedScale = 0.78 + eff * 0.36;
    const alphaScale = 0.72 + eff * 0.42;
    const baseRgb = isLightBackdrop ? '72, 98, 128' : '220, 232, 248';

    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      const move = d.speed * speedScale * dt;
      d.x -= move * WIND_SIN;
      d.y += move * WIND_COS;

      if (d.y - d.len > height + 16 || d.x < -100) {
        drops[i] = createDrop(false);
        drops[i].x = Math.random() * (width + 200) - 40;
        continue;
      }

      const xTail = d.x + d.len * WIND_SIN;
      const yTail = d.y - d.len * WIND_COS;
      const a = Math.min(0.55, d.alpha * alphaScale);

      const grad = ctx.createLinearGradient(xTail, yTail, d.x, d.y);
      grad.addColorStop(0, `rgba(${baseRgb}, 0)`);
      grad.addColorStop(1, `rgba(${baseRgb}, ${a.toFixed(3)})`);

      ctx.strokeStyle = grad;
      ctx.lineWidth = d.width;
      ctx.beginPath();
      ctx.moveTo(xTail, yTail);
      ctx.lineTo(d.x, d.y);
      ctx.stroke();
    }

    rafId = requestAnimationFrame(renderFrame);
  }

  function startLoop(): void {
    if (running || reducedMotion || !active || document.hidden) return;
    running = true;
    lastTs = 0;
    rafId = requestAnimationFrame(renderFrame);
  }

  onMount(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion = mq.matches;
    isLightBackdrop = detectPolarity();
    resizeCanvas();
    syncDropPool(targetDropCount(intensity));

    const onMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      if (reducedMotion) {
        stopLoop();
        clearCanvas();
      } else if (active && !document.hidden) {
        startLoop();
      }
    };

    const onResize = () => {
      resizeCanvas();
    };

    const onVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else if (active && !reducedMotion) {
        startLoop();
      }
    };

    const mo = new MutationObserver(() => {
      isLightBackdrop = detectPolarity();
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-wallpaper', 'data-wallpaper-tone'],
    });

    mq.addEventListener('change', onMotionChange);
    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    if (active && !reducedMotion && !document.hidden) {
      startLoop();
    }

    return () => {
      stopLoop();
      clearCanvas();
      drops = [];
      mo.disconnect();
      mq.removeEventListener('change', onMotionChange);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  });

  $effect(() => {
    const shouldRun = active && !reducedMotion && !document.hidden;
    if (shouldRun) {
      startLoop();
    } else {
      stopLoop();
      clearCanvas();
    }
  });
</script>

<canvas
  bind:this={canvasEl}
  class="wb-rain-canvas"
  class:is-visible={active && !reducedMotion}
  data-rain-active={active && !reducedMotion ? 'on' : 'off'}
  data-rain-polarity={isLightBackdrop ? 'light' : 'dark'}
  aria-hidden="true"
></canvas>

<style>
  .wb-rain-canvas {
    position: fixed;
    inset: 0;
    z-index: 0;
    pointer-events: none;
    opacity: 0;
    transition: opacity 520ms var(--ease-smooth);
  }

  .wb-rain-canvas.is-visible {
    opacity: 1;
  }
</style>
