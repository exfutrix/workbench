export type ThemeId = 'atmosphere' | 'paper' | 'dark' | 'apple';
export type IconSize = 'standard' | 'compact';
export type IconStyle = 'color' | 'monochrome';
export type ViewLayer = 'launcher' | 'workspace';
export type IconMode = 'builtin' | 'auto' | 'cover' | 'badge';
export type NormalizedIconMode = 'full-bleed' | 'framed' | 'badge';
export type SearchEngineId = 'google' | 'bing' | 'baidu' | 'duckduckgo';
export type SoundId =
  | 'river'
  | 'waves'
  | 'campfire'
  | 'droplets'
  | 'jungle'
  | 'light-rain'
  | 'rain-on-leaves';

export interface AmbientSoundSettings {
  muted: boolean;
  tracks: Record<SoundId, number>;
}

export type BuiltinIconId =
  | 'chatgpt'
  | 'grok'
  | 'deepseek'
  | 'claude'
  | 'github'
  | 'peaktome'
  | 'supportops'
  | 'obsidian'
  | 'youtube'
  | 'bilibili';

export interface Group {
  id: string;
  name: string;
  order: number;
}

export interface Folder {
  id: string;
  groupId: string;
  name: string;
  order: number;
}

export interface ShortcutItem {
  id: string;
  groupId: string;
  folderId?: string | null;
  title: string;
  url: string;
  altUrl?: string;
  alias: string;
  isSearchTemplate?: boolean;
  iconMode: IconMode;
  builtinIcon?: BuiltinIconId;
  iconCacheKey?: string;
  normalizedMode?: 'full-bleed' | 'framed';
  iconNeedsLightPlate?: boolean;
  iconNeedsDarkPlate?: boolean;
  badgeColor: string;
  badgeText: string;
  keywords?: string[];
  visitTimestamps: number[];
  visitCount: number;
  lastVisitedAt: number | null;
  order: number;
  pinnedToDock?: boolean;
}

export interface Milestone {
  title: string;
  targetDate: string;
  startDate: string;
}

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
  createdAt: number;
}

export type SnippetKind = 'command' | 'prompt';

export interface SnippetItem {
  id: string;
  label: string;
  command: string;
  kind?: SnippetKind;
}

export interface ObsidianSettings {
  vault: string;
  dailyPath: string;
}

export type WallpaperSource = 'none' | 'local' | 'daily';
export type WallpaperTexture = 'none' | 'grain' | 'dots' | 'paper';
export type DailyWallpaperFrequency = 'daily' | 'manual';
export type DockStyle = 'icon' | 'icon-label';
export type ClockDisplayMode = 'both' | 'clock' | 'date';
export type HeroFontFamily = 'sans' | 'serif' | 'mono' | 'custom';
export type HeroFontWeight = 200 | 300 | 400 | 500;

export interface WeatherSettings {
  enabled: boolean;
  city: string;
  unit: 'c' | 'f';
  display: 'both' | 'icon';
}

export interface WallpaperSettings {
  enabled: boolean;
  source?: WallpaperSource;
  blur: number;
  dim: number;
  brightness?: number;
  fadeInMs?: number;
  texture?: WallpaperTexture;
  dailyFrequency?: DailyWallpaperFrequency;
  dailyPhotoCredit?: string;
  dailyPhotoDate?: string;
  updatedAt: number | null;
  accentColor?: string | null;
  isLightImage?: boolean;
  hue?: number | null;
  chroma?: number | null;
  clockZoneLuma?: number | null;
  scrimAlpha?: number | null;
  polarity?: 'light' | 'dark' | null;
}

export interface CachedIconRecord {
  key: string;
  blob: Blob;
  mode: 'full-bleed' | 'framed';
  luminance: number;
  needsLightPlate: boolean;
  needsDarkPlate: boolean;
  sourceTier: 1 | 2 | 3;
  updatedAt: number;
}

export interface AppSettings {
  theme: ThemeId;
  iconSize: IconSize;
  iconStyle: IconStyle;
  activeView: ViewLayer;
  focusMode: boolean;
  defaultEngine: SearchEngineId;
  activeGroupId: string;
  lastPopupGroupId: string;
  closeTabsAfterArchive: boolean;
  obsidian: ObsidianSettings;
  wallpaper: WallpaperSettings;
  servicePanelCollapsed: boolean;
  customCss: string;
  githubUsername: string;
  rssFeedUrl?: string;
  ambientSound: AmbientSoundSettings;
  showSearchByDefault?: boolean;
  greetingName?: string;
  showDockShortcuts?: boolean;
  openLinksInNewTab?: boolean;
  dockRadius?: number;
  dockMaxItems?: number;
  dockStyle?: DockStyle;
  showClock?: boolean;
  clockHour12?: boolean;
  clockShowSeconds?: boolean;
  clockScale?: number;
  clockDisplay?: ClockDisplayMode;
  showGreeting?: boolean;
  greetingScale?: number;
  weather?: WeatherSettings;
  fontFamily?: HeroFontFamily;
  customFontFamily?: string;
  fontWeight?: HeroFontWeight;
  textShadowStrength?: number;
  tabTitle?: string;
  hideCornerIcons?: boolean;
  showAllSettings?: boolean;
}

export interface WorkbenchState {
  version: 3;
  milestone: Milestone;
  dailyFocus: string;
  scratchpad: string;
  groups: Group[];
  folders: Folder[];
  shortcuts: ShortcutItem[];
  todos: TodoItem[];
  snippets: SnippetItem[];
  settings: AppSettings;
  updatedAt: number;
}

export interface DailySnapshot {
  date: string;
  savedAt: number;
  state: WorkbenchState;
}

export interface SearchEngineDef {
  id: SearchEngineId;
  name: string;
  shortLabel: string;
  urlTemplate: string;
}

export interface BangEngineDef {
  id: string;
  bang: string;
  name: string;
  shortLabel: string;
  urlTemplate: string;
  isLocalOnly?: boolean;
}

export type PaletteResultKind =
  | 'command'
  | 'open-tab'
  | 'bookmark'
  | 'shortcut'
  | 'math'
  | 'direct-url'
  | 'bang-search'
  | 'template-search'
  | 'fallback-search';

export interface PaletteItem {
  id: string;
  kind: PaletteResultKind;
  section: string;
  sectionOrder: number;
  title: string;
  subtitle: string;
  alias?: string;
  url?: string;
  altUrl?: string;
  shortcutId?: string;
  tabId?: number;
  windowId?: number;
  folderName?: string;
  builtinIcon?: BuiltinIconId;
  iconMode?: IconMode;
  iconCacheKey?: string;
  normalizedMode?: 'full-bleed' | 'framed';
  iconNeedsLightPlate?: boolean;
  iconNeedsDarkPlate?: boolean;
  badgeColor?: string;
  badgeText?: string;
  mathValue?: string;
  commandId?: string;
  score: number;
  isExactAlias?: boolean;
}

export interface ContextMenuAction {
  id: string;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

export interface OpenTabInfo {
  id: number;
  windowId: number;
  title: string;
  url: string;
}

export interface GistSyncCredentials {
  token: string;
  gistId: string;
  passphrase: string;
  baseEtag: string;
  lastSyncAt: number | null;
  lastSyncedUpdatedAt: number | null;
  autoCheckOnIdle: boolean;
}

export interface SyncConflictSummary {
  localUpdatedAt: number;
  remoteUpdatedAt: number;
  localCounts: {
    groups: number;
    shortcuts: number;
    todos: number;
    snippets: number;
  };
  remoteCounts: {
    groups: number;
    shortcuts: number;
    todos: number;
    snippets: number;
  };
}

export type SyncResolution =
  | 'push-overwrite'
  | 'pull-overwrite'
  | 'smart-merge';

export interface ActiveSyncConflict {
  remoteEtag: string;
  remoteState: WorkbenchState;
  summary: SyncConflictSummary;
}
