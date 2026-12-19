# Workbench · 个人工作台

基于 **WXT + Svelte 5 (Runes) + TypeScript + Vite** 构建的双端个人新标签页与极速启动工作台，一套源码同时编译为 **Chrome MV3 扩展**与零 `chrome.*` 依赖的**纯静态 Web 应用**。

---

## 核心特性

- **双端同源架构**：通过统一的存储抽象层自动适配扩展端（`chrome.storage.local`）与静态 Web 端（`localStorage`），并保留独立外链 `theme-init.js` 在首帧绘制前预涂外观，杜绝主题闪屏。
- **四层渐进式空间**：
  - **Layer 0 · 禅意专注态**（点击时钟或按 `Z`）：隐去图标墙，仅留大时钟、搜索条与原地编辑的「今日唯一核心焦点」。
  - **Layer 1 · 极速启动页**（默认，`1`）：居中时钟、公历日期与问候、可编辑里程碑胶囊、分组胶囊栏、渐进增强 Squircle 图标网格（桌面 6–8 列，拖拽重排、停顿合并文件夹、无障碍键盘排序）。
  - **Layer 2 · Bento 个人工作台**（`2`）：同行等高对齐的四卡便当盒布局，包含项目里程碑倒计时、今日重点待办（支持 `obsidian://advanced-uri` 导出）、常用命令/Prompt 片段库（一键复制）与项目服务主/备地址快切。
  - **Layer 3 · 0 ms 全局命令面板**（`Ctrl+K` / `/`）：开合与方向键选行严格零动画，`aria-activedescendant` 无障碍驱动；支持五层降序检索（精确短码置顶 → 前缀/标题 → `pinyin-match` 中文拼音与模糊匹配 + 指数衰减 Frecency `F = Σ 100 · 2^(-Δt/10)` → CSP 安全四则运算实时求值与域名/`localhost:端口` 直达 → `g`/`gh`/`b`/`s` Bang 与 `%s` 模板及默认引擎兜底）、`>` 系统命令模式以及已授权后的已开标签防重复切换。
- **四级图标管线与像素归一化**：内置 85 个常用开发/AI/国内站点映射，仅在新增或手动刷新时按需执行四级级联（jsDelivr 矢量 SVG → MV3 本地 `/_favicon/` → `icon.horse` 占位图过滤 → 确定性 OKLCH 字母徽章）；离屏 Canvas 严格等比缩放并按填充率/边缘中段透明度自动区分 `full-bleed` 与 `framed`（含明暗主题微托保护），结果持久化至 IndexedDB，新标签页首屏零外网图标请求。
- **MV3 原生收集与整理流**：
  - `Alt+Shift+S` 极简 Popup：读取当前标签页与本地图标，自动识别 `q=`、`wd=`、`keyword=`、`search_query=` 等搜索参数并提供一键保存为 `%s` 快捷搜索，回车即存。
  - 页面右键菜单：动态同步工作台分组子菜单，在网页空白处或链接上一键归档并去重。
  - `Alt+Shift+L` 原生侧边栏（`整理标签` / `待办焦点` / `常用片段`）：按需申请 `tabs` 可选权限，支持 `Shift` 连续多选、Pragmatic DnD 拖拽标签至分组胶囊归档、可选归档后关闭原标签页，并与主页面双向实时同步。
  - 地址栏 Omnibox（关键字 `w `）：直接检索快捷方式或使用 Bang 前缀跳转。
- **主题、安全与跨端同步**：
  - 4 套 OKLCH 无噪点高对比度主题（宣纸书房 / 深邃工作室 / 极简冷白 / 柔和晨雾），零 `Inter` 字体，零 CDN 字体请求。
  - 可选本地壁纸上传，离屏 Canvas 离线预烘焙模糊与暗度后存入 IndexedDB，运行时零全屏实时 `backdrop-filter`。
  - 90 天 IndexedDB 每日自动滚动快照、20 步内存撤销栈（`Ctrl+Z`）、JSON 导入/导出与纯前端 `DOMParser` 导入 Chrome `bookmarks.html`。
  - 按需懒加载 **GitHub Gist** 免服务器同步（Secret Gist + `If-None-Match` ETag 省配额 + 可选原生 Web Crypto `PBKDF2 + AES-GCM-256` 端到端加密）；PAT 与口令仅存本地独立键位，绝不写入 Gist 或 JSON 备份；双端并发修改时强制弹出三选一冲突对比弹窗（智能合并 / 拉取覆盖 / 本地覆盖）。

---

## 技术指标与权限说明

### 实测生产包体（gzipped）

| 产物 | 首屏 JS + CSS | 说明 |
| :--- | :--- | :--- |
| Chrome MV3 `newtab` | **~113.8 KB gz** | 含 `theme-init.js`、公共 chunk 与样式（目标 `≤ 120 KB`） |
| Chrome MV3 `sidepanel` | **~58.8 KB gz** | 复用公共 chunk 与 OKLCH 视觉令牌 |
| 独立静态版 `dist-web` | **~106.7 KB gz** | 零 `chrome.*` 依赖，可直接交由 Caddy 等托管 |
| 懒加载 `gist` 模块 | **~3.5 KB gz** | 独立 chunk，仅打开设置「完整」页或触发同步时加载 |

### Chrome MV3 权限透明清单

- **主权限（`permissions`）**：`storage`、`activeTab`、`contextMenus`、`unlimitedStorage`、`favicon`、`sidePanel`
- **按需可选权限（`optional_permissions`）**：`tabs`（默认不申请；仅在用户主动点击侧边栏「授权读取当前窗口标签页」后触发，用于标签整理与命令面板防重复切换）

---

## 快速开始与常用命令

```bash
# 安装依赖（自动执行 wxt prepare）
npm install

# 启动本地开发模式
npm run dev

# 类型与 Svelte 静态检查
npm run check

# 编译 Chrome MV3 扩展 -> .output/chrome-mv3/
# 在 chrome://extensions/ 开启开发者模式并“加载已解压的扩展程序”选择该目录
npm run build

# 编译独立静态 Web 版 -> dist-web/（可直接部署至 Caddy 等静态服务）
npm run build:web

# 预览静态 Web 构建产物
npm run preview:web

# 运行全自动 Chromium 多视口回归巡检（1440×900 / 1280×720 / 390×844 + popup/sidepanel）
npm run qa
```

---

## 常用快捷键速查

| 快捷键 | 功能说明 |
| :--- | :--- |
| `Ctrl+K` / `/` | 任意层级 0 ms 呼出全局命令面板（`>` 进入系统命令模式） |
| `1` / `2` | 切换「启动页」与「Bento 工作台」 |
| `Z` | 进入 / 退出 Layer 0 禅意专注态 |
| `Ctrl+Z` | 撤销上一步删除、移动或编辑（最多 20 步） |
| `Alt+Shift+S` | 唤起工具栏极简 Popup，一键收藏当前标签页 |
| `Alt+Shift+L` | 打开 Chrome 原生侧边栏工作区 |
| `w `（地址栏） | Chrome Omnibox 快速检索快捷方式与 Bang 搜索 |
| `Space` + 方向键 | 在启动页聚焦磁贴时开启无障碍键盘排序（`Space` 落位，`Esc` 取消） |

---

## 目录说明

- `src/entrypoints/newtab/`：主新标签页入口
- `src/entrypoints/popup/`：工具栏极简收藏弹窗
- `src/entrypoints/sidepanel/`：Chrome 原生侧边栏工作区
- `src/entrypoints/background.ts`：无状态 MV3 Service Worker（右键菜单、侧边栏命令、Omnibox）
- `src/lib/`：双端存储、检索、四级图标管线、壁纸预烘焙、书签解析与懒加载 Gist 同步
- `src/components/`：四层视图与弹窗/抽屉组件
- `scripts/qa.mjs`：本地自动化真实浏览器巡检脚本
- `PRODUCT.md` / `DESIGN.md`：产品约束与 OKLCH 设计系统文档
