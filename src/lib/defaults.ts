import type {
  BangEngineDef,
  BuiltinIconId,
  SearchEngineDef,
  SoundId,
  ThemeId,
  WorkbenchState,
} from './types';

export const SOUND_IDS: readonly SoundId[] = [
  'river',
  'waves',
  'campfire',
  'droplets',
  'jungle',
  'light-rain',
  'rain-on-leaves',
];

export function createDefaultAmbientTracks(): Record<SoundId, number> {
  return {
    river: 0,
    waves: 0,
    campfire: 0,
    droplets: 0,
    jungle: 0,
    'light-rain': 0,
    'rain-on-leaves': 0,
  };
}

export interface PresetBrandSpec {
  builtinIcon: BuiltinIconId;
  badgeColor: string;
  badgeText: string;
}

/**
 * 预置品牌专属满幅 Squircle 图标表（按 ID 与标准 URL 双重匹配）
 * 确保 PeakTome / SupportOps-Agent 等同域名仓库与所有预置条目保持统一高质感风格
 */
export const PRESET_BRAND_BY_ID: Record<string, PresetBrandSpec> = {
  'sc-chatgpt': { builtinIcon: 'chatgpt', badgeColor: '#1c1f24', badgeText: 'GP' },
  'sc-grok': { builtinIcon: 'grok', badgeColor: '#16181d', badgeText: 'GK' },
  'sc-deepseek': { builtinIcon: 'deepseek', badgeColor: '#274c8f', badgeText: 'DS' },
  'sc-claude': { builtinIcon: 'claude', badgeColor: '#a85334', badgeText: 'CL' },
  'sc-github': { builtinIcon: 'github', badgeColor: '#1c1f24', badgeText: 'GH' },
  'sc-peaktome': { builtinIcon: 'peaktome', badgeColor: '#2d5a4c', badgeText: 'PT' },
  'sc-supportops': { builtinIcon: 'supportops', badgeColor: '#295377', badgeText: 'SO' },
  'sc-obsidian': { builtinIcon: 'obsidian', badgeColor: '#4a3d6b', badgeText: 'OB' },
  'sc-youtube': { builtinIcon: 'youtube', badgeColor: '#b53128', badgeText: 'YT' },
  'sc-bilibili': { builtinIcon: 'bilibili', badgeColor: '#247ba0', badgeText: 'B' },
};

export const PRESET_BRAND_BY_URL: Record<string, PresetBrandSpec> = {
  'https://chatgpt.com': PRESET_BRAND_BY_ID['sc-chatgpt'],
  'https://grok.com': PRESET_BRAND_BY_ID['sc-grok'],
  'https://chat.deepseek.com': PRESET_BRAND_BY_ID['sc-deepseek'],
  'https://claude.ai': PRESET_BRAND_BY_ID['sc-claude'],
  'https://github.com/exfutrix': PRESET_BRAND_BY_ID['sc-github'],
  'https://github.com/exfutrix/peaktome': PRESET_BRAND_BY_ID['sc-peaktome'],
  'https://github.com/exfutrix/supportops-agent': PRESET_BRAND_BY_ID['sc-supportops'],
  'obsidian://open': PRESET_BRAND_BY_ID['sc-obsidian'],
  'https://www.youtube.com': PRESET_BRAND_BY_ID['sc-youtube'],
  'https://www.bilibili.com': PRESET_BRAND_BY_ID['sc-bilibili'],
};

/**
 * 强匹配专属仓库图标（PeakTome / SupportOps-Agent），
 * 防止同属 github.com 域名或历史旧数据被通用 GitHub Octocat 覆盖
 */
export function matchExclusiveBrandSpec(item: {
  id?: string;
  title?: string;
  url?: string;
}): PresetBrandSpec | null {
  const id = (item.id || '').toLowerCase();
  const title = (item.title || '').toLowerCase();
  const url = (item.url || '').toLowerCase();

  if (id === 'sc-peaktome' || title.includes('peaktome') || url.includes('/peaktome')) {
    return PRESET_BRAND_BY_ID['sc-peaktome'];
  }
  if (
    id === 'sc-supportops' ||
    title.includes('supportops') ||
    url.includes('/supportops')
  ) {
    return PRESET_BRAND_BY_ID['sc-supportops'];
  }
  return null;
}

export function matchPresetBrandSpec(item: {
  id?: string;
  title?: string;
  url?: string;
}): PresetBrandSpec | null {
  const exclusive = matchExclusiveBrandSpec(item);
  if (exclusive) return exclusive;
  if (item.id && PRESET_BRAND_BY_ID[item.id]) {
    return PRESET_BRAND_BY_ID[item.id];
  }
  const normUrl = (item.url || '').replace(/\/+$/, '').toLowerCase();
  return PRESET_BRAND_BY_URL[normUrl] ?? null;
}

export const SEARCH_ENGINES: SearchEngineDef[] = [
  {
    id: 'google',
    name: 'Google',
    shortLabel: 'Google',
    urlTemplate: 'https://www.google.com/search?q=%s',
  },
  {
    id: 'bing',
    name: 'Bing',
    shortLabel: 'Bing',
    urlTemplate: 'https://www.bing.com/search?q=%s',
  },
  {
    id: 'baidu',
    name: '百度',
    shortLabel: '百度',
    urlTemplate: 'https://www.baidu.com/s?wd=%s',
  },
  {
    id: 'duckduckgo',
    name: 'DuckDuckGo',
    shortLabel: 'DuckDuckGo',
    urlTemplate: 'https://duckduckgo.com/?q=%s',
  },
];

export const BANG_ENGINES: BangEngineDef[] = [
  {
    id: 'google',
    bang: 'g',
    name: 'Google',
    shortLabel: 'Google',
    urlTemplate: 'https://www.google.com/search?q=%s',
  },
  {
    id: 'github',
    bang: 'gh',
    name: 'GitHub',
    shortLabel: 'GitHub',
    urlTemplate: 'https://github.com/search?q=%s',
  },
  {
    id: 'mdn',
    bang: 'mdn',
    name: 'MDN',
    shortLabel: 'MDN',
    urlTemplate: 'https://developer.mozilla.org/zh-CN/search?q=%s',
  },
  {
    id: 'youtube',
    bang: 'yt',
    name: 'YouTube',
    shortLabel: 'YouTube',
    urlTemplate: 'https://www.youtube.com/results?search_query=%s',
  },
  {
    id: 'bilibili',
    bang: 'b',
    name: '哔哩哔哩',
    shortLabel: 'B站',
    urlTemplate: 'https://search.bilibili.com/all?keyword=%s',
  },
  {
    id: 'local',
    bang: 's',
    name: '仅搜站内',
    shortLabel: '站内',
    urlTemplate: '',
    isLocalOnly: true,
  },
];

export const THEME_META: Array<{
  id: ThemeId;
  name: string;
  subtitle: string;
  swatchCanvas: string;
  swatchAccent: string;
  swatchInk: string;
}> = [
  {
    id: 'atmosphere',
    name: '晴空幻光',
    subtitle: '纯白悬浮 · 冰川蓝与淡紫氛围光',
    swatchCanvas: 'linear-gradient(135deg, #f8fbff 0%, #dcecff 55%, #e7e1ff 100%)',
    swatchAccent: '#2b67d8',
    swatchInk: '#14181f',
  },
  {
    id: 'paper',
    name: '宣纸书房',
    subtitle: '温润暖宣纸 · 朱砂印章点缀',
    swatchCanvas: '#f5f2ea',
    swatchAccent: '#a53a2a',
    swatchInk: '#201e1a',
  },
  {
    id: 'dark',
    name: '深邃工作室',
    subtitle: '微冷炭黑多层 · 15:1 高对比',
    swatchCanvas: '#0e1014',
    swatchAccent: '#6ea8d9',
    swatchInk: '#eaedf3',
  },
  {
    id: 'apple',
    name: '极简冷白',
    subtitle: '清爽桌面冷白 · 克制钴蓝',
    swatchCanvas: '#f4f5f7',
    swatchAccent: '#1f5aa6',
    swatchInk: '#181a1f',
  },
];

export const BADGE_PALETTE = [
  '#a53a2a',
  '#2d5a4c',
  '#274c77',
  '#4d4466',
  '#8c5332',
  '#354f52',
  '#2b313a',
  '#6b4c3b',
];

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDefaultState(): WorkbenchState {
  const now = Date.now();
  return {
    version: 3,
    milestone: {
      title: '封板',
      targetDate: '2027-02-04',
      startDate: '2026-12-19',
    },
    dailyFocus: '',
    scratchpad: '',
    groups: [
      { id: 'ai', name: 'AI 协作', order: 0 },
      { id: 'dev', name: '开发与项目', order: 1 },
      { id: 'media', name: '学习影音', order: 2 },
    ],
    folders: [],
    shortcuts: [
      {
        id: 'sc-chatgpt',
        groupId: 'ai',
        folderId: null,
        title: 'ChatGPT',
        url: 'https://chatgpt.com',
        altUrl: '',
        alias: 'gpt',
        isSearchTemplate: false,
        iconMode: 'builtin',
        builtinIcon: 'chatgpt',
        badgeColor: '#1f2328',
        badgeText: 'GP',
        keywords: ['openai', 'ai', '对话'],
        visitTimestamps: [],
        visitCount: 0,
        lastVisitedAt: null,
        order: 0,
      },
      {
        id: 'sc-grok',
        groupId: 'ai',
        folderId: null,
        title: 'Grok',
        url: 'https://grok.com',
        altUrl: '',
        alias: 'gk',
        isSearchTemplate: false,
        iconMode: 'builtin',
        builtinIcon: 'grok',
        badgeColor: '#1c2026',
        badgeText: 'GK',
        keywords: ['xai', 'twitter'],
        visitTimestamps: [],
        visitCount: 0,
        lastVisitedAt: null,
        order: 1,
      },
      {
        id: 'sc-deepseek',
        groupId: 'ai',
        folderId: null,
        title: 'DeepSeek',
        url: 'https://chat.deepseek.com',
        altUrl: '',
        alias: 'ds',
        isSearchTemplate: false,
        iconMode: 'builtin',
        builtinIcon: 'deepseek',
        badgeColor: '#254c8f',
        badgeText: 'DS',
        keywords: ['深度求索'],
        visitTimestamps: [],
        visitCount: 0,
        lastVisitedAt: null,
        order: 2,
      },
      {
        id: 'sc-claude',
        groupId: 'ai',
        folderId: null,
        title: 'Claude',
        url: 'https://claude.ai',
        altUrl: '',
        alias: 'cl',
        isSearchTemplate: false,
        iconMode: 'builtin',
        builtinIcon: 'claude',
        badgeColor: '#a65437',
        badgeText: 'CL',
        keywords: ['anthropic'],
        visitTimestamps: [],
        visitCount: 0,
        lastVisitedAt: null,
        order: 3,
      },
      {
        id: 'sc-github',
        groupId: 'dev',
        folderId: null,
        title: 'GitHub',
        url: 'https://github.com/exfutrix',
        altUrl: '',
        alias: 'gh',
        isSearchTemplate: false,
        iconMode: 'builtin',
        builtinIcon: 'github',
        badgeColor: '#24292f',
        badgeText: 'GH',
        keywords: ['代码', 'repo', 'git'],
        visitTimestamps: [],
        visitCount: 0,
        lastVisitedAt: null,
        order: 4,
      },
      {
        id: 'sc-peaktome',
        groupId: 'dev',
        folderId: null,
        title: 'PeakTome',
        url: 'https://github.com/exfutrix/PeakTome',
        altUrl: 'http://localhost:5173',
        alias: 'pt',
        isSearchTemplate: false,
        iconMode: 'builtin',
        builtinIcon: 'peaktome',
        badgeColor: '#2d5a4c',
        badgeText: 'PT',
        keywords: ['项目', 'peak'],
        visitTimestamps: [],
        visitCount: 0,
        lastVisitedAt: null,
        order: 5,
      },
      {
        id: 'sc-supportops',
        groupId: 'dev',
        folderId: null,
        title: 'SupportOps-Agent',
        url: 'https://github.com/exfutrix/SupportOps-Agent',
        altUrl: 'http://localhost:8000',
        alias: 'so',
        isSearchTemplate: false,
        iconMode: 'builtin',
        builtinIcon: 'supportops',
        badgeColor: '#2b5578',
        badgeText: 'SO',
        keywords: ['agent', 'ops', '运维'],
        visitTimestamps: [],
        visitCount: 0,
        lastVisitedAt: null,
        order: 6,
      },
      {
        id: 'sc-obsidian',
        groupId: 'dev',
        folderId: null,
        title: 'Obsidian',
        url: 'obsidian://open',
        altUrl: '',
        alias: 'ob',
        isSearchTemplate: false,
        iconMode: 'builtin',
        builtinIcon: 'obsidian',
        badgeColor: '#4c3f6e',
        badgeText: 'OB',
        keywords: ['笔记', '日记', 'vault'],
        visitTimestamps: [],
        visitCount: 0,
        lastVisitedAt: null,
        order: 7,
      },
      {
        id: 'sc-youtube',
        groupId: 'media',
        folderId: null,
        title: 'YouTube',
        url: 'https://www.youtube.com',
        altUrl: '',
        alias: 'yt',
        isSearchTemplate: false,
        iconMode: 'builtin',
        builtinIcon: 'youtube',
        badgeColor: '#b3342a',
        badgeText: 'YT',
        keywords: ['视频', '油管'],
        visitTimestamps: [],
        visitCount: 0,
        lastVisitedAt: null,
        order: 8,
      },
      {
        id: 'sc-bilibili',
        groupId: 'media',
        folderId: null,
        title: '哔哩哔哩',
        url: 'https://www.bilibili.com',
        altUrl: '',
        alias: 'bili',
        isSearchTemplate: false,
        iconMode: 'builtin',
        builtinIcon: 'bilibili',
        badgeColor: '#2a799e',
        badgeText: 'B',
        keywords: ['B站', 'bz', 'bilibili', '视频'],
        visitTimestamps: [],
        visitCount: 0,
        lastVisitedAt: null,
        order: 9,
      },
    ],
    todos: [
      {
        id: 'td-1',
        text: '完成 Workbench Sprint 1 验收',
        done: false,
        createdAt: now,
      },
      {
        id: 'td-2',
        text: '整理 PeakTome 本周发布清单',
        done: false,
        createdAt: now + 1,
      },
    ],
    snippets: [
      {
        id: 'sn-git-status',
        label: 'Git 状态',
        command: 'git status -sb',
        kind: 'command',
      },
      {
        id: 'sn-docker-ps',
        label: '容器状态',
        command: 'docker compose ps',
        kind: 'command',
      },
      {
        id: 'sn-http-server',
        label: '静态预览',
        command: 'py -m http.server 8000',
        kind: 'command',
      },
      {
        id: 'sn-git-log',
        label: '近期提交',
        command: 'git log --oneline -n 10',
        kind: 'command',
      },
      {
        id: 'sn-prompt-review',
        label: '代码审阅 Prompt',
        command:
          '请从边界条件、性能、安全性与可读性四个维度审阅这段改动，直接指出高优先级问题并给出最小修复方案。',
        kind: 'prompt',
      },
    ],
    settings: {
      theme: 'atmosphere',
      iconSize: 'standard',
      iconStyle: 'color',
      activeView: 'launcher',
      focusMode: false,
      defaultEngine: 'google',
      activeGroupId: 'all',
      lastPopupGroupId: 'ai',
      closeTabsAfterArchive: false,
      obsidian: {
        vault: '',
        dailyPath: '',
      },
      wallpaper: {
        enabled: false,
        source: 'none',
        blur: 0,
        dim: 18,
        brightness: 100,
        fadeInMs: 280,
        texture: 'none',
        dailyFrequency: 'daily',
        dailyPhotoCredit: '',
        dailyPhotoDate: '',
        updatedAt: null,
        accentColor: null,
      },
      servicePanelCollapsed: false,
      customCss: '',
      githubUsername: '',
      rssFeedUrl: '',
      ambientSound: {
        muted: false,
        tracks: createDefaultAmbientTracks(),
      },
      showSearchByDefault: false,
      greetingName: '',
      showDockShortcuts: false,
      openLinksInNewTab: false,
      dockRadius: 13,
      dockMaxItems: 8,
      dockStyle: 'icon',
      showClock: true,
      clockHour12: false,
      clockShowSeconds: false,
      clockScale: 1,
      clockDisplay: 'both',
      showGreeting: true,
      greetingScale: 1,
      weather: {
        enabled: false,
        city: '',
        unit: 'c',
        display: 'both',
      },
      fontFamily: 'sans',
      customFontFamily: '',
      fontWeight: 300,
      textShadowStrength: 35,
      tabTitle: '',
      hideCornerIcons: false,
      showAllSettings: false,
    },
    updatedAt: now,
  };
}
