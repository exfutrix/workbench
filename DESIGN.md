---
name: Workbench · OKLCH Four-Layer Launcher
description: Calm centered dual-platform launchpad built with WXT + Svelte 5 (Runes), four OKLCH perceptually uniform themes, squircle icon tiles, Bento workspace, and a 0ms global command palette.
colors:
  paper-canvas: "oklch(0.962 0.009 82)"
  paper-surface: "oklch(0.992 0.003 82)"
  paper-subtle: "oklch(0.928 0.011 80)"
  paper-ink: "oklch(0.205 0.010 72)"
  paper-muted: "oklch(0.455 0.012 72)"
  paper-accent: "oklch(0.485 0.145 27)"
  dark-canvas: "oklch(0.165 0.007 260)"
  dark-surface: "oklch(0.205 0.008 260)"
  dark-elevated: "oklch(0.245 0.009 260)"
  dark-ink: "oklch(0.945 0.005 260)"
  dark-muted: "oklch(0.685 0.012 260)"
  dark-accent: "oklch(0.735 0.095 235)"
  apple-canvas: "oklch(0.968 0.004 255)"
  apple-ink: "oklch(0.195 0.010 255)"
  apple-accent: "oklch(0.480 0.145 255)"
  atmosphere-canvas: "#f8fbff"
  atmosphere-ink: "#14181f"
  atmosphere-accent: "oklch(0.50 0.155 256)"
typography:
  display-clock:
    fontFamily: "'SF Pro Display', 'Segoe UI Variable Display', 'PingFang SC', 'Microsoft YaHei UI', system-ui, sans-serif"
    fontSize: "4.25rem"
    fontWeight: 300
    lineHeight: 1.02
    letterSpacing: "-0.03em"
    fontFeature: "tnum"
  milestone-serif:
    fontFamily: "'Iowan Old Style', 'Georgia', 'Songti SC', 'Noto Serif SC', 'STSong', serif"
    fontSize: "3.25rem"
    fontWeight: 500
    lineHeight: 1.05
    fontFeature: "tnum"
  body:
    fontFamily: "'SF Pro Text', 'Segoe UI Variable Text', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei UI', system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  mono-code:
    fontFamily: "'JetBrains Mono', 'Cascadia Mono', 'SF Mono', 'Consolas', ui-monospace, monospace"
    fontSize: "0.78125rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
rounded:
  sm: "8px"
  md: "12px"
  squircle: "17px"
  panel: "20px"
  card: "24px"
  pill: "9999px"
---

# Design System: Workbench · OKLCH Four-Layer Launcher

## Overview

Workbench pairs a calm centered launchpad with a crisp Linear-inspired dark studio discipline and warm xuan-paper default light aesthetics. Built on **WXT + Svelte 5 (Runes) + TypeScript + Vite**, every visual surface derives from OKLCH perceptually uniform CSS variables with zero background noise, zero neon glow, and strict frequency-graded motion.

## Four Noise-Free Themes

1. **晴空幻光 (`atmosphere`, default flagship)**: Cool pure white `#f8fbff` with dual-state ambient radial glows (glacial sky-blue on Layer 1, soft lavender/indigo on Layer 2) and borderless floating `#ffffff` surfaces lifted by ambient-tinted shadows.
2. **宣纸书房 (`paper`)**: Warm rice-paper ground (`oklch(0.962 0.009 82)`), whisper-fine hairlines, and restrained seal cinnabar accent (`oklch(0.485 0.145 27)`).
3. **深邃工作室 (`dark`, flagship dark)**: Linear-inspired cool charcoal layered elevation (`oklch(0.162)` -> `0.202` -> `0.238`), ~15:1 primary text contrast (`oklch(0.938)` avoiding harsh pure black/white), crisp `1px rgba(255,255,255,0.07)` hairlines, and subtle top-edge inner highlight.
4. **极简冷白 (`apple`)**: Clean Apple desktop cool white (`oklch(0.968 0.004 255)`) with disciplined cobalt accent (`oklch(0.480 0.145 255)`).

## Typography & Geometry

- **Zero `Inter`**: Uses clean local system sans/display stacks, serif numerals for the Workspace milestone countdown, and `tabular-nums` monospace for clocks, counts, keycaps, and CLI snippets.
- **Zero CDN fonts**: Layer 1 never blocks on external font requests.
- **Progressive Squircle**: App icon tiles use `border-radius: 17px` enhanced with `@supports (corner-shape: squircle) { corner-shape: squircle; border-radius: 24px; }`.
- **Single Wireframe Icon Library**: `lucide-svelte` with unified `strokeWidth={1.75}` for all UI controls. Brand/project marks use crisp vector SVGs (or local Chrome `/_favicon/` in extension mode).

## Frequency-Graded Motion Discipline

- **High-frequency (`0ms`, strictly no animation)**: Layer 3 command palette open/close, arrow-key active row highlight, view/group tab selection.
- **Mid-frequency (`100–180ms`)**: Hover lift, active button press (`scale(0.96)`), context menu appearance.
- **Occasional (`<= 280ms`)**: Settings drawer slide, Toast banner, modal reveal, `document.startViewTransition` between Layer 1 and Layer 2. Respects `prefers-reduced-motion: reduce`.

## 防臃肿七条铁律（Engineering & Design Guardrails）

1. **包体预算**：`newtab` 入口核心 JS + CSS 目标 `≤ 120 KB gzipped`（硬红线 `170 KB`）。
2. **首屏零阻塞**：Layer 1 首屏零外网阻塞请求（零 CDN 字体、零外链 favicon、零健康探测）。
3. **百次级 0 ms**：命令面板开合、方向键选行、视图 Tab 切换严格 0 ms 无动画。
4. **禁用 `Inter`**：全站严禁使用 `Inter` 字体。
5. **零死链占位**：严禁 `example.com` 或占位死链；预置条目全部真实有效。
6. **MV3 CSP 与 XSS 纪律**：严禁 HTML 内联 `<script>`、内联事件属性、`innerHTML`/`{@html}` 拼接用户输入、`eval`。
7. **极简依赖**：仅使用 `lucide-svelte`、`idb`、`pinyin-match`（严禁安装 `pinyin-pro`）。

## Do's and Don'ts

- **Do** keep `theme-init.js` as a synchronous static external script in `<head>` to guarantee zero theme flash on first paint.
- **Do** keep tile labels wide enough (`max-width: 124px`) so names like `SupportOps-Agent` never truncate.
- **Do** keep Layer 2 Today's Focus todos free of horizontal scrollbars (`overflow-x: hidden`).
- **Do** anchor Layer 3 Command Palette at `top: 15vh` with persistent `36px` bottom keycap bar and `aria-activedescendant`.
- **Do** keep `src/lib/sync/gist.ts` strictly lazy-loaded via dynamic `import()` so initial `newtab` payloads remain under `120 KB gzipped`.
- **Do** keep `tabs` strictly in `optional_permissions` and preserve isolated local storage for Gist credentials (never exported to JSON backups or Gists).
- **Don't** introduce neon glow shadows, `Inter`, `example.com`, or animations on Layer 3 command palette navigation.
