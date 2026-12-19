import { extractHostname } from './catalog';

/**
 * 确定性 FNV-1a 哈希
 */
function fnv1aHash(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * 提取 1-2 个醒目缩写字符（支持中英文与连字符命名）
 */
export function extractBadgeText(title: string, rawUrl: string): string {
  const cleanTitle = (title || '').trim();
  if (cleanTitle) {
    // 中文优先取首个汉字
    const firstCjk = cleanTitle.match(/[\u4e00-\u9fa5]/);
    if (firstCjk && /[\u4e00-\u9fa5]/.test(cleanTitle[0])) {
      return firstCjk[0];
    }
    const words = cleanTitle.split(/[\s\-_·/]+/).filter(Boolean);
    if (words.length >= 2) {
      return `${words[0][0]}${words[1][0]}`.toUpperCase();
    }
    return cleanTitle.slice(0, 2).toUpperCase();
  }
  const host = extractHostname(rawUrl);
  return (host.split('.')[0] || 'WB').slice(0, 2).toUpperCase();
}

/**
 * Tier 4：确定性 OKLCH 字母徽章
 * 基于域名稳定映射色相 H，锁定均匀感知亮度 L 与低饱和色度 C
 */
export function generateOklchBadge(
  rawUrl: string,
  title: string
): { badgeColor: string; badgeText: string; hue: number } {
  const seed = extractHostname(rawUrl) || title || 'workbench';
  const hash = fnv1aHash(seed);
  // 避开过高彩度荧光区，锁定优雅矿物/书房色域
  const hue = hash % 360;
  const badgeColor = `oklch(0.44 0.105 ${hue})`;
  const badgeText = extractBadgeText(title, rawUrl);
  return { badgeColor, badgeText, hue };
}
