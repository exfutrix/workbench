# Product

<!-- impeccable:product-schema 1 -->

## Platform

web / chrome-mv3

## Users

- **Primary user**: Single individual developer and AI-assisted builder (`exfutrix`) using Workbench daily across desktop Chrome MV3 new-tab extension and future Caddy self-hosted static web deployment.
- **Secondary audiences**: None. Optimized strictly for personal daily efficiency rather than multi-user teams.

## Product Purpose

Deliver a flagship dual-platform personal startpage and launchpad combining **Bonjourr's calm centered breathing room**, **iTab/Infinity's crisp squircle icon wall**, **Raycast/Alfred's 0ms global command palette**, and a **clean Bento personal workspace**—with 100% in-page visual management and zero cloud bloat.

**Success means**:
- Opening a new tab renders instantaneously with zero flash of wrong theme (`theme-init.js`) and zero external blocking network requests.
- Keyboard power users summon the 0ms Command Palette (`Ctrl+K` / `/` / direct typing on Layer 1) for 5-tier search (exact alias pin, prefix/title, fuzzy + `pinyin-match`, inline math/URL detection, Bang/`%s` templates) plus `>` system commands.
- High-density personal work info (milestone countdown, priority todos with Obsidian `advanced-uri` export, CLI/Prompt snippets, reserved service links) lives cleanly in Layer 2 Bento Workspace without cluttering Layer 1's breathing space.
- Every change persists via dual-platform storage (`chrome.storage.local` + Web `localStorage` fallback), backed by rolling 90-day IndexedDB daily snapshots and a 20-step in-memory undo stack (`Ctrl+Z`).

## Positioning

Unlike commercial new-tab extensions packed with cloud accounts, ads, and bloated bundles—and unlike static hand-edited startpages—Workbench is engineered on **WXT + Svelte 5 (Runes) + TypeScript + Vite** with strict performance budgets, OKLCH themes, minimal MV3 permissions, and dual-platform Web portability.

## Operating Context

- **Primary surface**: Chrome MV3 extension (`chrome_url_overrides.newtab` built to `.output/chrome-mv3`).
- **Secondary surface**: Future Caddy-hosted static web page using the same codebase with seamless `localStorage` fallback.
- **MV3 Minimal Permissions**: `storage`, `activeTab`, `contextMenus`, `unlimitedStorage`, `favicon`, `sidePanel`. (`tabs` is strictly listed under `optional_permissions` and requested only when the user clicks to authorize tab organization / open-tab deduplication.)
- **Phase 2 Capabilities**:
  - **Chrome Native Side Panel (`sidepanel.html`, `Alt+Shift+L`)**: 3-tab 0ms workspace (`整理标签` / `待办焦点` / `常用片段`) with optional `tabs` authorization, Shift multi-select, Pragmatic DnD archiving into groups, and bidirectional `chrome.storage.local` sync.
  - **GitHub Gist Serverless Sync (`src/lib/sync/gist.ts`, lazy-loaded)**: Works across both MV3 extension and `dist-web/`. Uses isolated local credential storage (PAT & optional `PBKDF2` + `AES-GCM` passphrase never leave the device in plain backups or Gists), Secret Gist (`workbench-sync.json`), `If-None-Match` `ETag` (`304`) quota preservation, and explicit 3-way conflict modal (`智能合并` / `拉取覆盖` / `本地覆盖`).
  - **Omnibox (`w `)**: Address-bar quick launch and Bang search (`g ` / `gh ` / `b `) plus optional open-tab switching inside the Command Palette.

## Four-Layer Progressive Spatial Architecture

1. **Layer 0 · Zen Focus (`Z` / click clock)**: Hides the icon wall; keeps only large tabular clock, search bar, and an inline-editable single core daily focus.
2. **Layer 1 · Speed Launcher (Default, `1`)**: Frameless centered clock, Gregorian date/greeting/milestone pill, search trigger, group capsule bar (`全部` + custom groups + `+`), 6–8 column squircle icon grid (label max-width `124px` so `SupportOps-Agent` never truncates), drag-and-drop sorting, right-click context menu, and trailing dashed `+ 添加` tile.
3. **Layer 2 · Bento Personal Workspace (`2`)**: Isolated high-density Bento layout with Project Milestone card (serif countdown + hairline progress bar), Today's Priority Todos card (zero horizontal scroll + explicit `obsidian://advanced-uri` export), CLI & Prompt Snippets card (one-click copy + inline CRUD), and collapsible quick-switch card (`项目与服务快切`).
4. **Layer 3 · 0ms Global Command Palette (`Ctrl+K` / `/`)**: Strictly 0ms open/close/highlight, focus locked on input with `aria-activedescendant`, canonical group order preserved, 5-tier descending ranking with exponential-decay Frecency (`F = Σ 100 * 2^(-Δt/10)`), `>` command mode, and persistent `36px` shortcut hint bar.

## 防臃肿七条铁律（Anti-Bloat Iron Laws）

1. **包体预算**：`newtab` 入口核心生产 JS + CSS 目标 `≤ 120 KB gzipped`（硬红线 `170 KB`）。
2. **首屏零阻塞**：Layer 1 首屏严格零外网阻塞请求（禁用 CDN 字体、禁用外部 favicon 直连、禁用首屏健康探测）。
3. **百次级 0 ms**：极高频操作（全局命令面板开合、方向键选行、视图/分组切换）严格 **0 ms 无动画**。
4. **禁用 `Inter`**：全站严禁引用或回退到 `Inter` 字体。
5. **零死链占位**：严禁出现 `example.com` 或任何无效占位链接；预置数据必须全部为真实可访问地址。
6. **零内联脚本与 XSS 防护**：严禁 HTML 内联 `<script>`、内联事件属性（`onclick` 等）、`{@html}` / `innerHTML` 拼接用户输入，严禁 `eval` / `new Function`。
7. **依赖极简克制**：运行期仅允许轻量必需依赖（`lucide-svelte`、`idb`、`pinyin-match`），严禁安装体积超标的 `pinyin-pro`。

## Brand Commitments

- **Name**: `Workbench · 个人工作台`
- **Language**: Simplified Chinese (`zh-CN`) UI copy; brand names, developer tools, CLI commands, and shortcodes remain in English.
- **Data Portability**: Dual-platform persistence, 90-day IndexedDB rolling daily snapshots, 20-step undo stack (`Ctrl+Z`), JSON export/import, and legacy v2 state migration.

## Accessibility & Inclusion

- High contrast (`>= 4.5:1` for body/labels/placeholders; flagship dark mode targets `~15:1` primary text contrast) across all 4 OKLCH themes.
- Full keyboard navigation (`Ctrl+K`, `/`, `Z`, `1`, `2`, `Ctrl+Z`, `Esc`, arrow keys, `Tab` completion, `Ctrl+↵` alt URL), clear `:focus-visible` indicators, and `prefers-reduced-motion` support.
