export interface DetectedSearchTemplate {
  templateUrl: string;
  paramName: string;
  sampleQuery: string;
  suggestedAlias: string;
  siteName: string;
}

const SEARCH_PARAMS = [
  'q',
  'wd',
  'word',
  'query',
  'keyword',
  'search_query',
  'k',
  's',
  'search',
  'text',
  'p',
  'term',
  'kw',
];

/**
 * 智能识别 URL 中的搜索引擎参数（吸收 KeyJump 精髓）
 * 例如 https://www.google.com/search?q=svelte -> https://www.google.com/search?q=%s
 */
export function detectSearchTemplate(
  rawUrl: string
): DetectedSearchTemplate | null {
  if (!rawUrl) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  for (const param of SEARCH_PARAMS) {
    const val = parsed.searchParams.get(param);
    if (val === null || !val.trim()) continue;

    // 复制参数并把命中的搜索词替换为字面量 %s（不进行二次 URL 编码）
    const clone = new URL(parsed.toString());
    const pairs: string[] = [];
    for (const [k, v] of clone.searchParams.entries()) {
      if (k === param) {
        pairs.push(`${encodeURIComponent(k)}=%s`);
      } else {
        pairs.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
      }
    }
    const base = `${clone.origin}${clone.pathname}`;
    const templateUrl = `${base}?${pairs.join('&')}${clone.hash}`;

    const host = clone.hostname.replace(/^www\./, '');
    const primaryLabel = host.split('.')[0] || 'search';
    const suggestedAlias = primaryLabel.slice(0, 2).toLowerCase();

    return {
      templateUrl,
      paramName: param,
      sampleQuery: val.trim(),
      suggestedAlias,
      siteName: host,
    };
  }

  return null;
}
