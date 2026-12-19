import type { TransitionConfig } from 'svelte/transition';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** 快起慢收减速曲线，对应 cubic-bezier(0.22, 1, 0.36, 1) */
function easeSmooth(t: number): number {
  return 1 - Math.pow(1 - t, 3.2);
}

export function fadeSoft(
  _node: Element,
  params: { duration?: number; delay?: number } = {}
): TransitionConfig {
  const reduced = prefersReducedMotion();
  const duration = reduced ? 0 : (params.duration ?? 220);
  const delay = reduced ? 0 : (params.delay ?? 0);
  return {
    duration,
    delay,
    easing: easeSmooth,
    css: (t) => `opacity: ${t.toFixed(4)};`,
  };
}

export function popSoft(
  _node: Element,
  params: {
    duration?: number;
    delay?: number;
    y?: number;
    scale?: number;
    opacityFrom?: number;
  } = {}
): TransitionConfig {
  const reduced = prefersReducedMotion();
  const duration = reduced ? 0 : (params.duration ?? 240);
  const delay = reduced ? 0 : (params.delay ?? 0);
  const y = params.y ?? -4;
  const scale = params.scale ?? 0.97;
  const opacityFrom = params.opacityFrom ?? 0;
  return {
    duration,
    delay,
    easing: easeSmooth,
    css: (t, u) => {
      const o = opacityFrom + (1 - opacityFrom) * t;
      const s = scale + (1 - scale) * t;
      return `opacity: ${o.toFixed(4)}; transform: translate3d(0, ${(u * y).toFixed(2)}px, 0) scale(${s.toFixed(4)});`;
    },
  };
}

export function slideRight(
  _node: Element,
  params: { duration?: number; delay?: number; x?: number } = {}
): TransitionConfig {
  const reduced = prefersReducedMotion();
  const duration = reduced ? 0 : (params.duration ?? 260);
  const delay = reduced ? 0 : (params.delay ?? 0);
  const x = params.x ?? 28;
  return {
    duration,
    delay,
    easing: easeSmooth,
    css: (t, u) =>
      `opacity: ${t.toFixed(4)}; transform: translate3d(${(u * x).toFixed(2)}px, 0, 0);`,
  };
}
