(function () {
  'use strict';

  // ── 1. View Mode ('vocals' | 'chords' | 'bass') ──
  (function initShowViewMode() {
    const VALID_MODES = ['vocals', 'chords', 'bass'];
    const MODE_LABELS = { vocals: 'תצוגת שירה', chords: 'תצוגת אקורדים', bass: 'תצוגת באס' };

    let mode = 'vocals';
    try {
      const saved = localStorage.getItem('show_view_mode');
      if (VALID_MODES.includes(saved)) {
        mode = saved;
      } else if (localStorage.getItem('show_chords_mode') === '1') {
        mode = 'chords';
        localStorage.setItem('show_view_mode', 'chords');
      }
      const urlMode = new URLSearchParams(window.location.search).get('view');
      if (VALID_MODES.includes(urlMode)) {
        mode = urlMode;
        localStorage.setItem('show_view_mode', mode);
      }
    } catch (e) { }

    window.SHOW_VIEW_MODE = mode;

    const btn = document.getElementById('showViewModeBtn');
    const menu = document.getElementById('showViewModeMenu');
    const options = menu ? menu.querySelectorAll('.view-mode-option') : [];

    const syncUI = () => {
      const cur = window.SHOW_VIEW_MODE || 'vocals';
      if (btn) {
        btn.classList.toggle('active', cur !== 'vocals');
        btn.title = MODE_LABELS[cur] || 'מצב תצוגה';
      }
      options.forEach(opt => {
        const isSelected = opt.dataset.mode === cur;
        opt.classList.toggle('selected', isSelected);
        opt.setAttribute('aria-checked', isSelected ? 'true' : 'false');
      });
    };

    const closeDropdown = () => {
      if (!menu || !btn) return;
      menu.classList.remove('open');
      menu.setAttribute('aria-hidden', 'true');
      btn.setAttribute('aria-expanded', 'false');
    };

    const toggleDropdown = (e) => {
      e.stopPropagation();
      if (!menu || !btn) return;
      const willOpen = !menu.classList.contains('open');
      menu.classList.toggle('open', willOpen);
      menu.setAttribute('aria-hidden', willOpen ? 'false' : 'true');
      btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    };

    syncUI();

    if (btn) btn.addEventListener('click', toggleDropdown);

    options.forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextMode = opt.dataset.mode;
        if (!VALID_MODES.includes(nextMode)) return;
        window.SHOW_VIEW_MODE = nextMode;
        try {
          localStorage.setItem('show_view_mode', nextMode);
        } catch (err) { }
        syncUI();
        closeDropdown();
        const toast = document.getElementById('saveToast');
        if (toast) {
          toast.textContent = MODE_LABELS[nextMode];
          toast.classList.add('show');
          clearTimeout(window.__modeToastTimer);
          window.__modeToastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
        }
      });
    });

    document.addEventListener('click', (e) => {
      if (menu && menu.classList.contains('open') && !e.target.closest('.view-mode-wrap')) {
        closeDropdown();
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && menu && menu.classList.contains('open')) {
        closeDropdown();
      }
    });
  })();

  // ── 2. Setlist Grid & Song Navigation ──
  const songs = typeof getShowSongs === 'function' ? getShowSongs() : [];
  const el = document.getElementById('songs');

  if (el) {
    songs.forEach(song => {
      const row = document.createElement('div');
      row.className = 'song-item';

      const a = document.createElement('a');
      const songSlug = song.slug || song.file;
      a.href = `?song=${encodeURIComponent(songSlug)}`;

      a.addEventListener('click', (e) => {
        e.preventDefault();
        openShowSong(songSlug);
      });

      const img = document.createElement('img');
      img.src = `../Media/songs/${song.name}.webp`;
      img.alt = song.name;
      img.className = 'song-thumb';
      img.onerror = function () {
        const placeholder = document.createElement('div');
        placeholder.className = 'song-thumb song-thumb-placeholder';
        placeholder.setAttribute('aria-hidden', 'true');
        placeholder.textContent = '🎵';
        if (this.parentNode) {
          this.parentNode.replaceChild(placeholder, this);
        }
      };

      const spanName = document.createElement('span');
      spanName.className = 'song-name';
      spanName.textContent = song.name;

      a.appendChild(img);
      a.appendChild(spanName);
      row.appendChild(a);
      el.appendChild(row);
    });
  }

  async function openShowSong(songSlug, pushHistory = true) {
    if (!songSlug) return;
    try {
      if (pushHistory) {
        history.pushState({ song: songSlug }, '', `?song=${encodeURIComponent(songSlug)}`);
      }
      document.body.classList.add('show-song');
      document.documentElement.classList.add('show-song-root');

      if (typeof window.navigateToSong === 'function') {
        await window.navigateToSong(`?song=${encodeURIComponent(songSlug)}`);
      }
    } catch (err) {
      console.error('Failed to open show song:', err);
    }
  }

  function closeShowSongInPlace(pushHistory = true) {
    if (pushHistory) {
      history.pushState({}, '', './');
    }
    if (typeof window.stopScroll === 'function') window.stopScroll();
    if (typeof window.removeGoBanner === 'function') window.removeGoBanner();

    document.querySelectorAll('.show-menu-trigger, .show-exit-btn, .show-menu-overlay, .show-karaoke-countdown').forEach(n => n.remove());

    const songView = document.getElementById('songView');
    if (songView) {
      songView.innerHTML = '';
    }

    document.body.classList.remove('show-song');
    document.documentElement.classList.remove('show-song-root');

    document.title = 'הופעה – ליאור פורת';
    fitSongFontSize();
  }
  window.closeShowSongInPlace = closeShowSongInPlace;
  window.openShowSong = openShowSong;

  window.addEventListener('popstate', () => {
    const params = new URLSearchParams(window.location.search);
    const songSlug = params.get('song');
    if (songSlug) {
      openShowSong(songSlug, false);
    } else {
      closeShowSongInPlace(false);
    }
  });

  // Check if initial URL has ?song=
  const initialSongParam = new URLSearchParams(window.location.search).get('song');
  if (initialSongParam) {
    openShowSong(initialSongParam, false);
  }

  function fitSongFontSize() {
    const names = document.querySelectorAll('.song-name');
    if (!names.length) return;

    const firstCard = document.querySelector('.song-item');
    if (!firstCard) return;

    const cardRect = firstCard.getBoundingClientRect();
    const cardHeight = cardRect.height;
    if (cardHeight <= 0) return;

    // Allow 2 lines of text comfortably within card height
    const maxAllowedByHeight = Math.floor((cardHeight * 0.82) / 2.3);
    let minFs = 12;
    let maxFs = Math.max(minFs, Math.min(maxAllowedByHeight, 26));
    let bestFs = minFs;

    const root = document.documentElement;

    while (minFs <= maxFs) {
      const testFs = Math.floor((minFs + maxFs) / 2);
      root.style.setProperty('--song-font-size', `${testFs}px`);

      let fits = true;
      for (let i = 0; i < names.length; i++) {
        const nameEl = names[i];
        const exceeds2Lines = nameEl.scrollHeight > nameEl.clientHeight + 2;
        const exceedsCardHeight = nameEl.scrollHeight > (cardHeight * 0.88);
        const exceedsCardWidth = nameEl.scrollWidth > nameEl.clientWidth + 1;

        if (exceeds2Lines || exceedsCardHeight || exceedsCardWidth) {
          fits = false;
          break;
        }
      }

      if (fits) {
        bestFs = testFs;
        minFs = testFs + 1;
      } else {
        maxFs = testFs - 1;
      }
    }

    root.style.setProperty('--song-font-size', `${bestFs}px`);
  }

  fitSongFontSize();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(fitSongFontSize);
  }
  let resizeTimer;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizeTimer);
    resizeTimer = requestAnimationFrame(fitSongFontSize);
  });

  // ── 3. Stage Colors Settings Modal ──
  const DEFAULT_COLORS = {
    verse: '#FFE600',
    chorus: '#24FF00',
    sub: '#A5B0C4',
    chord: '#FFFFFF'
  };

  let stageColors = { ...DEFAULT_COLORS };

  try {
    const saved = JSON.parse(localStorage.getItem('stage_colors') || '{}');
    if (saved.sub === '#FFE600') {
      saved.sub = '#A5B0C4';
      localStorage.setItem('stage_colors', JSON.stringify({ ...DEFAULT_COLORS, ...saved }));
    }
    stageColors = { ...DEFAULT_COLORS, ...saved };
  } catch (e) { }

  const colorModal = document.getElementById('colorSettingsModal');
  const openSettingsBtn = document.getElementById('showSettingsBtn');
  const closeSettingsBtn = document.getElementById('closeSettingsModal');
  const saveColorsBtn = document.getElementById('saveColorsBtn');
  const resetColorsBtn = document.getElementById('resetColorsBtn');
  const saveToast = document.getElementById('saveToast');

  const prevVerse = document.getElementById('prevVerse');
  const prevChorus = document.getElementById('prevChorus');
  const prevSub = document.getElementById('prevSub');
  const prevChord = document.getElementById('prevChord');

  const colorPickers = {
    verse: document.getElementById('pickerVerse'),
    chorus: document.getElementById('pickerChorus'),
    sub: document.getElementById('pickerSub'),
    chord: document.getElementById('pickerChord')
  };

  function updatePreviewScreen() {
    if (prevVerse) prevVerse.style.color = stageColors.verse;
    if (prevChorus) {
      prevChorus.style.color = stageColors.chorus;
      prevChorus.style.textShadow = `0 0 2px ${stageColors.chorus}99`;
    }
    if (prevSub) prevSub.style.color = stageColors.sub;
    if (prevChord) prevChord.style.color = stageColors.chord;

    ['verse', 'chorus', 'sub', 'chord'].forEach(type => {
      const val = stageColors[type];
      if (colorPickers[type] && val && val.startsWith('#')) {
        colorPickers[type].value = val.length === 7 ? val : '#ffffff';
      }

      const swatches = document.querySelectorAll(`.color-swatches[data-type="${type}"] .swatch-btn`);
      swatches.forEach(btn => {
        if (btn.dataset.color.toLowerCase() === (val || '').toLowerCase()) {
          btn.classList.add('selected');
        } else {
          btn.classList.remove('selected');
        }
      });
    });
  }

  function openColorModal() {
    if (!colorModal) return;
    try {
      const saved = JSON.parse(localStorage.getItem('stage_colors') || '{}');
      stageColors = { ...DEFAULT_COLORS, ...saved };
    } catch (e) { }
    updatePreviewScreen();
    colorModal.classList.add('active');
    colorModal.setAttribute('aria-hidden', 'false');
  }

  function closeColorModal() {
    if (!colorModal) return;
    colorModal.classList.remove('active');
    colorModal.setAttribute('aria-hidden', 'true');
    if (typeof ensurePedalFocus === 'function') ensurePedalFocus();
  }

  if (openSettingsBtn) openSettingsBtn.addEventListener('click', openColorModal);
  if (closeSettingsBtn) closeSettingsBtn.addEventListener('click', closeColorModal);

  if (colorModal) {
    colorModal.addEventListener('click', (e) => {
      if (e.target === colorModal) closeColorModal();
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && colorModal && colorModal.classList.contains('active')) {
      closeColorModal();
    }
  });

  document.querySelectorAll('.color-swatches .swatch-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const type = btn.closest('.color-swatches').dataset.type;
      const color = btn.dataset.color;
      stageColors[type] = color;
      updatePreviewScreen();
    });
  });

  ['verse', 'chorus', 'sub', 'chord'].forEach(type => {
    if (colorPickers[type]) {
      colorPickers[type].addEventListener('input', (e) => {
        stageColors[type] = e.target.value;
        updatePreviewScreen();
      });
    }
  });

  if (saveColorsBtn) {
    saveColorsBtn.addEventListener('click', () => {
      try {
        localStorage.setItem('stage_colors', JSON.stringify(stageColors));
      } catch (e) { }
      closeColorModal();
      if (saveToast) {
        saveToast.textContent = 'הגדרות הצבעים נשמרו בהצלחה!';
        saveToast.classList.add('show');
        clearTimeout(window.__modeToastTimer);
        window.__modeToastTimer = setTimeout(() => saveToast.classList.remove('show'), 2400);
      }
    });
  }

  if (resetColorsBtn) {
    resetColorsBtn.addEventListener('click', () => {
      stageColors = { ...DEFAULT_COLORS };
      updatePreviewScreen();
    });
  }

  // ── 4. Help Modal ──
  const helpModal = document.getElementById('showHelpModal');
  const openHelpBtn = document.getElementById('showHelpBtn');
  const closeHelpBtn = document.getElementById('closeHelpModal');
  const okHelpBtn = document.getElementById('okHelpModalBtn');

  function openHelpModal() {
    if (!helpModal) return;
    helpModal.classList.add('active');
    helpModal.setAttribute('aria-hidden', 'false');
  }

  function closeHelpModal() {
    if (!helpModal) return;
    helpModal.classList.remove('active');
    helpModal.setAttribute('aria-hidden', 'true');
  }

  if (openHelpBtn) openHelpBtn.addEventListener('click', openHelpModal);
  if (closeHelpBtn) closeHelpBtn.addEventListener('click', closeHelpModal);
  if (okHelpBtn) okHelpBtn.addEventListener('click', closeHelpModal);
  if (helpModal) {
    helpModal.addEventListener('click', (e) => {
      if (e.target === helpModal) closeHelpModal();
    });
  }
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && helpModal && helpModal.classList.contains('active')) {
      closeHelpModal();
    }
  });

  // ── 5. Screen Wake Lock ──
  (function initScreenWakeLock() {
    if (!('wakeLock' in navigator)) return;
    let wakeLock = null;

    async function requestWakeLock() {
      if (document.visibilityState !== 'visible' || wakeLock) return;
      try {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => {
          wakeLock = null;
        });
      } catch (_) {
        wakeLock = null;
      }
    }

    requestWakeLock();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
      }
    });
    ['click', 'touchstart'].forEach(evt => {
      document.addEventListener(evt, requestWakeLock, { passive: true });
    });
  })();

  // ── 6. Service Worker Registration ──
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('../sw.js', { scope: '/' }).catch(() => {
        navigator.serviceWorker.register('./sw.js').catch(() => { });
      });
    });
  }
})();
