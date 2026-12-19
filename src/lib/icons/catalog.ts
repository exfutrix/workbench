import type { ThemeId } from '../types';

interface CatalogEntry {
  slug: string;
  /** 支持明暗双色变体的图标名（在 dashboard-icons 中带 -light / -dark） */
  variants?: boolean;
  /** 优先使用的源仓库 */
  prefer?: 'dashboard' | 'selfhst';
}

const JSDELIVR_DASHBOARD =
  'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons@latest/svg';
const JSDELIVR_SELFHST =
  'https://cdn.jsdelivr.net/gh/selfhst/icons@main/svg';

/**
 * Top 65+ 常用开发 / AI / 国内主流站点域名映射表
 * 仅在新增或手动刷新图标时按需拉取，严禁首屏阻塞请求
 */
export const ICON_CATALOG: Record<string, CatalogEntry> = {
  // AI 与大模型
  'chatgpt.com': { slug: 'chatgpt', variants: true },
  'chat.openai.com': { slug: 'openai', variants: true },
  'openai.com': { slug: 'openai', variants: true },
  'claude.ai': { slug: 'claude-ai' },
  'anthropic.com': { slug: 'claude-ai' },
  'grok.com': { slug: 'grok', variants: true, prefer: 'selfhst' },
  'chat.deepseek.com': { slug: 'deepseek' },
  'deepseek.com': { slug: 'deepseek' },
  'gemini.google.com': { slug: 'google-gemini' },
  'aistudio.google.com': { slug: 'google-gemini' },
  'perplexity.ai': { slug: 'perplexity', variants: true },
  'huggingface.co': { slug: 'hugging-face' },
  'poe.com': { slug: 'poe', prefer: 'selfhst' },
  'kimi.moonshot.cn': { slug: 'kimi', prefer: 'selfhst' },
  'doubao.com': { slug: 'doubao', prefer: 'selfhst' },
  'tongyi.aliyun.com': { slug: 'aliyun' },
  'cursor.com': { slug: 'cursor', variants: true, prefer: 'selfhst' },
  'midjourney.com': { slug: 'midjourney', variants: true },

  // 开发 / 云 / 工程工具
  'github.com': { slug: 'github', variants: true },
  'gitlab.com': { slug: 'gitlab' },
  'bitbucket.org': { slug: 'bitbucket' },
  'stackoverflow.com': { slug: 'stack-overflow' },
  'developer.mozilla.org': { slug: 'mdn' },
  'npmjs.com': { slug: 'npm' },
  'svelte.dev': { slug: 'svelte' },
  'vitejs.dev': { slug: 'vite' },
  'typescriptlang.org': { slug: 'typescript' },
  'python.org': { slug: 'python' },
  'rust-lang.org': { slug: 'rust', variants: true },
  'go.dev': { slug: 'go' },
  'docker.com': { slug: 'docker' },
  'hub.docker.com': { slug: 'docker' },
  'vercel.com': { slug: 'vercel', variants: true },
  'netlify.com': { slug: 'netlify' },
  'cloudflare.com': { slug: 'cloudflare' },
  'dash.cloudflare.com': { slug: 'cloudflare' },
  'supabase.com': { slug: 'supabase' },
  'firebase.google.com': { slug: 'firebase' },
  'aws.amazon.com': { slug: 'aws', variants: true },
  'azure.microsoft.com': { slug: 'azure' },
  'tailscale.com': { slug: 'tailscale', variants: true },
  'caddyserver.com': { slug: 'caddy', variants: true },
  'nginx.org': { slug: 'nginx' },
  'grafana.com': { slug: 'grafana' },
  'sentry.io': { slug: 'sentry', variants: true },
  'postman.com': { slug: 'postman' },

  // 效率 / 设计 / 协作
  'obsidian.md': { slug: 'obsidian' },
  'notion.so': { slug: 'notion', variants: true },
  'linear.app': { slug: 'linear', variants: true },
  'raycast.com': { slug: 'raycast' },
  'figma.com': { slug: 'figma' },
  'excalidraw.com': { slug: 'excalidraw' },
  'slack.com': { slug: 'slack' },
  'discord.com': { slug: 'discord' },
  'telegram.org': { slug: 'telegram' },
  'web.telegram.org': { slug: 'telegram' },
  'trello.com': { slug: 'trello' },

  // 国际内容与社交
  'google.com': { slug: 'google' },
  'youtube.com': { slug: 'youtube' },
  'x.com': { slug: 'x', variants: true },
  'twitter.com': { slug: 'twitter' },
  'reddit.com': { slug: 'reddit' },
  'spotify.com': { slug: 'spotify' },
  'open.spotify.com': { slug: 'spotify' },
  'netflix.com': { slug: 'netflix' },
  'twitch.tv': { slug: 'twitch' },
  'medium.com': { slug: 'medium', variants: true },
  'dev.to': { slug: 'dev-to' },
  'apple.com': { slug: 'apple', variants: true },

  // 国内主流站点
  'bilibili.com': { slug: 'bilibili' },
  'zhihu.com': { slug: 'zhihu', prefer: 'selfhst' },
  'juejin.cn': { slug: 'juejin', prefer: 'selfhst' },
  'v2ex.com': { slug: 'v2ex', prefer: 'selfhst' },
  'douban.com': { slug: 'douban', prefer: 'selfhst' },
  'feishu.cn': { slug: 'feishu', prefer: 'selfhst' },
  'yuque.com': { slug: 'yuque', prefer: 'selfhst' },
  'aliyun.com': { slug: 'aliyun', prefer: 'selfhst' },
  'cloud.tencent.com': { slug: 'tencent-cloud', prefer: 'selfhst' },
  'xiaohongshu.com': { slug: 'xiaohongshu', prefer: 'selfhst' },
  'weibo.com': { slug: 'sina-weibo', prefer: 'selfhst' },
  'qq.com': { slug: 'tencent-qq', prefer: 'selfhst' },
  '163.com': { slug: 'netease', prefer: 'selfhst' },
  'taobao.com': { slug: 'taobao', prefer: 'selfhst' },
  'jd.com': { slug: 'jd', prefer: 'selfhst' },
  'mi.com': { slug: 'xiaomi', prefer: 'selfhst' },
};

export function extractHostname(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'obsidian:') return 'obsidian.md';
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function lookupCatalogIconUrls(rawUrl: string, theme: ThemeId): string[] {
  const host = extractHostname(rawUrl);
  if (!host) return [];

  let entry = ICON_CATALOG[host];
  if (!entry) {
    // 子域名回退匹配主域名（如 gist.github.com -> github.com）
    const parts = host.split('.');
    if (parts.length > 2) {
      const apex = parts.slice(-2).join('.');
      entry = ICON_CATALOG[apex];
    }
  }
  if (!entry) return [];

  const isDark = theme === 'dark';
  const urls: string[] = [];

  const pushDashboard = () => {
    if (entry.variants) {
      urls.push(`${JSDELIVR_DASHBOARD}/${entry.slug}-${isDark ? 'light' : 'dark'}.svg`);
    }
    urls.push(`${JSDELIVR_DASHBOARD}/${entry.slug}.svg`);
  };

  const pushSelfhst = () => {
    if (entry.variants) {
      urls.push(`${JSDELIVR_SELFHST}/${entry.slug}-${isDark ? 'light' : 'dark'}.svg`);
    }
    urls.push(`${JSDELIVR_SELFHST}/${entry.slug}.svg`);
  };

  if (entry.prefer === 'selfhst') {
    pushSelfhst();
    pushDashboard();
  } else {
    pushDashboard();
    pushSelfhst();
  }

  return urls;
}
