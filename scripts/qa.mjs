import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
      '.card',
      '.more-panel',
      '.popup-shell',
      '.sp-shell',
      '.palette-shell',
      '.spotlight-capsule',
      '.search-dropdown',
      '.ctx-menu',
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

    // 5. 可选：Bento 同行等高对齐校验
    if (options.checkBentoRowAlign) {
      const m = document.querySelector('.card-milestone')?.getBoundingClientRect();
      const t = document.querySelector('.card-todos')?.getBoundingClientRect();
      const s = document.querySelector('.card-snippets')?.getBoundingClientRect();
      const v = document.querySelector('.card-services')?.getBoundingClientRect();
      if (m && t && Math.abs(m.top - t.top) < 4) {
        const diff1 = Math.abs(m.bottom - t.bottom);
        if (diff1 > 2) {
          problems.push(`Bento 第 1 行卡片底边未对齐: diff=${diff1.toFixed(1)}px`);
        }
      }
      if (s && v && Math.abs(s.top - v.top) < 4) {
        const diff2 = Math.abs(s.bottom - v.bottom);
        if (diff2 > 2) {
          problems.push(`Bento 第 2 行卡片底边未对齐: diff=${diff2.toFixed(1)}px`);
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
  await page.waitForSelector('.tile-grid');

  // 初始时钟提示语常态必须隐藏（opacity === 0）
  const restCueOpacity = await page.evaluate(() => {
    const el = document.querySelector('.clock-cue');
    return el ? Number(getComputedStyle(el).opacity) : -1;
  });
  if (restCueOpacity !== 0) {
    recordIssue('1440/clock-rest', `时钟提示语常态应隐藏，实际 opacity=${restCueOpacity}`);
  } else {
    recordPass('1440/clock-rest-hidden');
  }

  // 悬停时钟 -> 提示语显现
  await page.hover('.clock-btn');
  await page.waitForTimeout(220);
  const hoverCueOpacity = await page.evaluate(() => {
    const el = document.querySelector('.clock-cue');
    return el ? Number(getComputedStyle(el).opacity) : -1;
  });
  if (hoverCueOpacity < 0.9) {
    recordIssue('1440/clock-hover', `时钟悬停提示语未显现，实际 opacity=${hoverCueOpacity}`);
  } else {
    recordPass('1440/clock-hover-visible');
  }
  await page.mouse.move(10, 10);

  // 默认旗舰主题 atmosphere 与新 Hero 布局断言
  const layoutMeta = await page.evaluate(() => ({
    theme: document.documentElement.getAttribute('data-theme'),
    view: document.documentElement.getAttribute('data-view'),
    brandCount: document.querySelectorAll('.topbar-brand').length,
    capsuleHeight: document.querySelector('.search-capsule')?.getBoundingClientRect().height || 0,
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
  if (layoutMeta.capsuleHeight < 56 || layoutMeta.capsuleHeight > 60) {
    recordIssue('1440/search-capsule-height', `搜索胶囊高度应为 ~58px，实际=${layoutMeta.capsuleHeight.toFixed(1)}px`);
  } else {
    recordPass('1440/search-capsule-58px');
  }

  await assertStateHealth(page, '1440/layer1-atmosphere', collector, {
    checkTileLabelNoClip: true,
  });
  await maybeShot(page, '01-desktop-1440-atmosphere-layer1.png');

  // ViewSwitcher 纯文字极简校验（零图标、零 1/2 角标）
  const switcherMeta = await page.evaluate(() => ({
    svgCount: document.querySelectorAll('.view-switcher svg').length,
    keyCount: document.querySelectorAll('.view-switcher .tab-key').length,
  }));
  if (switcherMeta.svgCount !== 0 || switcherMeta.keyCount !== 0) {
    recordIssue(
      '1440/view-switcher-pure-text',
      `ViewSwitcher 不应含图标或角标，实际 svg=${switcherMeta.svgCount}, key=${switcherMeta.keyCount}`
    );
  } else {
    recordPass('1440/view-switcher-pure-text');
  }

  // PeakTome 与 SupportOps-Agent 专属内置 SVG 锁定校验（严禁渲染 <img> GitHub 小黑猫）
  const checkExclusiveIcons = async (scope) => {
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
  };
  await checkExclusiveIcons('1440/exclusive-icons-initial');

  // Layer 1 原地搜索完整链路：点击无弹窗 -> 空态无下拉 -> 输入 bz/pt/128*64/> -> Esc 收起
  await page.click('.hero-search-input');
  await page.waitForTimeout(80);
  const focusCheck = await page.evaluate(() => ({
    isFocused: document.activeElement?.classList.contains('hero-search-input'),
    backdropCount: document.querySelectorAll('.palette-backdrop').length,
    dropdownCount: document.querySelectorAll('.search-dropdown').length,
  }));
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
    await page.waitForTimeout(80);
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
  const inlineFirstDesc = await page.locator('.hero-search-input').getAttribute('aria-activedescendant');
  await page.keyboard.press('ArrowDown');
  const inlineSecondDesc = await page.locator('.hero-search-input').getAttribute('aria-activedescendant');
  if (!inlineFirstDesc || !inlineSecondDesc || inlineFirstDesc === inlineSecondDesc) {
    recordIssue('1440/inline-search-arrows', `方向键未更新 aria-activedescendant (${inlineFirstDesc} -> ${inlineSecondDesc})`);
  } else {
    recordPass('1440/inline-search-arrows');
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(60);
  const escCheck = await page.evaluate(() => ({
    val: document.querySelector('.hero-search-input')?.value || '',
    dropdownCount: document.querySelectorAll('.search-dropdown').length,
  }));
  if (escCheck.val !== '' || escCheck.dropdownCount !== 0) {
    recordIssue('1440/inline-search-esc', JSON.stringify(escCheck));
  } else {
    recordPass('1440/inline-search-esc');
  }

  // 搜索胶囊内左侧 + 按钮直接打开「添加快捷方式」弹窗
  await page.click('.search-add-btn');
  await page.waitForSelector('#shortcut-modal-title');
  recordPass('1440/search-add-btn-opens-modal');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(120);

  // 四套主题遍历（atmosphere -> dark -> paper -> apple -> atmosphere）
  const themeOrder = [
    { label: '深邃工作室', id: 'dark', shot: '02-desktop-1440-dark-layer1.png' },
    { label: '宣纸书房', id: 'paper', shot: '03-desktop-1440-paper-layer1.png' },
    { label: '极简冷白', id: 'apple', shot: '04-desktop-1440-apple-layer1.png' },
    { label: '晴空幻光', id: 'atmosphere', shot: null },
  ];

  await page.click('button[aria-label="打开偏好设置"]');
  await page.waitForSelector('.drawer');
  await assertStateHealth(page, '1440/settings-basic', collector);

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
      await page.waitForTimeout(180);
      await assertStateHealth(page, `1440/layer1-${t.id}`, collector, {
        checkTileLabelNoClip: true,
      });
      await maybeShot(page, t.shot);
      await page.click('button[aria-label="打开偏好设置"]');
      await page.waitForSelector('.drawer');
    }
  }

  // 遍历设置抽屉「完整」页 + 展开 Gist 申请指引
  await page.locator('.drawer-tabs button', { hasText: '完整' }).click();
  await page.waitForTimeout(160);
  await page.locator('.guide-toggle').click();
  await page.waitForTimeout(120);
  await assertStateHealth(page, '1440/settings-full-gist', collector);
  await maybeShot(page, '05-desktop-1440-settings-full.png');
  await page.click('button[aria-label="关闭设置"]');
  await page.waitForTimeout(150);

  // Layer 1 分组切换 + 右键菜单防溢出
  await page.locator('.group-pill', { hasText: '开发与项目' }).click();
  await assertStateHealth(page, '1440/group-dev', collector, {
    checkTileLabelNoClip: true,
  });
  await page.locator('.group-pill', { hasText: '开发与项目' }).click({ button: 'right' });
  await page.waitForSelector('.ctx-menu');
  await assertStateHealth(page, '1440/group-context-menu', collector);
  await page.keyboard.press('Escape');

  await page.locator('.group-pill', { hasText: '全部' }).click();
  const lastTile = page.locator('.tile:not(.tile-add)').last();
  await lastTile.click({ button: 'right' });
  await page.waitForSelector('.ctx-menu');
  await assertStateHealth(page, '1440/tile-context-menu', collector);
  await page.keyboard.press('Escape');

  // Layer 0 禅意专注态：点击时钟 -> 编辑今日唯一核心焦点 -> Esc 退出
  await page.click('.clock-btn');
  await page.waitForSelector('.focus-input');
  await page.fill('.focus-input', '完成 Workbench 全自动浏览器巡检');
  await page.keyboard.press('Enter');
  await assertStateHealth(page, '1440/layer0-focus', collector);
  await maybeShot(page, '06-desktop-1440-layer0-focus.png');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.tile-grid');
  recordPass('1440/layer0-exit-esc');

  // Layer 2 Bento 工作台（同行等高对齐 + 待办 CRUD + 片段 CRUD）
  await page.locator('.view-tab', { hasText: '工作台' }).click();
  await page.waitForSelector('.bento');
  await page.waitForTimeout(450);
  const wsView = await page.evaluate(() => document.documentElement.getAttribute('data-view'));
  if (wsView !== 'workspace') {
    recordIssue('1440/view-attr-workspace', `工作台 data-view 应为 workspace，实际=${wsView}`);
  } else {
    recordPass('1440/view-attr-workspace');
  }
  await assertStateHealth(page, '1440/layer2-bento-atmosphere', collector, {
    checkBentoRowAlign: true,
  });
  await maybeShot(page, '07-desktop-1440-bento-atmosphere.png');

  // 新增/勾选/删除待办
  await page.fill('.todo-input', 'QA 临时验证待办');
  await page.locator('.todo-input').press('Enter');
  const todoRow = page.locator('.todo-item', { hasText: 'QA 临时验证待办' });
  await todoRow.waitFor();
  await todoRow.locator('.todo-check').click();
  await assertStateHealth(page, '1440/layer2-todo-added', collector, {
    checkBentoRowAlign: true,
  });
  await todoRow.hover();
  await todoRow.locator('.row-del').click();
  recordPass('1440/layer2-todo-crud');

  // 新增/复制/删除片段
  await page.fill('.snippet-label-in', 'QA 片段');
  await page.fill('.snippet-cmd-in', 'npm run qa');
  await page.locator('.snippet-cmd-in').press('Enter');
  const snRow = page.locator('.snippet-row', { hasText: 'QA 片段' });
  await snRow.waitFor();
  await snRow.locator('button[title="复制片段"]').click();
  await snRow.locator('button[title="删除片段"]').click();
  recordPass('1440/layer2-snippet-crud');

  // 暗色主题下验证 Bento 工作台
  await page.click('button[aria-label="打开偏好设置"]');
  await page.locator('.theme-card', { hasText: '深邃工作室' }).click();
  await page.click('button[aria-label="关闭设置"]');
  await page.waitForTimeout(160);
  await assertStateHealth(page, '1440/layer2-bento-dark', collector, {
    checkBentoRowAlign: true,
  });
  await maybeShot(page, '08-desktop-1440-bento-dark.png');

  // Layer 2 Spotlight 浮层：空态仅展示纯白悬浮胶囊 -> 输入后展开精简下拉
  await page.keyboard.press('Control+k');
  await page.waitForSelector('.spotlight-capsule');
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

  // 切回启动页，测试弹窗 & 文件夹弹窗
  await page.locator('.view-tab', { hasText: '启动页' }).click();
  await page.waitForSelector('.tile-grid');
  await page.waitForTimeout(240);
  const backView = await page.evaluate(() => document.documentElement.getAttribute('data-view'));
  if (backView !== 'launcher') {
    recordIssue('1440/view-attr-launcher', `返回启动页 data-view 应为 launcher，实际=${backView}`);
  } else {
    recordPass('1440/view-attr-launcher');
  }

  // + 添加快捷方式弹窗 -> 展开更多选项 -> 切换图标模式
  await page.click('.tile-add');
  await page.waitForSelector('#shortcut-modal-title');
  await page.click('.more-toggle');
  await page.waitForSelector('.more-panel');
  for (const mode of ['auto', 'cover', 'badge']) {
    await page.selectOption('#sc-icon-mode', mode);
  }
  await assertStateHealth(page, '1440/shortcut-modal-expanded-dark', collector);
  await maybeShot(page, '10-desktop-1440-shortcut-modal-dark.png');
  await page.keyboard.press('Escape');

  // 修改里程碑弹窗
  await page.click('.milestone-pill');
  await page.waitForSelector('#milestone-modal-title');
  await assertStateHealth(page, '1440/milestone-modal', collector);
  await page.keyboard.press('Escape');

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
  await page.waitForSelector('.tile-grid');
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
  await page.waitForSelector('.tile-folder');
  await page.click('.tile-folder');
  await page.waitForSelector('.folder-dialog');
  await assertStateHealth(page, '1440/folder-popover', collector);
  await maybeShot(page, '11-desktop-1440-folder-popover.png');
  await page.keyboard.press('Escape');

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
  await page.waitForSelector('.tile-grid');
  await assertStateHealth(page, '1280/layer1', collector, {
    checkTileLabelNoClip: true,
  });

  // 重点：1280x720 下展开「更多选项」，校验底栏取消/添加完全在视口内
  await page.click('.tile-add');
  await page.waitForSelector('#shortcut-modal-title');
  await page.click('.more-toggle');
  await page.waitForSelector('.more-panel');
  await assertStateHealth(page, '1280/shortcut-modal-expanded', collector);
  await maybeShot(page, '12-laptop-1280-shortcut-modal-expanded.png');
  await page.keyboard.press('Escape');

  // Bento 工作台等高对齐
  await page.locator('.view-tab', { hasText: '工作台' }).click();
  await page.waitForSelector('.bento');
  await assertStateHealth(page, '1280/layer2-bento', collector, {
    checkBentoRowAlign: true,
  });

  // 设置抽屉完整页 + Gist 指引
  await page.click('button[aria-label="打开偏好设置"]');
  await page.locator('.drawer-tabs button', { hasText: '完整' }).click();
  await page.locator('.guide-toggle').click();
  await assertStateHealth(page, '1280/settings-full', collector);
  await page.keyboard.press('Escape');

  // 命令面板
  await page.keyboard.press('Control+k');
  await page.waitForSelector('.palette-input');
  await page.fill('.palette-input', 'bz');
  await assertStateHealth(page, '1280/command-palette', collector);
  await page.keyboard.press('Escape');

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
  await page.waitForSelector('.tile-grid');
  await assertStateHealth(page, '390/layer1', collector);
  await maybeShot(page, '13-mobile-390-layer1.png');

  await page.click('.tile-add');
  await page.waitForSelector('#shortcut-modal-title');
  await page.click('.more-toggle');
  await assertStateHealth(page, '390/shortcut-modal-expanded', collector);
  await page.keyboard.press('Escape');

  await page.locator('.view-tab', { hasText: '工作台' }).click();
  await page.waitForSelector('.bento');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(240);
  await assertStateHealth(page, '390/layer2-bento', collector);
  await maybeShot(page, '14-mobile-390-bento.png');

  await page.keyboard.press('Control+k');
  await page.waitForSelector('.palette-input');
  await assertStateHealth(page, '390/command-palette', collector);
  await page.keyboard.press('Escape');

  await page.click('button[aria-label="打开偏好设置"]');
  await page.locator('.drawer-tabs button', { hasText: '完整' }).click();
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
