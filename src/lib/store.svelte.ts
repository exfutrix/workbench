import {
  createDefaultAmbientTracks,
  createDefaultState,
  matchExclusiveBrandSpec,
  todayIsoDate,
} from './defaults';
import { generateOklchBadge } from './icons/badge';
import {
  ICON_MIGRATION_FLAG,
  STATE_KEY,
  cloneState,
  deleteCachedIcon,
  estimateStorageUsage,
  getIconCacheCount,
  getSnapshot,
  hydrateState,
  isExtensionEnvironment,
  isExtensionStorageAvailable,
  isSafeUrl,
  listSnapshots,
  loadState,
  normalizeUrl,
  purgeLegacyIconCache,
  purgeOrphanIconCache,
  restorePresetBrandIcons,
  sanitizeCustomCss,
  sanitizeCustomFontFamily,
  saveDailySnapshot,
  saveState,
  syncAppearanceSnapshot,
} from './storage';
import { invalidateIconMemoryUrl } from './icons/cache';
import type {
  ActiveSyncConflict,
  ClockDisplayMode,
  DailyWallpaperFrequency,
  DockStyle,
  Folder,
  HeroFontFamily,
  HeroFontWeight,
  IconMode,
  IconSize,
  IconStyle,
  SearchEngineId,
  ShortcutItem,
  SnippetKind,
  SoundId,
  ThemeId,
  ViewLayer,
  WallpaperTexture,
  WeatherSettings,
  WorkbenchState,
} from './types';

const MAX_UNDO_STEPS = 20;
const DEFAULT_DOCK_COUNT = 8;
const MAX_DOCK_PINS = 10;

export interface ToastMessage {
  id: number;
  text: string;
}

class WorkbenchStore {
  data = $state<WorkbenchState>(createDefaultState());
  ready = $state(false);
  undoCount = $state(0);
  toast = $state<ToastMessage | null>(null);
  wallpaperUrl = $state<string | null>(null);
  dailyWallpaperBusy = $state(false);
  iconCacheCount = $state(0);
  syncConflict = $state<ActiveSyncConflict | null>(null);
  syncBusy = $state(false);
  storageEstimate = $state<{
    usageBytes: number | null;
    quotaBytes: number | null;
  }>({ usageBytes: null, quotaBytes: null });
  snapshots = $state<
    Array<{ date: string; savedAt: number; shortcutCount: number }>
  >([]);

  private undoStack: WorkbenchState[] = [];
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private snapshotTimer: ReturnType<typeof setTimeout> | null = null;
  private persistChain: Promise<void> = Promise.resolve();
  private storageListenerBound = false;
  private loadedWallpaperSig = '';
  private wallpaperEpoch = 0;

  async init(options?: { loadWallpaper?: boolean }): Promise<void> {
    const loadWallpaper = options?.loadWallpaper !== false;
    const loaded = await loadState();

    // 一次性修复历史版本被域名级缓存误覆盖的预置图标（如 PeakTome / SupportOps-Agent）
    let migrated = false;
    try {
      if (localStorage.getItem(ICON_MIGRATION_FLAG) !== '1') {
        migrated = restorePresetBrandIcons(loaded);
        localStorage.setItem(ICON_MIGRATION_FLAG, '1');
      }
    } catch {
      migrated = restorePresetBrandIcons(loaded);
    }

    this.data = loaded;
    if (migrated) {
      this.persist(false);
    }
    syncAppearanceSnapshot(loaded.settings);
    this.ready = true;

    if (loadWallpaper) {
      await this.syncWallpaperObjectUrl(
        loaded.settings.wallpaper.enabled,
        loaded.settings.wallpaper.updatedAt
      );
      if (
        loaded.settings.wallpaper.enabled &&
        loaded.settings.wallpaper.source === 'daily' &&
        (loaded.settings.wallpaper.dailyFrequency ?? 'daily') === 'daily' &&
        loaded.settings.wallpaper.dailyPhotoDate !== todayIsoDate() &&
        (typeof navigator === 'undefined' || navigator.onLine !== false)
      ) {
        setTimeout(() => {
          void this.loadDailyWallpaper({ forceRefresh: false, silent: true });
        }, 1200);
      }
    }

    // 监听来自 Popup / 右键菜单的外部存储变更，忽略本页自身回声写入
    if (!this.storageListenerBound && isExtensionStorageAvailable() && chrome.storage?.onChanged) {
      this.storageListenerBound = true;
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local' || !changes[STATE_KEY]?.newValue) return;
        const incoming = hydrateState(changes[STATE_KEY].newValue);
        if (incoming.updatedAt <= this.data.updatedAt) return;
        const prevWp = this.data.settings.wallpaper;
        const nextWp = incoming.settings.wallpaper;
        const wpChanged =
          prevWp.enabled !== nextWp.enabled ||
          (prevWp.updatedAt ?? null) !== (nextWp.updatedAt ?? null);
        this.data = incoming;
        syncAppearanceSnapshot(incoming.settings);
        if (loadWallpaper && wpChanged) {
          void this.syncWallpaperObjectUrl(nextWp.enabled, nextWp.updatedAt);
        }
      });
    }

    // 非阻塞后台清理旧图标缓存、孤儿缓存与每日快照
    void (async () => {
      await purgeLegacyIconCache();
      const validKeys = new Set(
        this.data.shortcuts
          .map((s) => s.iconCacheKey)
          .filter((k): k is string => Boolean(k))
      );
      await purgeOrphanIconCache(validKeys);
      await saveDailySnapshot(this.data);
      this.snapshots = await listSnapshots();
      await this.refreshStorageDiagnostics();
    })();
  }

  private async preloadWallpaperImage(url: string): Promise<boolean> {
    if (typeof Image === 'undefined') return true;
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    try {
      if (typeof img.decode === 'function') {
        await img.decode();
        return true;
      }
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('decode failed'));
      });
      return true;
    } catch {
      return false;
    }
  }

  private async syncWallpaperObjectUrl(
    enabled: boolean,
    updatedAt?: number | null,
    force = false
  ): Promise<void> {
    const nextSig = `${enabled ? '1' : '0'}:${updatedAt ?? 0}`;
    if (!force && nextSig === this.loadedWallpaperSig && (!enabled || this.wallpaperUrl)) {
      return;
    }

    const epoch = ++this.wallpaperEpoch;
    if (!enabled) {
      this.loadedWallpaperSig = nextSig;
      if (this.wallpaperUrl) {
        const prev = this.wallpaperUrl;
        this.wallpaperUrl = null;
        URL.revokeObjectURL(prev);
      }
      return;
    }

    try {
      const wpMod = await import('./wallpaper');
      const nextUrl = await wpMod.loadWallpaperUrl();
      if (epoch !== this.wallpaperEpoch) {
        if (nextUrl) URL.revokeObjectURL(nextUrl);
        return;
      }
      if (nextUrl) {
        const decoded = await this.preloadWallpaperImage(nextUrl);
        if (epoch !== this.wallpaperEpoch) {
          URL.revokeObjectURL(nextUrl);
          return;
        }
        if (decoded) {
          const prev = this.wallpaperUrl;
          this.wallpaperUrl = nextUrl;
          this.loadedWallpaperSig = nextSig;
          if (prev && prev !== nextUrl) {
            URL.revokeObjectURL(prev);
          }
          return;
        }
        URL.revokeObjectURL(nextUrl);
      }
    } catch {
      // 忽略异常并降级回纯光影底
    }

    if (epoch !== this.wallpaperEpoch) return;
    this.loadedWallpaperSig = '0:0';
    if (this.wallpaperUrl) {
      const prev = this.wallpaperUrl;
      this.wallpaperUrl = null;
      URL.revokeObjectURL(prev);
    }
    // Blob 缺失或解码失败时自动降级关闭 data-wallpaper，避免白字隐身
    if (this.data.settings.wallpaper.enabled) {
      this.data.settings.wallpaper.enabled = false;
      syncAppearanceSnapshot(this.data.settings);
      this.persist(false);
    }
  }

  async refreshStorageDiagnostics(): Promise<void> {
    const [count, est] = await Promise.all([
      getIconCacheCount(),
      estimateStorageUsage(),
    ]);
    this.iconCacheCount = count;
    this.storageEstimate = est;
  }

  private pushUndo(): void {
    this.undoStack.push(cloneState(this.data));
    if (this.undoStack.length > MAX_UNDO_STEPS) {
      this.undoStack.shift();
    }
    this.undoCount = this.undoStack.length;
  }

  private persist(scheduleSnapshot = true, preserveUpdatedAt = false): void {
    if (!preserveUpdatedAt) {
      this.data.updatedAt = Date.now();
    }
    const snap = cloneState(this.data);
    this.persistChain = this.persistChain.then(() => saveState(snap));

    if (scheduleSnapshot) {
      if (this.snapshotTimer) clearTimeout(this.snapshotTimer);
      this.snapshotTimer = setTimeout(async () => {
        await saveDailySnapshot(this.data);
        this.snapshots = await listSnapshots();
      }, 600);
    }
  }

  showToast(text: string): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toast = { id: Date.now(), text };
    this.toastTimer = setTimeout(() => {
      this.toast = null;
    }, 2200);
  }

  undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) {
      this.showToast('暂无可撤销的操作');
      return false;
    }
    this.undoCount = this.undoStack.length;
    this.data = prev;
    syncAppearanceSnapshot(this.data.settings);
    void this.syncWallpaperObjectUrl(
      this.data.settings.wallpaper.enabled,
      this.data.settings.wallpaper.updatedAt
    );
    this.persist();
    this.showToast('已撤销上一步操作');
    return true;
  }

  setTheme(theme: ThemeId): void {
    this.data.settings.theme = theme;
    syncAppearanceSnapshot(this.data.settings);
    this.persist(false);
  }

  setIconSize(iconSize: IconSize): void {
    this.data.settings.iconSize = iconSize;
    syncAppearanceSnapshot(this.data.settings);
    this.persist(false);
  }

  setIconStyle(iconStyle: IconStyle): void {
    this.data.settings.iconStyle = iconStyle;
    syncAppearanceSnapshot(this.data.settings);
    this.persist(false);
  }

  setShowSearchByDefault(show: boolean): void {
    this.data.settings.showSearchByDefault = show;
    this.persist(false);
  }

  setGreetingName(name: string): void {
    const clean = name.trim().slice(0, 24);
    if ((this.data.settings.greetingName ?? '') === clean) return;
    this.data.settings.greetingName = clean;
    this.persist(false);
  }

  setShowDockShortcuts(show: boolean): void {
    if (Boolean(this.data.settings.showDockShortcuts) === show) return;
    this.data.settings.showDockShortcuts = show;
    this.persist(false);
  }

  setOpenLinksInNewTab(enabled: boolean): void {
    if (Boolean(this.data.settings.openLinksInNewTab) === enabled) return;
    this.data.settings.openLinksInNewTab = enabled;
    this.persist(false);
  }

  setDockRadius(radius: number): void {
    const safe = Math.max(6, Math.min(24, Math.round(radius)));
    this.data.settings.dockRadius = safe;
    syncAppearanceSnapshot(this.data.settings);
    this.persist(false);
  }

  setDockMaxItems(count: number): void {
    const safe = Math.max(4, Math.min(10, Math.round(count)));
    this.data.settings.dockMaxItems = safe;
    this.persist(false);
  }

  setDockStyle(style: DockStyle): void {
    this.data.settings.dockStyle = style;
    this.persist(false);
  }

  setShowClock(show: boolean): void {
    this.data.settings.showClock = show;
    this.persist(false);
  }

  setClockHour12(hour12: boolean): void {
    this.data.settings.clockHour12 = hour12;
    this.persist(false);
  }

  setClockShowSeconds(show: boolean): void {
    this.data.settings.clockShowSeconds = show;
    this.persist(false);
  }

  setClockScale(scale: number): void {
    const safe = Math.round(Math.max(0.75, Math.min(1.4, scale)) * 100) / 100;
    this.data.settings.clockScale = safe;
    syncAppearanceSnapshot(this.data.settings);
    this.persist(false);
  }

  setClockDisplay(display: ClockDisplayMode): void {
    this.data.settings.clockDisplay = display;
    this.persist(false);
  }

  setShowGreeting(show: boolean): void {
    this.data.settings.showGreeting = show;
    this.persist(false);
  }

  setGreetingScale(scale: number): void {
    const safe = Math.round(Math.max(0.75, Math.min(1.4, scale)) * 100) / 100;
    this.data.settings.greetingScale = safe;
    syncAppearanceSnapshot(this.data.settings);
    this.persist(false);
  }

  updateWeatherSettings(patch: Partial<WeatherSettings>): void {
    const cur = this.data.settings.weather ?? {
      enabled: false,
      city: '',
      unit: 'c' as const,
      display: 'both' as const,
    };
    this.data.settings.weather = {
      enabled: typeof patch.enabled === 'boolean' ? patch.enabled : cur.enabled,
      city: typeof patch.city === 'string' ? patch.city.trim().slice(0, 40) : cur.city,
      unit: patch.unit === 'f' ? 'f' : patch.unit === 'c' ? 'c' : cur.unit,
      display: patch.display === 'icon' ? 'icon' : patch.display === 'both' ? 'both' : cur.display,
    };
    this.persist(false);
  }

  setFontFamily(family: HeroFontFamily): void {
    this.data.settings.fontFamily = family;
    syncAppearanceSnapshot(this.data.settings);
    this.persist(false);
  }

  setCustomFontFamily(font: string): void {
    this.data.settings.customFontFamily = sanitizeCustomFontFamily(font);
    syncAppearanceSnapshot(this.data.settings);
    this.persist(false);
  }

  setFontWeight(weight: HeroFontWeight): void {
    this.data.settings.fontWeight = weight;
    syncAppearanceSnapshot(this.data.settings);
    this.persist(false);
  }

  setTextShadowStrength(strength: number): void {
    const safe = Math.max(0, Math.min(100, Math.round(strength)));
    this.data.settings.textShadowStrength = safe;
    syncAppearanceSnapshot(this.data.settings);
    this.persist(false);
  }

  setTabTitle(title: string): void {
    const clean = title.trim().slice(0, 40);
    if ((this.data.settings.tabTitle ?? '') === clean) return;
    this.data.settings.tabTitle = clean;
    syncAppearanceSnapshot(this.data.settings);
    this.persist(false);
  }

  setHideCornerIcons(hide: boolean): void {
    this.data.settings.hideCornerIcons = hide;
    this.persist(false);
  }

  setShowAllSettings(show: boolean): void {
    this.data.settings.showAllSettings = show;
    this.persist(false);
  }

  setCustomCss(css: string): void {
    this.data.settings.customCss = sanitizeCustomCss(css);
    syncAppearanceSnapshot(this.data.settings);
    this.persist(false);
  }

  setGithubUsername(username: string): void {
    const clean = username.trim().replace(/^@/, '').slice(0, 39);
    if (this.data.settings.githubUsername === clean) return;
    this.data.settings.githubUsername = clean;
    this.persist(false);
  }

  setRssFeedUrl(url: string): void {
    const trimmed = url.trim().slice(0, 300);
    const clean =
      trimmed && /^https?:\/\//i.test(trimmed) && isSafeUrl(trimmed) ? trimmed : '';
    if ((this.data.settings.rssFeedUrl ?? '') === clean) return;
    this.data.settings.rssFeedUrl = clean;
    this.persist(false);
  }

  setAmbientTrack(id: SoundId, volume: number): void {
    const clamped =
      typeof volume === 'number' && Number.isFinite(volume) && volume > 0
        ? Math.max(0.05, Math.min(1, volume))
        : 0;
    if (this.data.settings.ambientSound.tracks[id] === clamped) return;
    this.data.settings.ambientSound.tracks[id] = clamped;
    if (clamped > 0 && this.data.settings.ambientSound.muted) {
      this.data.settings.ambientSound.muted = false;
    }
    this.persist(false);
  }

  setAmbientTracks(
    nextTracks: Partial<Record<SoundId, number>>,
    unmute = true
  ): void {
    const base = createDefaultAmbientTracks();
    for (const key of Object.keys(base) as SoundId[]) {
      const raw = nextTracks[key];
      base[key] =
        typeof raw === 'number' && Number.isFinite(raw) && raw > 0
          ? Math.max(0.05, Math.min(1, raw))
          : 0;
    }
    this.data.settings.ambientSound = {
      muted: unmute ? false : this.data.settings.ambientSound.muted,
      tracks: base,
    };
    this.persist(false);
  }

  setAmbientMuted(muted: boolean): void {
    if (this.data.settings.ambientSound.muted === muted) return;
    this.data.settings.ambientSound.muted = muted;
    this.persist(false);
  }

  clearAmbientTracks(): void {
    this.data.settings.ambientSound = {
      muted: false,
      tracks: createDefaultAmbientTracks(),
    };
    this.persist(false);
  }

  resetWallpaperAccent(): void {
    this.data.settings.wallpaper.accentColor = null;
    this.data.settings.wallpaper.hue = null;
    this.data.settings.wallpaper.chroma = null;
    syncAppearanceSnapshot(this.data.settings);
    this.persist(false);
    this.showToast('已恢复默认强调色');
  }

  setDefaultEngine(engine: SearchEngineId): void {
    this.data.settings.defaultEngine = engine;
    this.persist(false);
  }

  setActiveView(view: ViewLayer, _withTransition = true): void {
    if (this.data.settings.activeView === view && !this.data.settings.focusMode) {
      return;
    }
    this.data.settings.activeView = view;
    this.data.settings.focusMode = false;
    syncAppearanceSnapshot(this.data.settings);
    this.persist(false);
  }

  toggleFocusMode(force?: boolean): void {
    const next = typeof force === 'boolean' ? force : !this.data.settings.focusMode;
    this.data.settings.focusMode = next;
    if (next) {
      this.data.settings.activeView = 'launcher';
    }
    syncAppearanceSnapshot(this.data.settings);
    this.persist(false);
  }

  setActiveGroup(groupId: string): void {
    this.data.settings.activeGroupId = groupId;
    this.persist(false);
  }

  setCloseTabsAfterArchive(value: boolean): void {
    this.data.settings.closeTabsAfterArchive = value;
    this.persist(false);
  }

  archiveTabsToGroup(
    tabs: Array<{ title: string; url: string }>,
    groupId: string
  ): { added: number; skipped: number; addedIds: string[] } {
    const targetGroup =
      this.data.groups.find((g) => g.id === groupId) ?? this.data.groups[0];
    if (!targetGroup || tabs.length === 0) {
      return { added: 0, skipped: 0, addedIds: [] };
    }

    const existingUrls = new Set(
      this.data.shortcuts.map((s) => s.url.replace(/\/+$/, '').toLowerCase())
    );
    let maxOrder = this.getMaxTopLevelOrder();
    let added = 0;
    let skipped = 0;
    const addedIds: string[] = [];
    let undoPushed = false;

    for (const tab of tabs) {
      const cleanUrl = normalizeUrl(tab.url);
      if (!cleanUrl) {
        skipped++;
        continue;
      }
      const key = cleanUrl.replace(/\/+$/, '').toLowerCase();
      if (existingUrls.has(key)) {
        skipped++;
        continue;
      }
      if (!undoPushed) {
        this.pushUndo();
        undoPushed = true;
      }
      existingUrls.add(key);

      const cleanTitle = (tab.title || '').trim() || this.deriveTitleFromUrl(cleanUrl);
      const badge = generateOklchBadge(cleanUrl, cleanTitle);
      maxOrder++;
      const id = `sc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}-${added}`;
      this.data.shortcuts.push({
        id,
        groupId: targetGroup.id,
        folderId: null,
        title: cleanTitle.slice(0, 60),
        url: cleanUrl,
        altUrl: '',
        alias: '',
        isSearchTemplate: false,
        iconMode: 'badge',
        badgeColor: badge.badgeColor,
        badgeText: badge.badgeText,
        keywords: [],
        visitTimestamps: [],
        visitCount: 0,
        lastVisitedAt: null,
        order: maxOrder,
      });
      addedIds.push(id);
      added++;
    }

    if (added > 0) {
      this.data.settings.lastPopupGroupId = targetGroup.id;
      this.persist();
      this.showToast(
        skipped > 0
          ? `已归档 ${added} 个标签至「${targetGroup.name}」，跳过 ${skipped} 个重复`
          : `已归档 ${added} 个标签至「${targetGroup.name}」（Ctrl+Z 可撤销）`
      );
    } else if (skipped > 0) {
      this.showToast(`所选 ${skipped} 个标签已存在，已自动跳过重复`);
    }

    return { added, skipped, addedIds };
  }

  async applySyncedState(
    incoming: WorkbenchState,
    options?: { saveSnapshotFirst?: boolean }
  ): Promise<void> {
    if (options?.saveSnapshotFirst) {
      await saveDailySnapshot(this.data);
      this.snapshots = await listSnapshots();
    }
    this.pushUndo();
    const hydrated = hydrateState(incoming);
    // 保留本机壁纸与当前视图态，且保留远端/合并 updatedAt 避免立刻被标脏触发假冲突
    const localSettings = cloneState(this.data).settings;
    hydrated.settings.wallpaper = localSettings.wallpaper;
    hydrated.settings.activeView = localSettings.activeView;
    hydrated.settings.focusMode = localSettings.focusMode;
    hydrated.settings.activeGroupId = hydrated.groups.some(
      (g) => g.id === localSettings.activeGroupId
    )
      ? localSettings.activeGroupId
      : 'all';
    hydrated.updatedAt =
      typeof incoming.updatedAt === 'number' && incoming.updatedAt > 0
        ? incoming.updatedAt
        : hydrated.updatedAt;
    this.data = hydrated;
    syncAppearanceSnapshot(hydrated.settings);
    this.persist(true, true);
  }

  setDailyFocus(text: string): void {
    this.data.dailyFocus = text;
    this.persist(true);
  }

  updateMilestone(title: string, targetDate: string): void {
    this.pushUndo();
    const cleanTitle = title.trim() || '封板';
    const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(targetDate)
      ? targetDate
      : this.data.milestone.targetDate;
    this.data.milestone = {
      ...this.data.milestone,
      title: cleanTitle,
      targetDate: cleanDate,
    };
    this.persist();
    this.showToast('里程碑已更新');
  }

  updateObsidianSettings(vault: string, dailyPath: string): void {
    this.data.settings.obsidian = {
      vault: vault.trim(),
      dailyPath: dailyPath.trim(),
    };
    this.persist(false);
  }

  addGroup(name: string): string | null {
    const clean = name.trim();
    if (!clean) return null;
    this.pushUndo();
    const id = `grp-${Date.now().toString(36)}`;
    const maxOrder = this.data.groups.reduce(
      (acc, g) => Math.max(acc, g.order),
      -1
    );
    this.data.groups.push({ id, name: clean, order: maxOrder + 1 });
    this.data.settings.activeGroupId = id;
    this.persist();
    this.showToast(`已新建分组「${clean}」`);
    return id;
  }

  renameGroup(groupId: string, newName: string): void {
    const clean = newName.trim();
    if (!clean) return;
    const target = this.data.groups.find((g) => g.id === groupId);
    if (!target || target.name === clean) return;
    this.pushUndo();
    target.name = clean;
    this.persist();
    this.showToast(`已重命名为「${clean}」`);
  }

  deleteGroup(groupId: string): void {
    if (this.data.groups.length <= 1) {
      this.showToast('至少需要保留一个分组');
      return;
    }
    const target = this.data.groups.find((g) => g.id === groupId);
    if (!target) return;
    this.pushUndo();
    this.data.groups = this.data.groups.filter((g) => g.id !== groupId);
    const fallbackGroup = this.data.groups[0].id;
    for (const sc of this.data.shortcuts) {
      if (sc.groupId === groupId) {
        sc.groupId = fallbackGroup;
      }
    }
    if (this.data.settings.activeGroupId === groupId) {
      this.data.settings.activeGroupId = 'all';
    }
    this.persist();
    this.showToast(`已删除分组「${target.name}」`);
  }

  saveShortcut(
    input: {
      id?: string;
      title: string;
      url: string;
      altUrl?: string;
      groupId: string;
      alias?: string;
      isSearchTemplate?: boolean;
      iconMode?: IconMode;
      badgeColor?: string;
      badgeText?: string;
    }
  ): { ok: boolean; error?: string } {
    const normalizedUrl = normalizeUrl(input.url);
    if (!normalizedUrl) {
      return { ok: false, error: '请输入有效的网址（支持 https/http/obsidian 等协议）' };
    }
    const normalizedAlt = input.altUrl?.trim()
      ? normalizeUrl(input.altUrl)
      : '';
    if (input.altUrl?.trim() && !normalizedAlt) {
      return { ok: false, error: '备用地址格式无效' };
    }

    const cleanTitle = input.title.trim() || this.deriveTitleFromUrl(normalizedUrl);
    const cleanAlias = (input.alias || '').trim().toLowerCase();
    const isTpl = Boolean(input.isSearchTemplate || normalizedUrl.includes('%s'));

    this.pushUndo();

    if (input.id) {
      const existing = this.data.shortcuts.find((s) => s.id === input.id);
      if (existing) {
        existing.title = cleanTitle;
        existing.url = normalizedUrl;
        existing.altUrl = normalizedAlt;
        existing.groupId = input.groupId;
        existing.alias = cleanAlias;
        existing.isSearchTemplate = isTpl;
        const exclusive = matchExclusiveBrandSpec({
          id: existing.id,
          title: cleanTitle,
          url: normalizedUrl,
        });
        if (exclusive && input.iconMode !== 'badge') {
          existing.builtinIcon = exclusive.builtinIcon;
          existing.iconMode = 'builtin';
          existing.badgeColor = exclusive.badgeColor;
          existing.badgeText = exclusive.badgeText;
          existing.iconCacheKey = undefined;
          existing.normalizedMode = undefined;
          existing.iconNeedsLightPlate = false;
          existing.iconNeedsDarkPlate = false;
        } else {
          if (input.iconMode) existing.iconMode = input.iconMode;
          if (input.badgeColor) existing.badgeColor = input.badgeColor;
          if (input.badgeText) {
            existing.badgeText = input.badgeText.slice(0, 2).toUpperCase();
          }
        }
        this.persist();
        this.showToast(`已更新「${cleanTitle}」`);
        return { ok: true };
      }
    }

    const maxOrder = this.data.shortcuts.reduce(
      (acc, s) => Math.max(acc, s.order),
      -1
    );
    const badgeAuto = generateOklchBadge(normalizedUrl, cleanTitle);
    const newId = `sc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const exclusiveNew = matchExclusiveBrandSpec({
      id: newId,
      title: cleanTitle,
      url: normalizedUrl,
    });
    const lockBuiltin = Boolean(exclusiveNew && input.iconMode !== 'badge');
    const newItem: ShortcutItem = {
      id: newId,
      groupId: input.groupId || this.data.groups[0].id,
      folderId: null,
      title: cleanTitle,
      url: normalizedUrl,
      altUrl: normalizedAlt,
      alias: cleanAlias,
      isSearchTemplate: isTpl,
      iconMode: lockBuiltin ? 'builtin' : input.iconMode || 'badge',
      builtinIcon: lockBuiltin ? exclusiveNew!.builtinIcon : undefined,
      badgeColor: lockBuiltin
        ? exclusiveNew!.badgeColor
        : input.badgeColor || badgeAuto.badgeColor,
      badgeText: lockBuiltin
        ? exclusiveNew!.badgeText
        : (input.badgeText || badgeAuto.badgeText).slice(0, 2).toUpperCase(),
      keywords: [],
      visitTimestamps: [],
      visitCount: 0,
      lastVisitedAt: null,
      order: maxOrder + 1,
    };
    this.data.shortcuts.push(newItem);
    this.persist();
    this.showToast(`已添加「${cleanTitle}」`);

    // 仅在新增条目且非专属内置图标、用户显式选择自动/满幅图标模式时异步触发四级归一化管线
    if (
      !newItem.builtinIcon &&
      (input.iconMode === 'auto' || input.iconMode === 'cover')
    ) {
      void this.refreshShortcutIcon(newItem.id, true);
    }
    return { ok: true };
  }

  async refreshShortcutIcon(shortcutId: string, silent = false): Promise<void> {
    const target = this.data.shortcuts.find((s) => s.id === shortcutId);
    if (!target) return;

    // 强锁专属仓库内置矢量图标（PeakTome / SupportOps-Agent），严禁被 GitHub 图标覆盖
    const exclusive = matchExclusiveBrandSpec(target);
    if (exclusive) {
      target.iconMode = 'builtin';
      target.builtinIcon = exclusive.builtinIcon;
      target.badgeColor = exclusive.badgeColor;
      target.badgeText = exclusive.badgeText;
      target.iconCacheKey = undefined;
      target.normalizedMode = undefined;
      target.iconNeedsLightPlate = false;
      target.iconNeedsDarkPlate = false;
      this.persist(false);
      if (!silent) {
        this.showToast(`「${target.title}」已保留专属内置图标`);
      }
      return;
    }

    // 保护自带专属矢量图标的条目，严禁静默覆盖
    if (silent && (target.builtinIcon || target.iconMode === 'builtin')) {
      return;
    }

    if (!silent) this.showToast(`正在获取「${target.title}」高清图标...`);
    const { fetchAndNormalizeIcon } = await import('./icons/pipeline');
    const res = await fetchAndNormalizeIcon(
      target.url,
      target.title,
      this.data.settings.theme,
      target.id
    );
    const live = this.data.shortcuts.find((s) => s.id === shortcutId);
    if (!live) return;

    if (res.iconCacheKey) {
      const oldKey = live.iconCacheKey;
      live.iconCacheKey = res.iconCacheKey;
      live.normalizedMode = res.normalizedMode;
      live.iconNeedsLightPlate = res.iconNeedsLightPlate;
      live.iconNeedsDarkPlate = res.iconNeedsDarkPlate;
      if (oldKey && oldKey !== res.iconCacheKey) {
        invalidateIconMemoryUrl(oldKey);
        void deleteCachedIcon(oldKey);
      }
      if (!silent) {
        live.iconMode = 'auto';
        this.showToast(
          `图标已更新（Tier ${res.sourceTier} · ${
            res.normalizedMode === 'full-bleed' ? '满幅' : '底托居中'
          }）`
        );
      }
    } else {
      live.badgeColor = res.badgeColor;
      live.badgeText = res.badgeText;
      if (!silent) {
        this.showToast('已生成确定性 OKLCH 字母徽章');
      }
    }
    this.persist(false);
    void this.refreshStorageDiagnostics();
  }

  // ===== 文件夹与事务型拖拽操作 =====

  mergeIntoFolder(
    sourceShortcutId: string,
    targetId: string,
    targetKind: 'shortcut' | 'folder'
  ): void {
    const source = this.data.shortcuts.find((s) => s.id === sourceShortcutId);
    if (!source) return;

    if (targetKind === 'folder') {
      const folder = this.data.folders.find((f) => f.id === targetId);
      if (!folder) return;
      if (source.folderId === folder.id) return;
      this.pushUndo();
      source.folderId = folder.id;
      source.groupId = folder.groupId;
      this.persist();
      this.showToast(`已移入文件夹「${folder.name}」`);
      return;
    }

    const target = this.data.shortcuts.find((s) => s.id === targetId);
    if (!target || target.id === source.id) return;

    this.pushUndo();
    if (target.folderId) {
      source.folderId = target.folderId;
      source.groupId = target.groupId;
      this.persist();
      const folder = this.data.folders.find((f) => f.id === target.folderId);
      this.showToast(`已加入文件夹「${folder?.name || '文件夹'}」`);
      return;
    }

    const folderId = `fld-${Date.now().toString(36)}`;
    const newFolder: Folder = {
      id: folderId,
      groupId: target.groupId,
      name: '新文件夹',
      order: target.order,
    };
    this.data.folders.push(newFolder);
    target.folderId = folderId;
    source.folderId = folderId;
    source.groupId = target.groupId;
    this.persist();
    this.showToast('已合并创建文件夹（Ctrl+Z 可撤销）');
  }

  renameFolder(folderId: string, name: string): void {
    const clean = name.trim();
    if (!clean) return;
    const folder = this.data.folders.find((f) => f.id === folderId);
    if (!folder || folder.name === clean) return;
    this.pushUndo();
    folder.name = clean;
    this.persist();
    this.showToast(`文件夹已重命名为「${clean}」`);
  }

  ejectFromFolder(shortcutId: string): void {
    const sc = this.data.shortcuts.find((s) => s.id === shortcutId);
    if (!sc || !sc.folderId) return;
    const oldFolderId = sc.folderId;
    this.pushUndo();
    sc.folderId = null;
    const maxOrder = this.getMaxTopLevelOrder();
    sc.order = maxOrder + 1;

    // 若文件夹仅剩 0-1 项，自动解散清理
    const remaining = this.data.shortcuts.filter((s) => s.folderId === oldFolderId);
    if (remaining.length <= 1) {
      for (const rem of remaining) {
        rem.folderId = null;
      }
      this.data.folders = this.data.folders.filter((f) => f.id !== oldFolderId);
    }
    this.persist();
    this.showToast('已移出文件夹');
  }

  dissolveFolder(folderId: string): void {
    const folder = this.data.folders.find((f) => f.id === folderId);
    if (!folder) return;
    this.pushUndo();
    for (const sc of this.data.shortcuts) {
      if (sc.folderId === folderId) {
        sc.folderId = null;
      }
    }
    this.data.folders = this.data.folders.filter((f) => f.id !== folderId);
    this.persist();
    this.showToast(`已解散文件夹「${folder.name}」`);
  }

  moveEntryToGroup(
    entryKind: 'shortcut' | 'folder',
    entryId: string,
    groupId: string
  ): void {
    if (entryKind === 'shortcut') {
      const sc = this.data.shortcuts.find((s) => s.id === entryId);
      if (!sc || (sc.groupId === groupId && !sc.folderId)) return;
      this.pushUndo();
      sc.groupId = groupId;
      sc.folderId = null;
      this.persist();
      const grp = this.data.groups.find((g) => g.id === groupId);
      this.showToast(`已移至「${grp?.name || '目标分组'}」`);
      return;
    }

    const folder = this.data.folders.find((f) => f.id === entryId);
    if (!folder || folder.groupId === groupId) return;
    this.pushUndo();
    folder.groupId = groupId;
    for (const sc of this.data.shortcuts) {
      if (sc.folderId === folder.id) {
        sc.groupId = groupId;
      }
    }
    this.persist();
    const grp = this.data.groups.find((g) => g.id === groupId);
    this.showToast(`文件夹已移至「${grp?.name || '目标分组'}」`);
  }

  reorderTopLevel(
    sourceKind: 'shortcut' | 'folder',
    sourceId: string,
    targetKind: 'shortcut' | 'folder',
    targetId: string,
    edge: 'before' | 'after'
  ): void {
    if (sourceKind === targetKind && sourceId === targetId) return;

    type Entry = { kind: 'shortcut' | 'folder'; id: string; order: number };
    const entries: Entry[] = [
      ...this.data.shortcuts
        .filter((s) => !s.folderId)
        .map((s) => ({ kind: 'shortcut' as const, id: s.id, order: s.order })),
      ...this.data.folders.map((f) => ({
        kind: 'folder' as const,
        id: f.id,
        order: f.order,
      })),
    ].sort((a, b) => a.order - b.order);

    const fromIdx = entries.findIndex(
      (e) => e.kind === sourceKind && e.id === sourceId
    );
    const targetIdx = entries.findIndex(
      (e) => e.kind === targetKind && e.id === targetId
    );
    if (fromIdx === -1 || targetIdx === -1) return;

    this.pushUndo();
    const [moved] = entries.splice(fromIdx, 1);
    const newTargetIdx = entries.findIndex(
      (e) => e.kind === targetKind && e.id === targetId
    );
    const insertIdx = edge === 'before' ? newTargetIdx : newTargetIdx + 1;
    entries.splice(insertIdx, 0, moved);

    entries.forEach((e, idx) => {
      if (e.kind === 'shortcut') {
        const s = this.data.shortcuts.find((x) => x.id === e.id);
        if (s) s.order = idx;
      } else {
        const f = this.data.folders.find((x) => x.id === e.id);
        if (f) f.order = idx;
      }
    });
    this.persist();
  }

  restoreOrderSnapshot(
    backup: Array<{ kind: 'shortcut' | 'folder'; id: string; order: number }>
  ): void {
    for (const snap of backup) {
      if (snap.kind === 'shortcut') {
        const s = this.data.shortcuts.find((x) => x.id === snap.id);
        if (s) s.order = snap.order;
      } else {
        const f = this.data.folders.find((x) => x.id === snap.id);
        if (f) f.order = snap.order;
      }
    }
    this.persist(false);
  }

  private getMaxTopLevelOrder(): number {
    const sMax = this.data.shortcuts.reduce((a, s) => Math.max(a, s.order), -1);
    const fMax = this.data.folders.reduce((a, f) => Math.max(a, f.order), -1);
    return Math.max(sMax, fMax);
  }

  // ===== 本地壁纸控制（IndexedDB Blob + 实时 GPU CSS 渲染） =====

  async uploadWallpaper(file: File): Promise<{ ok: boolean; error?: string }> {
    const { blur, dim } = this.data.settings.wallpaper;
    const wpMod = await import('./wallpaper');
    const res = await wpMod.processAndBakeWallpaper(file, blur, dim);
    if (!res.ok) return res;

    const loadedUrl = await wpMod.loadWallpaperUrl();
    if (!loadedUrl) {
      return { ok: false, error: '壁纸读取失败，请重试' };
    }
    const decoded = await this.preloadWallpaperImage(loadedUrl);
    if (!decoded) {
      URL.revokeObjectURL(loadedUrl);
      return { ok: false, error: '壁纸解码失败，请换一张图片重试' };
    }
    const now = Date.now();
    const prevUrl = this.wallpaperUrl;
    this.wallpaperUrl = loadedUrl;
    this.data.settings.wallpaper.enabled = true;
    this.data.settings.wallpaper.source = 'local';
    this.data.settings.wallpaper.dailyPhotoCredit = '';
    this.data.settings.wallpaper.dailyPhotoDate = '';
    this.data.settings.wallpaper.accentColor = res.accentColor ?? null;
    this.data.settings.wallpaper.isLightImage = Boolean(res.isLightImage);
    this.data.settings.wallpaper.hue = res.palette?.hue ?? null;
    this.data.settings.wallpaper.chroma = res.palette?.chroma ?? null;
    this.data.settings.wallpaper.clockZoneLuma = res.palette?.clockZoneLuma ?? null;
    this.data.settings.wallpaper.scrimAlpha = res.palette?.scrimAlpha ?? 0;
    this.data.settings.wallpaper.polarity = res.palette?.polarity ?? (res.isLightImage ? 'light' : 'dark');
    this.data.settings.wallpaper.updatedAt = now;
    this.loadedWallpaperSig = `1:${now}`;
    if (prevUrl && prevUrl !== loadedUrl) {
      URL.revokeObjectURL(prevUrl);
    }
    syncAppearanceSnapshot(this.data.settings);
    this.persist(false);
    void this.refreshStorageDiagnostics();
    this.showToast(
      res.accentColor ? '已启用本地壁纸并自动提取强调色' : '已启用本地壁纸'
    );
    return { ok: true };
  }

  async loadDailyWallpaper(options?: {
    forceRefresh?: boolean;
    silent?: boolean;
  }): Promise<{ ok: boolean; error?: string }> {
    if (this.dailyWallpaperBusy) return { ok: false, error: '正在获取每日壁纸...' };
    const silent = Boolean(options?.silent);
    this.dailyWallpaperBusy = true;
    try {
      const wpMod = await import('./wallpaper');
      const res = await wpMod.fetchAndBakeDailyWallpaper({
        forceRefresh: Boolean(options?.forceRefresh),
      });
      if (!res.ok) {
        if (!silent) this.showToast(res.error || '每日壁纸获取失败');
        return { ok: false, error: res.error };
      }
      const loadedUrl = await wpMod.loadWallpaperUrl();
      if (!loadedUrl) {
        if (!silent) this.showToast('每日壁纸读取失败');
        return { ok: false, error: '壁纸读取失败' };
      }
      const decoded = await this.preloadWallpaperImage(loadedUrl);
      if (!decoded) {
        URL.revokeObjectURL(loadedUrl);
        if (!silent) this.showToast('每日壁纸解码失败');
        return { ok: false, error: '壁纸解码失败' };
      }
      const now = Date.now();
      const prevUrl = this.wallpaperUrl;
      this.wallpaperUrl = loadedUrl;
      this.data.settings.wallpaper.enabled = true;
      this.data.settings.wallpaper.source = 'daily';
      this.data.settings.wallpaper.dailyPhotoCredit = res.credit || '';
      this.data.settings.wallpaper.dailyPhotoDate = res.date || todayIsoDate();
      this.data.settings.wallpaper.accentColor = res.accentColor ?? null;
      this.data.settings.wallpaper.isLightImage = Boolean(res.isLightImage);
      this.data.settings.wallpaper.hue = res.palette?.hue ?? null;
      this.data.settings.wallpaper.chroma = res.palette?.chroma ?? null;
      this.data.settings.wallpaper.clockZoneLuma = res.palette?.clockZoneLuma ?? null;
      this.data.settings.wallpaper.scrimAlpha = res.palette?.scrimAlpha ?? 0;
      this.data.settings.wallpaper.polarity =
        res.palette?.polarity ?? (res.isLightImage ? 'light' : 'dark');
      this.data.settings.wallpaper.updatedAt = now;
      this.loadedWallpaperSig = `1:${now}`;
      if (prevUrl && prevUrl !== loadedUrl) {
        URL.revokeObjectURL(prevUrl);
      }
      syncAppearanceSnapshot(this.data.settings);
      this.persist(false);
      void this.refreshStorageDiagnostics();
      if (!silent) {
        this.showToast(
          res.credit ? `已更新每日摄影 · ${res.credit}` : '已更新每日在线摄影壁纸'
        );
      }
      return { ok: true };
    } finally {
      this.dailyWallpaperBusy = false;
    }
  }

  updateWallpaperParams(
    blur: number,
    dim: number,
    enabled?: boolean,
    persistNow = true
  ): void {
    const safeBlur = Math.max(0, Math.min(32, Math.round(blur)));
    const safeDim = Math.max(0, Math.min(45, Math.round(dim)));
    this.data.settings.wallpaper.blur = safeBlur;
    this.data.settings.wallpaper.dim = safeDim;
    if (typeof enabled === 'boolean') {
      this.data.settings.wallpaper.enabled = enabled;
    }
    if (persistNow) {
      this.data.settings.wallpaper.updatedAt = Date.now();
      syncAppearanceSnapshot(this.data.settings);
      this.persist(false);
    }
  }

  updateWallpaperVisuals(
    patch: {
      blur?: number;
      dim?: number;
      brightness?: number;
      fadeInMs?: number;
      texture?: WallpaperTexture;
      dailyFrequency?: DailyWallpaperFrequency;
    },
    persistNow = true
  ): void {
    const wp = this.data.settings.wallpaper;
    if (typeof patch.blur === 'number' && Number.isFinite(patch.blur)) {
      wp.blur = Math.max(0, Math.min(32, Math.round(patch.blur)));
    }
    if (typeof patch.dim === 'number' && Number.isFinite(patch.dim)) {
      wp.dim = Math.max(0, Math.min(45, Math.round(patch.dim)));
    }
    if (typeof patch.brightness === 'number' && Number.isFinite(patch.brightness)) {
      wp.brightness = Math.max(40, Math.min(120, Math.round(patch.brightness)));
    }
    if (typeof patch.fadeInMs === 'number' && Number.isFinite(patch.fadeInMs)) {
      wp.fadeInMs = Math.max(0, Math.min(800, Math.round(patch.fadeInMs)));
    }
    if (
      patch.texture === 'none' ||
      patch.texture === 'grain' ||
      patch.texture === 'dots' ||
      patch.texture === 'paper'
    ) {
      wp.texture = patch.texture;
    }
    if (patch.dailyFrequency === 'daily' || patch.dailyFrequency === 'manual') {
      wp.dailyFrequency = patch.dailyFrequency;
    }
    if (persistNow) {
      syncAppearanceSnapshot(this.data.settings);
      this.persist(false);
    }
  }

  async removeWallpaper(): Promise<void> {
    const prevUrl = this.wallpaperUrl;
    this.wallpaperUrl = null;
    this.loadedWallpaperSig = '0:0';
    if (prevUrl) {
      URL.revokeObjectURL(prevUrl);
    }
    const wpMod = await import('./wallpaper');
    await wpMod.clearWallpaper();
    this.data.settings.wallpaper.enabled = false;
    this.data.settings.wallpaper.source = 'none';
    this.data.settings.wallpaper.dailyPhotoCredit = '';
    this.data.settings.wallpaper.dailyPhotoDate = '';
    this.data.settings.wallpaper.accentColor = null;
    this.data.settings.wallpaper.isLightImage = false;
    this.data.settings.wallpaper.hue = null;
    this.data.settings.wallpaper.chroma = null;
    this.data.settings.wallpaper.clockZoneLuma = null;
    this.data.settings.wallpaper.scrimAlpha = 0;
    this.data.settings.wallpaper.polarity = null;
    this.data.settings.wallpaper.updatedAt = null;
    syncAppearanceSnapshot(this.data.settings);
    this.persist(false);
    void this.refreshStorageDiagnostics();
    this.showToast('已恢复纯光影背景');
  }

  // ===== Chrome 书签导入（纯前端 DOMParser，按需懒加载） =====

  async importChromeBookmarks(htmlText: string): Promise<{
    added: number;
    skipped: number;
    groupsCreated: number;
  }> {
    const { parseChromeBookmarksHtml } = await import('./bookmarks');
    const parsed = parseChromeBookmarksHtml(htmlText);
    if (parsed.length === 0) {
      this.showToast('未在书签文件中检测到有效链接');
      return { added: 0, skipped: 0, groupsCreated: 0 };
    }

    this.pushUndo();
    const existingUrls = new Set(
      this.data.shortcuts.map((s) => s.url.replace(/\/+$/, '').toLowerCase())
    );
    const groupByName = new Map(
      this.data.groups.map((g) => [g.name.toLowerCase(), g.id])
    );

    let added = 0;
    let skipped = 0;
    let groupsCreated = 0;
    let maxOrder = this.getMaxTopLevelOrder();

    for (const bm of parsed) {
      const key = bm.url.replace(/\/+$/, '').toLowerCase();
      if (existingUrls.has(key)) {
        skipped++;
        continue;
      }
      existingUrls.add(key);

      let targetGroupId = groupByName.get(bm.folderName.toLowerCase());
      if (!targetGroupId) {
        targetGroupId = `grp-${Date.now().toString(36)}-${groupsCreated}`;
        this.data.groups.push({
          id: targetGroupId,
          name: bm.folderName.slice(0, 20),
          order: this.data.groups.length,
        });
        groupByName.set(bm.folderName.toLowerCase(), targetGroupId);
        groupsCreated++;
      }

      const badge = generateOklchBadge(bm.url, bm.title);
      maxOrder++;
      this.data.shortcuts.push({
        id: `sc-${Date.now().toString(36)}-${added}`,
        groupId: targetGroupId,
        folderId: null,
        title: bm.title,
        url: bm.url,
        altUrl: '',
        alias: '',
        isSearchTemplate: false,
        iconMode: 'badge',
        badgeColor: badge.badgeColor,
        badgeText: badge.badgeText,
        keywords: [],
        visitTimestamps: [],
        visitCount: 0,
        lastVisitedAt: null,
        order: maxOrder,
      });
      added++;
    }

    this.persist();
    this.showToast(
      `已导入 ${added} 条书签（新建 ${groupsCreated} 个分组，跳过 ${skipped} 条重复）`
    );
    return { added, skipped, groupsCreated };
  }

  hasExplicitDockPins(): boolean {
    return this.data.shortcuts.some((s) => s.pinnedToDock !== undefined);
  }

  getDockShortcuts(): ShortcutItem[] {
    const maxItems = Math.max(
      4,
      Math.min(10, Math.round(this.data.settings.dockMaxItems ?? DEFAULT_DOCK_COUNT))
    );
    const sorted = [...this.data.shortcuts].sort((a, b) => a.order - b.order);
    if (this.hasExplicitDockPins()) {
      return sorted
        .filter((s) => s.pinnedToDock === true)
        .slice(0, maxItems);
    }
    return sorted.slice(0, maxItems);
  }

  isPinnedToDock(id: string): boolean {
    return this.getDockShortcuts().some((s) => s.id === id);
  }

  togglePinToDock(id: string): boolean {
    const target = this.data.shortcuts.find((s) => s.id === id);
    if (!target) return false;

    const currentlyPinned = this.isPinnedToDock(id);
    if (!currentlyPinned && this.hasExplicitDockPins()) {
      const pinnedCount = this.data.shortcuts.filter(
        (s) => s.pinnedToDock === true
      ).length;
      if (pinnedCount >= MAX_DOCK_PINS) {
        this.showToast(`桌面最多固定 ${MAX_DOCK_PINS} 个快捷方式`);
        return false;
      }
    }

    this.pushUndo();
    if (!this.hasExplicitDockPins()) {
      const defaultIds = new Set(this.getDockShortcuts().map((s) => s.id));
      for (const s of this.data.shortcuts) {
        s.pinnedToDock = defaultIds.has(s.id);
      }
    }

    target.pinnedToDock = !currentlyPinned;
    this.persist();
    this.showToast(
      target.pinnedToDock
        ? `已将「${target.title}」固定到桌面`
        : `已将「${target.title}」从桌面移除`
    );
    return true;
  }

  deleteShortcut(id: string): void {
    const target = this.data.shortcuts.find((s) => s.id === id);
    if (!target) return;
    this.pushUndo();
    this.data.shortcuts = this.data.shortcuts.filter((s) => s.id !== id);
    this.persist();
    this.showToast(`已删除「${target.title}」（Ctrl+Z 可撤销）`);
  }

  moveShortcutToGroup(id: string, groupId: string): void {
    const target = this.data.shortcuts.find((s) => s.id === id);
    if (!target || target.groupId === groupId) return;
    this.pushUndo();
    target.groupId = groupId;
    this.persist();
    const grp = this.data.groups.find((g) => g.id === groupId);
    this.showToast(`已移至「${grp?.name || '目标分组'}」`);
  }

  recordVisit(shortcutId: string): void {
    const target = this.data.shortcuts.find((s) => s.id === shortcutId);
    if (!target) return;
    const now = Date.now();
    target.visitTimestamps = [...target.visitTimestamps.slice(-49), now];
    target.visitCount += 1;
    target.lastVisitedAt = now;
    this.persist(false);
  }

  openUrl(url: string, options?: { newTab?: boolean; shortcutId?: string }): void {
    if (!isSafeUrl(url)) {
      this.showToast('已拦截不安全的链接协议');
      return;
    }
    if (options?.shortcutId) {
      this.recordVisit(options.shortcutId);
    }

    const isCustomScheme =
      !url.startsWith('https://') && !url.startsWith('http://');
    if (isCustomScheme) {
      window.location.href = url;
      return;
    }

    if (options?.newTab) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      window.location.href = url;
    }
  }

  openGroupLinks(groupId: string): void {
    const list = this.data.shortcuts.filter(
      (s) => groupId === 'all' || s.groupId === groupId
    );
    const canCreateTab =
      isExtensionEnvironment() && typeof chrome.tabs?.create === 'function';
    let opened = 0;
    for (const item of list) {
      if (!isSafeUrl(item.url)) continue;
      if (canCreateTab) {
        void chrome.tabs.create({ url: item.url, active: false });
      } else {
        window.open(item.url, '_blank', 'noopener,noreferrer');
      }
      this.recordVisit(item.id);
      opened++;
    }
    this.showToast(`已尝试打开 ${opened} 个链接`);
  }

  addTodo(text: string): void {
    const clean = text.trim();
    if (!clean) return;
    this.data.todos.unshift({
      id: `td-${Date.now().toString(36)}`,
      text: clean,
      done: false,
      createdAt: Date.now(),
    });
    this.persist();
  }

  toggleTodo(id: string): void {
    const target = this.data.todos.find((t) => t.id === id);
    if (!target) return;
    target.done = !target.done;
    this.persist();
  }

  deleteTodo(id: string): void {
    const target = this.data.todos.find((t) => t.id === id);
    if (!target) return;
    this.pushUndo();
    this.data.todos = this.data.todos.filter((t) => t.id !== id);
    this.persist();
    this.showToast('已删除待办（Ctrl+Z 可撤销）');
  }

  private buildObsidianUri(payload: string): void {
    const { vault, dailyPath } = this.data.settings.obsidian;
    const basePairs: Array<[string, string]> = [];
    if (vault) basePairs.push(['vault', vault]);
    if (dailyPath) basePairs.push(['filepath', dailyPath]);
    else basePairs.push(['daily', 'true']);
    basePairs.push(['mode', 'append']);

    const encodePairs = (pairs: Array<[string, string]>) =>
      pairs.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

    const directUri = `obsidian://advanced-uri?${encodePairs([
      ...basePairs,
      ['data', payload],
    ])}`;

    if (directUri.length > 16_000) {
      void this.copyText(payload, '内容较长已复制到剪贴板，正在唤起 Obsidian');
      const clipUri = `obsidian://advanced-uri?${encodePairs([
        ...basePairs,
        ['clipboard', 'true'],
      ])}`;
      window.location.href = clipUri;
      return;
    }

    window.location.href = directUri;
    this.showToast('已唤起 Obsidian Advanced URI');
  }

  sendTodosToObsidian(): void {
    const active = this.data.todos.filter((t) => t.text.trim().length > 0);
    if (active.length === 0) {
      this.showToast('暂无待办可发送至 Obsidian');
      return;
    }
    const header = `\n\n## Workbench 今日重点 (${todayIsoDate()})\n`;
    const lines = active
      .map((t) => `- [${t.done ? 'x' : ' '}] ${t.text}`)
      .join('\n');
    this.buildObsidianUri(`${header}${lines}`);
  }

  setScratchpad(text: string): void {
    this.data.scratchpad = text.slice(0, 50_000);
    this.persist(false);
  }

  sendScratchpadToObsidian(): void {
    const trimmed = this.data.scratchpad.trim();
    if (!trimmed) {
      this.showToast('草稿纸为空，暂无内容可发送');
      return;
    }
    this.buildObsidianUri(`\n\n## Workbench 随手草稿 (${todayIsoDate()})\n${trimmed}`);
  }

  addSnippet(label: string, command: string, kind: SnippetKind = 'command'): void {
    const cleanCmd = command.trim();
    if (!cleanCmd) return;
    const cleanLabel = label.trim() || (kind === 'prompt' ? 'Prompt' : '命令');
    this.data.snippets.push({
      id: `sn-${Date.now().toString(36)}`,
      label: cleanLabel,
      command: cleanCmd,
      kind,
    });
    this.persist();
    this.showToast(`已保存片段「${cleanLabel}」`);
  }

  updateSnippet(
    id: string,
    patch: { label: string; command: string; kind: SnippetKind }
  ): void {
    const target = this.data.snippets.find((s) => s.id === id);
    if (!target) return;
    const cleanCmd = patch.command.trim();
    if (!cleanCmd) return;
    const cleanLabel =
      patch.label.trim() || (patch.kind === 'prompt' ? 'Prompt' : '命令');
    target.label = cleanLabel;
    target.command = cleanCmd;
    target.kind = patch.kind;
    this.persist();
    this.showToast(`已更新片段「${cleanLabel}」`);
  }

  deleteSnippet(id: string): void {
    const target = this.data.snippets.find((s) => s.id === id);
    if (!target) return;
    this.pushUndo();
    this.data.snippets = this.data.snippets.filter((s) => s.id !== id);
    this.persist();
    this.showToast('已删除片段（Ctrl+Z 可撤销）');
  }

  async copyText(text: string, toastLabel = '已复制到剪贴板'): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.showToast(toastLabel);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      this.showToast(toastLabel);
    }
  }

  exportJson(): void {
    const blob = new Blob([JSON.stringify(this.data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `workbench-backup-${todayIsoDate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    this.showToast('已导出 JSON 备份');
  }

  importJson(rawText: string): { ok: boolean; error?: string } {
    try {
      const parsed = JSON.parse(rawText);
      const next = hydrateState(parsed);
      this.pushUndo();
      this.data = next;
      syncAppearanceSnapshot(next.settings);
      void this.syncWallpaperObjectUrl(
        next.settings.wallpaper.enabled,
        next.settings.wallpaper.updatedAt
      );
      this.persist();
      this.showToast('已成功导入备份数据');
      return { ok: true };
    } catch {
      return { ok: false, error: 'JSON 文件格式无效' };
    }
  }

  async restoreSnapshot(date: string): Promise<void> {
    const snap = await getSnapshot(date);
    if (!snap) {
      this.showToast('未找到对应日期的快照');
      return;
    }
    this.pushUndo();
    this.data = snap;
    syncAppearanceSnapshot(snap.settings);
    void this.syncWallpaperObjectUrl(
      snap.settings.wallpaper.enabled,
      snap.settings.wallpaper.updatedAt
    );
    this.persist(false);
    this.showToast(`已恢复 ${date} 快照`);
  }

  resetDefaults(): void {
    this.pushUndo();
    const fresh = createDefaultState();
    fresh.settings.theme = this.data.settings.theme;
    this.data = fresh;
    syncAppearanceSnapshot(fresh.settings);
    void this.syncWallpaperObjectUrl(false, null);
    this.persist();
    this.showToast('已恢复初始预置数据（Ctrl+Z 可撤销）');
  }

  private deriveTitleFromUrl(url: string): string {
    try {
      const u = new URL(url);
      if (u.protocol === 'obsidian:') return 'Obsidian';
      return u.hostname.replace(/^www\./, '');
    } catch {
      return '新链接';
    }
  }
}

export const store = new WorkbenchStore();
