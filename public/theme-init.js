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
    var wallpaperPolarity = null;
    var wallpaperHue = null;
    var wallpaperChroma = null;
    var wallpaperClockLuma = null;
    var wallpaperScrimAlpha = 0;
    var wallpaperAccent = null;
    var clockScale = 1;
    var greetingScale = 1;
    var dockRadius = 13;
    var fontFamily = 'sans';
    var customFontFamily = '';
    var fontWeight = 300;
    var textShadowAlpha = 0.263;
    var tabTitle = '';
    var wpFadeMs = 280;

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
        if (parsed.wallpaperPolarity === 'light' || parsed.wallpaperPolarity === 'dark') {
          wallpaperPolarity = parsed.wallpaperPolarity;
        }
        if (typeof parsed.wallpaperHue === 'number' && isFinite(parsed.wallpaperHue)) {
          wallpaperHue = Math.round((((parsed.wallpaperHue % 360) + 360) % 360) * 10) / 10;
        }
        if (typeof parsed.wallpaperChroma === 'number' && isFinite(parsed.wallpaperChroma)) {
          wallpaperChroma = Math.max(0.04, Math.min(0.11, parsed.wallpaperChroma));
        }
        if (typeof parsed.wallpaperClockLuma === 'number' && isFinite(parsed.wallpaperClockLuma)) {
          wallpaperClockLuma = Math.max(0, Math.min(1, parsed.wallpaperClockLuma));
        }
        if (typeof parsed.wallpaperScrimAlpha === 'number' && isFinite(parsed.wallpaperScrimAlpha)) {
          wallpaperScrimAlpha = Math.max(0, Math.min(0.26, parsed.wallpaperScrimAlpha));
        }
        if (typeof parsed.wallpaperAccent === 'string' && OKLCH_RE.test(parsed.wallpaperAccent)) {
          wallpaperAccent = parsed.wallpaperAccent;
        }
        if (typeof parsed.clockScale === 'number' && isFinite(parsed.clockScale)) {
          clockScale = Math.max(0.75, Math.min(1.4, parsed.clockScale));
        }
        if (typeof parsed.greetingScale === 'number' && isFinite(parsed.greetingScale)) {
          greetingScale = Math.max(0.75, Math.min(1.4, parsed.greetingScale));
        }
        if (typeof parsed.dockRadius === 'number' && isFinite(parsed.dockRadius)) {
          dockRadius = Math.max(6, Math.min(24, Math.round(parsed.dockRadius)));
        }
        if (parsed.fontFamily === 'serif' || parsed.fontFamily === 'mono' || parsed.fontFamily === 'custom') {
          fontFamily = parsed.fontFamily;
        }
        if (typeof parsed.customFontFamily === 'string') {
          customFontFamily = parsed.customFontFamily.replace(/[{}<>;:"'`\\]/g, '').trim().slice(0, 60);
        }
        if (parsed.fontWeight === 200 || parsed.fontWeight === 300 || parsed.fontWeight === 400 || parsed.fontWeight === 500) {
          fontWeight = parsed.fontWeight;
        }
        if (typeof parsed.textShadowAlpha === 'number' && isFinite(parsed.textShadowAlpha)) {
          textShadowAlpha = Math.max(0, Math.min(0.75, parsed.textShadowAlpha));
        }
        if (typeof parsed.tabTitle === 'string') {
          tabTitle = parsed.tabTitle.trim().slice(0, 40);
        }
        if (typeof parsed.wpFadeMs === 'number' && isFinite(parsed.wpFadeMs)) {
          wpFadeMs = Math.max(0, Math.min(800, Math.round(parsed.wpFadeMs)));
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
    var heroFontCss = 'var(--font-display)';
    if (fontFamily === 'serif') heroFontCss = 'var(--font-serif)';
    else if (fontFamily === 'mono') heroFontCss = 'var(--font-mono)';
    else if (fontFamily === 'custom' && customFontFamily) heroFontCss = "'" + customFontFamily + "', var(--font-display)";
    root.style.setProperty('--clock-scale', String(clockScale));
    root.style.setProperty('--greeting-scale', String(greetingScale));
    root.style.setProperty('--dock-radius', dockRadius + 'px');
    root.style.setProperty('--hero-font-family', heroFontCss);
    root.style.setProperty('--hero-font-weight', String(fontWeight));
    root.style.setProperty('--hero-text-shadow-alpha', String(textShadowAlpha));
    root.style.setProperty('--wp-fade-ms', wpFadeMs + 'ms');
    if (isNewtab && tabTitle) {
      document.title = tabTitle;
    }
    if (focusMode) {
      root.setAttribute('data-focus-mode', 'on');
    } else {
      root.removeAttribute('data-focus-mode');
    }
    if (applyWallpaper) {
      var effTone = wallpaperPolarity || (wallpaperIsLight ? 'light' : 'dark');
      root.setAttribute('data-wallpaper', 'on');
      root.setAttribute('data-wallpaper-tone', effTone);
      if (wallpaperHue !== null) root.style.setProperty('--wp-hue', String(wallpaperHue));
      if (wallpaperChroma !== null) root.style.setProperty('--wp-chroma', wallpaperChroma.toFixed(3));
      if (wallpaperClockLuma !== null) root.style.setProperty('--wp-clock-luma', wallpaperClockLuma.toFixed(3));
      root.style.setProperty('--wp-scrim-alpha', wallpaperScrimAlpha > 0 ? wallpaperScrimAlpha.toFixed(3) : '0');
      if ((wallpaperClockLuma !== null && wallpaperClockLuma > 0.68) || wallpaperScrimAlpha >= 0.18) {
        root.setAttribute('data-wallpaper-guard', 'on');
      } else {
        root.removeAttribute('data-wallpaper-guard');
      }
    } else {
      root.removeAttribute('data-wallpaper');
      root.removeAttribute('data-wallpaper-tone');
      root.removeAttribute('data-wallpaper-guard');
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
