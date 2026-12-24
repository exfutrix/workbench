import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MV3_DIR = path.join(ROOT, '.output', 'chrome-mv3');
const WEB_DIR = path.join(ROOT, 'dist-web');

const WEB_PORT = 4178;
const MV3_PORT = 4179;
const WEB_URL = `http://127.0.0.1:${WEB_PORT}/`;
const MV3_URL = `http://127.0.0.1:${MV3_PORT}/`;

const shotsArg = process.argv.find((a) => a.startsWith('--shots='));
const SHOTS_DIR = shotsArg ? path.resolve(shotsArg.slice('--shots='.length)) : null;

if (SHOTS_DIR) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
}

function findBrowserExecutable() {
  const candidates = [
    process.env.QA_BROWSER_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    `${process.env.LOCALAPPDATA || ''}/Google/Chrome/Application/chrome.exe`,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('未找到本地 Chrome/Edge 浏览器，请设置 QA_BROWSER_PATH');
}

function startStaticServer(rootDir, port) {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.ogg': 'audio/ogg',
    '.mp3': 'audio/mpeg',
  };
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const raw = (req.url || '/').split('?')[0];
      const rel = raw === '/' ? 'newtab.html' : raw.replace(/^\/+/, '');
      const full = path.join(rootDir, rel);
      fs.readFile(full, (err, data) => {
        if (err) {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        res.writeHead(200, {
          'Content-Type': mime[path.extname(full)] || 'application/octet-stream',
        });
        res.end(data);
      });
    });
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

async function waitForHttp(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`等待服务就绪超时: ${url}`);
}

function startVitePreview() {
  const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(
    process.execPath,
    [
      viteBin,
      'preview',
      '--config',
      path.join(ROOT, 'vite.web.config.ts'),
      '--host',
      '127.0.0.1',
      '--port',
      String(WEB_PORT),
      '--strictPort',
    ],
    {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  return child;
}

const issues = [];
const passedChecks = [];

function recordIssue(scope, msg) {
  issues.push(`[${scope}] ${msg}`);
  console.error(`  ✗ [${scope}] ${msg}`);
}

function recordPass(scope) {
  passedChecks.push(scope);
  console.log(`  ✓ ${scope}`);
}

async function maybeShot(page, filename) {
  if (!SHOTS_DIR) return;
  await page.screenshot({ path: path.join(SHOTS_DIR, filename), fullPage: false });
}

function attachErrorCollectors(page) {
  const errors = [];
  const onConsole = (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  };
  const onPageError = (err) => {
    errors.push(`pageerror: ${err.message}`);
  };
  const onResponse = (res) => {
    if (res.status() >= 400) {
      errors.push(`HTTP ${res.status()}: ${res.url()}`);
    }
  };
  const onRequestFailed = (req) => {
    const url = req.url();
    if (!url.startsWith('obsidian:')) {
      errors.push(`requestfailed (${req.failure()?.errorText || 'unknown'}): ${url}`);
    }
  };

  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('response', onResponse);
  page.on('requestfailed', onRequestFailed);

  return {
    drain(scope) {
      while (errors.length > 0) {
        recordIssue(scope, errors.shift());
      }
    },
  };
}

async function openLaunchpad(page) {
  const isOpen = (await page.locator('.launchpad-overlay .tile-grid').count()) > 0;
  if (!isOpen) {
    await page.click('.dock-launchpad-btn');
    await page.waitForSelector('.launchpad-overlay .tile-grid');
    await page.waitForTimeout(260);
  }
}

async function closeLaunchpad(page) {
  const isOpen = (await page.locator('.launchpad-overlay').count()) > 0;
  if (isOpen) {
    await page.click('.launchpad-close-btn');
    await page.locator('.launchpad-overlay').waitFor({ state: 'detached' });
    await page.waitForTimeout(160);
  }
}

async function assertStateHealth(page, scope, collector, opts = {}) {
  await page.waitForTimeout(120);
  collector.drain(scope);

  const report = await page.evaluate((options) => {
    const problems = [];
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // 1. 文档零横向溢出
    if (document.documentElement.scrollWidth > vw + 1) {
      problems.push(
        `页面横向溢出: scrollWidth=${document.documentElement.scrollWidth} > innerWidth=${vw}`
      );
    }

    const isVisible = (el) => {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        return false;
      }
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };

    // 2. 容器内所有可见交互控件严格不越界
    const containerSelectors = [
      '.modal-card',
      '.drawer',
      '.settings-window',
      '.card',
      '.more-panel',
      '.popup-shell',
      '.sp-shell',
      '.palette-shell',
      '.spotlight-capsule',
      '.search-dropdown',
      '.ctx-menu',
      '.dock-bar',
      '.corner-actions',
    ];
    for (const sel of containerSelectors) {
      for (const container of document.querySelectorAll(sel)) {
        if (!isVisible(container)) continue;
        const cRect = container.getBoundingClientRect();
        if (sel === '.ctx-menu') {
          if (cRect.right > vw + 1 || cRect.bottom > vh + 1 || cRect.left < -1 || cRect.top < -1) {
            problems.push(
              `右键菜单越出视口: (${Math.round(cRect.left)},${Math.round(cRect.top)})-(${Math.round(cRect.right)},${Math.round(cRect.bottom)}) in ${vw}x${vh}`
            );
          }
        }
        if (sel === '.dock-bar' || sel === '.corner-actions') {
          if (cRect.left < -1 || cRect.right > vw + 1 || cRect.bottom > vh + 1 || cRect.top < -1) {
            problems.push(
              `${sel} 越出视口: (${Math.round(cRect.left)},${Math.round(cRect.top)})-(${Math.round(cRect.right)},${Math.round(cRect.bottom)}) in ${vw}x${vh}`
            );
          }
        }
        if (sel === '.modal-card' || sel === '.palette-shell') {
          if (cRect.top < -1 || cRect.bottom > vh + 1 || cRect.left < -1 || cRect.right > vw + 1) {
            problems.push(
              `${sel} 越出视口: top=${Math.round(cRect.top)} bottom=${Math.round(cRect.bottom)} left=${Math.round(cRect.left)} right=${Math.round(cRect.right)} vs ${vw}x${vh}`
            );
          }
        }

        const controls = container.querySelectorAll('input, select, button, textarea');
        for (const ctrl of controls) {
          if (!isVisible(ctrl)) continue;
          if (ctrl.classList.contains('sr-only')) continue;
          const r = ctrl.getBoundingClientRect();
          if (r.right > cRect.right + 1.5 || r.left < cRect.left - 1.5) {
            const label =
              ctrl.getAttribute('aria-label') ||
              ctrl.getAttribute('id') ||
              ctrl.textContent?.trim().slice(0, 20) ||
              ctrl.tagName;
            problems.push(
              `控件溢出 ${sel} (${label}): child=[${r.left.toFixed(1)}, ${r.right.toFixed(1)}] vs container=[${cRect.left.toFixed(1)}, ${cRect.right.toFixed(1)}]`
            );
          }
        }

        if (sel === '.modal-card') {
          for (const btn of container.querySelectorAll('.modal-footer button')) {
            if (!isVisible(btn)) continue;
            const br = btn.getBoundingClientRect();
            if (br.top < 0 || br.bottom > vh + 1) {
              problems.push(
                `弹窗底部按钮被视口裁切 (${btn.textContent?.trim()}): bottom=${br.bottom.toFixed(1)} > vh=${vh}`
              );
            }
          }
        }
      }
    }

    // 3. 图片加载与比例校验
    for (const img of document.querySelectorAll('img')) {
      if (!isVisible(img)) continue;
      if (!img.complete || img.naturalWidth === 0) {
        problems.push(`图片未加载成功: ${img.src}`);
        continue;
      }
      if (img.classList.contains('framed-img') || img.classList.contains('contain-img')) {
        const r = img.getBoundingClientRect();
        const natRatio = img.naturalWidth / img.naturalHeight;
        const renRatio = r.width / r.height;
        const diff = Math.abs(renRatio - natRatio) / natRatio;
        if (diff > 0.05) {
          problems.push(
            `底托图标宽高比畸变 ${(diff * 100).toFixed(1)}%: natural=${natRatio.toFixed(2)} rendered=${renRatio.toFixed(2)}`
          );
        }
      }
    }

    // 4. 可选：桌面视口下校验 SupportOps-Agent 标题无截断
    if (options.checkTileLabelNoClip) {
      for (const lbl of document.querySelectorAll('.tile-label')) {
        if (lbl.textContent?.includes('SupportOps-Agent')) {
          if (lbl.scrollWidth > lbl.clientWidth + 1) {
            problems.push(
              `SupportOps-Agent 标题被截断: scrollWidth=${lbl.scrollWidth} > clientWidth=${lbl.clientWidth}`
            );
          }
        }
      }
    }

    // 5. 可选：Bento 三栏等高对齐与桌面一屏全览校验
    if (options.checkBentoRowAlign) {
      if (window.innerWidth >= 1120) {
        const left = document.querySelector('.bento-col-left')?.getBoundingClientRect();
        const center = document.querySelector('.bento-col-center')?.getBoundingClientRect();
        const right = document.querySelector('.bento-col-right')?.getBoundingClientRect();
        if (!left || !center || !right) {
          problems.push('Bento 三栏容器缺失');
        } else {
          const topDiff = Math.max(
            Math.abs(left.top - center.top),
            Math.abs(center.top - right.top)
          );
          const bottomDiff = Math.max(
            Math.abs(left.bottom - center.bottom),
            Math.abs(center.bottom - right.bottom)
          );
          if (topDiff > 2) {
            problems.push(`Bento 三栏顶边未对齐: diff=${topDiff.toFixed(1)}px`);
          }
          if (bottomDiff > 2) {
            problems.push(`Bento 三栏底边未对齐: diff=${bottomDiff.toFixed(1)}px`);
          }
        }
      }
      if (options.checkBentoSingleScreen) {
        if (document.documentElement.scrollHeight > window.innerHeight + 2) {
          problems.push(
            `Bento 1440×900 超出一屏高度: scrollHeight=${document.documentElement.scrollHeight} > innerHeight=${window.innerHeight}`
          );
        }
      }
    }

    return problems;
  }, opts);

  if (report.length > 0) {
    for (const p of report) recordIssue(scope, p);
  } else {
    recordPass(scope);
  }
}

async function runDesktopFullMatrix(browser) {
  console.log('\n=== 1. 桌面标准视口 1440×900 全流程巡检 ===');
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const collector = attachErrorCollectors(page);

  await page.goto(WEB_URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('.clock-time');

  // Wave 3: 验证 CommandPalette 在 Layer 0 首屏零加载，且 IME 组合态守卫 Ctrl+K / / 不误触
  const paletteLoadedBeforeKey = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .some((r) => /CommandPalette/i.test(r.name))
  );
  await page.evaluate(() => {
    window.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
  });
  await page.keyboard.press('Control+k');
  await page.keyboard.press('/');
  await page.waitForTimeout(100);
  const guardedCounts = await page.evaluate(() => ({
    palette: document.querySelectorAll('.palette-input').length,
    inlineSearch: document.querySelectorAll('.hero-search-input').length,
  }));
  await page.evaluate(() => {
    window.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
  });
  if (paletteLoadedBeforeKey) {
    recordIssue('1440/wave3-palette-lazy-load', 'CommandPalette 不应在首屏预加载');
  } else {
    recordPass('1440/wave3-palette-lazy-load');
  }
  if (guardedCounts.palette !== 0 || guardedCounts.inlineSearch !== 0) {
    recordIssue('1440/wave3-ime-composition-guard', JSON.stringify(guardedCounts));
  } else {
    recordPass('1440/wave3-ime-composition-guard');
  }

  // Wave 3: 在玄关态按 Ctrl+K 懒加载唤起命令面板 -> @mdn / @yt 胶囊 -> > focus 15 -> 正交唤起 > mute -> > ws dev
  await page.keyboard.press('Control+k');
  await page.waitForSelector('.palette-input');
  await page.fill('.palette-input', '@mdn css');
  await page.waitForTimeout(80);
  const mdnBadge = (await page.locator('.palette-shell .active-badge').textContent())?.trim() || '';
  const mdnHit = (await page.locator('#palette-listbox').textContent()) || '';
  await page.fill('.palette-input', '@yt svelte');
  await page.waitForTimeout(80);
  const ytBadge = (await page.locator('.palette-shell .active-badge').textContent())?.trim() || '';
  if (mdnBadge !== 'MDN' || !mdnHit.includes('MDN') || ytBadge !== 'YouTube') {
    recordIssue('1440/wave3-at-prefix-badge', JSON.stringify({ mdnBadge, ytBadge }));
  } else {
    recordPass('1440/wave3-at-prefix-badge');
  }
  await page.fill('.palette-input', '> focus 15');
  await page.waitForTimeout(80);
  await page.locator('.palette-input').press('Enter');
  await page.waitForSelector('.focus-clock-time.is-countdown', { timeout: 4000 });
  await page.waitForTimeout(260);
  const focus15Text = (await page.locator('.focus-clock-time').textContent())?.trim() || '';
  // 正交浮层校验：专注态计时运行中打开 Ctrl+K 并执行 > mute，不中断倒计时
  await page.keyboard.press('Control+k');
  await page.waitForSelector('.palette-input');
  const runningUnderPalette = await page.locator('.pomo-toggle.running').count();
  await page.fill('.palette-input', '> mute');
  await page.waitForTimeout(80);
  await page.locator('.palette-input').press('Enter');
  await page.locator('.palette-input').waitFor({ state: 'detached', timeout: 2000 });
  await page.waitForTimeout(180);
  const audioAfterMute = await page.locator('.ambient-bar').getAttribute('data-audio-state');
  const stillInFocus = await page.evaluate(() => document.documentElement.getAttribute('data-spatial-layer'));
  // 测试 > ws dev 与 > ws all 无刷新切换分组
  await page.keyboard.press('Control+k');
  await page.waitForSelector('.palette-input');
  await page.fill('.palette-input', '> ws dev');
  await page.waitForTimeout(80);
  await page.locator('.palette-input').press('Enter');
  await page.waitForTimeout(120);
  const wsDevGroup = await page.evaluate(() => {
    const raw = localStorage.getItem('workbench_state_v3');
    return raw ? JSON.parse(raw).settings.activeGroupId : '';
  });
  await page.keyboard.press('Control+k');
  await page.waitForSelector('.palette-input');
  await page.fill('.palette-input', '> ws all');
  await page.waitForTimeout(80);
  await page.locator('.palette-input').press('Enter');
  await page.waitForTimeout(120);
  // 清理预设音轨并退回玄关态
  await page.click('.ambient-trigger');
  await page.waitForSelector('.mixer-clear-btn');
  await page.click('.mixer-clear-btn');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(140);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.clock-time');
  await page.waitForTimeout(260);
  if (
    !/^1[45]:\d\d$/.test(focus15Text) ||
    runningUnderPalette !== 1 ||
    audioAfterMute !== 'off' ||
    stillInFocus !== 'focus' ||
    wsDevGroup !== 'dev'
  ) {
    recordIssue(
      '1440/wave3-cmd-focus-and-mute-flow',
      JSON.stringify({ focus15Text, runningUnderPalette, audioAfterMute, stillInFocus, wsDevGroup })
    );
  } else {
    recordPass('1440/wave3-cmd-focus-and-mute-flow');
  }

  // Bonjourr 纯净极简首屏断言：默认隐藏底部快捷方式、右下角默认收敛为齿轮剪影、无搜索提示/网格/顶栏
  const bonjourrMeta = await page.evaluate(() => {
    const secondary = document.querySelector('.corner-secondary');
    return {
      dockVisible: Boolean(document.querySelector('.dock-bar')),
      dockShortcutCount: document.querySelectorAll('.dock-shortcut').length,
      cornerVisible: Boolean(document.querySelector('.corner-actions')),
      secondaryCollapsed: secondary ? getComputedStyle(secondary).opacity === '0' : false,
      hasLaunchpadBtn: Boolean(document.querySelector('.corner-actions .dock-launchpad-btn')),
      hasWorkspaceBtn: Boolean(document.querySelector('.corner-actions .dock-workspace-btn')),
      hasFocusBtn: Boolean(document.querySelector('.corner-actions .dock-focus-btn')),
      hasSettingsBtn: Boolean(document.querySelector('.corner-actions .dock-settings-btn')),
      hasClockTime: Boolean(document.querySelector('.clock-time')),
      hasDateRow: Boolean(document.querySelector('.hero-date-row')),
      hasGreeting: Boolean(document.querySelector('.hero-greeting')?.textContent?.trim()),
      cueCount: document.querySelectorAll('.search-cue-btn').length,
      viewSwitcherCount: document.querySelectorAll('.view-switcher').length,
      searchInputCount: document.querySelectorAll('.hero-search-input').length,
      tileGridCount: document.querySelectorAll('.tile-grid').length,
    };
  });
  if (
    bonjourrMeta.dockVisible ||
    bonjourrMeta.dockShortcutCount !== 0 ||
    !bonjourrMeta.cornerVisible ||
    !bonjourrMeta.secondaryCollapsed ||
    !bonjourrMeta.hasLaunchpadBtn ||
    !bonjourrMeta.hasWorkspaceBtn ||
    !bonjourrMeta.hasFocusBtn ||
    !bonjourrMeta.hasSettingsBtn ||
    !bonjourrMeta.hasClockTime ||
    !bonjourrMeta.hasDateRow ||
    !bonjourrMeta.hasGreeting ||
    bonjourrMeta.cueCount !== 0 ||
    bonjourrMeta.viewSwitcherCount !== 0 ||
    bonjourrMeta.searchInputCount !== 0 ||
    bonjourrMeta.tileGridCount !== 0
  ) {
    recordIssue('1440/bonjourr-clean-desktop', JSON.stringify(bonjourrMeta));
  } else {
    recordPass('1440/bonjourr-clean-desktop');
  }

  // 快捷键 D 按需懒加载呼出底部无底托快捷图标列，校验零重叠后再次按 D 隐藏
  await page.keyboard.press('d');
  await page.waitForSelector('.dock-bar', { timeout: 4000 });
  await page.waitForTimeout(180);
  const dockCountRevealed = await page.locator('.dock-shortcut').count();
  const framelessMeta = await page.evaluate(() => {
    const bar = document.querySelector('.dock-bar');
    const corner = document.querySelector('.corner-actions');
    if (!bar || !corner) return { ok: false, reason: 'missing bar or corner' };
    const cs = getComputedStyle(bar);
    const br = bar.getBoundingClientRect();
    const cr = corner.getBoundingClientRect();
    const overlaps = !(
      br.right <= cr.left ||
      cr.right <= br.left ||
      br.bottom <= cr.top ||
      cr.bottom <= br.top
    );
    const bgTransparent =
      cs.backgroundColor === 'rgba(0, 0, 0, 0)' || cs.backgroundColor === 'transparent';
    const noBlur = cs.backdropFilter === 'none' || !cs.backdropFilter;
    return {
      ok: bgTransparent && noBlur && !overlaps,
      bg: cs.backgroundColor,
      backdropFilter: cs.backdropFilter,
      overlaps,
    };
  });
  if (dockCountRevealed !== 8 || !framelessMeta.ok) {
    recordIssue('1440/bonjourr-frameless-shortcuts', JSON.stringify({ dockCountRevealed, ...framelessMeta }));
  } else {
    recordPass('1440/bonjourr-frameless-shortcuts');
  }

  // 时钟回归纯粹展示：无按钮、无提示语、点击不进入专注态
  const clockMeta = await page.evaluate(() => ({
    btnCount: document.querySelectorAll('.clock-btn').length,
    cueCount: document.querySelectorAll('.clock-cue').length,
    displayTag: document.querySelector('.clock-display')?.tagName.toLowerCase() || '',
    focusBtnTitle: document.querySelector('button[aria-label="进入专注态"]')?.getAttribute('title') || '',
  }));
  if (clockMeta.btnCount !== 0 || clockMeta.cueCount !== 0 || clockMeta.displayTag === 'button' || !clockMeta.displayTag) {
    recordIssue('1440/clock-pure-display', JSON.stringify(clockMeta));
  } else {
    recordPass('1440/clock-pure-display');
  }
  await page.click('.clock-display');
  await page.waitForTimeout(160);
  const clockNoFocus = await page.locator('.focus-input').count();
  if (clockNoFocus !== 0) {
    recordIssue('1440/clock-click-noop', '点击时钟不应再进入专注态');
  } else {
    recordPass('1440/clock-click-noop');
  }
  if (!clockMeta.focusBtnTitle.includes('进入专注态 (Z)')) {
    recordIssue('1440/focus-btn-title', `右上角专注按钮 title 不符: ${clockMeta.focusBtnTitle}`);
  } else {
    recordPass('1440/focus-btn-title');
  }

  // 默认旗舰主题 atmosphere 与纯净首屏布局断言
  const layoutMeta = await page.evaluate(() => ({
    theme: document.documentElement.getAttribute('data-theme'),
    view: document.documentElement.getAttribute('data-view'),
    brandCount: document.querySelectorAll('.topbar-brand').length,
    hasCue: Boolean(document.querySelector('.search-cue-btn')),
  }));
  if (layoutMeta.theme !== 'atmosphere') {
    recordIssue('1440/default-theme', `默认主题应为 atmosphere，实际=${layoutMeta.theme}`);
  } else {
    recordPass('1440/default-theme-atmosphere');
  }
  if (layoutMeta.view !== 'launcher') {
    recordIssue('1440/default-view', `默认视图应为 launcher，实际=${layoutMeta.view}`);
  } else {
    recordPass('1440/default-view-launcher');
  }
  if (layoutMeta.brandCount !== 0) {
    recordIssue('1440/topbar-brand-removed', `顶栏不应再包含 .topbar-brand，实际数量=${layoutMeta.brandCount}`);
  } else {
    recordPass('1440/topbar-brand-removed');
  }
  if (layoutMeta.hasCue) {
    recordIssue('1440/no-search-cue', '默认留白态不应再显示 .search-cue-btn 提示按钮');
  } else {
    recordPass('1440/no-search-cue');
  }

  await assertStateHealth(page, '1440/layer1-atmosphere', collector, {
    checkTileLabelNoClip: true,
  });
  await maybeShot(page, '01-desktop-1440-atmosphere-layer1.png');

  // PeakTome 与 SupportOps-Agent 专属内置 SVG 锁定校验（按需展开 Launchpad 校验）
  const checkExclusiveIcons = async (scope) => {
    await openLaunchpad(page);
    const iconCheck = await page.evaluate(() => {
      const results = [];
      for (const name of ['PeakTome', 'SupportOps-Agent']) {
        const tile = [...document.querySelectorAll('.tile')].find((el) =>
          el.textContent?.includes(name)
        );
        if (!tile) {
          results.push(`${name}: 未找到磁贴`);
          continue;
        }
        const svg = tile.querySelector('svg.builtin-svg');
        const img = tile.querySelector('img');
        if (!svg || img) {
          results.push(`${name}: svg=${Boolean(svg)}, img=${Boolean(img)}`);
        }
      }
      return results;
    });
    if (iconCheck.length > 0) {
      recordIssue(scope, iconCheck.join('; '));
    } else {
      recordPass(scope);
    }
    await closeLaunchpad(page);
  };
  await checkExclusiveIcons('1440/exclusive-icons-initial');

  // Dock 钉选 / 取消钉选闭环（首次取消自动固化其余 7 项，再从 Launchpad 固定回来）
  const firstDockLabel = await page.locator('.dock-shortcut').first().getAttribute('aria-label');
  await page.locator('.dock-shortcut').first().click({ button: 'right' });
  await page.waitForSelector('.ctx-menu');
  await page.locator('.ctx-menu button', { hasText: '从桌面移除' }).click();
  await page.waitForTimeout(160);
  const countAfterUnpin = await page.locator('.dock-shortcut').count();
  await openLaunchpad(page);
  const unpinnedTile = page.locator('.tile-grid .tile:not(.tile-add)', { hasText: firstDockLabel || 'ChatGPT' }).first();
  await unpinnedTile.click({ button: 'right' });
  await page.waitForSelector('.ctx-menu');
  await page.locator('.ctx-menu button', { hasText: '固定到桌面' }).click();
  await page.waitForTimeout(160);
  const countAfterRepin = await page.locator('.dock-shortcut').count();
  await closeLaunchpad(page);
  if (countAfterUnpin !== 7 || countAfterRepin !== 8) {
    recordIssue('1440/dock-pin-unpin', `afterUnpin=${countAfterUnpin} afterRepin=${countAfterRepin}`);
  } else {
    recordPass('1440/dock-pin-unpin');
  }
  // 再次按 D 键收起桌面快捷方式，恢复纯净 Bonjourr 画布
  await page.keyboard.press('d');
  await page.waitForFunction(() => !document.querySelector('.dock-bar'), { timeout: 3000 });
  recordPass('1440/bonjourr-hotkey-d-dock-toggle');

  // Launchpad 唤出/关闭闭环（按钮 / Esc / G 键）+ 设置按钮零遮挡校验
  await page.click('.dock-launchpad-btn');
  await page.waitForSelector('.launchpad-overlay .tile-grid');
  await page.waitForTimeout(260);
  await assertStateHealth(page, '1440/launchpad-open', collector, {
    checkTileLabelNoClip: true,
  });
  await maybeShot(page, '01e-desktop-1440-launchpad.png');
  const lpDataAttr = await page.evaluate(() => document.documentElement.getAttribute('data-launchpad'));
  const lpSettingsHit = await page.evaluate(() => {
    const btn = document.querySelector('.dock-settings-btn');
    if (!btn) return false;
    const r = btn.getBoundingClientRect();
    const topEl = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return Boolean(topEl && (topEl === btn || btn.contains(topEl)));
  });
  if (!lpSettingsHit || lpDataAttr !== 'on') {
    recordIssue('1440/launchpad-settings-hit', `hit=${lpSettingsHit} data-launchpad=${lpDataAttr}`);
  } else {
    recordPass('1440/launchpad-settings-hit');
  }
  // Launchpad 顶部实时应用搜索（拼音 bz -> 哔哩哔哩 -> Esc 清空保留面板 -> 再 Esc 关闭）
  const lpTotalBefore = await page.locator('.launchpad-overlay .tile:not(.tile-add)').count();
  await page.fill('.launchpad-search-input', 'bz');
  await page.waitForTimeout(180);
  const lpFilteredCount = await page.locator('.launchpad-overlay .tile:not(.tile-add)').count();
  const lpHasBili = (await page.locator('.launchpad-overlay .tile', { hasText: '哔哩哔哩' }).count()) > 0;
  await page.locator('.launchpad-search-input').press('Escape');
  await page.waitForTimeout(120);
  const lpClearedVal = await page.locator('.launchpad-search-input').inputValue();
  const lpStillOpen = (await page.locator('.launchpad-overlay').count()) > 0;
  if (!lpHasBili || lpFilteredCount >= lpTotalBefore || lpClearedVal !== '' || !lpStillOpen) {
    recordIssue('1440/launchpad-app-search', JSON.stringify({ lpTotalBefore, lpFilteredCount, lpHasBili, lpClearedVal, lpStillOpen }));
  } else {
    recordPass('1440/launchpad-app-search');
  }
  await page.keyboard.press('Escape');
  await page.locator('.launchpad-overlay').waitFor({ state: 'detached' });
  await page.keyboard.press('g');
  await page.waitForSelector('.launchpad-overlay .tile-grid');
  await page.waitForTimeout(160);
  await page.click('.dock-launchpad-btn');
  await page.locator('.launchpad-overlay').waitFor({ state: 'detached' });
  recordPass('1440/launchpad-open-close-esc-g');

  // Layer 1 按需唤出 Spotlight 搜索：按 / 展开 -> 时钟上移 -> 58px 胶囊 -> bz/pt/128*64/> -> Esc 收起
  await page.keyboard.press('/');
  await page.waitForSelector('.hero-search-input');
  await page.waitForTimeout(300);
  const revealMeta = await page.evaluate(() => ({
    isFocused: document.activeElement?.classList.contains('hero-search-input'),
    capsuleHeight: document.querySelector('.search-capsule')?.getBoundingClientRect().height || 0,
    clockShifted: Boolean(document.querySelector('.hero.is-clock-shifted')),
    backdropCount: document.querySelectorAll('.palette-backdrop').length,
    dropdownCount: document.querySelectorAll('.search-dropdown').length,
  }));
  if (
    !revealMeta.isFocused ||
    revealMeta.capsuleHeight < 56 ||
    revealMeta.capsuleHeight > 60 ||
    !revealMeta.clockShifted ||
    revealMeta.backdropCount !== 0 ||
    revealMeta.dropdownCount !== 0
  ) {
    recordIssue('1440/spotlight-search-reveal', JSON.stringify(revealMeta));
  } else {
    recordPass('1440/spotlight-search-reveal');
  }
  const focusCheck = revealMeta;
  if (!focusCheck.isFocused || focusCheck.backdropCount !== 0 || focusCheck.dropdownCount !== 0) {
    recordIssue('1440/inline-search-empty', JSON.stringify(focusCheck));
  } else {
    recordPass('1440/inline-search-empty');
  }

  const inlineCases = [
    { q: 'bz', expectText: '哔哩哔哩', shot: '01b-desktop-1440-inline-search-bz.png' },
    { q: 'pt', expectText: 'PeakTome', shot: '01c-desktop-1440-inline-search-pt.png' },
    { q: '128*64', expectText: '= 8192', shot: null },
    { q: '>', expectText: '立即同步云端', shot: null },
  ];
  for (const tc of inlineCases) {
    await page.fill('.hero-search-input', tc.q);
    await page.waitForTimeout(tc.shot ? 200 : 80);
    const ddMeta = await page.evaluate(() => ({
      visible: Boolean(document.querySelector('.search-dropdown')),
      text: document.querySelector('#palette-listbox')?.textContent || '',
      footerCount: document.querySelectorAll('.palette-footer').length,
      sectionCount: document.querySelectorAll('.palette-section').length,
      backdropCount: document.querySelectorAll('.palette-backdrop').length,
    }));
    if (
      !ddMeta.visible ||
      !ddMeta.text.includes(tc.expectText) ||
      ddMeta.footerCount !== 0 ||
      ddMeta.sectionCount !== 0 ||
      ddMeta.backdropCount !== 0
    ) {
      recordIssue(
        `1440/inline-search-${tc.q}`,
        `visible=${ddMeta.visible} hit=${ddMeta.text.includes(tc.expectText)} footer=${ddMeta.footerCount} section=${ddMeta.sectionCount} backdrop=${ddMeta.backdropCount}`
      );
    } else {
      recordPass(`1440/inline-search-${tc.q}`);
    }
    if (tc.shot) {
      await assertStateHealth(page, `1440/inline-dropdown-${tc.q}`, collector);
      await maybeShot(page, tc.shot);
    }
  }
  const teleportBarCountWeb = await page.locator('.dd-teleport-bar').count();
  if (teleportBarCountWeb !== 0) {
    recordIssue('1440/teleport-hidden-web', `Web 静态版不应显示瞬移授权条，实际=${teleportBarCountWeb}`);
  } else {
    recordPass('1440/teleport-hidden-web');
  }
  const inlineFirstDesc = await page.locator('.hero-search-input').getAttribute('aria-activedescendant');
  await page.keyboard.press('ArrowDown');
  const inlineSecondDesc = await page.locator('.hero-search-input').getAttribute('aria-activedescendant');
  if (!inlineFirstDesc || !inlineSecondDesc || inlineFirstDesc === inlineSecondDesc) {
    recordIssue('1440/inline-search-arrows', `方向键未更新 aria-activedescendant (${inlineFirstDesc} -> ${inlineSecondDesc})`);
  } else {
    recordPass('1440/inline-search-arrows');
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(260);
  const escCheck = await page.evaluate(() => ({
    inputCount: document.querySelectorAll('.hero-search-input').length,
    dropdownCount: document.querySelectorAll('.search-dropdown').length,
  }));
  if (escCheck.inputCount !== 0 || escCheck.dropdownCount !== 0) {
    recordIssue('1440/inline-search-esc', JSON.stringify(escCheck));
  } else {
    recordPass('1440/inline-search-esc');
  }

  // 直接打字唤出搜索 + 桌面双击唤出搜索 + 胶囊内 + 打开弹窗
  await page.keyboard.press('b');
  await page.waitForSelector('.hero-search-input');
  const typedVal = await page.locator('.hero-search-input').inputValue();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(180);
  await page.locator('.is-launcher-pane').dblclick({ position: { x: 180, y: 180 } });
  await page.waitForSelector('.hero-search-input');
  if (typedVal !== 'b') {
    recordIssue('1440/spotlight-direct-type-dblclick', `typedVal=${typedVal}`);
  } else {
    recordPass('1440/spotlight-direct-type-dblclick');
  }
  await page.click('.search-add-btn');
  await page.waitForSelector('#shortcut-modal-title');
  await page.waitForTimeout(280);
  recordPass('1440/search-add-btn-opens-modal');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(220);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(220);

  // 长按 Alt 透视角标 + 滚轮丝滑切分组 + 初始 meta[name="theme-color"]
  const initialThemeColor = await page.evaluate(() =>
    document.querySelector('meta[name="theme-color"]')?.getAttribute('content') || ''
  );
  if (initialThemeColor !== '#f2f6fb') {
    recordIssue('1440/theme-color-launcher', `启动页 theme-color 应为 #f2f6fb，实际=${initialThemeColor}`);
  } else {
    recordPass('1440/theme-color-launcher');
  }

  // scrollbar-gutter: stable 防止切换启动页↔工作台时滚动条抖动导致横向偏移
  const scrollbarGutter = await page.evaluate(
    () => getComputedStyle(document.documentElement).scrollbarGutter || ''
  );
  if (scrollbarGutter !== 'stable') {
    recordIssue('1440/scrollbar-gutter-stable', `html scrollbar-gutter 应为 stable，实际=${scrollbarGutter}`);
  } else {
    recordPass('1440/scrollbar-gutter-stable');
  }

  // 连续两次长按 Alt 透视角标（在 Launchpad 展开态校验 Windows Chrome 不会劫持焦点）
  await openLaunchpad(page);
  const altCycles = [];
  for (let i = 0; i < 2; i++) {
    await page.keyboard.down('Alt');
    await page.waitForTimeout(160);
    const downCount = await page.locator('.tile-peek-num.visible').count();
    await page.keyboard.up('Alt');
    await page.waitForTimeout(160);
    const upCount = await page.locator('.tile-peek-num.visible').count();
    altCycles.push({ downCount, upCount });
  }
  const altOk = altCycles.every((c) => c.downCount === 9 && c.upCount === 0);
  if (!altOk) {
    recordIssue('1440/alt-peek-badges', `连续两次 Alt 透视角标异常: ${JSON.stringify(altCycles)}`);
  } else {
    recordPass('1440/alt-peek-badges');
  }

  await page.locator('.launcher').dispatchEvent('wheel', { deltaY: 120, deltaX: 0, bubbles: true, cancelable: true });
  await page.waitForTimeout(320);
  const activeAfterWheelDown = await page.locator('.group-pill.active').textContent();
  await page.locator('.launcher').dispatchEvent('wheel', { deltaY: -120, deltaX: 0, bubbles: true, cancelable: true });
  await page.waitForTimeout(320);
  const activeAfterWheelUp = await page.locator('.group-pill.active').textContent();
  if (!activeAfterWheelDown?.includes('AI 协作') || !activeAfterWheelUp?.includes('全部')) {
    recordIssue('1440/wheel-group-switch', `滚轮切组异常: down=${activeAfterWheelDown?.trim()} up=${activeAfterWheelUp?.trim()}`);
  } else {
    recordPass('1440/wheel-group-switch');
  }
  await closeLaunchpad(page);

  // 四套主题遍历（atmosphere -> dark -> paper -> apple -> atmosphere）
  const themeOrder = [
    { label: '深邃工作室', id: 'dark', shot: '02-desktop-1440-dark-layer1.png' },
    { label: '宣纸书房', id: 'paper', shot: '03-desktop-1440-paper-layer1.png' },
    { label: '极简冷白', id: 'apple', shot: '04-desktop-1440-apple-layer1.png' },
    { label: '晴空幻光', id: 'atmosphere', shot: null },
  ];

  await page.click('button[aria-label="打开偏好设置"]');
  await page.waitForSelector('.settings-window');
  await page.waitForTimeout(300);
  await assertStateHealth(page, '1440/settings-basic', collector);

  // Bonjourr 右侧实时预览抽屉结构与「显示所有设置」/ 问候昵称 / 默认显示搜索栏校验
  const drawerLayout = await page.evaluate(() => {
    const dr = document.querySelector('.settings-drawer');
    const bd = document.querySelector('.settings-backdrop');
    if (!dr || !bd) return null;
    const r = dr.getBoundingClientRect();
    const bcs = getComputedStyle(bd);
    return {
      rightEdge: Math.round(r.right),
      vw: window.innerWidth,
      width: Math.round(r.width),
      backdropBg: bcs.backgroundColor,
      backdropBlur: bcs.backdropFilter,
    };
  });
  const allSettingsSwitch = page.locator('button[aria-label="显示所有设置"]');
  const allInit = await allSettingsSwitch.getAttribute('aria-checked');
  const fontHiddenSimple = (await page.locator('section[aria-label="字体与光影"]').count()) === 0;
  await allSettingsSwitch.click();
  await page.waitForTimeout(100);
  const allOn = await allSettingsSwitch.getAttribute('aria-checked');
  const fontShownAll = (await page.locator('section[aria-label="字体与光影"]').count()) === 1;

  const greetingInput = page.locator('input[aria-label="问候昵称"]');
  await greetingInput.fill('Ricardo');
  await page.waitForTimeout(100);
  const greetingWithName = (await page.locator('.hero-greeting').textContent()) || '';
  await greetingInput.fill('');
  await page.waitForTimeout(100);
  const greetingCleared = (await page.locator('.hero-greeting').textContent()) || '';
  const searchSwitch = page.locator('button[aria-label="默认显示搜索栏"]');
  const initialChecked = await searchSwitch.getAttribute('aria-checked');
  await searchSwitch.click();
  await page.waitForTimeout(100);
  const onChecked = await searchSwitch.getAttribute('aria-checked');
  await searchSwitch.click();
  await page.waitForTimeout(100);
  const offChecked = await searchSwitch.getAttribute('aria-checked');

  // 时钟 12h / 秒 / 缩放 + 自定义选项卡标题 + 隐藏角标模式
  await page.locator('button[aria-label="显示秒"]').click();
  await page.waitForTimeout(120);
  const clockWithSec = (await page.locator('.clock-time').textContent()) || '';
  await page.locator('button[aria-label="显示秒"]').click();
  const clockScaleInput = page.locator('input[aria-label="时钟大小"]');
  await clockScaleInput.fill('1.2');
  await clockScaleInput.dispatchEvent('input');
  await page.waitForTimeout(80);
  const clockScaleVar = await page.evaluate(() => document.documentElement.style.getPropertyValue('--clock-scale').trim());
  await clockScaleInput.fill('1');
  await clockScaleInput.dispatchEvent('input');
  const tabTitleInput = page.locator('input[aria-label="选项卡标题"]');
  await tabTitleInput.fill('My Quiet Start');
  await page.waitForTimeout(80);
  const customTitleSet = await page.title();
  await tabTitleInput.fill('');
  await page.waitForTimeout(80);
  const customTitleRestored = await page.title();
  const hideCornerSwitch = page.locator('button[aria-label="隐藏右下角图标"]');
  await hideCornerSwitch.click();
  await page.waitForTimeout(80);
  const cornerAutoHidden = await page.evaluate(() =>
    Boolean(document.querySelector('.corner-actions.is-auto-hide'))
  );
  await hideCornerSwitch.click();

  if (
    !drawerLayout ||
    drawerLayout.rightEdge < drawerLayout.vw - 20 ||
    drawerLayout.width > 400 ||
    drawerLayout.backdropBg !== 'rgba(0, 0, 0, 0)' ||
    (drawerLayout.backdropBlur && drawerLayout.backdropBlur !== 'none') ||
    allInit !== 'false' ||
    !fontHiddenSimple ||
    allOn !== 'true' ||
    !fontShownAll ||
    !greetingWithName.includes('Ricardo') ||
    greetingCleared.includes('Ricardo') ||
    initialChecked !== 'false' ||
    onChecked !== 'true' ||
    offChecked !== 'false'
  ) {
    recordIssue(
      '1440/settings-bonjourr-drawer',
      JSON.stringify({ drawerLayout, allInit, fontHiddenSimple, allOn, fontShownAll, greetingWithName, greetingCleared, initialChecked, onChecked, offChecked })
    );
  } else {
    recordPass('1440/settings-bonjourr-drawer');
  }
  if (
    !/^\d{2}:\d{2}:\d{2}$/.test(clockWithSec) ||
    clockScaleVar !== '1.2' ||
    customTitleSet !== 'My Quiet Start' ||
    !customTitleRestored.includes('Workbench') ||
    !cornerAutoHidden
  ) {
    recordIssue(
      '1440/phaseb-clock-title-and-corner-hide',
      JSON.stringify({ clockWithSec, clockScaleVar, customTitleSet, customTitleRestored, cornerAutoHidden })
    );
  } else {
    recordPass('1440/phaseb-clock-title-and-corner-hide');
  }

  // 极简天气：关闭时零请求；开启后 mock Open-Meteo 渲染一行描述与温度图标
  const wxRequests = [];
  await page.route('https://geocoding-api.open-meteo.com/**', async (route) => {
    wxRequests.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        results: [{ latitude: 31.23, longitude: 121.47, name: '上海' }],
      }),
    });
  });
  await page.route('https://api.open-meteo.com/**', async (route) => {
    wxRequests.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        current: { temperature_2m: 9.4, weather_code: 0, is_day: 1 },
      }),
    });
  });
  await page.waitForTimeout(100);
  const wxZeroReqWhenOff = wxRequests.length === 0;
  await page.locator('button[aria-label="启用极简天气"]').click();
  await page.waitForSelector('input[aria-label="天气城市"]');
  await page.fill('input[aria-label="天气城市"]', '上海');
  await page.locator('input[aria-label="天气城市"]').blur();
  await page.waitForSelector('.hero-weather', { timeout: 5000 });
  const wxText = (await page.locator('.hero-weather').textContent()) || '';
  await page.locator('button[aria-label="启用极简天气"]').click();
  await page.waitForTimeout(80);
  await page.unroute('https://geocoding-api.open-meteo.com/**');
  await page.unroute('https://api.open-meteo.com/**');
  if (!wxZeroReqWhenOff || !wxText.includes('现在气温') || !wxText.includes('9°')) {
    recordIssue('1440/phaseb-weather-zero-req-and-mock', JSON.stringify({ wxZeroReqWhenOff, wxText, wxRequests }));
  } else {
    recordPass('1440/phaseb-weather-zero-req-and-mock');
  }

  for (const t of themeOrder) {
    await page.locator('.theme-card', { hasText: t.label }).click();
    const attr = await page.evaluate(() =>
      document.documentElement.getAttribute('data-theme')
    );
    if (attr !== t.id) {
      recordIssue(`1440/theme-${t.id}`, `切换主题失败，data-theme=${attr}`);
    } else {
      recordPass(`1440/theme-switch-${t.id}`);
    }
    if (t.shot) {
      await page.click('button[aria-label="关闭设置"]');
      await page.waitForTimeout(320);
      if (t.id === 'dark') {
        const darkMeta = await page.evaluate(() =>
          document.querySelector('meta[name="theme-color"]')?.getAttribute('content') || ''
        );
        if (darkMeta !== '#0e1014') {
          recordIssue('1440/theme-color-dark', `暗色 theme-color 应为 #0e1014，实际=${darkMeta}`);
        } else {
          recordPass('1440/theme-color-dark');
        }
      }
      await assertStateHealth(page, `1440/layer1-${t.id}`, collector, {
        checkTileLabelNoClip: true,
      });
      await maybeShot(page, t.shot);
      await page.click('button[aria-label="打开偏好设置"]');
      await page.waitForSelector('.settings-window');
      await page.waitForTimeout(300);
    }
  }

  // 极简同色图标模式切换 + 截图验证
  await page.locator('.segmented button', { hasText: '极简同色' }).click();
  const monoAttr = await page.evaluate(() =>
    document.documentElement.getAttribute('data-icon-style')
  );
  if (monoAttr !== 'monochrome') {
    recordIssue('1440/icon-style-monochrome', `切换极简同色失败，data-icon-style=${monoAttr}`);
  } else {
    await page.click('button[aria-label="关闭设置"]');
    await page.waitForTimeout(320);
    await maybeShot(page, '01d-desktop-1440-monochrome.png');
    await page.click('button[aria-label="打开偏好设置"]');
    await page.waitForSelector('.settings-window');
    await page.waitForTimeout(300);
    await page.locator('.segmented button', { hasText: '原色图标' }).click();
    recordPass('1440/icon-style-monochrome');
  }

  // 自定义 CSS 逃生舱（在「外观与壁纸」内）：展开 <details> -> 注入 -> 断言生效 -> 清空
  await page.locator('.custom-css-details summary').click();
  await page.fill('.custom-css-input', '.wb-shell { --qa-custom-css: 1; }');
  await page.waitForTimeout(80);
  const cssInjected = await page.evaluate(() =>
    document.getElementById('wb-custom-css')?.textContent || ''
  );
  await page.locator('.custom-css-actions button', { hasText: '清空' }).click();
  await page.waitForTimeout(60);
  const cssCleared = await page.evaluate(() =>
    document.getElementById('wb-custom-css')
  );
  if (!cssInjected.includes('--qa-custom-css: 1') || cssCleared !== null) {
    recordIssue('1440/custom-css-injection', `injected=${cssInjected} cleared=${Boolean(cssCleared)}`);
  } else {
    recordPass('1440/custom-css-injection');
  }

  // 「通用」分区校验 4 等分默认搜索引擎胶囊
  const engineCount = await page.locator('.engine-segmented button').count();
  if (engineCount !== 4) {
    recordIssue('1440/engine-segmented-count', `默认搜索引擎胶囊应为 4 个，实际=${engineCount}`);
  } else {
    await page.locator('.engine-segmented button', { hasText: 'Bing' }).click();
    const bingChecked = await page
      .locator('.engine-segmented button', { hasText: 'Bing' })
      .getAttribute('aria-checked');
    await page.locator('.engine-segmented button', { hasText: 'Google' }).click();
    if (bingChecked !== 'true') {
      recordIssue('1440/engine-segmented-switch', `点击 Bing 后 aria-checked=${bingChecked}`);
    } else {
      recordPass('1440/engine-segmented-pills');
    }
  }

  // 「数据与同步」分区校验 Gist 申请指引与抽屉截图
  await page.locator('#settings-sec-sync button', { hasText: '配置' }).click();
  await page.waitForSelector('.guide-toggle');
  await page.locator('.guide-toggle').click();
  await page.waitForTimeout(120);

  await assertStateHealth(page, '1440/settings-full-gist', collector);
  await maybeShot(page, '05-desktop-1440-settings-full.png');
  await page.click('button[aria-label="关闭设置"]');
  await page.waitForTimeout(320);

  // Launchpad 分组切换 + 连续滑动纯白胶囊断言 + 右键菜单防溢出
  await openLaunchpad(page);
  const sliderBefore = await page.evaluate(() => {
    const r = document.querySelector('.group-slider')?.getBoundingClientRect();
    return r ? { x: r.left, w: r.width } : null;
  });
  await page.locator('.group-pill', { hasText: '开发与项目' }).click();
  await page.waitForTimeout(300);
  const sliderAfter = await page.evaluate(() => {
    const r = document.querySelector('.group-slider')?.getBoundingClientRect();
    return r ? { x: r.left, w: r.width } : null;
  });
  if (!sliderBefore || !sliderAfter || sliderAfter.w <= 20 || sliderAfter.x <= sliderBefore.x + 10) {
    recordIssue('1440/group-slider-moves', `分组滑动底托异常: before=${JSON.stringify(sliderBefore)} after=${JSON.stringify(sliderAfter)}`);
  } else {
    recordPass('1440/group-slider-moves');
  }
  await assertStateHealth(page, '1440/group-dev', collector, {
    checkTileLabelNoClip: true,
  });
  await page.locator('.group-pill', { hasText: '开发与项目' }).click({ button: 'right' });
  await page.waitForSelector('.ctx-menu');
  await page.waitForTimeout(240);
  await assertStateHealth(page, '1440/group-context-menu', collector);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(260);

  await page.locator('.group-pill', { hasText: '全部' }).click();
  await page.waitForTimeout(300);
  const lastTile = page.locator('.tile-grid:not([inert]) .tile:not(.tile-add)').last();
  await lastTile.click({ button: 'right' });
  await page.waitForSelector('.ctx-menu');
  await page.waitForTimeout(240);
  await assertStateHealth(page, '1440/tile-context-menu', collector);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(260);
  await closeLaunchpad(page);

  // Layer 0 禅意专注态：校验隐藏搜索框与图标墙 + Esc/Z 往返
  await page.click('.dock-focus-btn');
  await page.waitForSelector('.focus-input');
  await page.waitForTimeout(520);
  // Wave 1: 校验专注态时钟 tabular-nums + 滚轮锁定 + 命令面板 Esc 逐层回退
  const focusTabular = await page.evaluate(() => {
    const el = document.querySelector('.focus-clock-time');
    return {
      spatialLayer: document.documentElement.getAttribute('data-spatial-layer'),
      fontVariantNumeric: el ? getComputedStyle(el).fontVariantNumeric : '',
    };
  });
  if (focusTabular.spatialLayer !== 'focus' || !focusTabular.fontVariantNumeric.includes('tabular-nums')) {
    recordIssue('1440/wave1-focus-tabular-nums', JSON.stringify(focusTabular));
  } else {
    recordPass('1440/wave1-focus-tabular-nums');
  }
  await page.evaluate(() => {
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: 200, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(180);
  const wheelLockedMeta = await page.evaluate(() => ({
    spatialLayer: document.documentElement.getAttribute('data-spatial-layer'),
    bentoCount: document.querySelectorAll('.bento').length,
  }));
  if (wheelLockedMeta.spatialLayer !== 'focus' || wheelLockedMeta.bentoCount !== 0) {
    recordIssue('1440/wave1-focus-wheel-locked', JSON.stringify(wheelLockedMeta));
  } else {
    recordPass('1440/wave1-focus-wheel-locked');
  }
  await page.keyboard.press('Control+k');
  await page.waitForSelector('.palette-input');
  await page.waitForTimeout(160);
  await page.keyboard.press('Escape');
  await page.locator('.palette-input').waitFor({ state: 'detached', timeout: 2000 });
  await page.waitForTimeout(80);
  const afterFirstEsc = await page.evaluate(() => ({
    paletteCount: document.querySelectorAll('.palette-input').length,
    spatialLayer: document.documentElement.getAttribute('data-spatial-layer'),
  }));
  if (afterFirstEsc.paletteCount !== 0 || afterFirstEsc.spatialLayer !== 'focus') {
    recordIssue('1440/wave1-esc-layered-unwind-palette', JSON.stringify(afterFirstEsc));
  } else {
    recordPass('1440/wave1-esc-layered-unwind-palette');
  }
  const topbarInFocus = await page.evaluate(() => {
    const r = document.querySelector('.topbar-actions')?.getBoundingClientRect();
    return r ? { left: r.left, top: r.top } : null;
  });
  const zenMinimal = await page.evaluate(() => ({
    hasFocusClock: Boolean(document.querySelector('.focus-clock-time')),
    hasFocusInput: Boolean(document.querySelector('.focus-input')),
    heroSearchCount: document.querySelectorAll('.hero-search-input').length,
    tileGridCount: document.querySelectorAll('.tile-grid').length,
  }));
  if (
    !zenMinimal.hasFocusClock ||
    !zenMinimal.hasFocusInput ||
    zenMinimal.heroSearchCount !== 0 ||
    zenMinimal.tileGridCount !== 0
  ) {
    recordIssue('1440/layer0-zen-minimal', JSON.stringify(zenMinimal));
  } else {
    recordPass('1440/layer0-zen-minimal');
  }
  await page.fill('.focus-input', '完成 Workbench 全自动浏览器巡检');
  await page.keyboard.press('Enter');

  // Layer 0 内置番茄钟：45/25 切换 -> 开始 -> 验证 document.title -> 暂停恢复
  await page.waitForSelector('.pomo-capsule');
  await page.locator('.pomo-preset', { hasText: '45' }).click();
  const pomo45Text = await page.locator('.pomo-toggle').textContent();
  await page.locator('.pomo-preset', { hasText: '25' }).click();
  await page.click('.pomo-toggle');
  await page.waitForTimeout(1250);
  const runningTitle = await page.title();
  const countdownClockMeta = await page.evaluate(() => {
    const el = document.querySelector('.focus-clock-time');
    return {
      text: el?.textContent?.trim() || '',
      hasCountdownClass: Boolean(el?.classList.contains('is-countdown')),
    };
  });
  await page.click('.pomo-toggle');
  await page.waitForTimeout(80);
  const pausedTitle = await page.title();
  if (!countdownClockMeta.hasCountdownClass || !/^24:5[789]$/.test(countdownClockMeta.text)) {
    recordIssue('1440/wave1-clock-morph-countdown', JSON.stringify(countdownClockMeta));
  } else {
    recordPass('1440/wave1-clock-morph-countdown');
  }
  if (
    !pomo45Text?.includes('45:00') ||
    !/^24:5[789] · 专注中 — Workbench$/.test(runningTitle) ||
    pausedTitle !== 'Workbench · 个人工作台'
  ) {
    recordIssue(
      '1440/layer0-pomodoro',
      `pomo45=${pomo45Text?.trim()} running="${runningTitle}" paused="${pausedTitle}"`
    );
  } else {
    recordPass('1440/layer0-pomodoro');
  }

  // Layer 0 键盘闭环：Space 启停番茄钟 + 动态标题同步与还原
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  });
  await page.keyboard.press('Space');
  await page.waitForTimeout(260);
  const spaceRunningCount = await page.locator('.pomo-toggle.running').count();
  const spaceRunningTitle = await page.title();
  await page.keyboard.press('Space');
  await page.waitForTimeout(160);
  const spaceStoppedCount = await page.locator('.pomo-toggle.running').count();
  const spaceStoppedTitle = await page.title();
  if (
    spaceRunningCount !== 1 ||
    !/^2[45]:\d\d · 专注中 — Workbench$/.test(spaceRunningTitle) ||
    spaceStoppedCount !== 0 ||
    spaceStoppedTitle !== 'Workbench · 个人工作台'
  ) {
    recordIssue(
      '1440/layer0-hotkey-space',
      `run=${spaceRunningCount} title="${spaceRunningTitle}" stop=${spaceStoppedCount} stopTitle="${spaceStoppedTitle}"`
    );
  } else {
    recordPass('1440/layer0-hotkey-space');
  }

  await assertStateHealth(page, '1440/layer0-focus', collector);

  // Layer 0 7 轨实录混音台：默认静音收起 -> 展开 7 轨面板 -> 多轨叠加 -> Esc 先关面板不退专注态 -> 暂停/退出自动静音
  await page.waitForSelector('.ambient-bar');
  const ambientInitState = await page.locator('.ambient-bar').getAttribute('data-audio-state');
  if (ambientInitState !== 'off' || (await page.locator('.mixer-popover').count()) !== 0) {
    recordIssue('1440/layer0-ambient-init', `state=${ambientInitState}`);
  } else {
    recordPass('1440/layer0-ambient-init');
  }
  await page.click('.ambient-trigger');
  await page.waitForSelector('.mixer-popover');
  await page.waitForTimeout(220);
  const mixerRows = await page.locator('.mixer-row').count();
  if (mixerRows !== 7) {
    recordIssue('1440/layer0-mixer-open', `混音台应含 7 轨，实际=${mixerRows}`);
  } else {
    recordPass('1440/layer0-mixer-open');
  }
  // Layer 0 声画联动细雨校验：开启雨夜营火后挂载 .wb-rain-canvas
  await page.locator('[data-preset-id="rain-campfire"]').click();
  await page.waitForSelector('.wb-rain-canvas', { timeout: 5000 });
  const rainOnState = await page.locator('.wb-rain-canvas').getAttribute('data-rain-active');
  if (rainOnState !== 'on') {
    recordIssue('1440/layer0-rain-canvas-active', `期望 data-rain-active=on，实际=${rainOnState}`);
  } else {
    recordPass('1440/layer0-rain-canvas-active');
  }

  // Layer 0 一键黄金场景预设微胶囊
  const presetCount = await page.locator('.mixer-preset-pill').count();
  const streamPreset = page.locator('[data-preset-id="mountain-stream"]');
  await streamPreset.click();
  await page.waitForTimeout(260);
  const streamActive = await streamPreset.evaluate((el) =>
    el.classList.contains('active')
  );
  const streamTrackCount = await page
    .locator('.ambient-bar')
    .getAttribute('data-active-tracks');
  if (presetCount !== 3 || !streamActive || streamTrackCount !== '3') {
    recordIssue(
      '1440/layer0-mixer-presets',
      `presetCount=${presetCount} streamActive=${streamActive} tracks=${streamTrackCount}`
    );
  } else {
    recordPass('1440/layer0-mixer-presets');
  }
  await assertStateHealth(page, '1440/layer0-mixer-health', collector);

  // P1-10: 1440x900 混音面板纵向边界与 Toast 零重叠校验
  const mixerBounds1440 = await page.evaluate(() => {
    const pop = document.querySelector('.mixer-popover');
    if (!pop) return { ok: false, reason: 'missing' };
    const r = pop.getBoundingClientRect();
    const toast = document.querySelector('.wb-toast');
    let overlapsToast = false;
    if (toast) {
      const tr = toast.getBoundingClientRect();
      overlapsToast =
        r.left < tr.right && r.right > tr.left && r.top < tr.bottom && r.bottom > tr.top;
    }
    return {
      ok: r.top >= -1 && r.bottom <= window.innerHeight + 1 && !overlapsToast,
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      vh: window.innerHeight,
      overlapsToast,
    };
  });
  if (!mixerBounds1440.ok) {
    recordIssue('1440/layer0-mixer-bounds', JSON.stringify(mixerBounds1440));
  } else {
    recordPass('1440/layer0-mixer-bounds');
  }

  // Layer 0 多轨手动切换（先点一键清空，再逐轨叠加验证）
  await page.click('.mixer-clear-btn');
  await page.waitForTimeout(140);
  await page.locator('.mixer-toggle', { hasText: '小雨' }).click();
  await page.waitForTimeout(180);
  await page.locator('.mixer-toggle', { hasText: '篝火' }).click();
  await page.waitForTimeout(260);
  const activeTracksAttr = await page.locator('.ambient-bar').getAttribute('data-active-tracks');
  if (activeTracksAttr !== '2') {
    recordIssue('1440/layer0-mixer-multitrack', `期望选中 2 轨，实际=${activeTracksAttr}`);
  } else {
    recordPass('1440/layer0-mixer-multitrack');
  }
  await page.keyboard.press('Escape');
  await page.locator('.mixer-popover').waitFor({ state: 'detached' });
  if ((await page.locator('.mixer-popover').count()) !== 0 || (await page.locator('.focus-input').count()) === 0) {
    recordIssue('1440/layer0-mixer-esc', '按 Esc 应先收起混音面板且留在 Layer 0');
  } else {
    recordPass('1440/layer0-mixer-esc');
  }
  // 键盘 M 一键静音/恢复切换（无报错、状态正确切换）
  const beforeM = await page.locator('.ambient-bar').getAttribute('data-audio-state');
  await page.keyboard.press('m');
  await page.waitForTimeout(220);
  const afterFirstM = await page.locator('.ambient-bar').getAttribute('data-audio-state');
  if (beforeM === 'playing' && afterFirstM !== 'off') {
    recordIssue('1440/layer0-hotkey-m', `before=${beforeM} after=${afterFirstM}`);
  } else if (beforeM === 'off' && afterFirstM !== 'playing' && afterFirstM !== 'off') {
    recordIssue('1440/layer0-hotkey-m', `unexpected state=${afterFirstM}`);
  } else {
    recordPass('1440/layer0-hotkey-m');
  }
  // 暂停番茄钟时自动淡出静音
  await page.click('.pomo-toggle');
  await page.waitForTimeout(120);
  await page.click('.pomo-toggle');
  await page.waitForTimeout(140);
  const mutedAfterPause = await page.locator('.ambient-bar').getAttribute('data-audio-state');
  if (mutedAfterPause !== 'off') {
    recordIssue('1440/layer0-ambient-pomo-mute', `暂停番茄钟后应自动静音，实际=${mutedAfterPause}`);
  } else {
    recordPass('1440/layer0-ambient-pomo-mute');
  }
  // 退出 Layer 0 再进入应保持静音
  await page.keyboard.press('Escape');
  await page.waitForSelector('.clock-time');
  await page.waitForTimeout(450);
  await page.keyboard.press('z');
  await page.waitForSelector('.ambient-bar');
  await page.waitForTimeout(200);
  const mutedAfterReenter = await page.locator('.ambient-bar').getAttribute('data-audio-state');
  if (mutedAfterReenter !== 'off') {
    recordIssue('1440/layer0-ambient-exit-mute', `退出重进 Layer 0 应保持静音，实际=${mutedAfterReenter}`);
  } else {
    recordPass('1440/layer0-ambient-exit-mute');
  }
  // 清理测试所选音轨保持后续干净
  await page.click('.ambient-trigger');
  await page.waitForSelector('.mixer-clear-btn');
  await page.click('.mixer-clear-btn');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(180);
  await assertStateHealth(page, '1440/layer0-ambient-health', collector);
  await maybeShot(page, '06-desktop-1440-layer0-focus.png');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.clock-time');
  await page.waitForTimeout(480);
  if (!topbarInFocus || topbarInFocus.left < 1000) {
    recordIssue('1440/topbar-pinned-no-jump', JSON.stringify({ topbarInFocus }));
  } else {
    recordPass('1440/topbar-pinned-no-jump');
  }
  if ((await page.locator('.wb-rain-canvas').count()) !== 0) {
    recordIssue('1440/layer0-rain-canvas-unmount', '退出专注态后 .wb-rain-canvas 应彻底卸载');
  } else {
    recordPass('1440/layer0-rain-canvas-unmount');
  }
  recordPass('1440/layer0-btn-and-esc');

  await page.keyboard.press('z');
  await page.waitForSelector('.focus-input');
  await page.waitForTimeout(500);
  await page.keyboard.press('z');
  await page.waitForSelector('.clock-time');
  await page.waitForTimeout(520);
  recordPass('1440/layer0-hotkey-z');

  // Wave 1: 滚轮防误触阈值(>80px 下滚进仪表盘，450ms 冷却防连跳，到顶 <-40px 上滚回玄关)
  await page.evaluate(() => {
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: 40, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(80);
  const stayFoyer = await page.evaluate(() => document.documentElement.getAttribute('data-spatial-layer'));
  await page.evaluate(() => {
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: 60, bubbles: true, cancelable: true }));
  });
  await page.waitForSelector('.bento', { timeout: 4000 });
  const enteredDash = await page.evaluate(() => document.documentElement.getAttribute('data-spatial-layer'));
  // 冷却期内上滚不应立即跳回
  await page.evaluate(() => {
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(100);
  const cooldownStayedDash = await page.evaluate(() => document.documentElement.getAttribute('data-spatial-layer'));
  await page.waitForTimeout(420);
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: -60, bubbles: true, cancelable: true }));
  });
  await page.waitForSelector('.clock-time', { timeout: 4000 });
  const returnedFoyer = await page.evaluate(() => document.documentElement.getAttribute('data-spatial-layer'));
  await page.waitForTimeout(500);
  if (
    stayFoyer !== 'foyer' ||
    enteredDash !== 'dashboard' ||
    cooldownStayedDash !== 'dashboard' ||
    returnedFoyer !== 'foyer'
  ) {
    recordIssue(
      '1440/wave1-wheel-foyer-dashboard',
      JSON.stringify({ stayFoyer, enteredDash, cooldownStayedDash, returnedFoyer })
    );
  } else {
    recordPass('1440/wave1-wheel-foyer-dashboard');
  }

  // Layer 2 Bento 工作台（通过 Dock 入口切换 + 验证顶部返回桌面微按钮与三栏等高对齐）
  await page.click('.dock-workspace-btn');
  await page.waitForSelector('.bento');
  await page.waitForTimeout(560);
  const wsHomeBtn = await page.locator('button[aria-label="返回启动页"]').count();
  if (wsHomeBtn !== 1) {
    recordIssue('1440/switcher-fixed-position', `工作台右上角应显示返回桌面微按钮，实际=${wsHomeBtn}`);
  } else {
    recordPass('1440/switcher-fixed-position');
  }
  const wsView = await page.evaluate(() => document.documentElement.getAttribute('data-view'));
  const wsMetaColor = await page.evaluate(() =>
    document.querySelector('meta[name="theme-color"]')?.getAttribute('content') || ''
  );
  if (wsView !== 'workspace') {
    recordIssue('1440/view-attr-workspace', `工作台 data-view 应为 workspace，实际=${wsView}`);
  } else {
    recordPass('1440/view-attr-workspace');
  }
  if (wsMetaColor !== '#f3f6fb') {
    recordIssue('1440/theme-color-workspace', `工作台 theme-color 应为 #f3f6fb，实际=${wsMetaColor}`);
  } else {
    recordPass('1440/theme-color-workspace');
  }
  await assertStateHealth(page, '1440/layer2-bento-atmosphere', collector, {
    checkBentoRowAlign: true,
    checkBentoSingleScreen: true,
  });
  await maybeShot(page, '07-desktop-1440-bento-atmosphere.png');

  // 本地服务存活点样式与刷新校验（仅本地地址显示 6px 圆点，dist-web 零报错）
  const dotMeta = await page.evaluate(() => {
    const tiles = [...document.querySelectorAll('.service-tile')];
    const dots = tiles
      .filter((el) => el.querySelector('.service-status-dot'))
      .map((el) => el.querySelector('.service-name')?.textContent?.trim() || '');
    const firstDot = document.querySelector('.service-status-dot')?.getBoundingClientRect();
    return {
      dots,
      w: firstDot?.width || 0,
      h: firstDot?.height || 0,
    };
  });
  if (
    dotMeta.dots.length !== 2 ||
    !dotMeta.dots.includes('PeakTome') ||
    !dotMeta.dots.includes('SupportOps-Agent') ||
    Math.abs(dotMeta.w - 6) > 1 ||
    Math.abs(dotMeta.h - 6) > 1
  ) {
    recordIssue('1440/layer2-service-dots', JSON.stringify(dotMeta));
  } else {
    recordPass('1440/layer2-service-dots');
  }
  await page.click('button[aria-label="刷新本地服务状态"]');
  await page.waitForTimeout(180);
  await assertStateHealth(page, '1440/layer2-service-refresh', collector);

  // GitHub 14 天活跃微热力条（mock API 响应，校验 14 格渲染且不破坏三栏底边齐整度）
  const mockNowIso = new Date().toISOString();
  await page.route('https://api.github.com/users/exfutrix/events/public*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { type: 'PushEvent', created_at: mockNowIso, payload: { size: 3 } },
      ]),
    });
  });
  await page.click('button[aria-label="打开偏好设置"]');
  await page.waitForSelector('#gh-username');
  await page.fill('#gh-username', 'exfutrix');
  await page.locator('#gh-username').blur();
  await page.click('button[aria-label="关闭设置"]');
  await page.waitForSelector('.gh-heatmap');
  await page.waitForTimeout(220);
  const ghCellCount = await page.locator('.gh-cell').count();
  if (ghCellCount !== 14) {
    recordIssue('1440/layer2-github-heatmap', `热力条应为 14 格，实际=${ghCellCount}`);
  } else {
    recordPass('1440/layer2-github-heatmap');
  }
  await assertStateHealth(page, '1440/layer2-bento-with-heatmap', collector, {
    checkBentoRowAlign: true,
    checkBentoSingleScreen: true,
  });
  // 清理 mock 用户名保持后续巡检干净
  await page.click('button[aria-label="打开偏好设置"]');
  await page.waitForSelector('#gh-username');
  await page.fill('#gh-username', '');
  await page.locator('#gh-username').blur();
  await page.click('button[aria-label="关闭设置"]');
  await page.waitForTimeout(200);
  await page.unroute('https://api.github.com/users/exfutrix/events/public*');

  // 待办输入框默认隐藏 -> + 展开 -> Enter 添加 -> Esc 收起 -> 勾选删除
  const todoHiddenCount = await page.locator('.todo-input').count();
  if (todoHiddenCount !== 0) {
    recordIssue('1440/layer2-todo-hidden', `待办输入框应默认隐藏，实际=${todoHiddenCount}`);
  } else {
    recordPass('1440/layer2-todo-hidden');
  }
  await page.click('button[aria-label="添加待办"]');
  await page.waitForSelector('.todo-input');
  await page.fill('.todo-input', 'QA 临时验证待办');
  await page.locator('.todo-input').press('Enter');
  const todoRow = page.locator('.todo-item', { hasText: 'QA 临时验证待办' });
  await todoRow.waitFor();
  await page.locator('.todo-input').press('Escape');
  await page.waitForTimeout(220);
  if ((await page.locator('.todo-input').count()) !== 0) {
    recordIssue('1440/layer2-todo-esc-close', '按 Esc 后待办输入框未收起');
  } else {
    recordPass('1440/layer2-todo-esc-close');
  }
  await todoRow.locator('.todo-check').click();
  await assertStateHealth(page, '1440/layer2-todo-added', collector, {
    checkBentoRowAlign: true,
  });
  await todoRow.hover();
  await todoRow.locator('.row-del').click();
  recordPass('1440/layer2-todo-crud');

  // 片段表单默认隐藏 -> + 展开新增 -> 整行点击复制 -> 分类筛选 -> 悬停删除
  const snHiddenCount = await page.locator('.snippet-cmd-in').count();
  if (snHiddenCount !== 0) {
    recordIssue('1440/layer2-snippet-hidden', `片段表单应默认隐藏，实际=${snHiddenCount}`);
  } else {
    recordPass('1440/layer2-snippet-hidden');
  }
  await page.click('button[aria-label="新增片段"]');
  await page.waitForSelector('.snippet-cmd-in');
  await page.fill('.snippet-label-in', 'QA 片段');
  await page.fill('.snippet-cmd-in', 'npm run qa');
  await page.locator('.snippet-cmd-in').press('Enter');
  const snRow = page.locator('.snippet-row', { hasText: 'QA 片段' });
  await snRow.waitFor();
  await snRow.locator('.snippet-copy-hit').click();
  await snRow.locator('.copied-badge').waitFor();
  recordPass('1440/layer2-snippet-row-copy');

  await page.locator('.filter-pill', { hasText: 'Prompt' }).click();
  await page.waitForTimeout(120);
  const promptFilterOk =
    (await page.locator('.snippet-row', { hasText: '代码审阅 Prompt' }).count()) > 0 &&
    (await page.locator('.snippet-row', { hasText: 'QA 片段' }).count()) === 0;
  if (!promptFilterOk) {
    recordIssue('1440/layer2-snippet-filter', 'Prompt 筛选未正确过滤命令片段');
  } else {
    recordPass('1440/layer2-snippet-filter');
  }
  await page.locator('.filter-pill', { hasText: '全部' }).click();
  await snRow.waitFor();
  await snRow.hover();
  await snRow.locator('button[title="删除片段"]').click();
  recordPass('1440/layer2-snippet-crud');

  // Scratchpad 输入防抖持久化与刷新恢复校验
  const scratchEl = page.locator('.scratchpad-input');
  await scratchEl.fill('QA 草稿持久化验证 2026');
  await scratchEl.blur();
  await page.waitForTimeout(180);
  const copyBtnDisabled = await page.locator('button[aria-label="复制草稿"]').isDisabled();
  if (copyBtnDisabled) {
    recordIssue('1440/layer2-scratchpad-copy-btn', '草稿非空时复制按钮应启用');
  }
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.bento');
  const restoredScratch = await page.locator('.scratchpad-input').inputValue();
  if (restoredScratch !== 'QA 草稿持久化验证 2026') {
    recordIssue('1440/layer2-scratchpad-persist', `刷新后草稿内容不符: ${restoredScratch}`);
  } else {
    recordPass('1440/layer2-scratchpad-persist');
  }
  await page.locator('.scratchpad-input').fill('');
  await page.locator('.scratchpad-input').blur();
  await page.waitForTimeout(180);

  // 暗色主题下验证 Bento 工作台
  await page.click('button[aria-label="打开偏好设置"]');
  await page.waitForTimeout(300);
  await page.locator('.theme-card', { hasText: '深邃工作室' }).click();
  await page.click('button[aria-label="关闭设置"]');
  await page.waitForTimeout(320);
  await assertStateHealth(page, '1440/layer2-bento-dark', collector, {
    checkBentoRowAlign: true,
    checkBentoSingleScreen: true,
  });
  await maybeShot(page, '08-desktop-1440-bento-dark.png');

  // Layer 2 Spotlight 浮层：空态仅展示纯白悬浮胶囊 -> 输入后展开精简下拉
  await page.keyboard.press('Control+k');
  await page.waitForSelector('.spotlight-capsule');
  await page.waitForTimeout(280);
  const spotlightEmpty = await page.evaluate(() => ({
    dropdownCount: document.querySelectorAll('.search-dropdown').length,
    footerCount: document.querySelectorAll('.palette-footer').length,
  }));
  if (spotlightEmpty.dropdownCount !== 0 || spotlightEmpty.footerCount !== 0) {
    recordIssue('1440/spotlight-empty', JSON.stringify(spotlightEmpty));
  } else {
    recordPass('1440/spotlight-empty');
  }

  const paletteCases = [
    { q: 'bz', expectText: '哔哩哔哩' },
    { q: 'pt', expectText: 'PeakTome' },
    { q: '128*64', expectText: '= 8192' },
    { q: 'gh test', expectText: 'GitHub' },
    { q: '>', expectText: '立即同步云端' },
  ];

  for (const tc of paletteCases) {
    await page.fill('.palette-input', tc.q);
    await page.waitForTimeout(60);
    const listText = await page.locator('#palette-listbox').textContent();
    if (!listText?.includes(tc.expectText)) {
      recordIssue(`1440/palette-${tc.q}`, `输入 "${tc.q}" 未命中 "${tc.expectText}"`);
    } else {
      recordPass(`1440/palette-${tc.q}`);
    }
    if (tc.q === 'pt') {
      await page.waitForTimeout(240);
      await maybeShot(page, '09-desktop-1440-palette-dark.png');
    }
  }

  // 上下方向键切换 aria-activedescendant
  await page.fill('.palette-input', '>');
  const firstDesc = await page
    .locator('.palette-input')
    .getAttribute('aria-activedescendant');
  await page.keyboard.press('ArrowDown');
  const secondDesc = await page
    .locator('.palette-input')
    .getAttribute('aria-activedescendant');
  if (!firstDesc || !secondDesc || firstDesc === secondDesc) {
    recordIssue('1440/palette-arrows', `方向键未更新 aria-activedescendant (${firstDesc} -> ${secondDesc})`);
  } else {
    recordPass('1440/palette-arrows');
  }
  await assertStateHealth(page, '1440/palette-commands', collector);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // 切回启动页，测试弹窗 & 文件夹弹窗
  await page.click('button[aria-label="返回启动页"]');
  await page.waitForSelector('.clock-time');
  await page.waitForTimeout(480);
  const backView = await page.evaluate(() => document.documentElement.getAttribute('data-view'));
  if (backView !== 'launcher') {
    recordIssue('1440/view-attr-launcher', `返回启动页 data-view 应为 launcher，实际=${backView}`);
  } else {
    recordPass('1440/view-attr-launcher');
  }

  // 设置按钮全场景命中测试（elementFromPoint + 真实点击开合）
  const verifySettingsHitAndOpen = async (tag) => {
    const hit = await page.evaluate(() => {
      const btn = document.querySelector('button[aria-label="打开偏好设置"]');
      if (!btn) return { ok: false, reason: 'missing-btn' };
      const r = btn.getBoundingClientRect();
      const topEl = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const ok = Boolean(topEl && (topEl === btn || btn.contains(topEl)));
      return {
        ok,
        hitTag: topEl?.tagName || 'NONE',
        hitClass: topEl instanceof HTMLElement ? topEl.className : '',
      };
    });
    if (!hit.ok) {
      recordIssue(`${tag}-settings-hit`, JSON.stringify(hit));
      return;
    }
    await page.click('button[aria-label="打开偏好设置"]');
    await page.waitForSelector('.settings-window', { timeout: 4000 });
    await page.click('button[aria-label="关闭设置"]');
    await page.waitForTimeout(80);
    recordPass(`${tag}-settings-hit`);
  };
  await verifySettingsHitAndOpen('1440/launcher');
  await page.click('.dock-workspace-btn');
  await page.waitForSelector('.bento');
  await verifySettingsHitAndOpen('1440/workspace-immediate');
  await page.waitForTimeout(320);
  await verifySettingsHitAndOpen('1440/workspace-settled');
  // 修改里程碑弹窗（位于工作台 Bento 卡片）
  await page.click('.milestone-edit-btn');
  await page.waitForSelector('#milestone-modal-title');
  await page.waitForTimeout(280);
  await assertStateHealth(page, '1440/milestone-modal', collector);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(260);
  await page.keyboard.press('z');
  await page.waitForSelector('.focus-input');
  await verifySettingsHitAndOpen('1440/focus');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.clock-time');
  await page.waitForTimeout(160);

  // + 添加快捷方式弹窗（在 Launchpad 内打开）-> 展开更多选项 -> 切换图标模式
  await openLaunchpad(page);
  await page.click('.tile-grid:not([inert]) .tile-add');
  await page.waitForSelector('#shortcut-modal-title');
  await page.waitForTimeout(280);
  await page.click('.more-toggle');
  await page.waitForSelector('.more-panel');
  for (const mode of ['auto', 'cover', 'badge']) {
    await page.selectOption('#sc-icon-mode', mode);
  }
  await assertStateHealth(page, '1440/shortcut-modal-expanded-dark', collector);
  await maybeShot(page, '10-desktop-1440-shortcut-modal-dark.png');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await closeLaunchpad(page);

  // 模拟旧版脏数据（PeakTome/SupportOps 改为 auto + 无 builtinIcon + 旧 ID）验证自动恢复锁定
  await page.evaluate(() => {
    localStorage.setItem('workbench_icon_fix_v2', '1');
    localStorage.removeItem('workbench_icon_fix_v3');
    const raw = localStorage.getItem('workbench_state_v3');
    if (!raw) return;
    const st = JSON.parse(raw);
    for (const sc of st.shortcuts) {
      if (sc.title === 'PeakTome') {
        sc.id = 'legacy-pt';
        sc.iconMode = 'auto';
        delete sc.builtinIcon;
      } else if (sc.title === 'SupportOps-Agent') {
        sc.id = 'legacy-so';
        sc.iconMode = 'auto';
        delete sc.builtinIcon;
      }
    }
    localStorage.setItem('workbench_state_v3', JSON.stringify(st));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.clock-time');
  await checkExclusiveIcons('1440/exclusive-icons-legacy-recovered');

  // 写入测试文件夹验证 FolderPopover 渲染与交互
  await page.evaluate(() => {
    const raw = localStorage.getItem('workbench_state_v3');
    if (!raw) return;
    const st = JSON.parse(raw);
    st.folders = [{ id: 'fld-qa', groupId: 'ai', name: 'AI 工具集', order: 0 }];
    for (const sc of st.shortcuts) {
      if (sc.id === 'sc-chatgpt' || sc.id === 'sc-claude') sc.folderId = 'fld-qa';
    }
    localStorage.setItem('workbench_state_v3', JSON.stringify(st));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.clock-time');
  await openLaunchpad(page);
  await page.waitForSelector('.tile-folder');
  // 盲操 Alt+1 直接展开第 1 个条目（文件夹 fld-qa）
  await page.keyboard.press('Alt+1');
  await page.waitForSelector('.folder-dialog');
  await page.waitForTimeout(260);
  recordPass('1440/alt-1-opens-folder');
  await assertStateHealth(page, '1440/folder-popover', collector);
  await maybeShot(page, '11-desktop-1440-folder-popover.png');
  await page.keyboard.press('Escape');
  await closeLaunchpad(page);

  await context.close();
}

async function runLaptop1280Matrix(browser) {
  console.log('\n=== 2. 笔记本高缩放视口 1280×720 重点巡检 ===');
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
  });
  const page = await context.newPage();
  const collector = attachErrorCollectors(page);

  await page.goto(WEB_URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('.clock-time');
  await assertStateHealth(page, '1280/layer1', collector);
  await maybeShot(page, '12a-laptop-1280-layer1.png');
  await openLaunchpad(page);
  await assertStateHealth(page, '1280/launchpad', collector, {
    checkTileLabelNoClip: true,
  });
  await closeLaunchpad(page);

  // 1280x720 下专注态与 7 轨混音面板零溢出
  await page.keyboard.press('z');
  await page.waitForSelector('.ambient-bar');
  await page.click('.ambient-trigger');
  await page.waitForSelector('.mixer-popover');
  await page.waitForTimeout(240);
  await assertStateHealth(page, '1280/layer0-ambient', collector);

  // P1-10: 1280x720 混音面板纵向边界断言（绝不裁切底边）
  const mixerBounds1280 = await page.evaluate(() => {
    const pop = document.querySelector('.mixer-popover');
    if (!pop) return { ok: false, reason: 'missing' };
    const r = pop.getBoundingClientRect();
    return {
      ok: r.top >= -1 && r.bottom <= window.innerHeight + 1,
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      vh: window.innerHeight,
    };
  });
  if (!mixerBounds1280.ok) {
    recordIssue('1280/layer0-mixer-bounds', JSON.stringify(mixerBounds1280));
  } else {
    recordPass('1280/layer0-mixer-bounds');
  }

  // P1-10: 中文输入法 isComposing 守卫（合成态按 Esc 不退出专注态）
  await page.locator('.focus-input').focus();
  await page.evaluate(() => {
    const input = document.querySelector('.focus-input');
    input?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, isComposing: true })
    );
  });
  await page.waitForTimeout(80);
  if ((await page.locator('.focus-input').count()) === 0) {
    recordIssue('1280/ime-composing-guard', '合成态 Escape 不应退出专注态');
  } else {
    recordPass('1280/ime-composing-guard');
  }
  await page.locator('.focus-input').blur();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(180);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.clock-time');
  await page.waitForTimeout(350);

  // 重点：1280x720 下展开「更多选项」，校验底栏取消/添加完全在视口内
  await openLaunchpad(page);
  await page.click('.tile-grid:not([inert]) .tile-add');
  await page.waitForSelector('#shortcut-modal-title');
  await page.waitForTimeout(280);
  await page.click('.more-toggle');
  await page.waitForSelector('.more-panel');
  await assertStateHealth(page, '1280/shortcut-modal-expanded', collector);
  await maybeShot(page, '12-laptop-1280-shortcut-modal-expanded.png');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await closeLaunchpad(page);

  // Bento 工作台等高对齐
  await page.click('.dock-workspace-btn');
  await page.waitForSelector('.bento');
  await page.waitForTimeout(480);
  await assertStateHealth(page, '1280/layer2-bento', collector, {
    checkBentoRowAlign: true,
  });

  // 右侧设置抽屉「数据与同步」+ Gist 指引
  await page.click('button[aria-label="打开偏好设置"]');
  await page.waitForSelector('.settings-window');
  await page.locator('#settings-sec-sync button', { hasText: '配置' }).click();
  await page.waitForSelector('.guide-toggle');
  await page.locator('.guide-toggle').click();
  await assertStateHealth(page, '1280/settings-full', collector);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // 命令面板
  await page.keyboard.press('Control+k');
  await page.waitForSelector('.palette-input');
  await page.waitForTimeout(280);
  await page.fill('.palette-input', 'bz');
  await page.waitForTimeout(240);
  await assertStateHealth(page, '1280/command-palette', collector);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  await context.close();
}

async function runMobile390Matrix(browser) {
  console.log('\n=== 3. 窄屏视口 390×844 移动端巡检 ===');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  const collector = attachErrorCollectors(page);

  await page.goto(WEB_URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('.clock-time');
  await assertStateHealth(page, '390/layer1', collector);
  await maybeShot(page, '13-mobile-390-layer1.png');
  await openLaunchpad(page);
  await assertStateHealth(page, '390/launchpad', collector);
  await closeLaunchpad(page);

  // 390x844 下专注态与 7 轨混音面板零溢出
  await page.keyboard.press('z');
  await page.waitForSelector('.ambient-bar');
  await page.click('.ambient-trigger');
  await page.waitForSelector('.mixer-popover');
  await page.waitForTimeout(240);
  await assertStateHealth(page, '390/layer0-ambient', collector);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(180);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.clock-time');
  await page.waitForTimeout(350);

  await openLaunchpad(page);
  await page.click('.tile-grid:not([inert]) .tile-add');
  await page.waitForSelector('#shortcut-modal-title');
  await page.waitForTimeout(280);
  await page.click('.more-toggle');
  await assertStateHealth(page, '390/shortcut-modal-expanded', collector);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await closeLaunchpad(page);

  await page.click('.dock-workspace-btn');
  await page.waitForSelector('.bento');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(480);
  await assertStateHealth(page, '390/layer2-bento', collector);
  await maybeShot(page, '14-mobile-390-bento.png');

  await page.keyboard.press('Control+k');
  await page.waitForSelector('.palette-input');
  await page.waitForTimeout(280);
  await assertStateHealth(page, '390/command-palette', collector);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  await page.click('button[aria-label="打开偏好设置"]');
  await page.waitForSelector('.settings-window');
  await page.locator('#settings-sec-sync button', { hasText: '配置' }).click();
  await page.waitForSelector('.guide-toggle');
  await assertStateHealth(page, '390/settings-full', collector);

  await context.close();
}

async function runExtensionPagesAudit(browser) {
  console.log('\n=== 4. MV3 扩展页面布局巡检（popup.html & sidepanel.html） ===');

  // 4A. popup.html (360×520) — 注入模拟 chrome.tabs 返回含 q= 的搜索页以覆盖 %s 识别 UI
  {
    const context = await browser.newContext({ viewport: { width: 360, height: 520 } });
    const page = await context.newPage();
    const collector = attachErrorCollectors(page);
    await page.addInitScript(() => {
      window.chrome = {
        runtime: { id: '' },
        tabs: {
          query: async () => [
            {
              id: 101,
              windowId: 1,
              title: 'svelte 5 - GitHub Search',
              url: 'https://github.com/search?q=svelte+5',
            },
          ],
        },
        sidePanel: { open: async () => {} },
      };
    });
    await page.goto(`${MV3_URL}popup.html`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#pop-title');
    const hasTpl = await page.locator('.tpl-toggle').isVisible();
    if (!hasTpl) {
      recordIssue('mv3/popup-template', '搜索页 URL 未触发 %s 快捷搜索识别提示');
    } else {
      recordPass('mv3/popup-template-detected');
    }
    await assertStateHealth(page, 'mv3/popup-360x520', collector);
    await maybeShot(page, '15-mv3-popup-360.png');
    await context.close();
  }

  // 4B. sidepanel.html 未授权状态 (390×844)
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const collector = attachErrorCollectors(page);
    await page.addInitScript(() => {
      window.chrome = {
        runtime: { id: '' },
        permissions: {
          contains: async () => false,
          request: async () => true,
        },
      };
    });
    await page.goto(`${MV3_URL}sidepanel.html`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.perm-card');
    await assertStateHealth(page, 'mv3/sidepanel-unauth-390', collector);
    await maybeShot(page, '16-mv3-sidepanel-unauth.png');
    await context.close();
  }

  // 4C. sidepanel.html 已授权状态 (390×844)：整理标签 + 待办焦点 + 常用片段
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const collector = attachErrorCollectors(page);
    await page.addInitScript(() => {
      const mockTabs = [
        { id: 1, windowId: 1, title: 'Svelte 5 Runes Documentation', url: 'https://svelte.dev/docs/svelte/what-are-runes' },
        { id: 2, windowId: 1, title: 'WXT — Next-gen Web Extension Framework', url: 'https://wxt.dev/guide/essentials/entrypoints.html' },
        { id: 3, windowId: 1, title: 'GitHub - exfutrix/PeakTome', url: 'https://github.com/exfutrix/PeakTome' },
        { id: 4, windowId: 1, title: '哔哩哔哩 (゜-゜)つロ 干杯~-bilibili', url: 'https://www.bilibili.com/video/BV1xx411c7mD' },
      ];
      window.chrome = {
        runtime: { id: '' },
        permissions: { contains: async () => true, request: async () => true },
        tabs: {
          query: async () => mockTabs,
          remove: async () => {},
          onCreated: { addListener: () => {} },
          onRemoved: { addListener: () => {} },
          onUpdated: { addListener: () => {} },
          onMoved: { addListener: () => {} },
        },
      };
    });
    await page.goto(`${MV3_URL}sidepanel.html`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.tab-list');

    // 点击 + Shift 连续多选
    const rows = page.locator('.tab-select-btn');
    await rows.nth(0).click();
    await rows.nth(2).click({ modifiers: ['Shift'] });
    const archiveText = await page.locator('.archive-controls button').textContent();
    if (!archiveText?.includes('(3)')) {
      recordIssue('mv3/sidepanel-shift-select', `Shift 连续多选异常: ${archiveText}`);
    } else {
      recordPass('mv3/sidepanel-shift-select');
    }
    await assertStateHealth(page, 'mv3/sidepanel-tabs-390', collector);
    await maybeShot(page, '17-mv3-sidepanel-tabs.png');

    // 切换「待办焦点」与「常用片段」
    await page.locator('.sp-tabs button', { hasText: '待办焦点' }).click();
    await assertStateHealth(page, 'mv3/sidepanel-todos-390', collector);

    await page.locator('.sp-tabs button', { hasText: '常用片段' }).click();
    await assertStateHealth(page, 'mv3/sidepanel-snippets-390', collector);
    await maybeShot(page, '18-mv3-sidepanel-snippets.png');
    await context.close();
  }
}

async function runWallpaperLiquidGlassAudit(browser) {
  console.log('\n=== 5. 本地壁纸 + 液态玻璃（Liquid Glass）巡检 ===');
  const tmpDir = SHOTS_DIR || path.join(ROOT, '.qa-tmp-wp');
  fs.mkdirSync(tmpDir, { recursive: true });
  const testPngPath = path.join(tmpDir, '_test-scenic-wallpaper.png');

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const collector = attachErrorCollectors(page);

  try {
    await page.goto(WEB_URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('.clock-time');

    // 在浏览器离屏 Canvas 生成一张低饱和度风景测试图（暮色天空 + 远山 + 湖面倒影）
    const base64Png = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 1600;
      c.height = 1000;
      const ctx = c.getContext('2d');
      const sky = ctx.createLinearGradient(0, 0, 0, 620);
      sky.addColorStop(0, '#4f647d');
      sky.addColorStop(0.45, '#89a1b8');
      sky.addColorStop(0.78, '#c5cfda');
      sky.addColorStop(1, '#dce0e6');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 1600, 1000);

      // 柔和太阳光晕
      const sun = ctx.createRadialGradient(1120, 290, 20, 1120, 290, 340);
      sun.addColorStop(0, 'rgba(248, 240, 224, 0.72)');
      sun.addColorStop(0.4, 'rgba(232, 220, 208, 0.28)');
      sun.addColorStop(1, 'rgba(232, 220, 208, 0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, 1600, 680);

      // 远山层级
      const drawRidge = (pts, color) => {
        ctx.beginPath();
        ctx.moveTo(0, 1000);
        for (const [x, y] of pts) ctx.lineTo(x, y);
        ctx.lineTo(1600, 1000);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
      };
      drawRidge(
        [[0, 540], [180, 460], [390, 510], [640, 415], [880, 485], [1160, 430], [1410, 495], [1600, 445]],
        '#7e93a8'
      );
      drawRidge(
        [[0, 595], [240, 520], [520, 575], [760, 505], [1040, 560], [1290, 490], [1600, 555]],
        '#5b6f84'
      );
      drawRidge(
        [[0, 650], [220, 590], [460, 625], [720, 575], [980, 630], [1340, 580], [1600, 620]],
        '#3d4d5e'
      );

      // 湖面与倒影
      const lake = ctx.createLinearGradient(0, 620, 0, 1000);
      lake.addColorStop(0, '#6a7f94');
      lake.addColorStop(0.5, '#46586c');
      lake.addColorStop(1, '#263342');
      ctx.fillStyle = lake;
      ctx.fillRect(0, 620, 1600, 380);
      ctx.fillStyle = 'rgba(240, 236, 228, 0.14)';
      for (let i = 0; i < 18; i++) {
        const y = 635 + i * 16;
        const w = 260 - i * 8;
        ctx.fillRect(1120 - w / 2, y, Math.max(40, w), 3);
      }
      return c.toDataURL('image/png').split(',')[1];
    });
    fs.writeFileSync(testPngPath, Buffer.from(base64Png, 'base64'));

    // 打开设置上传壁纸
    await page.click('button[aria-label="打开偏好设置"]');
    await page.waitForSelector('.settings-window');
    await page.setInputFiles('.settings-window input[type="file"][accept*="image"]', testPngPath);
    await page.waitForFunction(
      () => document.documentElement.getAttribute('data-wallpaper') === 'on',
      { timeout: 8000 }
    );
    await page.waitForSelector('.wb-wallpaper-img');
    await page.waitForTimeout(300);

    const wpInfo = await page.evaluate(async () => {
      const img = document.querySelector('.wb-wallpaper-img');
      const hasIdb = await new Promise((resolve) => {
        const req = indexedDB.open('workbench-db');
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('wallpapers')) {
            db.close();
            resolve(false);
            return;
          }
          const tx = db.transaction('wallpapers', 'readonly');
          const g = tx.objectStore('wallpapers').get('raw');
          g.onsuccess = () => {
            db.close();
            resolve(Boolean(g.result?.blob));
          };
          g.onerror = () => {
            db.close();
            resolve(false);
          };
        };
        req.onerror = () => resolve(false);
      });
      return {
        complete: Boolean(img && img.complete && img.naturalWidth > 0),
        naturalWidth: img ? img.naturalWidth : 0,
        hasIdb,
      };
    });
    if (!wpInfo.complete || !wpInfo.hasIdb) {
      recordIssue('wp/upload-and-idb', JSON.stringify(wpInfo));
    } else {
      recordPass('wp/upload-and-idb');
    }

    // 校验模糊度(0..32)、亮度(40..120)、暗角压暗(0..45)滑块范围及纹理叠加
    const sliderCheck = await page.evaluate(() => {
      const ranges = Array.from(document.querySelectorAll('.wp-sliders input[type="range"]'));
      return ranges.map((el) => ({ min: el.min, max: el.max }));
    });
    if (
      sliderCheck.length < 3 ||
      sliderCheck[0].max !== '32' ||
      sliderCheck[1].min !== '40' ||
      sliderCheck[1].max !== '120' ||
      sliderCheck[2].max !== '45'
    ) {
      recordIssue('wp/sliders-range', JSON.stringify(sliderCheck));
    } else {
      recordPass('wp/sliders-range');
    }

    // 开启「显示所有设置」校验纹理叠加层
    const showAllWp = page.locator('button[aria-label="显示所有设置"]');
    if ((await showAllWp.getAttribute('aria-checked')) !== 'true') {
      await showAllWp.click();
    }
    await page.selectOption('select[aria-label="壁纸纹理叠加"]', 'grain');
    await page.waitForSelector('.wb-wallpaper-texture[data-texture="grain"]');
    await page.selectOption('select[aria-label="壁纸纹理叠加"]', 'none');
    recordPass('wp/texture-overlay-grain');

    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    // 浅色 · 启动页
    await assertStateHealth(page, 'wp/light-launcher', collector);
    await maybeShot(page, '20-wallpaper-light-launcher.png');
    await openLaunchpad(page);
    await assertStateHealth(page, 'wp/light-launchpad', collector);
    await maybeShot(page, '20b-wallpaper-light-launchpad.png');
    await closeLaunchpad(page);

    // 浅色 · 工作台
    await page.click('.dock-workspace-btn');
    await page.waitForSelector('.bento');
    await page.waitForTimeout(520);
    await assertStateHealth(page, 'wp/light-workspace', collector);
    await maybeShot(page, '21-wallpaper-light-workspace.png');

    // 切换深色主题
    await page.click('button[aria-label="打开偏好设置"]');
    await page.waitForSelector('.settings-window');
    await page.locator('.theme-card', { hasText: '深邃工作室' }).click();
    await page.waitForTimeout(260);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    // 深色 · 工作台
    await assertStateHealth(page, 'wp/dark-workspace', collector);
    await maybeShot(page, '23-wallpaper-dark-workspace.png');

    // 深色 · 启动页
    await page.click('button[aria-label="返回启动页"]');
    await page.waitForSelector('.clock-time');
    await page.waitForTimeout(480);
    await assertStateHealth(page, 'wp/dark-launcher', collector);
    await maybeShot(page, '22-wallpaper-dark-launcher.png');
    await openLaunchpad(page);
    await assertStateHealth(page, 'wp/dark-launchpad', collector);
    await maybeShot(page, '22b-wallpaper-dark-launchpad.png');
    await closeLaunchpad(page);

    // 1280×720 与 390×844 下有壁纸态零溢出
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(260);
    await assertStateHealth(page, 'wp/1280-launcher', collector);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(260);
    await assertStateHealth(page, 'wp/390-launcher', collector);

    // P1-10: 浅色壁纸下打开设置窗口对比度 + 极亮壁纸 data-wallpaper-tone="light" 校验
    const wpTone = await page.evaluate(() =>
      document.documentElement.getAttribute('data-wallpaper-tone')
    );
    if (wpTone !== 'light' && wpTone !== 'dark') {
      recordIssue('wp/tone-attr-set', `期望 light/dark，实际=${wpTone}`);
    } else {
      recordPass('wp/tone-attr-set');
    }

    // 恢复纯光影底并验证 IndexedDB 清空
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.click('button[aria-label="打开偏好设置"]');
    await page.waitForSelector('.settings-window');
    const drawerBgOk = await page.evaluate(() => {
      const dr = document.querySelector('.settings-window');
      if (!dr) return false;
      const bg = getComputedStyle(dr).backgroundColor;
      return bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent';
    });
    if (!drawerBgOk) {
      recordIssue('wp/drawer-surface-opaque', '设置抽屉底色异常透明');
    } else {
      recordPass('wp/drawer-surface-opaque');
    }
    // Wave 2: 极亮雪景/白云壁纸 OKLCH 自适应 + clockZoneLuma > 0.68 暗角守卫 + 刷新 0ms 无闪烁持久化
    const brightPngPath = path.join(tmpDir, '_test-bright-wallpaper.png');
    const darkPngPath = path.join(tmpDir, '_test-dark-wallpaper.png');
    const brightB64 = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 960;
      c.height = 600;
      const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 0, 600);
      g.addColorStop(0, '#eef5fb');
      g.addColorStop(0.55, '#f6f9fc');
      g.addColorStop(1, '#dce7f2');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 960, 600);
      return c.toDataURL('image/png').split(',')[1];
    });
    fs.writeFileSync(brightPngPath, Buffer.from(brightB64, 'base64'));
    await page.setInputFiles('.settings-window input[type="file"][accept*="image"]', brightPngPath);
    await page.waitForFunction(
      () => document.documentElement.getAttribute('data-wallpaper-guard') === 'on',
      { timeout: 6000 }
    );
    await page.waitForTimeout(220);
    const brightMeta = await page.evaluate(async () => {
      const rs = getComputedStyle(document.documentElement);
      const idbMeta = await new Promise((resolve) => {
        const req = indexedDB.open('workbench-db');
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('wallpapers', 'readonly');
          const g = tx.objectStore('wallpapers').get('raw');
          g.onsuccess = () => {
            db.close();
            resolve(g.result?.meta || null);
          };
          g.onerror = () => {
            db.close();
            resolve(null);
          };
        };
        req.onerror = () => resolve(null);
      });
      return {
        hue: rs.getPropertyValue('--wp-hue').trim(),
        chroma: Number(rs.getPropertyValue('--wp-chroma').trim()),
        clockLuma: Number(rs.getPropertyValue('--wp-clock-luma').trim()),
        scrimAlpha: Number(rs.getPropertyValue('--wp-scrim-alpha').trim()),
        guard: document.documentElement.getAttribute('data-wallpaper-guard'),
        idbClockLuma: idbMeta?.clockZoneLuma ?? 0,
      };
    });
    if (
      !brightMeta.hue ||
      brightMeta.chroma < 0.04 ||
      brightMeta.chroma > 0.11 ||
      brightMeta.clockLuma <= 0.68 ||
      brightMeta.scrimAlpha < 0.18 ||
      brightMeta.scrimAlpha > 0.26 ||
      brightMeta.guard !== 'on' ||
      brightMeta.idbClockLuma <= 0.68
    ) {
      recordIssue('wp/wave2-bright-scrim-guard', JSON.stringify(brightMeta));
    } else {
      recordPass('wp/wave2-bright-scrim-guard');
    }

    // 刷新后由 theme-init.js 同步注入（0ms 无闪烁持久化校验）
    await page.reload({ waitUntil: 'domcontentloaded' });
    const reloadedMeta = await page.evaluate(() => {
      const rs = document.documentElement.style;
      return {
        guard: document.documentElement.getAttribute('data-wallpaper-guard'),
        hue: rs.getPropertyValue('--wp-hue').trim(),
        chroma: Number(rs.getPropertyValue('--wp-chroma').trim()),
        scrimAlpha: Number(rs.getPropertyValue('--wp-scrim-alpha').trim()),
      };
    });
    if (
      reloadedMeta.guard !== 'on' ||
      !reloadedMeta.hue ||
      reloadedMeta.chroma < 0.04 ||
      reloadedMeta.scrimAlpha < 0.18
    ) {
      recordIssue('wp/wave2-reload-zero-flash', JSON.stringify(reloadedMeta));
    } else {
      recordPass('wp/wave2-reload-zero-flash');
    }

    // 深色壁纸：无局部暗角守卫、polarity=dark
    await page.waitForSelector('.clock-time');
    await page.click('button[aria-label="打开偏好设置"]');
    await page.waitForSelector('.settings-window');
    const darkB64 = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 960;
      c.height = 600;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#152238';
      ctx.fillRect(0, 0, 960, 600);
      return c.toDataURL('image/png').split(',')[1];
    });
    fs.writeFileSync(darkPngPath, Buffer.from(darkB64, 'base64'));
    await page.setInputFiles('.settings-window input[type="file"][accept*="image"]', darkPngPath);
    await page.waitForFunction(
      () => !document.documentElement.hasAttribute('data-wallpaper-guard'),
      { timeout: 6000 }
    );
    await page.waitForTimeout(200);
    const darkMeta = await page.evaluate(() => ({
      tone: document.documentElement.getAttribute('data-wallpaper-tone'),
      guard: document.documentElement.getAttribute('data-wallpaper-guard'),
      clockLuma: Number(getComputedStyle(document.documentElement).getPropertyValue('--wp-clock-luma').trim()),
      scrimAlpha: Number(getComputedStyle(document.documentElement).getPropertyValue('--wp-scrim-alpha').trim()),
    }));
    if (
      darkMeta.tone !== 'dark' ||
      darkMeta.guard !== null ||
      darkMeta.clockLuma >= 0.5 ||
      darkMeta.scrimAlpha !== 0
    ) {
      recordIssue('wp/wave2-dark-wallpaper-no-scrim', JSON.stringify(darkMeta));
    } else {
      recordPass('wp/wave2-dark-wallpaper-no-scrim');
    }
    if (fs.existsSync(brightPngPath)) fs.unlinkSync(brightPngPath);
    if (fs.existsSync(darkPngPath)) fs.unlinkSync(darkPngPath);

    await page.locator('button', { hasText: '恢复纯光影底' }).click();
    await page.waitForFunction(
      () => !document.documentElement.hasAttribute('data-wallpaper'),
      { timeout: 6000 }
    );
    await page.waitForTimeout(200);
    const cleared = await page.evaluate(async () => {
      const imgCount = document.querySelectorAll('.wb-wallpaper-img').length;
      const hasRaw = await new Promise((resolve) => {
        const req = indexedDB.open('workbench-db');
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('wallpapers')) {
            db.close();
            resolve(false);
            return;
          }
          const tx = db.transaction('wallpapers', 'readonly');
          const g = tx.objectStore('wallpapers').get('raw');
          g.onsuccess = () => {
            db.close();
            resolve(Boolean(g.result));
          };
          g.onerror = () => {
            db.close();
            resolve(false);
          };
        };
        req.onerror = () => resolve(false);
      });
      return { imgCount, hasRaw };
    });
    if (cleared.imgCount !== 0 || cleared.hasRaw) {
      recordIssue('wp/clear-and-idb', JSON.stringify(cleared));
    } else {
      recordPass('wp/clear-and-idb');
    }

    // Phase B: 可选每日在线摄影壁纸 mock 校验（点击「每日摄影」→ 烘焙入 IDB → 左下角署名 → 恢复纯光影底）
    const dailyPngBuf = fs.readFileSync(testPngPath);
    await page.route('https://picsum.photos/v2/list*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { id: '999', author: 'Marcozzolo90', width: 1920, height: 1080 },
        ]),
      });
    });
    await page.route('https://picsum.photos/id/999/1920/1080', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: dailyPngBuf,
      });
    });
    await page.locator('button[role="radio"]', { hasText: '每日摄影' }).click();
    await page.waitForSelector('.wp-credit', { timeout: 8000 });
    const creditText = (await page.locator('.wp-credit').textContent()) || '';
    const dailyActive = await page.evaluate(() =>
      document.documentElement.getAttribute('data-wallpaper') === 'on' &&
      Boolean(document.querySelector('.wb-wallpaper-img'))
    );
    await page.unroute('https://picsum.photos/v2/list*');
    await page.unroute('https://picsum.photos/id/999/1920/1080');
    await page.locator('button', { hasText: '恢复纯光影底' }).click();
    await page.waitForFunction(
      () => !document.documentElement.hasAttribute('data-wallpaper'),
      { timeout: 6000 }
    );
    if (!dailyActive || !creditText.includes('Marcozzolo90')) {
      recordIssue('wp/phaseb-daily-wallpaper-mock', JSON.stringify({ dailyActive, creditText }));
    } else {
      recordPass('wp/phaseb-daily-wallpaper-mock');
    }
  } finally {
    collector.drain('wp/cleanup');
    if (fs.existsSync(testPngPath)) fs.unlinkSync(testPngPath);
    if (!SHOTS_DIR && fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
    await context.close();
  }
}

async function runWave4DashboardAudit(browser) {
  console.log('\n=== 6. Wave 4 第二屏编辑风仪表盘（零首屏请求 + SWR + 红线体积门禁） ===');
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const collector = attachErrorCollectors(page);
  const dashboardRequests = [];
  const mockNowIso = new Date().toISOString();

  try {
    await page.addInitScript(() => {
      if (localStorage.getItem('workbench_state_v3')) return;
      localStorage.setItem(
        'workbench_state_v3',
        JSON.stringify({
          version: 3,
          settings: {
            theme: 'atmosphere',
            activeView: 'launcher',
            focusMode: false,
            githubUsername: 'exfutrix',
            rssFeedUrl: 'https://example.com/feed.xml',
          },
        })
      );
    });
    await page.route('**/*', async (route) => {
      const url = route.request().url();
      if (
        url.includes('api.github.com') ||
        url.includes('example.com/feed.xml') ||
        url.includes('localhost:5173') ||
        url.includes('localhost:8000')
      ) {
        dashboardRequests.push(url);
        if (url.includes('api.github.com')) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify([
              { type: 'PushEvent', created_at: mockNowIso, payload: { size: 4 } },
            ]),
          });
          return;
        }
        if (url.includes('example.com/feed.xml')) {
          await route.fulfill({
            status: 200,
            contentType: 'application/rss+xml',
            body: `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Editorial Weekly</title>
<item><title>Quiet UI Engineering Notes</title><link>https://example.com/post-1</link><pubDate>${mockNowIso}</pubDate></item>
<item><title>Local-first Browser Workspaces</title><link>https://example.com/post-2</link><pubDate>${mockNowIso}</pubDate></item>
</channel></rss>`,
          });
          return;
        }
        await route.abort();
        return;
      }
      await route.continue();
    });

    await page.goto(WEB_URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('.clock-time');
    await page.waitForTimeout(1200);
    const layer0BentoCount = await page.locator('.bento').count();
    if (dashboardRequests.length !== 0 || layer0BentoCount !== 0) {
      recordIssue(
        '1440/wave4-layer0-zero-dashboard-requests',
        `requests=${JSON.stringify(dashboardRequests)} bento=${layer0BentoCount}`
      );
    } else {
      recordPass('1440/wave4-layer0-zero-dashboard-requests');
    }

    // 向下滚轮 > 80px 触发按需挂载仪表盘与后台活数据
    await page.evaluate(() => {
      window.dispatchEvent(new WheelEvent('wheel', { deltaY: 110, bubbles: true, cancelable: true }));
    });
    await page.waitForSelector('.bento', { timeout: 5000 });
    await page.waitForSelector('.gh-heatmap', { timeout: 5000 });
    await page.locator('.editorial-tab', { hasText: '简报' }).click();
    await page.waitForSelector('.briefing-link', { timeout: 5000 });
    const firstFeedTitle = (await page.locator('.briefing-title').first().textContent())?.trim() || '';
    const requestCountAfterEnter = dashboardRequests.length;

    // SWR 校验：刷新回玄关态后再次下滑，缓存瞬显且不破坏红线
    await page.evaluate(() => {
      const raw = localStorage.getItem('workbench_state_v3');
      if (raw) {
        const s = JSON.parse(raw);
        s.settings.activeView = 'launcher';
        localStorage.setItem('workbench_state_v3', JSON.stringify(s));
      }
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.clock-time');
    await page.evaluate(() => {
      window.dispatchEvent(new WheelEvent('wheel', { deltaY: 110, bubbles: true, cancelable: true }));
    });
    await page.waitForSelector('.bento', { timeout: 5000 });
    await page.locator('.editorial-tab', { hasText: '简报' }).click();
    const cachedFeedTitle = (await page.locator('.briefing-title').first().textContent())?.trim() || '';
    if (
      requestCountAfterEnter < 2 ||
      !firstFeedTitle.includes('Quiet UI') ||
      cachedFeedTitle !== firstFeedTitle
    ) {
      recordIssue(
        '1440/wave4-wheel-triggers-dashboard-and-swr',
        JSON.stringify({ requestCountAfterEnter, firstFeedTitle, cachedFeedTitle })
      );
    } else {
      recordPass('1440/wave4-wheel-triggers-dashboard-and-swr');
    }

    // 去卡片化编辑风校验：零未读红点徽章，统一 16px 玻璃卡 + 三栏对齐
    const editorialCheck = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('.bento .card'));
      const badRadii = cards.filter((c) => Math.abs(parseFloat(getComputedStyle(c).borderRadius) - 16) > 1);
      const redBadges = Array.from(document.querySelectorAll('.bento *')).filter((el) => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return (
          r.width > 0 &&
          r.width <= 24 &&
          r.height <= 24 &&
          /rgb\(\s*2[0-5]\d,\s*[0-6]\d,\s*[0-6]\d\)/.test(cs.backgroundColor)
        );
      });
      return {
        cardCount: cards.length,
        badRadiiCount: badRadii.length,
        redBadgeCount: redBadges.length,
      };
    });
    if (
      editorialCheck.cardCount !== 5 ||
      editorialCheck.badRadiiCount !== 0 ||
      editorialCheck.redBadgeCount !== 0
    ) {
      recordIssue('1440/wave4-editorial-no-red-badges', JSON.stringify(editorialCheck));
    } else {
      recordPass('1440/wave4-editorial-no-red-badges');
    }
    await assertStateHealth(page, '1440/wave4-editorial-align', collector, {
      checkBentoRowAlign: true,
      checkBentoSingleScreen: true,
    });
  } finally {
    collector.drain('wave4/cleanup');
    await context.close();
  }

  // 硬门禁：MV3 newtab 首屏主包 gzip 体积严格 <= 72.00 KB
  const newtabHtml = fs.readFileSync(path.join(MV3_DIR, 'newtab.html'), 'utf8');
  const assetRe = /(?:src|href)="([^"]+\.(?:js|css))"/g;
  let match;
  let totalGzBytes = 0;
  let gzNoInitBytes = 0;
  while ((match = assetRe.exec(newtabHtml)) !== null) {
    const rel = match[1].replace(/^\//, '');
    const buf = fs.readFileSync(path.join(MV3_DIR, rel));
    const gz = zlib.gzipSync(buf).length;
    totalGzBytes += gz;
    if (!rel.includes('theme-init')) gzNoInitBytes += gz;
  }
  const totalKb = (totalGzBytes / 1024).toFixed(2);
  const noInitKb = (gzNoInitBytes / 1024).toFixed(2);
  if (totalGzBytes > 72 * 1024) {
    recordIssue(
      'gate/mv3-initial-gzip-under-72kb',
      `首屏主包超标: ${totalKb} KB gz (excl. theme-init: ${noInitKb} KB gz) > 72.00 KB gz`
    );
  } else {
    recordPass(`gate/mv3-initial-gzip-under-72kb (${totalKb} KB gz; excl. theme-init: ${noInitKb} KB gz)`);
  }
}

async function main() {
  if (!fs.existsSync(WEB_DIR)) {
    throw new Error('缺少 dist-web/，请先执行 npm run build:web');
  }
  if (!fs.existsSync(MV3_DIR)) {
    throw new Error('缺少 .output/chrome-mv3/，请先执行 npm run build');
  }

  const executablePath = findBrowserExecutable();
  console.log(`使用浏览器: ${executablePath}`);

  const viteProc = startVitePreview();
  const mv3Server = await startStaticServer(MV3_DIR, MV3_PORT);
  let browser = null;

  try {
    await waitForHttp(WEB_URL);
    await waitForHttp(`${MV3_URL}popup.html`);

    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ['--no-sandbox', '--disable-gpu'],
    });

    await runDesktopFullMatrix(browser);
    await runLaptop1280Matrix(browser);
    await runMobile390Matrix(browser);
    await runExtensionPagesAudit(browser);
    await runWallpaperLiquidGlassAudit(browser);
    await runWave4DashboardAudit(browser);

    console.log('\n==============================');
    console.log(`巡检通过项: ${passedChecks.length}`);
    console.log(`发现问题项: ${issues.length}`);
    if (SHOTS_DIR) console.log(`截图目录: ${SHOTS_DIR}`);
    console.log('==============================');

    if (issues.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    mv3Server.close();
    viteProc.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error('QA 运行异常:', err);
  process.exit(1);
});
