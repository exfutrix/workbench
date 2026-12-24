import { store } from '../store.svelte';
import type { SoundId, ViewLayer } from '../types';

export type SpatialLayer = 'foyer' | 'focus' | 'dashboard';

export interface FocusSessionRequest {
  id: number;
  minutes: number;
  autoStart: boolean;
  wakeAudio?: boolean;
}

export interface AudioMixRequest {
  id: number;
  action: 'mix' | 'mute';
  trackId?: SoundId;
  volume?: number;
}

const COOLDOWN_MS = 450;
const WHEEL_DOWN_THRESHOLD = 80;
const WHEEL_UP_THRESHOLD = -40;
const WHEEL_IDLE_RESET_MS = 300;

function applyLayerAttr(next: SpatialLayer): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-spatial-layer', next);
  }
}

class SpatialState {
  layer = $state<SpatialLayer>('foyer');
  paletteOpen = $state(false);
  paletteInitialQuery = $state('');
  focusRequest = $state<FocusSessionRequest | null>(null);
  audioPlaying = $state(false);
  audioRequest = $state<AudioMixRequest | null>(null);

  private cooldownUntil = 0;
  private wheelDownAccum = 0;
  private wheelUpAccum = 0;
  private lastWheelAt = 0;

  syncFromStore(activeView: ViewLayer, focusMode: boolean): void {
    const next: SpatialLayer = focusMode
      ? 'focus'
      : activeView === 'workspace'
        ? 'dashboard'
        : 'foyer';
    if (this.layer !== next) {
      this.layer = next;
    }
    applyLayerAttr(next);
  }

  private resetWheel(): void {
    this.wheelDownAccum = 0;
    this.wheelUpAccum = 0;
  }

  setLayer(next: SpatialLayer, _opts?: { fromWheel?: boolean }): boolean {
    if (this.layer === next) {
      applyLayerAttr(next);
      return false;
    }
    this.layer = next;
    applyLayerAttr(next);
    if (next === 'focus') {
      store.toggleFocusMode(true);
    } else {
      store.setActiveView(next === 'dashboard' ? 'workspace' : 'launcher', true);
    }
    const now =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.cooldownUntil = now + COOLDOWN_MS;
    this.resetWheel();
    return true;
  }

  enterFocus(opts?: {
    minutes?: number;
    autoStart?: boolean;
    wakeAudio?: boolean;
  }): void {
    this.setLayer('focus');
    if (opts) {
      const mins = Math.max(1, Math.min(180, Math.round(opts.minutes ?? 25)));
      this.focusRequest = {
        id: Date.now() + Math.random(),
        minutes: mins,
        autoStart: opts.autoStart ?? true,
        wakeAudio: opts.wakeAudio ?? true,
      };
    }
  }

  toggleFocus(force?: boolean): void {
    const shouldFocus =
      typeof force === 'boolean' ? force : this.layer !== 'focus';
    this.setLayer(shouldFocus ? 'focus' : 'foyer');
  }

  toggleDashboard(force?: boolean): void {
    const shouldDash =
      typeof force === 'boolean' ? force : this.layer !== 'dashboard';
    this.setLayer(shouldDash ? 'dashboard' : 'foyer');
  }

  openPalette(initial = ''): void {
    this.paletteInitialQuery = initial;
    this.paletteOpen = true;
  }

  closePalette(): void {
    this.paletteOpen = false;
    this.paletteInitialQuery = '';
  }

  /**
   * 全局 Esc 逐层安全回退：命令面板 → 顶层浮层/控件 → 专注/仪表盘 → 玄关态
   */
  unwind(closeTopSubOverlay?: () => boolean): boolean {
    if (this.paletteOpen) {
      this.closePalette();
      return true;
    }
    if (closeTopSubOverlay?.()) {
      return true;
    }
    if (this.layer === 'focus' || this.layer === 'dashboard') {
      this.setLayer('foyer');
      return true;
    }
    return false;
  }

  /**
   * 防误触滚轮调度：仅在 foyer 下滚累计 > 80px 进 dashboard，
   * dashboard 到顶上滚累计 < -40px 回 foyer；focus/palette/浮层锁定；切屏 450ms 冷却。
   */
  handleWheel(
    deltaY: number,
    scrollTop: number,
    opts?: { overlayOpen?: boolean; now?: number }
  ): SpatialLayer | null {
    if (this.layer === 'focus' || this.paletteOpen || opts?.overlayOpen) {
      this.resetWheel();
      return null;
    }
    const now =
      opts?.now ??
      (typeof performance !== 'undefined' ? performance.now() : Date.now());
    if (now < this.cooldownUntil) {
      this.resetWheel();
      return null;
    }
    if (!Number.isFinite(deltaY) || Math.abs(deltaY) < 2) {
      return null;
    }
    if (now - this.lastWheelAt > WHEEL_IDLE_RESET_MS) {
      this.resetWheel();
    }
    this.lastWheelAt = now;

    if (this.layer === 'foyer') {
      if (deltaY > 0) {
        this.wheelUpAccum = 0;
        this.wheelDownAccum += deltaY;
      } else {
        this.wheelDownAccum = 0;
      }
      if (this.wheelDownAccum > WHEEL_DOWN_THRESHOLD) {
        this.setLayer('dashboard', { fromWheel: true });
        return 'dashboard';
      }
      return null;
    }

    if (this.layer === 'dashboard') {
      if (scrollTop <= 1 && deltaY < 0) {
        this.wheelDownAccum = 0;
        this.wheelUpAccum += deltaY;
      } else {
        this.wheelUpAccum = 0;
      }
      if (this.wheelUpAccum < WHEEL_UP_THRESHOLD) {
        this.setLayer('foyer', { fromWheel: true });
        return 'foyer';
      }
    }

    return null;
  }

  dispatchAudioCommand(req: Omit<AudioMixRequest, 'id'>): void {
    this.audioRequest = {
      id: Date.now() + Math.random(),
      ...req,
    };
  }
}

export const spatial = new SpatialState();
