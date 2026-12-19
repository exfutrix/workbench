import { isSafeUrl } from './storage';

export interface ParsedBookmark {
  folderName: string;
  title: string;
  url: string;
}

const IGNORED_ROOT_FOLDERS = new Set([
  'bookmarks bar',
  '书签栏',
  'other bookmarks',
  '其他书签',
  'mobile bookmarks',
  '移动设备书签',
  'bookmarks menu',
  'favorites bar',
]);

/**
 * 纯前端 DOMParser 解析 Chrome 导出的 bookmarks.html
 * 按最近一层文件夹名归类，严格校验协议安全性
 */
export function parseChromeBookmarksHtml(htmlText: string): ParsedBookmark[] {
  if (!htmlText || typeof DOMParser === 'undefined') return [];

  const doc = new DOMParser().parseFromString(htmlText, 'text/html');
  const results: ParsedBookmark[] = [];
  const seen = new Set<string>();

  function walkDl(dl: Element, currentFolder: string): void {
    const children = Array.from(dl.children);
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (child.tagName !== 'DT') continue;

      const heading = child.querySelector(':scope > H3');
      const nestedDl =
        child.querySelector(':scope > DL') ??
        (children[i + 1]?.tagName === 'DL' ? children[i + 1] : null);

      if (heading && nestedDl) {
        const rawName = (heading.textContent || '').trim();
        const isRootWrapper = IGNORED_ROOT_FOLDERS.has(rawName.toLowerCase());
        const nextFolder = isRootWrapper
          ? currentFolder
          : rawName || currentFolder;
        walkDl(nestedDl, nextFolder);
        continue;
      }

      const anchor = child.querySelector(':scope > A');
      if (anchor) {
        const href = (anchor.getAttribute('href') || '').trim();
        if (!href || !isSafeUrl(href)) continue;
        const normalizedKey = href.replace(/\/+$/, '').toLowerCase();
        if (seen.has(normalizedKey)) continue;
        seen.add(normalizedKey);
        results.push({
          folderName: currentFolder || '书签导入',
          title: (anchor.textContent || href).trim().slice(0, 60),
          url: href,
        });
      }
    }
  }

  const rootDls = Array.from(doc.querySelectorAll('dl'));
  const topDl = rootDls.find((dl) => !dl.parentElement?.closest('dl'));
  if (topDl) {
    walkDl(topDl, '书签导入');
  } else {
    // 兜底平铺提取
    for (const anchor of Array.from(doc.querySelectorAll('a[href]'))) {
      const href = (anchor.getAttribute('href') || '').trim();
      if (!href || !isSafeUrl(href)) continue;
      const normalizedKey = href.replace(/\/+$/, '').toLowerCase();
      if (seen.has(normalizedKey)) continue;
      seen.add(normalizedKey);
      results.push({
        folderName: '书签导入',
        title: (anchor.textContent || href).trim().slice(0, 60),
        url: href,
      });
    }
  }

  return results;
}
