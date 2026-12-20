import type { SoundId } from './types';

interface TrackNode {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

const FADE_SEC = 0.28;
const LOOP_CROSSFADE_SEC = 0.1;

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let compressor: DynamicsCompressorNode | null = null;
let suspendTimer: number | null = null;

const bufferCache = new Map<SoundId, AudioBuffer>();
const inflightLoads = new Map<SoundId, Promise<AudioBuffer | null>>();
const activeTracks = new Map<SoundId, TrackNode>();
const stopTimers = new Map<SoundId, number>();

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext || w.webkitAudioContext || null;
}

function resolveSoundUrl(id: SoundId): string {
  if (
    typeof chrome !== 'undefined' &&
    Boolean(chrome.runtime?.id) &&
    typeof chrome.runtime?.getURL === 'function'
  ) {
    return chrome.runtime.getURL(`sounds/${id}.ogg`);
  }
  return new URL(`./sounds/${id}.ogg`, document.baseURI).href;
}

function ensureGraph(): AudioContext | null {
  if (ctx && masterGain) return ctx;
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    masterGain = ctx.createGain();
    masterGain.gain.value = 1;
    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 12;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.15;
    masterGain.connect(compressor);
    compressor.connect(ctx.destination);
    return ctx;
  } catch {
    ctx = null;
    masterGain = null;
    compressor = null;
    return null;
  }
}

function clampVol(volume: number): number {
  return Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0;
}

function toPerceptualGain(volume: number): number {
  const v = clampVol(volume);
  return v <= 0 ? 0 : Math.pow(v, 2.2);
}

function applySeamCrossfade(buffer: AudioBuffer): void {
  const fadeSamples = Math.min(
    Math.floor(buffer.sampleRate * LOOP_CROSSFADE_SEC),
    Math.floor(buffer.length / 8)
  );
  if (fadeSamples <= 1) return;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    const n = data.length;
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      data[i] = data[i] * t + data[n - fadeSamples + i] * (1 - t);
    }
  }
}

async function loadTrackBuffer(
  ac: AudioContext,
  id: SoundId
): Promise<AudioBuffer | null> {
  const cached = bufferCache.get(id);
  if (cached) return cached;

  const pending = inflightLoads.get(id);
  if (pending) return pending;

  const job = (async () => {
    try {
      const res = await fetch(resolveSoundUrl(id));
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const decoded = await ac.decodeAudioData(arr);
      applySeamCrossfade(decoded);
      bufferCache.set(id, decoded);
      return decoded;
    } catch {
      return null;
    } finally {
      inflightLoads.delete(id);
    }
  })();

  inflightLoads.set(id, job);
  return job;
}

function scheduleSuspendIfIdle(): void {
  if (suspendTimer !== null) {
    window.clearTimeout(suspendTimer);
    suspendTimer = null;
  }
  suspendTimer = window.setTimeout(() => {
    suspendTimer = null;
    if (activeTracks.size === 0 && ctx && ctx.state === 'running') {
      void ctx.suspend().catch(() => {});
    }
  }, Math.round((FADE_SEC + 0.1) * 1000));
}

function cancelPendingStop(id: SoundId): void {
  const timer = stopTimers.get(id);
  if (timer !== undefined) {
    window.clearTimeout(timer);
    stopTimers.delete(id);
  }
}

function stopTrackNode(id: SoundId): void {
  const node = activeTracks.get(id);
  if (!node || !ctx) {
    activeTracks.delete(id);
    return;
  }
  activeTracks.delete(id);
  cancelPendingStop(id);
  const now = ctx.currentTime;
  try {
    node.gain.gain.cancelScheduledValues(now);
    node.gain.gain.setValueAtTime(Math.max(0.0001, node.gain.gain.value), now);
    node.gain.gain.linearRampToValueAtTime(0, now + FADE_SEC);
  } catch {
    // 忽略已关闭上下文
  }
  const timer = window.setTimeout(() => {
    stopTimers.delete(id);
    try {
      node.source.stop();
    } catch {
      // 已停止
    }
    try {
      node.source.disconnect();
      node.gain.disconnect();
    } catch {
      // 已断开
    }
  }, Math.round((FADE_SEC + 0.06) * 1000));
  stopTimers.set(id, timer);
  if (activeTracks.size === 0) {
    scheduleSuspendIfIdle();
  }
}

export async function setTrackVolume(
  id: SoundId,
  volume: number
): Promise<boolean> {
  const clamped = clampVol(volume);
  if (clamped <= 0) {
    stopTrackNode(id);
    return true;
  }

  const ac = ensureGraph();
  if (!ac || !masterGain) return false;

  if (suspendTimer !== null) {
    window.clearTimeout(suspendTimer);
    suspendTimer = null;
  }

  try {
    if (ac.state === 'suspended') {
      await ac.resume();
    }
  } catch {
    return false;
  }

  const targetGain = toPerceptualGain(clamped);
  const now = ac.currentTime;

  const existing = activeTracks.get(id);
  if (existing) {
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(1, now, 0.05);
    existing.gain.gain.cancelScheduledValues(now);
    existing.gain.gain.setTargetAtTime(targetGain, now, 0.06);
    return true;
  }

  const buffer = await loadTrackBuffer(ac, id);
  if (!buffer || !ctx || !masterGain) return false;

  const raceExisting = activeTracks.get(id);
  if (raceExisting) {
    const t = ctx.currentTime;
    raceExisting.gain.gain.cancelScheduledValues(t);
    raceExisting.gain.gain.setTargetAtTime(targetGain, t, 0.06);
    return true;
  }

  cancelPendingStop(id);
  const startAt = ctx.currentTime;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(targetGain, startAt + FADE_SEC);

  masterGain.gain.cancelScheduledValues(startAt);
  masterGain.gain.setTargetAtTime(1, startAt, 0.05);

  source.connect(gain);
  gain.connect(masterGain);
  source.start(startAt);

  activeTracks.set(id, { source, gain });
  return true;
}

export async function syncActiveTracks(
  tracks: Record<SoundId, number>
): Promise<boolean> {
  const entries = Object.entries(tracks) as Array<[SoundId, number]>;
  const results = await Promise.all(
    entries.map(([id, vol]) => setTrackVolume(id, vol))
  );
  return results.some(Boolean);
}

export function pauseAll(): void {
  const ac = ctx;
  const mg = masterGain;
  const ids = Array.from(activeTracks.keys());
  if (!ac || !mg) {
    activeTracks.clear();
    return;
  }

  const now = ac.currentTime;
  try {
    mg.gain.cancelScheduledValues(now);
    mg.gain.setValueAtTime(Math.max(0.0001, mg.gain.value), now);
    mg.gain.linearRampToValueAtTime(0, now + FADE_SEC);
  } catch {
    // 忽略异常
  }

  for (const id of ids) {
    stopTrackNode(id);
  }
  scheduleSuspendIfIdle();
}

export function disposeAll(): void {
  if (suspendTimer !== null) {
    window.clearTimeout(suspendTimer);
    suspendTimer = null;
  }
  for (const timer of stopTimers.values()) {
    window.clearTimeout(timer);
  }
  stopTimers.clear();
  for (const node of activeTracks.values()) {
    try {
      node.source.stop();
    } catch {
      // 已停止
    }
    try {
      node.source.disconnect();
      node.gain.disconnect();
    } catch {
      // 已断开
    }
  }
  activeTracks.clear();
  if (ctx) {
    const closing = ctx;
    ctx = null;
    masterGain = null;
    compressor = null;
    void closing.close().catch(() => {});
  }
}
