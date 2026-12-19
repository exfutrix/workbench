(function () {
  var THEME_BG = {
    atmosphere: '#f8fbff',
    paper: '#f5f2ea',
    dark: '#0e1014',
    apple: '#f4f5f7',
  };
  var THEME_SCHEME = {
    atmosphere: 'light',
    paper: 'light',
    dark: 'dark',
    apple: 'light',
  };
  try {
    var root = document.documentElement;
    var theme = 'atmosphere';
    var iconSize = 'standard';
    var activeView = 'launcher';
    var focusMode = false;
    var wallpaperEnabled = false;

    var raw = localStorage.getItem('workbench_appearance_v3');
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (parsed.theme === 'mist') {
          theme = 'atmosphere';
        } else if (THEME_BG[parsed.theme]) {
          theme = parsed.theme;
        }
        if (parsed.iconSize === 'compact') iconSize = 'compact';
        if (parsed.activeView === 'workspace') activeView = 'workspace';
        if (parsed.focusMode === true) focusMode = true;
        if (parsed.wallpaperEnabled === true) wallpaperEnabled = true;
      }
    } else {
      var legacyRaw = localStorage.getItem('workbench_v2_state');
      if (legacyRaw) {
        var legacy = JSON.parse(legacyRaw);
        if (legacy && legacy.settings && THEME_BG[legacy.settings.theme]) {
          theme = legacy.settings.theme;
          if (legacy.settings.iconSize === 'compact') iconSize = 'compact';
          if (legacy.settings.focusMode === true) focusMode = true;
        }
      }
    }

    root.setAttribute('data-theme', theme);
    root.setAttribute('data-icon-size', iconSize);
    root.setAttribute('data-view', activeView);
    if (focusMode) {
      root.setAttribute('data-focus-mode', 'on');
    } else {
      root.removeAttribute('data-focus-mode');
    }
    if (wallpaperEnabled) {
      root.setAttribute('data-wallpaper', 'on');
    } else {
      root.removeAttribute('data-wallpaper');
    }
    root.style.backgroundColor = THEME_BG[theme];
    root.style.colorScheme = THEME_SCHEME[theme];
  } catch (e) {
    // 隐私模式或受限环境静默回退默认晴空幻光主题
  }
})();
