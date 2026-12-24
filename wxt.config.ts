import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-svelte'],
  alias: {
    $lib: 'src/lib',
  },
  manifest: {
    name: 'Workbench · 个人工作台',
    version: '2.0.0',
    description: '旗舰级双端个人新标签页与极速启动工作台',
    permissions: [
      'storage',
      'activeTab',
      'contextMenus',
      'unlimitedStorage',
      'favicon',
      'sidePanel',
    ],
    optional_permissions: ['tabs', 'bookmarks'],
    optional_host_permissions: ['https://*/*', 'http://*/*'],
    side_panel: {
      default_path: 'sidepanel.html',
    },
    omnibox: {
      keyword: 'w',
    },
    action: {
      default_title: '收藏到 Workbench',
    },
    commands: {
      _execute_action: {
        suggested_key: {
          default: 'Alt+Shift+S',
          mac: 'Alt+Shift+S',
        },
        description: '一键收藏当前标签页到 Workbench',
      },
      'open-sidepanel': {
        suggested_key: {
          default: 'Alt+Shift+L',
          mac: 'Alt+Shift+L',
        },
        description: '打开 Workbench 侧边栏工作区',
      },
    },
  },
  vite: () => ({
    build: {
      target: 'esnext',
      cssMinify: true,
    },
  }),
});
