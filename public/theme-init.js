(function () {
  var THEME_BG = {
    atmosphere: '#f5f8fc',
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
  var OKLCH_RE = /^oklch\(\s*(0\.\d+)\s+(0\.\d+)\s+(\d+(?:\.\d+)?)\s*\)$/;
  function resolveMetaColor(theme, view, wpOn) {
    if (wpOn) return '#14171f';
    if (theme === 'atmosphere') return view === 'workspace' ? '#f3f6fb' : '#f2f6fb';
    return THEME_BG[theme] || '#f2f6fb';
  }
  try {
    var root = document.documentElement;
    var theme = 'atmosphere';
    var iconSize = 'standard';
    var iconStyle = 'color';
    var activeView = 'launcher';
    var focusMode = false;
    var wallpaperEnabled = false;
    var wallpaperIsLight = false;
    var wallpaperAccent = null;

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
        if (parsed.iconStyle === 'monochrome') iconStyle = 'monochrome';
        if (parsed.activeView === 'workspace') activeView = 'workspace';
        if (parsed.focusMode === true) focusMode = true;
        if (parsed.wallpaperEnabled === true) wallpaperEnabled = true;
        if (parsed.wallpaperIsLight === true) wallpaperIsLight = true;
        if (typeof parsed.wallpaperAccent === 'string' && OKLCH_RE.test(parsed.wallpaperAccent)) {
          wallpaperAccent = parsed.wallpaperAccent;
        }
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

    var isNewtab = root.getAttribute('data-page') === 'newtab';
    var applyWallpaper = isNewtab && wallpaperEnabled;

    root.setAttribute('data-theme', theme);
    root.setAttribute('data-icon-size', iconSize);
    root.setAttribute('data-icon-style', iconStyle);
    root.setAttribute('data-view', activeView);
    if (focusMode) {
      root.setAttribute('data-focus-mode', 'on');
    } else {
      root.removeAttribute('data-focus-mode');
    }
    if (applyWallpaper) {
      root.setAttribute('data-wallpaper', 'on');
      root.setAttribute('data-wallpaper-tone', wallpaperIsLight ? 'light' : 'dark');
    } else {
      root.removeAttribute('data-wallpaper');
      root.removeAttribute('data-wallpaper-tone');
    }
    if (applyWallpaper && wallpaperAccent) {
      var m = wallpaperAccent.match(OKLCH_RE);
      if (m) {
        var l = Number(m[1]);
        var c = Number(m[2]);
        var h = Number(m[3]);
        var isDark = theme === 'dark';
        var effL = isDark ? Math.max(0.72, l) : Math.min(0.46, l);
        var effC = isDark ? c : Math.min(0.145, c + 0.025);
        var hoverL = isDark ? Math.min(0.88, effL + 0.06) : Math.max(0.36, effL - 0.06);
        root.style.setProperty('--accent', 'oklch(' + effL.toFixed(3) + ' ' + effC.toFixed(3) + ' ' + h.toFixed(1) + ')');
        root.style.setProperty('--accent-hover', 'oklch(' + hoverL.toFixed(3) + ' ' + effC.toFixed(3) + ' ' + h.toFixed(1) + ')');
        root.style.setProperty('--accent-soft', 'oklch(' + effL.toFixed(3) + ' ' + effC.toFixed(3) + ' ' + h.toFixed(1) + ' / 0.16)');
      }
    }
    root.style.backgroundColor = applyWallpaper
      ? wallpaperIsLight
        ? '#e4ebf3'
        : theme === 'dark'
          ? '#14171f'
          : '#1e2636'
      : THEME_BG[theme];
    root.style.colorScheme = THEME_SCHEME[theme];

    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', resolveMetaColor(theme, activeView, wallpaperEnabled));
    }
  } catch (e) {
    // 隐私模式或受限环境静默回退默认晴空幻光主题
  }
})();
