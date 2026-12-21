<div align="center">

# Workbench

**克制、通透、键盘流优先的双端个人新标签页与极速启动工作台**

[![Version](https://img.shields.io/badge/version-v2.0.0-2563eb?style=flat-square)](https://github.com/exfutrix/workbench/releases/tag/v2.0.0)
[![MV3 Bundle](https://img.shields.io/badge/MV3_首屏-72KB_gz-0ea5e9?style=flat-square)](#实测生产包体gzipped)
[![Stack](https://img.shields.io/badge/Svelte_5_+_WXT-ff3e00?style=flat-square)](#技术栈与架构)
[![License](https://img.shields.io/badge/license-MIT-16a34a?style=flat-square)](./LICENSE)

[**✨ 在线体验 Live Demo**](https://exfutrix.github.io/workbench/) &nbsp;·&nbsp; [**下载 MV3 扩展包**](https://github.com/exfutrix/workbench/releases) &nbsp;·&nbsp; [**安装指南**](#安装指南) &nbsp;·&nbsp; [**快捷键速查**](#常用快捷键速查)

</div>

<br />

![Workbench 晴空幻光启动页](docs/screenshots/launcher.png)

| Bento 个人工作台（淡熏衣草紫氛围光） | Layer 0 禅意专注态（含标签页标题番茄钟） |
| :---: | :---: |
| ![Workbench Bento 工作台](docs/screenshots/workspace.png) | ![Workbench 禅意专注态](docs/screenshots/focus.png) |

---

## 核心特性

- **极致冷启动**：非首屏视图与重依赖（`pinyin-match`、Pragmatic DnD、设置抽屉、工作台、专注态、`teleport` 瞬移、`liveData` 活数据、`ambientAudio` 混音引擎、`wallpaper` 本地壁纸、Gist 同步）全链路动态 `import()` 懒加载；Chrome MV3 `newtab` 首屏仅 **72.00 KB gz**、静态 Web 版 **67.61 KB gz**，首屏零外网阻塞请求。
- **自定义本地壁纸 + 液态玻璃 + 极性自适应（V2.0）**：支持本地壁纸存 IndexedDB（零首屏占用），上传时离屏采样平均亮度自动切换 `data-wallpaper-tone`（深/浅文字极性自适应，杜绝黑白混排）；配合 `isolation: isolate` 独立合成层与 `img.decode()` 预解码原子切换，切分组与切视图零闪黑、零空窗；冰川光学 / 液态玻璃双态材质与三栏等高 Bento 工作台（含 `56px` 杂志编辑风倒计时主锚点）。
- **浏览器级标签页 / 书签瞬移（V2.0）**：默认零敏感权限；在 MV3 扩展按需授权可选权限（`tabs`、`bookmarks`）后，启动页搜索即可并行检索已打开标签页（直切聚焦不重复开窗）与去重书签，`dist-web` 静态版自动静默隐藏。
- **工作台「活数据」（V2.0）**：为本地服务磁贴（`localhost` / `127.0.0.1` / 局域网 IP）异步探测存活状态并显示 `6px` 纯 GPU 合成呼吸绿点（支持手动刷新，`dist-web` 跳过混合内容探测）；可选配置零 Token **GitHub 14 天活跃微热力条**（本地缓存 30 分钟 + 15 分钟 403/404 退避，失败静默降级）。
- **Layer 0 · 7 轨真实田野实录无缝混音台（V2.0）**：番茄钟下方提供极简毛玻璃音景胶囊与悬浮混音面板，内置源自 `remvze/moodist` 的 7 条 `-24 LUFS` 立体声 Opus 实录（河流 / 波浪 / 篝火 / 水滴 / 丛林 / 小雨 / 雨打树叶，按需懒加载、无缝循环、3 组一键黄金场景、柔和钵盂结束余韵、全键盘 `Space` / `M` / `Esc` 闭环、防削波压缩器与 `280ms` 平滑淡入淡出）。详见 [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md)。
- **键盘流与四端本地优先**：原地搜索（精确短码、中文拼音、算式、Bang、`>` 命令）、`Alt + 1~9` 透视盲开、滚轮切组、随手草稿纸 Scratchpad；一套源码覆盖 **New Tab**、**Popup（`Alt+Shift+S`）**、**Side Panel（`Alt+Shift+L`）**、**Omnibox（`w `）** 与**静态 Web 版**。内置 90 天本地快照、20 步 `Ctrl+Z` 撤销、Chrome `bookmarks.html` 导入、Obsidian `advanced-uri` 导出与可选 `PBKDF2 + AES-GCM-256` 端到端加密 GitHub Gist 云同步。

---

## 安装指南

### 方式一：加载 Chrome MV3 扩展（推荐）

1. 前往 [Releases](https://github.com/exfutrix/workbench/releases) 下载 `workbench-v2.0.0-chrome-mv3.zip` 并解压，或在本地执行 `npm install && npm run build` 生成 `.output/chrome-mv3/`。
2. 打开 `chrome://extensions/`，开启右上角 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选择解压后的目录（或 `.output/chrome-mv3/`）。

> **💡 Chrome 138+ 全屏提示**：如果新标签页底部出现 Chrome 原生扩展页脚白条，**右键点击白条并选择「隐藏新标签页上的页脚」**，即可解锁全屏沉浸体验。

### 方式二：部署静态 Web 版（GitHub Pages / Caddy）

- 本仓库已配置 [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml)，每次推送到 `main` 会自动构建 `dist-web/` 并部署至 GitHub Pages（使用 `./` 相对路径，适配子路径部署）。
- 也可在本地运行 `npm run build:web`，直接将 `dist-web/` 目录交由 Caddy、Nginx 或任意静态文件服务器托管。

---

## 技术栈与架构

- **框架与构建**：WXT 0.20 + Svelte 5 (Runes) + TypeScript 5.7 + Vite 6
- **轻量化依赖**：`lucide-svelte`（唯一 UI 线框图标库）、`idb`（IndexedDB 封装）、`pinyin-match`（轻量拼音检索）、`@atlaskit/pragmatic-drag-and-drop`（事务型拖拽与文件夹合并）
- **四级图标管线**：内置站点矢量 SVG → MV3 本地 `/_favicon/` → `icon.horse` 占位图过滤 → 确定性 OKLCH 字母徽章；离屏 Canvas 严格等比缩放并按填充率自动识别 `full-bleed` / `framed`，持久化至 IndexedDB 离线瞬开

### 实测生产包体（gzipped）

| 产物 | 首屏 JS + CSS | 说明 |
| :--- | :--- | :--- |
| Chrome MV3 `newtab` | **72.00 KB gz**（218.97 KB raw） | 含 `theme-init.js`、公共 chunk 与样式（稳守 `≤ 72 KB gz`） |
| Chrome MV3 `sidepanel` | **66.25 KB gz**（192.70 KB raw） | 复用公共 chunk 与视觉令牌 |
| 独立静态版 `dist-web` | **67.61 KB gz**（213.03 KB raw） | 零 `chrome.*` 依赖，已适配 `./` 子路径部署 |
| 懒加载 `ambientAudio` | **1.84 KB gz** | 7 轨实录多轨混音引擎（仅开启环境音时加载） |
| 懒加载 `wallpaper` | **1.52 KB gz** | 本地壁纸编码与亮度极性分析 |
| 懒加载 `teleport` | **1.09 KB gz** | 浏览器标签页与书签瞬移检索 |
| 懒加载 `gist` | **3.74 KB gz**（MV3）/ **3.75 KB gz**（Web） | 独立 chunk，仅打开设置「完整」页或触发同步时加载 |

### Chrome MV3 权限透明清单

- **主权限（`permissions`）**：`storage`、`activeTab`、`contextMenus`、`unlimitedStorage`、`favicon`、`sidePanel`
- **按需可选权限（`optional_permissions`）**：`tabs`、`bookmarks`（默认不申请；仅在用户主动点击授权后启用标签页/书签瞬移、侧边栏标签整理与防重复切换）

---

## 常用快捷键速查

| 快捷键 | 功能说明 |
| :--- | :--- |
| `/` / `Ctrl+K` | 启动页原地聚焦搜索；工作台呼出极简 Spotlight（`>` 进入系统命令模式） |
| `Alt + 1~9` | 启动页盲开当前分组第 1–9 个快捷方式或文件夹 |
| 按住 `Alt` | 透视前 9 枚磁贴角落的 `1`–`9` 数字角标（松开或失焦自动隐藏） |
| 鼠标滚轮 | 启动页轻拨滚轮丝滑切换相邻分组（带节流防连跳） |
| `1` / `2` | 切换「启动页」与「Bento 工作台」 |
| `Z` / 右上角按钮 | 进入 / 退出 Layer 0 禅意专注态（内置标签页标题番茄钟） |
| `Ctrl+Z` | 撤销上一步删除、移动或编辑（最多 20 步） |
| `Alt+Shift+S` | 唤起工具栏极简 Popup，一键收藏当前标签页并识别 `%s` 搜索参数 |
| `Alt+Shift+L` | 打开 Chrome 原生侧边栏工作区（整理标签 / 待办焦点 / 常用片段） |
| `w `（地址栏） | Chrome Omnibox 快速检索快捷方式与 Bang 搜索 |
| `Space` + 方向键 | 启动页聚焦磁贴时开启无障碍键盘排序（`Space` 落位，`Esc` 取消） |

---

## 本地开发与常用命令

```bash
npm install        # 安装依赖（自动执行 wxt prepare）
npm run dev        # 启动本地开发模式
npm run check      # TypeScript 与 Svelte 静态检查
npm run build      # 编译 Chrome MV3 扩展 -> .output/chrome-mv3/
npm run build:web  # 编译独立静态 Web 版 -> dist-web/
npm run preview:web # 预览静态 Web 构建产物
npm run qa         # 运行全自动 Chromium 多视口回归巡检（86 项）
```

## 目录说明

- `src/entrypoints/newtab/`：主新标签页入口
- `src/entrypoints/popup/`：工具栏极简收藏弹窗
- `src/entrypoints/sidepanel/`：Chrome 原生侧边栏工作区
- `src/entrypoints/background.ts`：无状态 MV3 Service Worker（右键菜单、侧边栏命令、Omnibox）
- `src/lib/`：双端存储、检索、四级图标管线、壁纸预烘焙、书签解析与懒加载 Gist 同步
- `src/components/`：四层视图与弹窗/抽屉组件
- `scripts/qa.mjs`：本地自动化真实浏览器巡检脚本
- `docs/screenshots/`：README 展示用 2× 高清演示图（不打进扩展与 Web 产物）
- `PRODUCT.md` / `DESIGN.md`：产品约束与 OKLCH 设计系统文档
