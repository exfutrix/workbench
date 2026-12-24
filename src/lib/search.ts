import { BANG_ENGINES, SEARCH_ENGINES, THEME_META } from './defaults';
import { evaluateMath } from './math';
import { isSafeUrl } from './storage';
import type {
  BangEngineDef,
  Folder,
  Group,
  OpenTabInfo,
  PaletteItem,
  SearchEngineId,
  ShortcutItem,
  SoundId,
} from './types';

export interface SoundAliasEntry {
  id: SoundId;
  label: string;
  aliases: string[];
}

export const SOUND_ALIAS_MAP: readonly SoundAliasEntry[] = [
  { id: 'river', label: '河流', aliases: ['river', '河流', '溪流', 'heliu'] },
  { id: 'waves', label: '波浪', aliases: ['waves', '波浪', '海浪', '海', 'bolang'] },
  { id: 'campfire', label: '篝火', aliases: ['campfire', 'fire', '篝火', '营火', 'gouhuo'] },
  { id: 'droplets', label: '水滴', aliases: ['droplets', 'drop', '水滴', 'shuidi'] },
  { id: 'jungle', label: '丛林', aliases: ['jungle', 'forest', '丛林', '森林', 'conglin'] },
  { id: 'light-rain', label: '小雨', aliases: ['light-rain', 'rain', '小雨', '雨', 'xiaoyu'] },
  { id: 'rain-on-leaves', label: '雨打树叶', aliases: ['rain-on-leaves', 'leaves', '雨打树叶', '树叶', 'shuye'] },
];

export interface PaletteCommandDef {
  id: string;
  title: string;
  subtitle: string;
  keywords: string[];
}

export const SYSTEM_COMMANDS: PaletteCommandDef[] = [
  {
    id: 'cmd-add-shortcut',
    title: '添加快捷方式',
    subtitle: '新建站点链接或 %s 搜索模板',
    keywords: ['add', 'new', 'create', 'tj', '新建', '添加'],
  },
  {
    id: 'cmd-toggle-dock',
    title: '显示 / 隐藏桌面快捷方式',
    subtitle: '快捷键 D · 切换底部快捷图标列',
    keywords: ['dock', 'shortcuts', 'kj', '快捷方式', '桌面图标', '隐藏', '显示'],
  },
  {
    id: 'cmd-focus',
    title: '切换禅意专注态',
    subtitle: 'Layer 0 · 仅留时钟、搜索与今日核心焦点 (Z)',
    keywords: ['focus', 'zen', 'zz', '专注', '禅意'],
  },
  {
    id: 'cmd-view-launcher',
    title: '切换到启动页',
    subtitle: 'Layer 1 · 极速图标墙视图 (1)',
    keywords: ['launcher', 'home', 'qidong', '启动'],
  },
  {
    id: 'cmd-view-workspace',
    title: '切换到个人工作台',
    subtitle: 'Layer 2 · Bento 里程碑、待办与片段库 (2)',
    keywords: ['workspace', 'bento', 'gongzuo', '工作台'],
  },
  {
    id: 'cmd-settings',
    title: '打开偏好设置',
    subtitle: '主题、图标尺寸、Obsidian 与本地快照',
    keywords: ['settings', 'config', 'pref', 'sz', '设置'],
  },
  {
    id: 'cmd-sync-now',
    title: '立即同步云端',
    subtitle: '通过 GitHub Gist 同步配置与数据',
    keywords: ['sync', 'gist', 'cloud', 'tb', '同步', '云端'],
  },
  {
    id: 'cmd-export',
    title: '导出 JSON 备份',
    subtitle: '下载当前全部配置、分组、待办与片段',
    keywords: ['export', 'backup', 'json', 'dc', '导出', '备份'],
  },
  {
    id: 'cmd-undo',
    title: '撤销上一步操作',
    subtitle: '回退删除、重排或编辑 (Ctrl+Z)',
    keywords: ['undo', 'revert', 'cx', '撤销'],
  },
  ...THEME_META.map((t) => ({
    id: `cmd-theme-${t.id}`,
    title: `切换主题：${t.name}`,
    subtitle: t.subtitle,
    keywords: ['theme', 'zt', '主题', t.id, t.name],
  })),
];

const MS_PER_DAY = 86_400_000;
const HALF_LIFE_DAYS = 10;

/**
 * 指数衰减 Frecency：单次启动权重 100，半衰期 10 天
 * F = Σ 100 * 2^(-Δt / 10)
 */
export function computeFrecency(
  timestamps: number[],
  now = Date.now()
): number {
  if (!timestamps || timestamps.length === 0) return 0;
  let score = 0;
  for (let i = 0; i < timestamps.length; i++) {
    const dtDays = Math.max(0, (now - timestamps[i]) / MS_PER_DAY);
    score += 100 * Math.pow(2, -dtDays / HALF_LIFE_DAYS);
  }
  return score;
}

type PinyinMatchFn = (input: string, keys: string) => [number, number] | false;
let pinyinMatchFn: PinyinMatchFn | null = null;
let pinyinLoadPromise: Promise<boolean> | null = null;

export function isPinyinReady(): boolean {
  return pinyinMatchFn !== null;
}

export function ensurePinyinMatcher(): Promise<boolean> {
  if (pinyinMatchFn) return Promise.resolve(true);
  if (pinyinLoadPromise) return pinyinLoadPromise;
  pinyinLoadPromise = import('pinyin-match')
    .then((raw) => {
      const mod = raw as unknown as {
        match?: PinyinMatchFn;
        default?: { match?: PinyinMatchFn };
      };
      const fn =
        typeof mod.match === 'function'
          ? mod.match.bind(mod)
          : typeof mod.default?.match === 'function'
            ? mod.default.match.bind(mod.default)
            : null;
      pinyinMatchFn = fn;
      return fn !== null;
    })
    .catch(() => {
      pinyinLoadPromise = null;
      return false;
    });
  return pinyinLoadPromise;
}

function safePinyinMatch(text: string, query: string): boolean {
  if (!text || !query || !pinyinMatchFn) return false;
  try {
    return pinyinMatchFn(text, query) !== false;
  } catch {
    return false;
  }
}

export function matchesPinyinOrText(text: string, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q || !text) return false;
  if (text.toLowerCase().includes(q)) return true;
  return safePinyinMatch(text, q);
}

function fuzzySubsequence(haystack: string, needle: string): number {
  const h = haystack.toLowerCase();
  const n = needle.toLowerCase();
  if (!n) return 0;
  let hi = 0;
  let ni = 0;
  let consecutive = 0;
  let bonus = 0;
  while (hi < h.length && ni < n.length) {
    if (h[hi] === n[ni]) {
      consecutive++;
      bonus += consecutive === 1 ? 1 : 2 + consecutive;
      if (hi === 0 || h[hi - 1] === ' ' || h[hi - 1] === '-' || h[hi - 1] === '_') {
        bonus += 3;
      }
      ni++;
    } else {
      consecutive = 0;
    }
    hi++;
  }
  return ni === n.length ? bonus : 0;
}

export function detectDirectUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  if (/^(https?|obsidian|vscode|cursor):\/\/\S+$/i.test(trimmed)) {
    return isSafeUrl(trimmed) ? trimmed : null;
  }

  // localhost:port 或 IP:port
  if (
    /^(localhost|127\.0\.0\.1|\d{1,3}(\.\d{1,3}){3})(:\d{1,5})(\/\S*)?$/i.test(
      trimmed
    )
  ) {
    const candidate = `http://${trimmed}`;
    return isSafeUrl(candidate) ? candidate : null;
  }

  // 常见域名形式 example.dev / github.com/user
  if (
    /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(trimmed) &&
    !/^\d+\.\d+$/.test(trimmed)
  ) {
    const candidate = `https://${trimmed}`;
    return isSafeUrl(candidate) ? candidate : null;
  }

  return null;
}

export interface ParsedBang {
  engine: BangEngineDef | null;
  templateShortcut: ShortcutItem | null;
  keyword: string;
  label: string;
  isLocalOnly: boolean;
}

export function parseBangQuery(
  rawQuery: string,
  shortcuts: ShortcutItem[]
): ParsedBang {
  // 支持 @g / @gh / @mdn / @yt / @b / @s 定向搜索（即使尚未输入关键词也即时渲染胶囊标签）
  const atMatch = rawQuery.match(/^@([a-zA-Z0-9_-]+)(?:\s+([\s\S]*))?$/);
  if (atMatch) {
    const prefix = atMatch[1].toLowerCase();
    const rest = atMatch[2] ?? '';
    const builtIn = BANG_ENGINES.find((e) => e.bang === prefix);
    if (builtIn) {
      return {
        engine: builtIn,
        templateShortcut: null,
        keyword: rest,
        label: builtIn.shortLabel,
        isLocalOnly: Boolean(builtIn.isLocalOnly),
      };
    }
    const tpl = shortcuts.find(
      (s) =>
        s.alias &&
        s.alias.toLowerCase() === prefix &&
        (s.isSearchTemplate || s.url.includes('%s'))
    );
    if (tpl) {
      return {
        engine: null,
        templateShortcut: tpl,
        keyword: rest,
        label: tpl.title,
        isLocalOnly: false,
      };
    }
  }

  const match = rawQuery.match(/^([a-zA-Z0-9_-]+)\s+([\s\S]*)$/);
  if (!match) {
    return {
      engine: null,
      templateShortcut: null,
      keyword: rawQuery,
      label: '',
      isLocalOnly: false,
    };
  }

  const prefix = match[1].toLowerCase();
  const rest = match[2];

  const builtIn = BANG_ENGINES.find((e) => e.bang === prefix);
  if (builtIn) {
    return {
      engine: builtIn,
      templateShortcut: null,
      keyword: rest,
      label: builtIn.shortLabel,
      isLocalOnly: Boolean(builtIn.isLocalOnly),
    };
  }

  const tpl = shortcuts.find(
    (s) =>
      s.alias &&
      s.alias.toLowerCase() === prefix &&
      (s.isSearchTemplate || s.url.includes('%s'))
  );
  if (tpl) {
    return {
      engine: null,
      templateShortcut: tpl,
      keyword: rest,
      label: tpl.title,
      isLocalOnly: false,
    };
  }

  return {
    engine: null,
    templateShortcut: null,
    keyword: rawQuery,
    label: '',
    isLocalOnly: false,
  };
}

export function buildSearchUrl(template: string, query: string): string {
  const encoded = encodeURIComponent(query.trim());
  if (template.includes('%s')) {
    return template.replace(/%s/g, encoded);
  }
  return `${template}${encoded}`;
}

export interface PaletteSearchResult {
  mode: 'commands' | 'search';
  activeBadge: string;
  isLocalOnly: boolean;
  items: PaletteItem[];
}

export function searchPalette(
  rawQuery: string,
  groups: Group[],
  shortcuts: ShortcutItem[],
  defaultEngineId: SearchEngineId,
  canUndo: boolean,
  folders: Folder[] = [],
  openTabs: OpenTabInfo[] = []
): PaletteSearchResult {
  const trimmedStart = rawQuery.trimStart();

  // 命令模式（> 前缀）：支持 > focus [分钟]、> mix [轨名] [0-100]、> mute、> ws [工作区名]
  if (trimmedStart.startsWith('>')) {
    const cmdRaw = trimmedStart.slice(1).trim();
    const cmdQuery = cmdRaw.toLowerCase();
    const dynamicItems: PaletteItem[] = [];

    // 1. > focus [分钟]
    const focusMatch = cmdQuery.match(/^(?:focus|专注)(?:\s+(\d+))?$/);
    if (focusMatch) {
      const mins = Math.max(1, Math.min(180, Number(focusMatch[1] || 25)));
      dynamicItems.push({
        id: 'cmd-focus-run',
        kind: 'command',
        section: '快捷指令',
        sectionOrder: 0,
        title: `进入专注态 · ${mins} 分钟`,
        subtitle: `启动 ${mins} 分钟倒计时与环境音景`,
        commandId: `cmd-focus-run:${mins}`,
        score: 1200,
      });
    }

    // 2. > mix [轨名] [0-100]
    const mixMatch = cmdRaw.match(/^(?:mix|混音)(?:\s+([\s\S]*))?$/i);
    if (mixMatch) {
      const rest = (mixMatch[1] || '').trim();
      const parts = rest ? rest.split(/\s+/) : [];
      let pct = 50;
      if (parts.length > 0 && /^\d{1,3}$/.test(parts[parts.length - 1])) {
        pct = Math.max(0, Math.min(100, Number(parts.pop())));
      }
      const trackQuery = parts.join(' ').trim().toLowerCase();
      const matchedTracks = SOUND_ALIAS_MAP.filter(
        (t) =>
          !trackQuery ||
          t.id.includes(trackQuery) ||
          t.label.includes(trackQuery) ||
          t.aliases.some((a) => a.toLowerCase().includes(trackQuery))
      );
      matchedTracks.forEach((t, idx) => {
        dynamicItems.push({
          id: `cmd-mix-${t.id}`,
          kind: 'command',
          section: '混音控制',
          sectionOrder: 0,
          title: `调节环境音：${t.label} → ${pct}%`,
          subtitle: pct === 0 ? '关闭该音轨（300ms 线性淡出）' : '盲操调节 7 轨混音器（300ms 线性过渡）',
          commandId: `cmd-mix:${t.id}:${pct}`,
          score: 1150 - idx,
        });
      });
    }

    // 3. > mute
    if (!cmdQuery || 'mute'.includes(cmdQuery) || 'quiet'.includes(cmdQuery) || '静音'.includes(cmdQuery) || 'jy'.includes(cmdQuery)) {
      dynamicItems.push({
        id: 'cmd-mute',
        kind: 'command',
        section: '音频控制',
        sectionOrder: 0,
        title: '静音环境音景',
        subtitle: '300ms 平滑淡出全部 7 轨环境音',
        commandId: 'cmd-mute',
        score: cmdQuery === 'mute' || cmdQuery === '静音' ? 1200 : 180,
      });
    }

    // 4. > ws [工作区名]
    const wsMatch = cmdRaw.match(/^(?:ws|group|工作区)(?:\s+([\s\S]*))?$/i);
    if (wsMatch) {
      const wsQuery = (wsMatch[1] || '').trim().toLowerCase();
      const candidates = [{ id: 'all', name: '全部' }, ...groups];
      candidates
        .filter(
          (g) =>
            !wsQuery ||
            g.id.toLowerCase().includes(wsQuery) ||
            g.name.toLowerCase().includes(wsQuery) ||
            safePinyinMatch(g.name, wsQuery)
        )
        .forEach((g, idx) => {
          dynamicItems.push({
            id: `cmd-ws-${g.id}`,
            kind: 'command',
            section: '工作区分组',
            sectionOrder: 0,
            title: `切换工作区分组：${g.name}`,
            subtitle: '无刷新切换当前快捷方式分组',
            commandId: `cmd-ws:${g.id}`,
            score: 1100 - idx,
          });
        });
    }

    const matched = SYSTEM_COMMANDS.filter((c) => {
      if (c.id === 'cmd-undo' && !canUndo) return false;
      if (!cmdQuery) return true;
      return (
        c.title.toLowerCase().includes(cmdQuery) ||
        c.subtitle.toLowerCase().includes(cmdQuery) ||
        c.keywords.some((k) => k.toLowerCase().includes(cmdQuery)) ||
        safePinyinMatch(c.title, cmdQuery)
      );
    }).map<PaletteItem>((c, idx) => ({
      id: c.id,
      kind: 'command',
      section: '系统命令',
      sectionOrder: 0,
      title: c.title,
      subtitle: c.subtitle,
      commandId: c.id,
      score: 100 - idx,
    }));

    return {
      mode: 'commands',
      activeBadge: '命令模式',
      isLocalOnly: true,
      items: [...dynamicItems, ...matched],
    };
  }

  const bang = parseBangQuery(trimmedStart, shortcuts);
  const query = bang.keyword.trim();
  const qLower = query.toLowerCase();

  // 显式 Bang / @prefix / 自定义 %s 搜索模式
  if (bang.engine && !bang.isLocalOnly && query) {
    const url = buildSearchUrl(bang.engine.urlTemplate, query);
    return {
      mode: 'search',
      activeBadge: bang.engine.shortLabel,
      isLocalOnly: false,
      items: [
        {
          id: `bang-${bang.engine.id}`,
          kind: 'bang-search',
          section: '外部搜索',
          sectionOrder: 0,
          title: `使用 ${bang.engine.name} 搜索 “${query}”`,
          subtitle: url,
          url,
          score: 10000,
        },
      ],
    };
  }

  if (bang.templateShortcut && query) {
    const url = buildSearchUrl(bang.templateShortcut.url, query);
    return {
      mode: 'search',
      activeBadge: bang.templateShortcut.title,
      isLocalOnly: false,
      items: [
        {
          id: `tpl-${bang.templateShortcut.id}`,
          kind: 'template-search',
          section: '模板搜索',
          sectionOrder: 0,
          title: `在 ${bang.templateShortcut.title} 中搜索 “${query}”`,
          subtitle: url,
          url,
          shortcutId: bang.templateShortcut.id,
          score: 10000,
        },
      ],
    };
  }

  const now = Date.now();
  const orderedGroups = [...groups].sort((a, b) => a.order - b.order);
  const groupMap = new Map(orderedGroups.map((g, i) => [g.id, { group: g, idx: i }]));
  const folderMap = new Map(folders.map((f) => [f.id, f.name]));

  const exactPins: PaletteItem[] = [];
  const groupedMatches = new Map<string, PaletteItem[]>();

  for (const sc of shortcuts) {
    const frecency = computeFrecency(sc.visitTimestamps, now);
    const aliasLower = sc.alias.toLowerCase();
    const titleLower = sc.title.toLowerCase();
    const urlLower = sc.url.toLowerCase();
    const keywords = sc.keywords ?? [];

    let tier = 0;
    let relevance = 0;

    if (!qLower) {
      tier = 2;
      relevance = 1;
    } else if (aliasLower && aliasLower === qLower) {
      // 第一层：精确短码命中强制置顶
      tier = 1;
      relevance = 1000;
    } else if (
      titleLower.startsWith(qLower) ||
      (aliasLower && aliasLower.startsWith(qLower))
    ) {
      // 第二层：前缀与标题命中
      tier = 2;
      relevance = aliasLower.startsWith(qLower) ? 450 : 400;
    } else if (
      titleLower.includes(qLower) ||
      urlLower.includes(qLower) ||
      keywords.some((k) => k.toLowerCase().includes(qLower))
    ) {
      tier = 2;
      relevance = 260;
    } else if (
      safePinyinMatch(sc.title, qLower) ||
      keywords.some((k) => safePinyinMatch(k, qLower))
    ) {
      // 第三层：中文拼音首字母 / 全拼命中
      tier = 3;
      relevance = 180;
    } else {
      const fz = Math.max(
        fuzzySubsequence(sc.title, qLower),
        fuzzySubsequence(sc.alias, qLower),
        ...keywords.map((k) => fuzzySubsequence(k, qLower))
      );
      if (fz > 0 && qLower.length >= 2) {
        tier = 3;
        relevance = 90 + fz;
      }
    }

    if (tier === 0) continue;

    const gMeta = groupMap.get(sc.groupId);
    const sectionOrder = gMeta ? gMeta.idx : 99;
    const sectionName = gMeta ? gMeta.group.name : '未分组';
    const score = relevance + frecency * 0.6;

    const folderName = sc.folderId ? folderMap.get(sc.folderId) : undefined;
    const baseSub = sc.altUrl
      ? `${sc.url}  ·  备: ${sc.altUrl}`
      : sc.url;
    const subtitle = folderName ? `文件夹「${folderName}」 · ${baseSub}` : baseSub;

    const entry: PaletteItem = {
      id: `sc-${sc.id}`,
      kind: 'shortcut',
      section: tier === 1 ? '精确短码' : sectionName,
      sectionOrder: tier === 1 ? -1 : sectionOrder,
      title: sc.title,
      subtitle,
      alias: sc.alias,
      url: sc.url,
      altUrl: sc.altUrl || undefined,
      shortcutId: sc.id,
      folderName,
      builtinIcon: sc.builtinIcon,
      iconMode: sc.iconMode,
      iconCacheKey: sc.iconCacheKey,
      normalizedMode: sc.normalizedMode,
      iconNeedsLightPlate: sc.iconNeedsLightPlate,
      iconNeedsDarkPlate: sc.iconNeedsDarkPlate,
      badgeColor: sc.badgeColor,
      badgeText: sc.badgeText,
      score,
      isExactAlias: tier === 1,
    };

    if (tier === 1) {
      exactPins.push(entry);
    } else {
      const bucket = groupedMatches.get(sc.groupId) ?? [];
      bucket.push(entry);
      groupedMatches.set(sc.groupId, bucket);
    }
  }

  exactPins.sort((a, b) => b.score - a.score);

  // 已授权 tabs 权限时，检索当前已开标签页避免重复开窗
  const openTabHits: PaletteItem[] = [];
  if (query && openTabs.length > 0) {
    for (const tab of openTabs) {
      const tLower = tab.title.toLowerCase();
      const uLower = tab.url.toLowerCase();
      if (
        tLower.includes(qLower) ||
        uLower.includes(qLower) ||
        safePinyinMatch(tab.title, qLower)
      ) {
        openTabHits.push({
          id: `tab-${tab.id}`,
          kind: 'open-tab',
          section: '已开标签页',
          sectionOrder: -1,
          title: tab.title || tab.url,
          subtitle: tab.url,
          url: tab.url,
          tabId: tab.id,
          windowId: tab.windowId,
          score: 850,
        });
      }
      if (openTabHits.length >= 4) break;
    }
  }

  const items: PaletteItem[] = [...exactPins, ...openTabHits];

  // 第四层：智能内联兜底（四则运算 + 域名 / localhost 直达）
  if (query) {
    const mathRes = evaluateMath(query);
    if (mathRes !== null) {
      items.push({
        id: 'inline-math',
        kind: 'math',
        section: '实时计算',
        sectionOrder: -2,
        title: `= ${mathRes}`,
        subtitle: `表达式 ${query} · 按回车复制结果`,
        mathValue: mathRes,
        score: 9999,
      });
    }

    const directUrl = detectDirectUrl(query);
    if (directUrl && !exactPins.some((p) => p.url === directUrl)) {
      items.push({
        id: 'inline-direct-url',
        kind: 'direct-url',
        section: '直接访问',
        sectionOrder: -1,
        title: `打开 ${query}`,
        subtitle: directUrl,
        url: directUrl,
        score: 900,
      });
    }
  }

  // 严格保持原始分组上下顺序，组内按 Frecency 与相关度降序
  for (const g of orderedGroups) {
    const bucket = groupedMatches.get(g.id);
    if (!bucket || bucket.length === 0) continue;
    bucket.sort((a, b) => b.score - a.score);
    items.push(...bucket);
  }

  // 第五层：无站内匹配时回车默认引擎直搜（除非显式 s 仅搜站内）
  const hasLocalHit = exactPins.length > 0 || groupedMatches.size > 0;
  const fallbackEngine =
    SEARCH_ENGINES.find((e) => e.id === defaultEngineId) ??
    SEARCH_ENGINES[0];

  if (query && !bang.isLocalOnly && !hasLocalHit) {
    const url = buildSearchUrl(fallbackEngine.urlTemplate, query);
    items.push({
      id: `fallback-${fallbackEngine.id}`,
      kind: 'fallback-search',
      section: '网页搜索',
      sectionOrder: 100,
      title: `使用 ${fallbackEngine.name} 搜索 “${query}”`,
      subtitle: url,
      url,
      score: 1,
    });
  } else if (query && !bang.isLocalOnly && hasLocalHit) {
    const url = buildSearchUrl(fallbackEngine.urlTemplate, query);
    items.push({
      id: `fallback-${fallbackEngine.id}`,
      kind: 'fallback-search',
      section: '更多搜索',
      sectionOrder: 101,
      title: `使用 ${fallbackEngine.name} 搜索 “${query}”`,
      subtitle: `输入 g / gh / b 空格可快速切换搜索引擎`,
      url,
      score: 0.5,
    });
  }

  return {
    mode: 'search',
    activeBadge: bang.isLocalOnly ? '仅搜站内' : bang.label || '',
    isLocalOnly: bang.isLocalOnly,
    items,
  };
}
