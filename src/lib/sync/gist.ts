import {
  SYNC_CREDS_KEY,
  SYNC_IDLE_FLAG_KEY,
  hydrateState,
  isExtensionStorageAvailable,
} from '../storage';
import type {
  ActiveSyncConflict,
  Folder,
  GistSyncCredentials,
  Group,
  ShortcutItem,
  SnippetItem,
  SyncConflictSummary,
  SyncResolution,
  TodoItem,
  WorkbenchState,
} from '../types';

const GIST_FILENAME = 'workbench-sync.json';
const GIST_API_BASE = 'https://api.github.com/gists';
const PBKDF2_ITERATIONS = 120_000;

interface PlainSyncEnvelope {
  schema: 'workbench-sync-v1';
  encrypted: false;
  updatedAt: number;
  data: SyncPayloadData;
}

interface EncryptedSyncEnvelope {
  schema: 'workbench-sync-v1';
  encrypted: true;
  alg: 'PBKDF2-SHA256-AES-256-GCM';
  iter: number;
  salt: string;
  iv: string;
  ciphertext: string;
  updatedAt: number;
}

type SyncEnvelope = PlainSyncEnvelope | EncryptedSyncEnvelope;

type SyncPayloadData = {
  version: 3;
  milestone: WorkbenchState['milestone'];
  dailyFocus: string;
  scratchpad: string;
  groups: Group[];
  folders: Folder[];
  shortcuts: Array<
    Omit<
      ShortcutItem,
      | 'iconCacheKey'
      | 'normalizedMode'
      | 'iconNeedsLightPlate'
      | 'iconNeedsDarkPlate'
    >
  >;
  todos: TodoItem[];
  snippets: SnippetItem[];
  settings: Omit<
    WorkbenchState['settings'],
    'wallpaper' | 'activeGroupId' | 'focusMode' | 'activeView'
  >;
  wallpaperMeta?: {
    hue?: number | null;
    chroma?: number | null;
    clockZoneLuma?: number | null;
    scrimAlpha?: number | null;
    polarity?: 'light' | 'dark' | null;
    accentColor?: string | null;
  };
  updatedAt: number;
};

export type GistSyncResult =
  | { status: 'missing-token'; message: string }
  | { status: 'created'; gistId: string; etag: string; message: string }
  | { status: 'up-to-date'; etag: string; message: string }
  | { status: 'pushed'; etag: string; message: string }
  | {
      status: 'pulled';
      etag: string;
      state: WorkbenchState;
      message: string;
    }
  | {
      status: 'merged';
      etag: string;
      state: WorkbenchState;
      message: string;
    }
  | {
      status: 'conflict';
      conflict: ActiveSyncConflict;
      message: string;
    }
  | { status: 'error'; message: string };

export const DEFAULT_SYNC_CREDS: GistSyncCredentials = {
  token: '',
  gistId: '',
  passphrase: '',
  baseEtag: '',
  lastSyncAt: null,
  lastSyncedUpdatedAt: null,
  autoCheckOnIdle: false,
};

// ===== 独立本地凭证存储（严禁写入 Gist 或 JSON 备份） =====

export async function loadSyncCredentials(): Promise<GistSyncCredentials> {
  try {
    let raw: unknown = null;
    if (isExtensionStorageAvailable()) {
      const res = await chrome.storage.local.get(SYNC_CREDS_KEY);
      raw = res?.[SYNC_CREDS_KEY];
    } else {
      const str = localStorage.getItem(SYNC_CREDS_KEY);
      if (str) raw = JSON.parse(str);
    }
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_SYNC_CREDS };
    const src = raw as Partial<GistSyncCredentials>;
    return {
      token: String(src.token || '').trim(),
      gistId: String(src.gistId || '').trim(),
      passphrase: String(src.passphrase || ''),
      baseEtag: String(src.baseEtag || ''),
      lastSyncAt: typeof src.lastSyncAt === 'number' ? src.lastSyncAt : null,
      lastSyncedUpdatedAt:
        typeof src.lastSyncedUpdatedAt === 'number'
          ? src.lastSyncedUpdatedAt
          : null,
      autoCheckOnIdle: Boolean(src.autoCheckOnIdle),
    };
  } catch {
    return { ...DEFAULT_SYNC_CREDS };
  }
}

export async function saveSyncCredentials(
  creds: GistSyncCredentials
): Promise<void> {
  const clean: GistSyncCredentials = {
    token: creds.token.trim(),
    gistId: creds.gistId.trim(),
    passphrase: creds.passphrase,
    baseEtag: creds.baseEtag,
    lastSyncAt: creds.lastSyncAt,
    lastSyncedUpdatedAt: creds.lastSyncedUpdatedAt,
    autoCheckOnIdle: Boolean(creds.autoCheckOnIdle),
  };

  try {
    localStorage.setItem(
      SYNC_IDLE_FLAG_KEY,
      clean.autoCheckOnIdle && Boolean(clean.token && clean.gistId) ? '1' : '0'
    );
  } catch {
    // 忽略受限环境
  }

  try {
    if (isExtensionStorageAvailable()) {
      await chrome.storage.local.set({ [SYNC_CREDS_KEY]: clean });
    } else {
      localStorage.setItem(SYNC_CREDS_KEY, JSON.stringify(clean));
    }
  } catch {
    // 忽略隐私模式或配额受限环境写入失败
  }
}

// ===== 精简同步载荷（剥离 IndexedDB 图标 Blob 与壁纸二进制） =====

export function stripForSync(state: WorkbenchState): SyncPayloadData {
  const {
    wallpaper,
    activeGroupId: _ag,
    focusMode: _fm,
    activeView: _av,
    ...portableSettings
  } = state.settings;
  const hasWallpaperMeta =
    wallpaper.hue !== undefined ||
    wallpaper.chroma !== undefined ||
    wallpaper.clockZoneLuma !== undefined ||
    Boolean(wallpaper.accentColor);

  return {
    version: 3,
    milestone: { ...state.milestone },
    dailyFocus: state.dailyFocus,
    scratchpad: state.scratchpad,
    groups: state.groups.map((g) => ({ ...g })),
    folders: state.folders.map((f) => ({ ...f })),
    shortcuts: state.shortcuts.map((sc) => {
      const {
        iconCacheKey: _ck,
        normalizedMode: _nm,
        iconNeedsLightPlate: _lp,
        iconNeedsDarkPlate: _dp,
        ...rest
      } = sc;
      return {
        ...rest,
        keywords: sc.keywords ? [...sc.keywords] : [],
        visitTimestamps: [...sc.visitTimestamps].slice(-50),
      };
    }),
    todos: state.todos.map((t) => ({ ...t })),
    snippets: state.snippets.map((s) => ({ ...s })),
    settings: {
      ...portableSettings,
      obsidian: { ...portableSettings.obsidian },
      weather: portableSettings.weather ? { ...portableSettings.weather } : undefined,
      ambientSound: {
        muted: portableSettings.ambientSound.muted,
        tracks: { ...portableSettings.ambientSound.tracks },
      },
    },
    ...(hasWallpaperMeta
      ? {
          wallpaperMeta: {
            hue: wallpaper.hue ?? null,
            chroma: wallpaper.chroma ?? null,
            clockZoneLuma: wallpaper.clockZoneLuma ?? null,
            scrimAlpha: wallpaper.scrimAlpha ?? 0,
            polarity: wallpaper.polarity ?? null,
            accentColor: wallpaper.accentColor ?? null,
          },
        }
      : {}),
    updatedAt: state.updatedAt,
  };
}

// ===== 原生 Web Crypto 端到端加密（PBKDF2 + AES-GCM） =====

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const buffer = new ArrayBuffer(bin.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number
): Promise<CryptoKey> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('当前环境不支持 Web Crypto（需 HTTPS 或扩展环境）');
  }
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptSyncPayload(
  jsonStr: string,
  passphrase: string,
  updatedAt: number
): Promise<EncryptedSyncEnvelope> {
  const saltBuf = new ArrayBuffer(16);
  const salt = new Uint8Array(saltBuf);
  crypto.getRandomValues(salt);

  const ivBuf = new ArrayBuffer(12);
  const iv = new Uint8Array(ivBuf);
  crypto.getRandomValues(iv);

  const key = await deriveAesKey(passphrase, salt, PBKDF2_ITERATIONS);
  const enc = new TextEncoder();
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    enc.encode(jsonStr)
  );

  return {
    schema: 'workbench-sync-v1',
    encrypted: true,
    alg: 'PBKDF2-SHA256-AES-256-GCM',
    iter: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
    updatedAt,
  };
}

export async function decryptSyncPayload(
  envelope: EncryptedSyncEnvelope,
  passphrase: string
): Promise<string> {
  if (!passphrase) {
    throw new Error('云端数据已端到端加密，请先填写加密口令');
  }
  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);
  const iterations =
    typeof envelope.iter === 'number' &&
    Number.isInteger(envelope.iter) &&
    envelope.iter >= 10_000 &&
    envelope.iter <= 600_000
      ? envelope.iter
      : PBKDF2_ITERATIONS;

  const key = await deriveAesKey(passphrase, salt, iterations);
  try {
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    throw new Error('加密口令错误或云端密文已损坏');
  }
}

async function serializeEnvelope(
  state: WorkbenchState,
  passphrase: string
): Promise<string> {
  const payload = stripForSync(state);
  if (passphrase) {
    const env = await encryptSyncPayload(
      JSON.stringify(payload),
      passphrase,
      state.updatedAt
    );
    return JSON.stringify(env, null, 2);
  }
  const env: PlainSyncEnvelope = {
    schema: 'workbench-sync-v1',
    encrypted: false,
    updatedAt: state.updatedAt,
    data: payload,
  };
  return JSON.stringify(env, null, 2);
}

async function parseRemoteEnvelope(
  content: string,
  passphrase: string
): Promise<WorkbenchState> {
  const parsed = JSON.parse(content) as Partial<SyncEnvelope> &
    Record<string, unknown>;
  if (parsed && parsed.schema === 'workbench-sync-v1') {
    if (parsed.encrypted === true) {
      const plainJson = await decryptSyncPayload(
        parsed as EncryptedSyncEnvelope,
        passphrase
      );
      return hydrateState(JSON.parse(plainJson));
    }
    if (parsed.data && typeof parsed.data === 'object') {
      return hydrateState(parsed.data);
    }
  }
  return hydrateState(parsed);
}

// ===== 智能合并（按 ID 去重保留较新条目与并集历史） =====

export function smartMergeStates(
  localState: WorkbenchState,
  remoteState: WorkbenchState
): WorkbenchState {
  const localNewer = localState.updatedAt >= remoteState.updatedAt;
  const primary = localNewer ? localState : remoteState;
  const secondary = localNewer ? remoteState : localState;

  const mergeById = <T extends { id: string }>(a: T[], b: T[]): T[] => {
    const map = new Map<string, T>();
    for (const item of b) map.set(item.id, item);
    for (const item of a) map.set(item.id, item);
    return Array.from(map.values());
  };

  const groups = mergeById(primary.groups, secondary.groups).sort(
    (x, y) => x.order - y.order
  );
  const folders = mergeById(primary.folders, secondary.folders).sort(
    (x, y) => x.order - y.order
  );

  const scById = new Map<string, ShortcutItem>();
  for (const sc of secondary.shortcuts) scById.set(sc.id, { ...sc });
  for (const sc of primary.shortcuts) {
    const prev = scById.get(sc.id);
    if (!prev) {
      scById.set(sc.id, { ...sc });
    } else {
      const mergedTs = Array.from(
        new Set([...prev.visitTimestamps, ...sc.visitTimestamps])
      )
        .sort((x, y) => x - y)
        .slice(-50);
      scById.set(sc.id, {
        ...prev,
        ...sc,
        iconCacheKey: sc.iconCacheKey || prev.iconCacheKey,
        normalizedMode: sc.normalizedMode || prev.normalizedMode,
        iconNeedsLightPlate:
          sc.iconCacheKey !== undefined
            ? sc.iconNeedsLightPlate
            : prev.iconNeedsLightPlate,
        iconNeedsDarkPlate:
          sc.iconCacheKey !== undefined
            ? sc.iconNeedsDarkPlate
            : prev.iconNeedsDarkPlate,
        pinnedToDock:
          sc.pinnedToDock !== undefined ? sc.pinnedToDock : prev.pinnedToDock,
        visitTimestamps: mergedTs,
        visitCount: Math.max(prev.visitCount, sc.visitCount),
        lastVisitedAt:
          Math.max(prev.lastVisitedAt ?? 0, sc.lastVisitedAt ?? 0) || null,
      });
    }
  }

  const seenUrls = new Set<string>();
  const shortcuts: ShortcutItem[] = [];
  for (const sc of Array.from(scById.values()).sort((a, b) => a.order - b.order)) {
    const normUrl = sc.url.replace(/\/+$/, '').toLowerCase();
    if (seenUrls.has(normUrl)) continue;
    seenUrls.add(normUrl);
    shortcuts.push(sc);
  }

  const todos = mergeById(primary.todos, secondary.todos).sort(
    (x, y) => y.createdAt - x.createdAt
  );
  const snippets = mergeById(primary.snippets, secondary.snippets);

  return hydrateState({
    ...primary,
    scratchpad: primary.scratchpad,
    groups,
    folders,
    shortcuts,
    todos,
    snippets,
    settings: {
      ...primary.settings,
      wallpaper: localState.settings.wallpaper,
    },
    updatedAt: Math.max(localState.updatedAt, remoteState.updatedAt) + 1,
  });
}

function makeConflictSummary(
  localState: WorkbenchState,
  remoteState: WorkbenchState
): SyncConflictSummary {
  return {
    localUpdatedAt: localState.updatedAt,
    remoteUpdatedAt: remoteState.updatedAt,
    localCounts: {
      groups: localState.groups.length,
      shortcuts: localState.shortcuts.length,
      todos: localState.todos.length,
      snippets: localState.snippets.length,
    },
    remoteCounts: {
      groups: remoteState.groups.length,
      shortcuts: remoteState.shortcuts.length,
      todos: remoteState.todos.length,
      snippets: remoteState.snippets.length,
    },
  };
}

function githubHeaders(token: string, etag?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (etag) headers['If-None-Match'] = etag;
  return headers;
}

async function createSecretGist(
  creds: GistSyncCredentials,
  state: WorkbenchState
): Promise<{ gistId: string; etag: string }> {
  const content = await serializeEnvelope(state, creds.passphrase);
  const res = await fetch(GIST_API_BASE, {
    method: 'POST',
    headers: {
      ...githubHeaders(creds.token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      description: 'Workbench · 个人工作台同步数据（Secret）',
      public: false,
      files: {
        [GIST_FILENAME]: { content },
      },
    }),
  });

  if (!res.ok) {
    throw new Error(formatGithubError(res.status));
  }
  const json = (await res.json()) as { id: string };
  const etag = res.headers.get('ETag') || '';
  return { gistId: json.id, etag };
}

async function patchGist(
  creds: GistSyncCredentials,
  state: WorkbenchState
): Promise<{ etag: string }> {
  const content = await serializeEnvelope(state, creds.passphrase);
  const res = await fetch(
    `${GIST_API_BASE}/${encodeURIComponent(creds.gistId)}`,
    {
      method: 'PATCH',
      headers: {
        ...githubHeaders(creds.token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        files: {
          [GIST_FILENAME]: { content },
        },
      }),
    }
  );

  if (!res.ok) {
    throw new Error(formatGithubError(res.status));
  }
  return { etag: res.headers.get('ETag') || '' };
}

function formatGithubError(status: number): string {
  if (status === 401) return 'GitHub Token 无效或已过期（401）';
  if (status === 403) return '权限不足或触发 API 配额限制（403）';
  if (status === 404) return '未找到指定 Gist ID，请核对或留空自动新建（404）';
  return `GitHub Gist 请求失败（HTTP ${status}）`;
}

// ===== 主同步入口 =====

export async function runGistSync(
  localState: WorkbenchState,
  resolution?: SyncResolution,
  existingConflict?: ActiveSyncConflict
): Promise<GistSyncResult> {
  const creds = await loadSyncCredentials();
  if (!creds.token) {
    return {
      status: 'missing-token',
      message: '请先在设置「完整 → GitHub Gist 云同步」填写 PAT',
    };
  }

  try {
    if (!creds.gistId) {
      const { gistId, etag } = await createSecretGist(creds, localState);
      await saveSyncCredentials({
        ...creds,
        gistId,
        baseEtag: etag,
        lastSyncAt: Date.now(),
        lastSyncedUpdatedAt: localState.updatedAt,
      });
      return {
        status: 'created',
        gistId,
        etag,
        message: '已创建私密 Gist 并完成首次推送',
      };
    }

    if (resolution && existingConflict) {
      if (resolution === 'push-overwrite') {
        const { etag } = await patchGist(creds, localState);
        await saveSyncCredentials({
          ...creds,
          baseEtag: etag,
          lastSyncAt: Date.now(),
          lastSyncedUpdatedAt: localState.updatedAt,
        });
        return {
          status: 'pushed',
          etag,
          message: '已使用本地数据覆盖云端 Gist',
        };
      }

      if (resolution === 'pull-overwrite') {
        await saveSyncCredentials({
          ...creds,
          baseEtag: existingConflict.remoteEtag,
          lastSyncAt: Date.now(),
          lastSyncedUpdatedAt: existingConflict.remoteState.updatedAt,
        });
        return {
          status: 'pulled',
          etag: existingConflict.remoteEtag,
          state: existingConflict.remoteState,
          message: '已拉取云端数据覆盖本地（已自动留存本地快照）',
        };
      }

      if (resolution === 'smart-merge') {
        const merged = smartMergeStates(
          localState,
          existingConflict.remoteState
        );
        const { etag } = await patchGist(creds, merged);
        await saveSyncCredentials({
          ...creds,
          baseEtag: etag,
          lastSyncAt: Date.now(),
          lastSyncedUpdatedAt: merged.updatedAt,
        });
        return {
          status: 'merged',
          etag,
          state: merged,
          message: '已完成智能合并并回写云端 Gist',
        };
      }
    }

    const res = await fetch(
      `${GIST_API_BASE}/${encodeURIComponent(creds.gistId)}`,
      {
        method: 'GET',
        headers: githubHeaders(creds.token, creds.baseEtag || undefined),
      }
    );

    const localDirty =
      creds.lastSyncedUpdatedAt === null ||
      localState.updatedAt > creds.lastSyncedUpdatedAt;

    if (res.status === 304) {
      if (localDirty) {
        const { etag } = await patchGist(creds, localState);
        await saveSyncCredentials({
          ...creds,
          baseEtag: etag,
          lastSyncAt: Date.now(),
          lastSyncedUpdatedAt: localState.updatedAt,
        });
        return {
          status: 'pushed',
          etag,
          message: '已推送本地更新至云端 Gist',
        };
      }
      await saveSyncCredentials({
        ...creds,
        lastSyncAt: Date.now(),
      });
      return {
        status: 'up-to-date',
        etag: creds.baseEtag,
        message: '已是最新（304 未消耗配额）',
      };
    }

    if (!res.ok) {
      return { status: 'error', message: formatGithubError(res.status) };
    }

    const remoteEtag = res.headers.get('ETag') || '';
    const gistJson = (await res.json()) as {
      files?: Record<
        string,
        { content?: string; truncated?: boolean; raw_url?: string }
      >;
    };
    const fileMeta = gistJson.files?.[GIST_FILENAME];
    let fileContent = fileMeta?.content;
    if (fileMeta?.truncated && fileMeta.raw_url) {
      const rawRes = await fetch(fileMeta.raw_url);
      if (rawRes.ok) {
        fileContent = await rawRes.text();
      }
    }
    if (!fileContent) {
      const { etag } = await patchGist(creds, localState);
      await saveSyncCredentials({
        ...creds,
        baseEtag: etag,
        lastSyncAt: Date.now(),
        lastSyncedUpdatedAt: localState.updatedAt,
      });
      return {
        status: 'pushed',
        etag,
        message: '已初始化云端同步文件',
      };
    }

    const remoteState = await parseRemoteEnvelope(fileContent, creds.passphrase);

    if (!localDirty && creds.lastSyncedUpdatedAt !== null) {
      await saveSyncCredentials({
        ...creds,
        baseEtag: remoteEtag,
        lastSyncAt: Date.now(),
        lastSyncedUpdatedAt: remoteState.updatedAt,
      });
      return {
        status: 'pulled',
        etag: remoteEtag,
        state: remoteState,
        message: '已从云端拉取最新更新',
      };
    }

    return {
      status: 'conflict',
      conflict: {
        remoteEtag,
        remoteState,
        summary: makeConflictSummary(localState, remoteState),
      },
      message: '检测到本地与云端均存在变更，请选择处理方式',
    };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : '同步失败，请检查网络或配置',
    };
  }
}

export async function checkRemoteUpdateOnly(): Promise<boolean> {
  try {
    const creds = await loadSyncCredentials();
    if (!creds.autoCheckOnIdle || !creds.token || !creds.gistId) {
      return false;
    }
    const res = await fetch(
      `${GIST_API_BASE}/${encodeURIComponent(creds.gistId)}`,
      {
        method: 'GET',
        headers: githubHeaders(creds.token, creds.baseEtag || undefined),
      }
    );
    return res.status === 200;
  } catch {
    return false;
  }
}
