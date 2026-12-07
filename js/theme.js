/**
 * Theme preset, <meta name="color-scheme"> synchronized light/dark toggle,
 * custom accent color support, and subtle floating pastel charms ambiance.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'fh_color_mode';
  const VALID_PRESETS = ['blossom', 'sakura', 'sky', 'berry'];
  let charmsInitialized = false;
  let charmsEnabled = false;
  let lastThemeConfig = null;
  let lastForceMode;
  let listenersBound = false;

  function isValidHex(hex) {
    return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(String(hex || '').trim());
  }

  function hexToRgb(hex) {
    let clean = hex.replace('#', '').trim();
    if (clean.length === 3) {
      clean = clean.split('').map((c) => c + c).join('');
    }
    const num = parseInt(clean, 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }

  function getContrastInk(hex) {
    const [r, g, b] = hexToRgb(hex);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.62 ? '#1c1220' : '#ffffff';
  }

  function getSystemScheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  function getStoredMode() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch (_) {
      // ignore storage errors in restricted contexts
    }
    return null;
  }

  function syncColorSchemeMeta(metaValue) {
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute('content', metaValue);
  }

  function resolveMode(defaultMode, overrideMode) {
    if (overrideMode === 'light' || overrideMode === 'dark') {
      return { mode: overrideMode, meta: overrideMode };
    }
    const saved = getStoredMode();
    if (saved) return { mode: saved, meta: saved };
    if (defaultMode === 'system') {
      return { mode: getSystemScheme(), meta: 'light dark' };
    }
    const fallback = defaultMode === 'dark' ? 'dark' : 'light';
    return { mode: fallback, meta: fallback };
  }

  function bindGlobalListeners() {
    if (listenersBound) return;
    listenersBound = true;

    window.addEventListener('storage', (event) => {
      if (event.key === STORAGE_KEY && lastThemeConfig && !lastForceMode) {
        applyTheme(lastThemeConfig);
      }
    });

    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onSystemChange = () => {
        if (lastThemeConfig && !lastForceMode && !getStoredMode() && lastThemeConfig.defaultMode === 'system') {
          applyTheme(lastThemeConfig);
        }
      };
      if (mq.addEventListener) mq.addEventListener('change', onSystemChange);
    }
  }

  function applyTheme(themeConfig, options = {}) {
    const cfg = themeConfig || {};
    lastThemeConfig = cfg;
    lastForceMode = options.forceMode;
    bindGlobalListeners();

    const root = document.documentElement;
    const preset = VALID_PRESETS.includes(cfg.preset) ? cfg.preset : 'blossom';
    root.dataset.preset = preset;

    const { mode, meta } = resolveMode(cfg.defaultMode || 'light', options.forceMode);
    root.dataset.theme = mode;
    syncColorSchemeMeta(meta);

    // Optional custom accent overrides
    if (isValidHex(cfg.customPrimary)) {
      const [r, g, b] = hexToRgb(cfg.customPrimary);
      root.style.setProperty('--accent', cfg.customPrimary);
      root.style.setProperty('--accent-hover', cfg.customPrimary);
      root.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.14)`);
      root.style.setProperty('--accent-on', getContrastInk(cfg.customPrimary));
    } else {
      root.style.removeProperty('--accent');
      root.style.removeProperty('--accent-hover');
      root.style.removeProperty('--accent-soft');
      root.style.removeProperty('--accent-on');
    }

    if (isValidHex(cfg.customSecondary)) {
      const [r, g, b] = hexToRgb(cfg.customSecondary);
      root.style.setProperty('--secondary', cfg.customSecondary);
      root.style.setProperty('--secondary-soft', `rgba(${r}, ${g}, ${b}, 0.14)`);
    } else {
      root.style.removeProperty('--secondary');
      root.style.removeProperty('--secondary-soft');
    }

    setCharms(Boolean(cfg.floatingCharms));
    updateModeToggleButtons(mode);
    return mode;
  }

  function toggleMode() {
    const root = document.documentElement;
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    const followsSystem = (lastThemeConfig?.defaultMode || 'light') === 'system';
    const matchesSystem = next === getSystemScheme();

    root.classList.add('theme-switching');
    root.dataset.theme = next;
    try {
      if (followsSystem && matchesSystem) {
        localStorage.removeItem(STORAGE_KEY);
        syncColorSchemeMeta('light dark');
      } else {
        localStorage.setItem(STORAGE_KEY, next);
        syncColorSchemeMeta(next);
      }
    } catch (_) {
      syncColorSchemeMeta(next);
    }

    updateModeToggleButtons(next);
    void root.offsetHeight;
    root.classList.remove('theme-switching');
    return next;
  }

  function updateModeToggleButtons(mode) {
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      const isDark = mode === 'dark';
      btn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
      btn.setAttribute('aria-pressed', String(isDark));
      btn.title = isDark ? 'Switch to light mode' : 'Switch to dark mode';
      btn.innerHTML = isDark
        ? '<i class="fas fa-sun" aria-hidden="true"></i>'
        : '<i class="fas fa-moon" aria-hidden="true"></i>';
    });
  }

  const CHARM_SVGS = [
    '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor"><path d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z"/></svg>',
    '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor"><path d="M12 20.5s-7.5-4.7-9.5-9.2C1.1 8 3 4.5 6.6 4.5c2.1 0 3.7 1.1 5.4 3 1.7-1.9 3.3-3 5.4-3C21 4.5 22.9 8 21.5 11.3c-2 4.5-9.5 9.2-9.5 9.2z"/></svg>',
    '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor"><circle cx="12" cy="12" r="5"/></svg>'
  ];

  function setCharms(enabled) {
    const container = document.getElementById('charms-layer');
    if (!container) return;

    if (!enabled) {
      container.replaceChildren();
      charmsEnabled = false;
      charmsInitialized = false;
      return;
    }

    if (charmsInitialized && charmsEnabled) return;
    charmsEnabled = true;
    charmsInitialized = true;
    container.replaceChildren();

    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const spots = [
      { left: 4, top: 14, size: 18 },
      { left: 93, top: 18, size: 16 },
      { left: 7, top: 48, size: 14 },
      { left: 95, top: 54, size: 20 },
      { left: 5, top: 78, size: 16 },
      { left: 92, top: 82, size: 14 },
      { left: 16, top: 8, size: 12 },
      { left: 84, top: 9, size: 13 },
      { left: 13, top: 64, size: 11 },
      { left: 88, top: 38, size: 12 }
    ];

    spots.forEach((spot, idx) => {
      const el = document.createElement('div');
      el.className = idx % 2 === 0 ? 'charm-el' : 'charm-el alt';
      el.innerHTML = CHARM_SVGS[idx % CHARM_SVGS.length];
      el.style.left = `${spot.left}%`;
      el.style.top = `${spot.top}%`;
      el.style.fontSize = `${spot.size}px`;
      container.appendChild(el);

      if (!reduceMotion && el.animate) {
        const dx = (idx % 2 === 0 ? 1 : -1) * (10 + (idx % 4) * 5);
        const dy = -12 - (idx % 3) * 8;
        el.animate(
          [
            { transform: 'translate(0, 0) rotate(0deg)' },
            { transform: `translate(${dx}px, ${dy}px) rotate(${idx % 2 === 0 ? 16 : -16}deg)` },
            { transform: 'translate(0, 0) rotate(0deg)' }
          ],
          {
            duration: 9000 + idx * 1100,
            iterations: Infinity,
            direction: 'alternate',
            easing: 'ease-in-out'
          }
        );
      }
    });
  }

  let toastTimer = null;
  function showToast(message) {
    let el = document.getElementById('fh-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'fh-toast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.innerHTML = `<i class="fas fa-check-circle" aria-hidden="true"></i><span>${global.FHMarkdown ? global.FHMarkdown.escapeHtml(message) : message}</span>`;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  global.FHTheme = {
    applyTheme,
    toggleMode,
    showToast
  };
})(window);
