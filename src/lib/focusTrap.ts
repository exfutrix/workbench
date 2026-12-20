const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function getFocusable(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement
  );
}

/**
 * 轻量无障碍焦点环锁：打开模态框/抽屉时移入焦点并约束 Tab 循环，关闭时归还焦点。
 */
export function focusTrap(node: HTMLElement) {
  const prevFocused =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;

  queueMicrotask(() => {
    if (!node.isConnected) return;
    if (!node.contains(document.activeElement)) {
      const list = getFocusable(node);
      if (list.length > 0) {
        list[0].focus();
      } else {
        if (!node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1');
        node.focus();
      }
    }
  });

  function onKeydown(e: KeyboardEvent) {
    if (e.key !== 'Tab') return;
    const list = getFocusable(node);
    if (list.length === 0) {
      e.preventDefault();
      return;
    }
    const first = list[0];
    const last = list[list.length - 1];
    const active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || !node.contains(active)) {
        e.preventDefault();
        last.focus();
      }
    } else if (active === last || !node.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  }

  node.addEventListener('keydown', onKeydown);
  return {
    destroy() {
      node.removeEventListener('keydown', onKeydown);
      if (prevFocused && prevFocused.isConnected) {
        queueMicrotask(() => {
          if (
            prevFocused.isConnected &&
            (document.activeElement === document.body ||
              document.activeElement === null)
          ) {
            prevFocused.focus();
          }
        });
      }
    },
  };
}
