// If opened directly as a show page outside of /show/, redirect into /show/?song=slug so it stays within PWA scope
(function checkShowRedirect() {
  try {
    const params = new URLSearchParams(window.location.search);
    const isShowMode = params.get('mode') === 'show' || params.has('show');
    const isInsideShow = window.location.pathname.replace(/\\/g, '/').toLowerCase().includes('/show/');
    if (isShowMode && !isInsideShow) {
      const rawPath = decodeURIComponent(window.location.pathname).replace(/\\/g, '/');
      const curFile = rawPath.split('/').pop().replace(/\.html$/i, '').trim();
      const cfg = window.SONG || {};
      const slug = cfg.slug || cfg.file || curFile;
      if (slug) {
        window.location.replace(`../show/?song=${encodeURIComponent(slug)}`);
      }
    }
  } catch (e) { }
})();

// Immediately apply stage colors from localStorage if in show mode
(function applyStageColors() {
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const isShow = urlParams.has('song') ||
                   urlParams.get('mode') === 'show' ||
                   urlParams.has('show') ||
                   window.location.search === '?show' ||
                   (window.location.pathname.replace(/\\/g, '/').toLowerCase().includes('/show/') && urlParams.has('song'));
    if (isShow) {
      document.documentElement.classList.add('show-song-root');
      const saved = JSON.parse(localStorage.getItem('stage_colors') || '{}');
      if (saved.verse) document.documentElement.style.setProperty('--show-text-color', saved.verse);
      if (saved.chorus) {
        document.documentElement.style.setProperty('--show-chorus-color', saved.chorus);
        document.documentElement.style.setProperty('--show-chorus-glow', saved.chorus + '99');
      }
      if (saved.sub) document.documentElement.style.setProperty('--show-sub-color', saved.sub);
      if (saved.chord) document.documentElement.style.setProperty('--show-chord-color', saved.chord);
    }
  } catch (e) { }
})();

// Build the repeated song page chrome from window.SONG and the lyrics block
document.addEventListener('DOMContentLoaded', () => {
  let nextSongUrl = null;
  let prevSongUrl = null;
  let goTimeout = null;
  let goFadeTimeout = null;
  let songHasStarted = false;
  let scrollRafId = null;
  let activeKeyframes = null;
  let playBtn = null;
  let handleUserToggleScroll = () => { };
  let stopScroll = () => { };
  let startScroll = () => { };
  let cancelAutoNext = () => { };
  let removeGoBanner = () => { };
  let nudgeScrollForward = () => { };
  let changeSpeed = () => { };
  let resetSpeed = () => { };
  let cleanupYtPlayer = () => { };

  function buildSongContent() {
    const main = document.querySelector('main.wrap') || document.body;

    const cfg = window.SONG || {};
    const title = (cfg.name || document.title).replace(/\s*[–-]\s*שירים להופעה\s*$/, '').trim();
    const urls = {
      spotify: cfg.spotifyId ? `https://open.spotify.com/track/${cfg.spotifyId}` : null,
      apple: cfg.appleId ? `https://music.apple.com/us/song/${cfg.appleId}` : null,
      youtube: cfg.youtubeId ? `https://www.youtube.com/watch?v=${cfg.youtubeId}` : null
    };

    const urlParams = new URLSearchParams(window.location.search);
    const isShow = Boolean(
      urlParams.has('song') ||
      urlParams.get('mode') === 'show' ||
      urlParams.has('show') ||
      cfg.hideFooter ||
      (window.location.pathname.replace(/\\/g, '/').toLowerCase().includes('/show/') && urlParams.has('song'))
    );
    const initialViewMode = (window.SHOW_VIEW_MODE === 'chords' || window.SHOW_VIEW_MODE === 'bass')
      ? window.SHOW_VIEW_MODE
      : 'vocals';
    const isBandViewMode = (mode) => mode === 'chords' || mode === 'bass';
    if (isShow) {
      document.body.classList.add('show-song');
      document.body.classList.toggle('show-chords-mode', isBandViewMode(initialViewMode));
      try {
        const saved = JSON.parse(localStorage.getItem('stage_colors') || '{}');
        if (saved.verse) document.documentElement.style.setProperty('--show-text-color', saved.verse);
        if (saved.chorus) {
          document.documentElement.style.setProperty('--show-chorus-color', saved.chorus);
          document.documentElement.style.setProperty('--show-chorus-glow', saved.chorus + '99');
        }
        if (saved.sub) document.documentElement.style.setProperty('--show-sub-color', saved.sub);
        if (saved.chord) document.documentElement.style.setProperty('--show-chord-color', saved.chord);
      } catch (e) { }
    }

    cleanupYtPlayer();
    // Remove any legacy duplicated markup if exists (preserve #showListTopbar if on show index)
    document.querySelectorAll('h1, .icons, .share-link, .back-link, .credits, pre, .close-btn, .song-topbar:not(#showListTopbar), .show-exit-btn, .show-menu-trigger, .show-menu-overlay, .show-karaoke-countdown, #youtube-player').forEach(n => n.remove());

    // ── Fixed top bar ────────────────────────────────────────────────────────
    const topbar = document.createElement('div');
    topbar.className = 'song-topbar';

    const topbarInner = document.createElement('div');
    topbarInner.className = 'topbar-inner';

    // Close button (×) - only needed for standard song pages
    let closeBtn = null;
    if (!isShow) {
      closeBtn = document.createElement('a');
      const songsListUrl = (window.location.origin && window.location.origin !== 'null' && window.location.protocol.startsWith('http'))
        ? (window.location.origin + '/songs/')
        : '../songs/';
      closeBtn.href = songsListUrl;
      closeBtn.className = 'close-btn';
      closeBtn.setAttribute('aria-label', 'חזרה');
      closeBtn.innerHTML = '✕';
      try {
        const ref = document.referrer ? new URL(document.referrer) : null;
        if (ref && ref.origin === location.origin && ref.href !== location.href) {
          closeBtn.href = ref.href;
        }
      } catch (_) { /* ignore */ }

      closeBtn.addEventListener('click', (e) => {
        if (window.history.length > 1) {
          e.preventDefault();
          window.history.back();
        }
      });
    }

    // Title
    const h1 = document.createElement('h1');
    h1.className = 'song-header';
    const spanTitle = document.createElement('span');
    spanTitle.className = 'title';
    spanTitle.textContent = title;
    h1.appendChild(spanTitle);

    // Read 5 distinct parts: 1. lyrics (clean), 2. chords, 3. show (vocals), 4. show-chords (band), 5. show-bass (bass)
    const lyricsNode = document.getElementById('lyrics');
    const chordsNode = document.getElementById('chords');
    const showNode = document.getElementById('show');
    const showChordsNode = document.getElementById('show-chords');
    const showBassNode = document.getElementById('show-bass');
    let lyricsText = lyricsNode ? lyricsNode.textContent.trim() : '';
    let chordsText = chordsNode ? chordsNode.textContent.trim() : '';
    let showText = showNode ? showNode.textContent.trim() : '';
    let showChordsText = showChordsNode ? showChordsNode.textContent.trim() : '';
    let showBassText = showBassNode ? showBassNode.textContent.trim() : '';

    const getShowTextForMode = (mode) => {
      if (mode === 'bass') {
        return showBassText || showChordsText || chordsText || showText || lyricsText;
      }
      if (mode === 'chords') {
        return showChordsText || chordsText || showText || lyricsText;
      }
      return showText || (cfg.mode === 'chords' ? chordsText : (lyricsText || chordsText));
    };

    const activeShowText = getShowTextForMode(initialViewMode);

    const highlightChords = (text) => {
      const rawLines = text.split('\n');
      const resultLines = [];
      let pendingSeconds = null;

      for (let i = 0; i < rawLines.length; i++) {
        let line = rawLines[i];
        const timeMatch = line.match(/[<\[](\d{1,2}):(\d{2})[>\]]/);
        let lineSeconds = null;

        if (timeMatch) {
          lineSeconds = parseInt(timeMatch[1], 10) * 60 + parseInt(timeMatch[2], 10);
          line = line.replace(timeMatch[0], '');
        }

        // If the line was solely a timestamp (and is now empty)
        if (lineSeconds !== null && line.trim() === '') {
          pendingSeconds = lineSeconds;
          continue;
        }

        // If this line is empty and we have a pending timestamp for the next section,
        // preserve the blank line and keep pendingSeconds for the upcoming text
        if (pendingSeconds !== null && line.trim() === '') {
          if (resultLines.length > 0 && !resultLines[resultLines.length - 1].includes('class="empty-line"')) {
            resultLines.push('<span class="empty-line" style="display:block;height:0.9em;"></span>');
          }
          continue;
        }

        const isSubLine = /^(\t{2,}|\t {4,}| {4,}\t| {6,})/.test(line);
        const isChorus = !isSubLine && /^(\t| {2,})/.test(line);
        const displayLine = isSubLine
          ? line.replace(/^(\t{2,}|\t {4,}| {4,}\t| {6,})/, '')
          : (isChorus ? line.replace(/^(\t| {2,})/, '') : line);
        const isChordsOnly = /\[[^\]]+\]/.test(displayLine) && !/[\u0590-\u05FF]/.test(displayLine);
        const hasDotSeparatedChords = /\]\s*\.\s*\[/.test(displayLine);

        let formatted = displayLine
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/\[(.*?)\]/g, '<b class="chord" dir="ltr">[$1]</b>')
          .replace(/♫/g, '<span class="scroll-pause-marker">♫</span>');

        if (hasDotSeparatedChords) {
          formatted = formatted.replace(
            /(<b class="chord" dir="ltr">\[.*?\]<\/b>(?:\s*\.\s*<b class="chord" dir="ltr">\[.*?\]<\/b>)+)/g,
            (seq) => {
              const cleaned = seq.replace(/<\/b>\s*\.\s*<b/g, '</b>\u200F<b');
              return `<span dir="rtl">${cleaned}</span>`;
            }
          );
        }

        const secToAttach = pendingSeconds !== null ? pendingSeconds : lineSeconds;
        if (secToAttach !== null) {
          const anchor = `<span class="scroll-time-anchor" data-seconds="${secToAttach}" style="display:inline-block;width:0;height:0;overflow:hidden;vertical-align:top;pointer-events:none;"></span>`;
          formatted = anchor + formatted;
          pendingSeconds = null;
        }

        if (isChordsOnly) {
          formatted = hasDotSeparatedChords
            ? `<span class="chords-line rtl-chords" dir="rtl">${formatted}</span>`
            : `<span class="chords-line" dir="ltr">${formatted}</span>`;
        }

        if (!line.trim()) {
          // Collapse multiple blank lines to at most one empty line spacer
          if (resultLines.length > 0 && !resultLines[resultLines.length - 1].includes('class="empty-line"')) {
            resultLines.push('<span class="empty-line" style="display:block;height:0.9em;"></span>');
          }
        } else if (isSubLine) {
          resultLines.push(`<span class="sub-line">${formatted}</span>`);
        } else if (isChorus) {
          resultLines.push(`<span class="chorus">${formatted}</span>`);
        } else {
          resultLines.push(formatted);
        }
      }

      // Strip any trailing empty lines from the end of the song
      while (resultLines.length > 0 && (resultLines[resultLines.length - 1].trim() === '' || resultLines[resultLines.length - 1].includes('class="empty-line"'))) {
        resultLines.pop();
      }

      if (pendingSeconds !== null) {
        const anchor = `<span class="scroll-time-anchor" data-seconds="${pendingSeconds}" style="display:inline-block;width:0;height:0;overflow:hidden;vertical-align:top;pointer-events:none;"></span>`;
        if (resultLines.length > 0) {
          resultLines[resultLines.length - 1] += anchor;
        } else {
          resultLines.push(anchor);
        }
        pendingSeconds = null;
      }

      let finalHtml = '';
      let prevWasBlock = false;
      for (let i = 0; i < resultLines.length; i++) {
        const lineContent = resultLines[i];
        const isBlock = lineContent.includes('class="chords-line') || lineContent.includes('class="empty-line"');

        if (i > 0) {
          if (!prevWasBlock && !isBlock) {
            finalHtml += '\n';
          }
        }

        finalHtml += lineContent;
        prevWasBlock = isBlock;
      }

      return finalHtml;
    };

    // Content <pre>
    const pre = document.createElement('pre');
    const isAutoFont = cfg.fontSize === 'auto' || (isShow && (!cfg.fontSize || cfg.fontSize === 'auto'));

    if (cfg.fontSize && cfg.fontSize !== 'auto') {
      const fs = typeof cfg.fontSize === 'number' ? `${cfg.fontSize}em` : cfg.fontSize;
      pre.style.setProperty('font-size', fs, 'important');
      document.documentElement.style.setProperty('--song-font-size', fs);
    }
    if (cfg.lineHeight) {
      pre.style.setProperty('line-height', cfg.lineHeight, 'important');
      document.documentElement.style.setProperty('--song-line-height', cfg.lineHeight);
    }
    if (!isShow) {
      pre.style.paddingBottom = '40px';
    }
    if (isShow) {
      if (activeShowText) {
        pre.innerHTML = highlightChords(activeShowText);
      }
    } else if (lyricsText || chordsText) {
      const initialShowChords = window.location.hash
        ? (window.location.hash === '#chords')
        : (cfg.mode === 'chords' && Boolean(chordsText));
      const initialText = initialShowChords ? (chordsText || lyricsText) : (lyricsText || chordsText);
      pre.innerHTML = highlightChords(initialText);
    }

    const fitSongFontSize = () => {
      if (!isAutoFont || !pre.isConnected) return;

      // Available content width inside pre
      const computed = window.getComputedStyle(pre);
      const parsedPl = parseFloat(computed.paddingLeft);
      const parsedPr = parseFloat(computed.paddingRight);
      const paddingLeft = Number.isFinite(parsedPl) ? parsedPl : 2;
      const paddingRight = Number.isFinite(parsedPr) ? parsedPr : 4;
      const availableWidth = Math.max(100, (pre.clientWidth || window.innerWidth) - paddingLeft - paddingRight - 2);

      // Initial estimation using an off-screen clone with identical styling
      const measurer = document.createElement('div');
      measurer.style.cssText = `
      position: absolute !important;
      top: -99999px !important;
      left: -99999px !important;
      visibility: hidden !important;
      white-space: pre !important;
      width: max-content !important;
      max-width: none !important;
      margin: 0 !important;
      padding: 0 !important;
      border: none !important;
      font-family: ${computed.fontFamily} !important;
      font-weight: ${computed.fontWeight} !important;
      letter-spacing: ${computed.letterSpacing} !important;
      font-size: 50px !important;
      line-height: normal !important;
    `;
      measurer.innerHTML = pre.innerHTML;
      document.body.appendChild(measurer);

      const measurerWidth = measurer.getBoundingClientRect().width;
      measurer.remove();

      if (measurerWidth <= 0) return;

      let targetPx = 50 * (availableWidth / measurerWidth);

      // Fine-tune against actual pre rendering (converges even with fixed-px margins/subpixel rounding)
      const oldWs = pre.style.whiteSpace;
      pre.style.setProperty('white-space', 'pre', 'important');
      for (let iter = 0; iter < 3; iter++) {
        pre.style.setProperty('font-size', `${Math.floor(targetPx * 10) / 10}px`, 'important');
        const actualTextWidth = pre.scrollWidth - paddingLeft - paddingRight;
        if (actualTextWidth > availableWidth - 4) {
          targetPx = targetPx * ((availableWidth - 6) / actualTextWidth);
        } else {
          break;
        }
      }
      pre.style.whiteSpace = oldWs;

      // Limits
      const isMobile = window.innerWidth <= 500;
      const defaultMin = isMobile ? 14 : 20;
      const minPx = typeof cfg.minFontSize === 'number' ? cfg.minFontSize : defaultMin;
      const maxPx = typeof cfg.maxFontSize === 'number' ? cfg.maxFontSize : 140;
      targetPx = Math.max(minPx, Math.min(maxPx, targetPx));

      // Round down to 1 decimal place to guarantee no subpixel overflow
      targetPx = Math.floor(targetPx * 10) / 10;

      const fsStr = `${targetPx}px`;
      pre.style.setProperty('font-size', fsStr, 'important');
      document.documentElement.style.setProperty('--song-font-size', fsStr);
    };

    // credits – declared early so updateView can show/hide it
    const cr = document.createElement('div');
    cr.className = 'credits';
    if (cfg.lyricsBy) {
      const line1 = document.createElement('div');
      line1.textContent = 'מילים: ' + cfg.lyricsBy;
      cr.appendChild(line1);
    }

    // ── Auto-scroll state variables (declared early to avoid TDZ errors on load) ──
    scrollRafId = null;
    let scrollSpeed = (cfg.scrollSpeed ?? 0.1) * (isShow ? 2 : 1);
    let scrollAccum = 0;
    let pauseUntil = 0;
    let pausePositions = [];
    let nextPauseIdx = 0;

    // Timed scroll state
    let currentElapsedSec = 0;
    let lastTargetY = 0;
    activeKeyframes = null;
    let nudgeBonusRemaining = 0;
    let nudgeScrollPxRemaining = 0;

    // Speed modifier & controls (persisted in localStorage per song)
    const rawSongPath = decodeURIComponent(window.location.pathname).replace(/\\/g, '/');
    const songFile = rawSongPath.split('/').pop().replace(/\.html$/i, '').trim();
    const songStorageKey = (songFile && songFile !== 'index') ? songFile : (title || (cfg && cfg.spotifyId) || 'default_song');

    const parseSpeedModifier = (val) => {
      if (val == null) return 0;
      if (typeof val === 'number') {
        if (Math.abs(val) >= 1) return val / 100;
        return val;
      }
      if (typeof val === 'string') {
        const num = parseFloat(val.replace('%', ''));
        if (!isNaN(num)) {
          if (val.includes('%') || Math.abs(num) >= 1) return num / 100;
          return num;
        }
      }
      return 0;
    };

    const getSavedSpeedModifier = () => {
      try {
        const savedMap = JSON.parse(localStorage.getItem('song_speeds') || '{}');
        if (!savedMap) return null;
        const candidates = [songStorageKey, songFile, title].filter(Boolean);
        for (const key of candidates) {
          if (savedMap[key] !== undefined && savedMap[key] !== null) {
            return parseSpeedModifier(savedMap[key]);
          }
        }
      } catch (e) { }
      return null;
    };

    const saveCurrentSpeed = (mod) => {
      try {
        const savedMap = JSON.parse(localStorage.getItem('song_speeds') || '{}');
        savedMap[songStorageKey] = mod;
        localStorage.setItem('song_speeds', JSON.stringify(savedMap));
      } catch (e) { }
    };

    const removeSavedSpeed = () => {
      try {
        const savedMap = JSON.parse(localStorage.getItem('song_speeds') || '{}');
        const candidates = [songStorageKey, songFile, title].filter(Boolean);
        let changed = false;
        candidates.forEach(k => {
          if (savedMap[k] !== undefined) {
            delete savedMap[k];
            changed = true;
          }
        });
        if (changed) {
          localStorage.setItem('song_speeds', JSON.stringify(savedMap));
        }
      } catch (e) { }
    };

    const initialSavedMod = getSavedSpeedModifier();
    let speedModifier = initialSavedMod !== null ? initialSavedMod : parseSpeedModifier(cfg.speedModifier);
    let speedMultiplier = Math.max(0.4, Math.min(2.5, Math.round((1.0 + speedModifier) * 100) / 100));

    let speedBadge = null;
    const updateSpeedDisplay = () => {
      if (!speedBadge) return;
      const pct = Math.round(speedMultiplier * 100);
      speedBadge.textContent = `${pct}%`;
      const diff = Math.round(speedModifier * 100);
      const diffStr = diff > 0 ? `+${diff}%` : (diff < 0 ? `${diff}%` : '0%');
      const titleText = `מהירות: ${pct}% (${diffStr}) - לחץ לאיפוס`;
      speedBadge.setAttribute('title', titleText);
      speedBadge.setAttribute('aria-label', titleText);
    };

    changeSpeed = (delta) => {
      speedModifier = Math.round((speedModifier + delta) * 100) / 100;
      speedMultiplier = Math.max(0.4, Math.min(2.5, Math.round((1.0 + speedModifier) * 100) / 100));
      saveCurrentSpeed(speedModifier);
      updateSpeedDisplay();
    };

    resetSpeed = () => {
      removeSavedSpeed();
      speedModifier = parseSpeedModifier(cfg.speedModifier);
      speedMultiplier = Math.max(0.4, Math.min(2.5, Math.round((1.0 + speedModifier) * 100) / 100));
      updateSpeedDisplay();
    };

    const btnMinus = document.createElement('button');
    btnMinus.className = 'speed-btn speed-minus';
    btnMinus.setAttribute('aria-label', 'האט מהירות ב-1%');
    btnMinus.title = 'האט ב-1%';
    btnMinus.innerHTML = '<i class="fa-solid fa-minus"></i>';
    btnMinus.addEventListener('click', (e) => {
      e.stopPropagation();
      changeSpeed(-0.01);
    });

    speedBadge = document.createElement('span');
    speedBadge.className = 'speed-badge';
    speedBadge.addEventListener('click', (e) => {
      e.stopPropagation();
      resetSpeed();
    });
    updateSpeedDisplay();

    const btnPlus = document.createElement('button');
    btnPlus.className = 'speed-btn speed-plus';
    btnPlus.setAttribute('aria-label', 'הגבר מהירות ב-1%');
    btnPlus.title = 'הגבר ב-1%';
    btnPlus.innerHTML = '<i class="fa-solid fa-plus"></i>';
    btnPlus.addEventListener('click', (e) => {
      e.stopPropagation();
      changeSpeed(0.01);
    });

    // Auto-scroll Play/Stop button – available for all views (lyrics & chords)
    playBtn = null;
    if ((isShow && activeShowText) || (!isShow && (lyricsText || chordsText))) {
      playBtn = document.createElement('button');
      playBtn.id = 'scroll-play-btn';
      playBtn.setAttribute('aria-label', 'הפעל גלילה אוטומטית');
      playBtn.innerHTML = '<i class="fa-solid fa-angles-down"></i>';
    }

    // Song slug & hash state
    const songSlug = (cfg && cfg.slug) || '';

    const updateAddressBar = (hash) => {
      if (isShow) return;
      const displayHash = (hash === '#chords') ? '#chords' : '';
      if (window.location.hash !== displayHash) {
        try {
          const cleanUrl = window.location.pathname + window.location.search + displayHash;
          history.replaceState(null, '', cleanUrl);
        } catch (_) {}
      }
    };

    // מילים / אקורדים toggle (only outside show mode; never overwrite #show)
    if (!isShow && lyricsText && chordsText) {
      const toggle = document.createElement('div');
      toggle.className = 'view-toggle';

      const btnLyrics = document.createElement('button');
      btnLyrics.className = 'toggle-btn';
      btnLyrics.textContent = 'מילים';

      const btnChords = document.createElement('button');
      btnChords.className = 'toggle-btn';
      btnChords.textContent = 'אקורדים';

      const separator = document.createElement('span');
      separator.className = 'toggle-separator';
      separator.textContent = '|';

      toggle.appendChild(btnLyrics);
      toggle.appendChild(separator);
      toggle.appendChild(btnChords);
      h1.appendChild(toggle);

      const updateView = (showChords) => {
        if (scrollRafId) stopScroll();
        currentElapsedSec = 0;
        lastTargetY = 0;
        activeKeyframes = null;
        pre.innerHTML = highlightChords(showChords ? chordsText : lyricsText);
        btnLyrics.classList.toggle('active', !showChords);
        btnChords.classList.toggle('active', showChords);
        const hash = showChords ? '#chords' : '#lyrics';
        updateAddressBar(hash);
        // hide credits in chords view
        if (cr) cr.style.display = showChords ? 'none' : '';
        if (playBtn) playBtn.style.display = '';
        if (isAutoFont) fitSongFontSize();
      };

      btnLyrics.addEventListener('click', () => updateView(false));
      btnChords.addEventListener('click', () => updateView(true));
      const initialShowChords = window.location.hash
        ? (window.location.hash === '#chords')
        : (cfg.mode === 'chords' && Boolean(chordsText));
      updateView(initialShowChords);
    } else if (!isShow) {
      const initialHash = (window.location.hash === '#chords' || (!lyricsText && chordsText))
        ? '#chords'
        : (window.location.hash || '');
      updateAddressBar(initialHash);
    }

    // YouTube Play/Stop button (available for any song with youtubeId in regular mode)
    if (cfg.youtubeId && !isShow) {
      let ytPlayBtn = null;
      let ytIframe = null;
      let ytPlaying = false;
      let isYtReady = false;
      let pendingPlay = false;
      let playRetryTimer = null;

      const setYtPlaying = (playing) => {
        if (!ytPlayBtn) return;
        ytPlaying = playing;
        ytPlayBtn.textContent = playing ? '■' : '▶';
        ytPlayBtn.setAttribute('aria-label', playing ? 'עצור שיר' : 'נגן שיר מיוטיוב');
        ytPlayBtn.classList.toggle('active', playing);
      };

      const sendYtCommand = (func, args) => {
        if (!ytIframe || !ytIframe.contentWindow) return;
        try {
          ytIframe.contentWindow.postMessage(JSON.stringify({
            event: 'command',
            func: func,
            args: args !== undefined ? args : ''
          }), '*');
        } catch (_) {}
      };

      const initYtIframe = () => {
        if (ytIframe && document.body.contains(ytIframe)) return ytIframe;
        // Clean up any stale iframe
        document.querySelectorAll('#youtube-player').forEach(el => el.remove());

        ytIframe = document.createElement('iframe');
        ytIframe.id = 'youtube-player';
        ytIframe.style.cssText = 'position:fixed;bottom:0;left:0;width:200px;height:200px;opacity:0.001;pointer-events:none;border:none;z-index:-9999;';
        ytIframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture');
        ytIframe.setAttribute('title', 'נגן שיר מיוטיוב');

        const originParam = (window.location.protocol.startsWith('http') && window.location.origin && window.location.origin !== 'null')
          ? `&origin=${encodeURIComponent(window.location.origin)}`
          : '';
        ytIframe.src = `https://www.youtube.com/embed/${cfg.youtubeId}?enablejsapi=1&playsinline=1${originParam}`;

        ytIframe.addEventListener('load', () => {
          isYtReady = true;
          sendYtCommand('listening');
          if (pendingPlay) {
            sendYtCommand('playVideo');
          }
        });

        document.body.appendChild(ytIframe);
        return ytIframe;
      };

      const handleYtMessage = (event) => {
        let data = event.data;
        if (typeof data === 'string') {
          try {
            data = JSON.parse(data);
          } catch (_) {
            return;
          }
        }
        if (!data || typeof data !== 'object') return;

        if (data.event === 'onReady') {
          isYtReady = true;
          if (pendingPlay) {
            sendYtCommand('playVideo');
          }
        }

        let state = null;
        if (data.event === 'onStateChange') {
          state = data.info;
        } else if (data.info && typeof data.info.playerState !== 'undefined') {
          state = data.info.playerState;
        }

        if (state !== null) {
          if (state === 1) { // Playing
            pendingPlay = false;
            if (playRetryTimer) {
              clearInterval(playRetryTimer);
              playRetryTimer = null;
            }
            setYtPlaying(true);
            if (typeof startScroll === 'function') {
              startScroll();
            }
          } else if (state === 2) { // Paused
            if (!pendingPlay) {
              setYtPlaying(false);
              if (typeof stopScroll === 'function') {
                stopScroll();
              }
            }
          } else if (state === 0) { // Ended
            pendingPlay = false;
            if (playRetryTimer) {
              clearInterval(playRetryTimer);
              playRetryTimer = null;
            }
            setYtPlaying(false);
            if (typeof stopScroll === 'function') {
              stopScroll();
            }
          }
        }
      };

      window.addEventListener('message', handleYtMessage);

      cleanupYtPlayer = () => {
        pendingPlay = false;
        if (playRetryTimer) {
          clearInterval(playRetryTimer);
          playRetryTimer = null;
        }
        window.removeEventListener('message', handleYtMessage);
        if (ytIframe) {
          sendYtCommand('stopVideo');
          ytIframe.remove();
          ytIframe = null;
        }
      };

      // Pre-initialize iframe so it is already loaded before user clicks
      initYtIframe();

      ytPlayBtn = document.createElement('button');
      ytPlayBtn.id = 'youtube-play-btn';
      ytPlayBtn.setAttribute('aria-label', 'נגן שיר מיוטיוב');
      ytPlayBtn.textContent = '▶';
      h1.appendChild(ytPlayBtn);

      ytPlayBtn.addEventListener('click', () => {
        if (ytPlaying) {
          pendingPlay = false;
          if (playRetryTimer) {
            clearInterval(playRetryTimer);
            playRetryTimer = null;
          }
          sendYtCommand('pauseVideo');
          setYtPlaying(false);
          if (typeof stopScroll === 'function') {
            stopScroll();
          }
        } else {
          pendingPlay = true;
          setYtPlaying(true);
          initYtIframe();
          sendYtCommand('playVideo');
          if (typeof startScroll === 'function') {
            startScroll();
          }

          // If YouTube is still completing its initial handshake, retry sending playVideo until playing starts
          if (playRetryTimer) clearInterval(playRetryTimer);
          let attempts = 0;
          playRetryTimer = setInterval(() => {
            attempts++;
            if (!pendingPlay || ytPlaying || attempts > 6) {
              clearInterval(playRetryTimer);
              playRetryTimer = null;
              return;
            }
            sendYtCommand('playVideo');
          }, 350);
        }
      });
    }

    // Attach auto-scroll play button to standard topbar
    if (playBtn && !isShow) {
      h1.appendChild(playBtn);
    }

    nextSongUrl = null;
    prevSongUrl = null;
    goTimeout = null;
    goFadeTimeout = null;
    songHasStarted = false;
    let showMenuTrigger = null;
    let showExitBtn = null;

    removeGoBanner = function () {
      if (goTimeout) {
        clearTimeout(goTimeout);
        goTimeout = null;
      }
      if (goFadeTimeout) {
        clearTimeout(goFadeTimeout);
        goFadeTimeout = null;
      }
      const kEl = document.querySelector('.show-karaoke-countdown');
      if (kEl) {
        kEl.remove();
      }
    };

    function showGoBanner() {
      if (!isShow) return;
      removeGoBanner();

      const bpm = (cfg && typeof cfg.tempo === 'number' && cfg.tempo > 0) ? cfg.tempo : 100;
      const beatMs = Math.max(250, Math.min(1500, Math.round(60000 / bpm)));
      const steps = ['3', '2', '1'];

      // Sync metronome pendulum phase with the 3-2-1-GO count-in
      if (showMenuTrigger) {
        const arm = showMenuTrigger.querySelector('.show-metronome-arm');
        if (arm) {
          arm.style.animation = 'none';
          void arm.offsetWidth;
          arm.style.animation = '';
        }
      }

      const renderCue = (text, isGo, durationMs) => {
        let kEl = document.querySelector('.show-karaoke-countdown');
        if (!kEl) {
          kEl = document.createElement('div');
          kEl.className = 'show-karaoke-countdown';
          document.body.appendChild(kEl);
        }
        kEl.classList.remove('is-stop');
        kEl.classList.toggle('is-go', isGo);
        kEl.textContent = text;
        kEl.style.animation = 'none';
        void kEl.offsetWidth; // trigger reflow for animation
        kEl.style.animation = `${isGo ? 'karaokeGo' : 'karaokeBeat'} ${durationMs}ms ease-out forwards`;
      };

      let stepIdx = 0;
      const runStep = () => {
        if (stepIdx < steps.length) {
          renderCue(steps[stepIdx], false, beatMs);
          stepIdx++;
          goTimeout = setTimeout(runStep, beatMs);
        } else {
          goTimeout = null;
          startScroll();
          const goDurationMs = Math.max(500, Math.min(beatMs, 900));
          renderCue('GO', true, goDurationMs);
          goFadeTimeout = setTimeout(() => {
            goFadeTimeout = null;
            const kEl = document.querySelector('.show-karaoke-countdown');
            if (kEl) kEl.remove();
          }, goDurationMs);
        }
      };

      runStep();
    }

    function showStopBanner() {
      if (!isShow) return;
      removeGoBanner();

      const durationMs = 750;
      let kEl = document.querySelector('.show-karaoke-countdown');
      if (!kEl) {
        kEl = document.createElement('div');
        kEl.className = 'show-karaoke-countdown';
        document.body.appendChild(kEl);
      }
      kEl.classList.remove('is-go');
      kEl.classList.add('is-stop');
      kEl.textContent = 'STOP';
      kEl.style.animation = 'none';
      void kEl.offsetWidth;
      kEl.style.animation = `karaokeStop ${durationMs}ms ease-out forwards`;

      goFadeTimeout = setTimeout(() => {
        goFadeTimeout = null;
        const el = document.querySelector('.show-karaoke-countdown');
        if (el) el.remove();
      }, durationMs);
    }

    function onSongComplete() {
      removeGoBanner();
    }

    cancelAutoNext = function () {
      removeGoBanner();
    };

    const SHOW_SONGS = (typeof getShowSongs === 'function')
      ? getShowSongs()
      : (window.SHOW_SONGS || []);

    if (isShow) {
      if ('serviceWorker' in navigator) {
        const swPath = (window.location.pathname.replace(/\\/g, '/').toLowerCase().includes('/content/') ||
                        window.location.pathname.replace(/\\/g, '/').toLowerCase().includes('/songs/')) ? '../sw.js' : './sw.js';
        navigator.serviceWorker.register(swPath).catch(() => {});
      }

      // Find current song index in show list (1-indexed for stage display)
      const rawPath = decodeURIComponent(window.location.pathname).replace(/\\/g, '/');
      const curFile = rawPath.split('/').pop().replace(/\.html$/i, '').trim();
      const curTitle = document.title.trim();
      const songParam = urlParams.get('song');

      let idx = -1;
      if (songParam) {
        idx = SHOW_SONGS.findIndex(s => s.slug === songParam || s.file === songParam || s.name === songParam);
      }
      if (idx === -1) {
        idx = SHOW_SONGS.findIndex(s => s.file === curFile || s.name === curFile || s.name === curTitle || s.file === curTitle);
      }
      if (idx === -1) {
        idx = SHOW_SONGS.findIndex(s => curTitle.includes(s.name) || curTitle.includes(s.file));
      }
      const songNumber = idx !== -1 ? (idx + 1) : '';

      // ── Single Floating Menu Trigger Button (Live Tempo Metronome) ──
      const menuTrigger = document.createElement('button');
      showMenuTrigger = menuTrigger;
      menuTrigger.className = 'show-menu-trigger pre-start';
      const songTempo = (cfg && typeof cfg.tempo === 'number' && cfg.tempo > 0) ? cfg.tempo : 0;
      if (songTempo > 0) {
        menuTrigger.classList.add('has-tempo');
        menuTrigger.style.setProperty('--metronome-cycle', `${(120 / songTempo).toFixed(4)}s`);
        menuTrigger.style.setProperty('--metronome-beat', `${(60 / songTempo).toFixed(4)}s`);
      }
      menuTrigger.setAttribute('aria-label', 'הגדרות מופע');
      menuTrigger.title = songTempo > 0 ? `הגדרות מופע (${songTempo} BPM)` : 'הגדרות מופע';
      menuTrigger.innerHTML = `
        <svg class="show-metronome-svg" viewBox="0 0 40 40" width="72" height="72" fill="none" aria-hidden="true">
          <path class="show-metronome-body" d="M14 9h12l6.2 24.5a2.2 2.2 0 0 1-2.14 2.75H9.94a2.2 2.2 0 0 1-2.14-2.75L14 9Z" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" />
          <line class="show-metronome-base" x1="11" y1="30" x2="29" y2="30" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
          <g class="show-metronome-arm">
            <line x1="20" y1="30" x2="20" y2="3" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" />
            <rect x="15.8" y="8.5" width="8.4" height="5.6" rx="1.6" fill="currentColor" />
            <circle cx="20" cy="30" r="3" fill="currentColor" />
          </g>
        </svg>`;
      document.body.prepend(menuTrigger);

      // ── Fixed Top-Left Red Exit Button (X) to Return to Songs List ──
      const isInsideShowPath = window.location.pathname.replace(/\\/g, '/').toLowerCase().includes('/show/');
      const exitBtn = document.createElement('a');
      showExitBtn = exitBtn;
      exitBtn.href = isInsideShowPath ? './' : '../show/index.html';
      exitBtn.className = 'show-exit-btn';
      exitBtn.setAttribute('aria-label', 'חזרה לרשימת השירים');
      exitBtn.title = 'חזרה לרשימת השירים';
      exitBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
      exitBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (typeof stopScroll === 'function') stopScroll();
        if (typeof removeGoBanner === 'function') removeGoBanner();
        if (isInsideShowPath && typeof window.closeShowSongInPlace === 'function') {
          window.closeShowSongInPlace();
        } else {
          window.location.href = exitBtn.href;
        }
      });
      document.body.prepend(exitBtn);

      // ── Menu Modal Overlay & Card ──
      const menuOverlay = document.createElement('div');
      menuOverlay.className = 'show-menu-overlay';

      const menuCard = document.createElement('div');
      menuCard.className = 'show-menu-card';

      // Header: Song Title + Close '×'
      const menuHeader = document.createElement('div');
      menuHeader.className = 'show-menu-header';

      const songTitleEl = document.createElement('div');
      songTitleEl.className = 'show-menu-song-title';
      songTitleEl.textContent = (songNumber ? `${songNumber}. ` : '') + title;

      const menuActions = document.createElement('div');
      menuActions.style.cssText = 'display:flex;align-items:center;gap:10px;flex-shrink:0;';

      let songViewMode = initialViewMode;
      const viewWrap = document.createElement('div');
      viewWrap.className = 'show-menu-view-wrap';

      const menuViewBtn = document.createElement('button');
      menuViewBtn.type = 'button';
      menuViewBtn.className = 'show-menu-close-btn show-menu-chords-btn' + (songViewMode !== 'vocals' ? ' active' : '');
      menuViewBtn.setAttribute('aria-label', 'בחר תצוגה לשיר זה');
      menuViewBtn.setAttribute('aria-haspopup', 'menu');
      menuViewBtn.setAttribute('aria-expanded', 'false');
      menuViewBtn.title = 'בחר תצוגה לשיר זה בלבד';
      menuViewBtn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';

      const viewDropdown = document.createElement('div');
      viewDropdown.className = 'show-menu-view-dropdown';
      viewDropdown.setAttribute('role', 'menu');
      viewDropdown.setAttribute('aria-hidden', 'true');

      const songViewModes = [
        { key: 'vocals', label: 'שירה' },
        { key: 'chords', label: 'אקורדים' },
        { key: 'bass', label: 'באס' }
      ];

      const syncSongViewDropdown = () => {
        menuViewBtn.classList.toggle('active', songViewMode !== 'vocals');
        viewDropdown.querySelectorAll('.show-menu-view-opt').forEach(opt => {
          const isSel = opt.dataset.mode === songViewMode;
          opt.classList.toggle('selected', isSel);
          opt.setAttribute('aria-checked', isSel ? 'true' : 'false');
        });
      };

      const closeViewDropdown = () => {
        viewDropdown.classList.remove('open');
        viewDropdown.setAttribute('aria-hidden', 'true');
        menuViewBtn.setAttribute('aria-expanded', 'false');
      };

      songViewModes.forEach(({ key, label }) => {
        const opt = document.createElement('button');
        opt.type = 'button';
        opt.className = 'show-menu-view-opt';
        opt.dataset.mode = key;
        opt.setAttribute('role', 'menuitemradio');
        opt.innerHTML = `<span>${label}</span><i class="fa-solid fa-check show-menu-view-check"></i>`;
        opt.addEventListener('click', (e) => {
          e.stopPropagation();
          songViewMode = key;
          if (scrollRafId) stopScroll();
          activeKeyframes = null;
          document.body.classList.toggle('show-chords-mode', isBandViewMode(songViewMode));
          const nextText = getShowTextForMode(songViewMode);
          if (nextText) {
            pre.innerHTML = highlightChords(nextText);
          }
          if (isAutoFont) fitSongFontSize();
          syncSongViewDropdown();
          closeViewDropdown();
        });
        viewDropdown.appendChild(opt);
      });

      syncSongViewDropdown();

      menuViewBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !viewDropdown.classList.contains('open');
        viewDropdown.classList.toggle('open', willOpen);
        viewDropdown.setAttribute('aria-hidden', willOpen ? 'false' : 'true');
        menuViewBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      });

      menuCard.addEventListener('click', (e) => {
        if (viewDropdown.classList.contains('open') && !e.target.closest('.show-menu-view-wrap')) {
          closeViewDropdown();
        }
      });

      viewWrap.appendChild(menuViewBtn);
      viewWrap.appendChild(viewDropdown);

      const menuCloseBtn = document.createElement('button');
      menuCloseBtn.className = 'show-menu-close-btn';
      menuCloseBtn.setAttribute('aria-label', 'סגור תפריט');
      menuCloseBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';

      menuActions.appendChild(viewWrap);
      menuActions.appendChild(menuCloseBtn);
      menuHeader.appendChild(songTitleEl);
      menuHeader.appendChild(menuActions);
      menuCard.appendChild(menuHeader);

      // ── Section 1: Speed controls (Minus / Reset-100% / Plus) ──
      const speedSection = document.createElement('div');
      speedSection.className = 'show-menu-section';

      const speedGroup = document.createElement('div');
      speedGroup.className = 'show-menu-speed-group';
      btnMinus.className = 'show-menu-speed-btn';
      btnMinus.setAttribute('aria-label', 'האט מהירות');
      btnPlus.className = 'show-menu-speed-btn';
      btnPlus.setAttribute('aria-label', 'הגבר מהירות');
      speedBadge.className = 'show-menu-speed-badge';
      updateSpeedDisplay();

      const speedLabel = document.createElement('div');
      speedLabel.className = 'show-menu-section-label';
      speedLabel.textContent = 'מהירות גלילה';
      speedSection.appendChild(speedLabel);

      speedGroup.appendChild(btnPlus);
      speedGroup.appendChild(speedBadge);
      speedGroup.appendChild(btnMinus);
      speedSection.appendChild(speedGroup);
      menuCard.appendChild(speedSection);

      // ── Section 2: Song Navigation (Next / Prev) ──
      let inlineTunerSlot = null;

      // Toggle menu
      const openMenu = () => {
        menuOverlay.classList.add('open');
        document.body.classList.add('show-menu-opened');
        if (inlineTunerSlot && typeof window.mountInlineTuner === 'function') {
          window.mountInlineTuner(inlineTunerSlot);
        }
      };
      const closeMenu = () => {
        menuOverlay.classList.remove('open');
        document.body.classList.remove('show-menu-opened');
        if (typeof window.unmountInlineTuner === 'function') {
          window.unmountInlineTuner();
        }
      };

      if (idx !== -1) {
        const isShowPath = window.location.pathname.replace(/\\/g, '/').toLowerCase().includes('/show/');
        const showParam = isShow ? '?mode=show' : '';
        // Set URLs for swipe and pedal navigation (loops continuously)
        if (idx < SHOW_SONGS.length - 1) {
          const nextSong = SHOW_SONGS[idx + 1];
          const nextSlug = nextSong.slug || nextSong.file || nextSong.name;
          nextSongUrl = isShowPath
            ? `?song=${encodeURIComponent(nextSlug)}`
            : `${encodeURIComponent(nextSong.file || nextSong.name)}.html${showParam}`;
        } else {
          // Last song loops back to the first song
          const firstSong = SHOW_SONGS[0];
          const firstSlug = firstSong.slug || firstSong.file || firstSong.name;
          nextSongUrl = isShowPath
            ? `?song=${encodeURIComponent(firstSlug)}`
            : `${encodeURIComponent(firstSong.file || firstSong.name)}.html${showParam}`;
        }
        if (idx > 0) {
          const prevSong = SHOW_SONGS[idx - 1];
          const prevSlug = prevSong.slug || prevSong.file || prevSong.name;
          prevSongUrl = isShowPath
            ? `?song=${encodeURIComponent(prevSlug)}`
            : `${encodeURIComponent(prevSong.file || prevSong.name)}.html${showParam}`;
        } else {
          // First song loops back to the last song
          const lastSong = SHOW_SONGS[SHOW_SONGS.length - 1];
          const lastSlug = lastSong.slug || lastSong.file || lastSong.name;
          prevSongUrl = isShowPath
            ? `?song=${encodeURIComponent(lastSlug)}`
            : `${encodeURIComponent(lastSong.file || lastSong.name)}.html${showParam}`;
        }
      }

      // Return to show songs list
      const isInsideShow = window.location.pathname.replace(/\\/g, '/').toLowerCase().includes('/show/');
      const listBtn = document.createElement('a');
      listBtn.href = isInsideShow ? './' : '../show/index.html';
      listBtn.className = 'show-menu-list-btn';
      listBtn.innerHTML = '<i class="fa-solid fa-list-ul"></i> <span>רשימת השירים</span>';
      listBtn.addEventListener('click', (e) => {
        if (isInsideShow && typeof window.closeShowSongInPlace === 'function') {
          e.preventDefault();
          e.stopPropagation();
          closeMenu();
          if (typeof stopScroll === 'function') stopScroll();
          if (typeof removeGoBanner === 'function') removeGoBanner();
          window.closeShowSongInPlace();
        }
      });
      menuCard.appendChild(listBtn);

      // Compact live guitar tuner directly below songs list button
      if (typeof window.mountInlineTuner === 'function') {
        inlineTunerSlot = document.createElement('div');
        inlineTunerSlot.className = 'show-menu-tuner-slot';
        menuCard.appendChild(inlineTunerSlot);
      }

      menuOverlay.appendChild(menuCard);
      document.body.appendChild(menuOverlay);

      menuTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        if (menuOverlay.classList.contains('open')) {
          closeMenu();
        } else {
          openMenu();
        }
      });

      menuCloseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeMenu();
      });

      menuOverlay.addEventListener('click', (e) => {
        if (e.target === menuOverlay) {
          closeMenu();
        }
      });

      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && menuOverlay.classList.contains('open')) {
          closeMenu();
        }
      });
    } else {
      // Assemble standard topbar: [ title+toggle+play ]   [ × ]
      topbarInner.appendChild(h1);
      topbarInner.appendChild(closeBtn);
      topbar.appendChild(topbarInner);
      document.body.prepend(topbar);
    }

    // Keep --topbar-height CSS variable in sync with actual rendered topbar height
    const updateTopbarHeight = () => {
      if (topbar && topbar.offsetHeight) {
        document.documentElement.style.setProperty('--topbar-height', `${topbar.offsetHeight}px`);
      }
    };
    updateTopbarHeight();
    window.addEventListener('resize', updateTopbarHeight);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(updateTopbarHeight);
    }

    // Listen icons (placed before song text for easy access)
    if (!isShow) {
      const hasAnyLink = Boolean(urls.spotify || urls.apple || urls.youtube);
      if (hasAnyLink) {
        const icons = document.createElement('div');
        icons.className = 'icons';

        const mkIcon = (href, cls, label) => {
          if (!href) return null;
          const a = document.createElement('a');
          a.href = href;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.className = 'song-icon';
          a.setAttribute('aria-label', label);
          const i = document.createElement('i');
          i.className = cls;
          a.appendChild(i);
          return a;
        };

        [mkIcon(urls.spotify, 'fa-brands fa-spotify', 'Spotify'),
        mkIcon(urls.apple, 'fa-brands fa-apple', 'Apple Music'),
        mkIcon(urls.youtube, 'fa-brands fa-youtube', 'YouTube')
        ].forEach(x => x && icons.appendChild(x));
        main.appendChild(icons);
      }
    }

    // Content goes into main (below the topbar and listen icons)
    main.appendChild(pre);

    if (isAutoFont) {
      fitSongFontSize();
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => {
          fitSongFontSize();
        });
      }
      setTimeout(fitSongFontSize, 200);
      setTimeout(fitSongFontSize, 600);
      let resizeTimer;
      window.addEventListener('resize', () => {
        cancelAnimationFrame(resizeTimer);
        resizeTimer = requestAnimationFrame(fitSongFontSize);
      });
      window.addEventListener('orientationchange', () => {
        setTimeout(fitSongFontSize, 100);
        setTimeout(fitSongFontSize, 400);
      });
    }

    if (!isShow) {
      main.appendChild(cr);

      const spacer1 = document.createElement('div');
      spacer1.style.height = '20px';
      main.appendChild(spacer1);

      const actionRow = document.createElement('div');
      actionRow.style.cssText = 'display:flex;gap:36px;align-items:center;flex-wrap:wrap;';

      const share = document.createElement('a');
      share.href = '#';
      share.className = 'share-link';
      share.id = 'shareBtn';
      share.setAttribute('aria-label', 'שתף עמוד זה');
      share.innerHTML = '<i class="fa-solid fa-share-nodes"></i> שיתוף';
      actionRow.appendChild(share);

      const printBtn = document.createElement('a');
      printBtn.href = '#';
      printBtn.className = 'share-link';
      printBtn.id = 'printBtn';
      printBtn.setAttribute('aria-label', 'הדפס עמוד זה');
      printBtn.innerHTML = '<i class="fa-solid fa-print"></i> הדפסה';
      printBtn.addEventListener('click', (e) => { e.preventDefault(); window.print(); });
      actionRow.appendChild(printBtn);

      main.appendChild(actionRow);

      const spacer2 = document.createElement('div');
      spacer2.style.height = '20px';
      main.appendChild(spacer2);
    }

    // ── Auto-scroll ────────────────────────────────────────────────────────────

    function setPlaying(playing) {
      if (playBtn) {
        if (isShow) {
          playBtn.innerHTML = playing ? '<i class="fa-solid fa-pause"></i> השהה גלילה' : '<i class="fa-solid fa-angles-down"></i> הפעל גלילה';
        } else {
          playBtn.innerHTML = playing ? '<i class="fa-solid fa-pause"></i>' : '<i class="fa-solid fa-angles-down"></i>';
        }
        playBtn.setAttribute('aria-label', playing ? 'עצור גלילה' : 'הפעל גלילה אוטומטית');
        playBtn.classList.toggle('active', playing);
      }
      if (speedBadge) {
        speedBadge.classList.toggle('active', playing);
      }
      if (showMenuTrigger) {
        showMenuTrigger.classList.toggle('scrolling', playing);
      }
      if (showExitBtn) {
        showExitBtn.classList.toggle('scrolling', playing);
      }
    }

    function getKeyframes() {
      const topBar = document.querySelector('.song-topbar');
      const topBarHt = topBar ? topBar.offsetHeight : 0;
      const anchorEls = [...pre.querySelectorAll('.scroll-time-anchor')];
      if (anchorEls.length === 0) return null;

      // Viewport height available below topbar
      const viewportHeight = window.innerHeight - topBarHt;
      // Position the active line higher up (~25% down the available reading area)
      const offsetRatio = typeof cfg.scrollTargetRatio === 'number' ? cfg.scrollTargetRatio : 0.3;
      const targetOffsetFromTop = topBarHt + (viewportHeight * offsetRatio);

      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

      let kfs = anchorEls.map(el => {
        const secs = parseFloat(el.getAttribute('data-seconds'));
        const rect = el.getBoundingClientRect();
        const rawTargetY = rect.top + window.scrollY - targetOffsetFromTop;
        const targetY = Math.max(0, Math.min(maxScroll, Math.round(rawTargetY)));
        return { seconds: secs, targetY };
      }).sort((a, b) => a.seconds - b.seconds);

      const uniqueKfs = [];
      kfs.forEach(kf => {
        if (!uniqueKfs.length || uniqueKfs[uniqueKfs.length - 1].seconds !== kf.seconds) {
          uniqueKfs.push(kf);
        }
      });
      kfs = uniqueKfs;

      if (kfs[0].seconds > 0) {
        kfs.unshift({ seconds: 0, targetY: 0 });
      }

      return kfs;
    }

    startScroll = function () {
      if (scrollRafId) return;
      cancelAutoNext();
      removeGoBanner();
      songHasStarted = true;
      if (showMenuTrigger) showMenuTrigger.classList.remove('pre-start');

      activeKeyframes = getKeyframes();

      // ── CASE 1: Untimed song (legacy scrollSpeed fallback) ──
      if (!activeKeyframes) {
        const topBar = document.querySelector('.song-topbar');
        const topBarHt = topBar ? topBar.offsetHeight : 0;
        const markers = document.querySelectorAll('.scroll-pause-marker');

        const grouped = {};
        [...markers].forEach(m => {
          const pos = Math.round(m.getBoundingClientRect().top + window.scrollY - topBarHt);
          const key = Object.keys(grouped).find(k => Math.abs(k - pos) < 5) || pos;
          grouped[key] = (grouped[key] || 0) + 1;
        });

        pausePositions = Object.entries(grouped)
          .map(([pos, count]) => ({ pos: Number(pos), duration: count * 2000 }))
          .filter(p => p.pos > window.scrollY)
          .sort((a, b) => a.pos - b.pos);

        nextPauseIdx = 0;
        scrollAccum = 0;
        pauseUntil = 0;

        setPlaying(true);
        const stepLegacy = () => {
          if (Date.now() < pauseUntil) {
            scrollRafId = requestAnimationFrame(stepLegacy);
            return;
          }

          let extraPx = 0;
          if (nudgeScrollPxRemaining > 0.5) {
            extraPx = Math.max(1, Math.round(nudgeScrollPxRemaining * 0.12));
            nudgeScrollPxRemaining -= extraPx;
          } else {
            nudgeScrollPxRemaining = 0;
          }

          scrollAccum += (scrollSpeed * speedMultiplier) + extraPx;
          const px = Math.floor(scrollAccum);
          if (px > 0) {
            window.scrollBy(0, px);
            scrollAccum -= px;

            if (nextPauseIdx < pausePositions.length && window.scrollY >= pausePositions[nextPauseIdx].pos) {
              pauseUntil = Date.now() + pausePositions[nextPauseIdx].duration;
              while (nextPauseIdx < pausePositions.length && window.scrollY >= pausePositions[nextPauseIdx].pos) {
                nextPauseIdx++;
              }
            }
          }

          const atBottom = (window.innerHeight + window.scrollY) >= document.body.scrollHeight - 2;
          if (atBottom) {
            scrollRafId = null;
            setPlaying(false);
            onSongComplete();
          }
          else { scrollRafId = requestAnimationFrame(stepLegacy); }
        };
        scrollRafId = requestAnimationFrame(stepLegacy);
        return;
      }

      // ── CASE 2: Timed song (Continuous dynamic scroll based on keyframes) ──
      const currentY = window.scrollY;
      const lastKf = activeKeyframes[activeKeyframes.length - 1];

      // Check if user reached end or manually scrolled away while paused
      if ((currentY >= lastKf.targetY - 10 || currentElapsedSec >= lastKf.seconds) && lastKf.targetY > 0) {
        currentElapsedSec = 0;
        window.scrollTo(0, 0);
        lastTargetY = 0;
      } else if (Math.abs(currentY - lastTargetY) > 20) {
        if (currentY <= activeKeyframes[0].targetY) {
          currentElapsedSec = activeKeyframes[0].seconds;
        } else if (currentY >= lastKf.targetY) {
          currentElapsedSec = lastKf.seconds;
        } else {
          let idx = 0;
          while (idx < activeKeyframes.length - 1 && activeKeyframes[idx + 1].targetY <= currentY) {
            idx++;
          }
          const k1 = activeKeyframes[idx];
          const k2 = activeKeyframes[idx + 1];
          const spanY = k2.targetY - k1.targetY;
          const prog = spanY > 0 ? (currentY - k1.targetY) / spanY : 0;
          currentElapsedSec = k1.seconds + prog * (k2.seconds - k1.seconds);
        }
      }

      let lastFrameTime = performance.now();
      setPlaying(true);

      const stepTimed = (now) => {
        const dt = Math.min((now - lastFrameTime) / 1000, 0.1);
        lastFrameTime = now;

        let extraSec = 0;
        if (nudgeBonusRemaining > 0.001) {
          extraSec = nudgeBonusRemaining * Math.min(1, dt * 6.0);
          nudgeBonusRemaining -= extraSec;
        } else {
          nudgeBonusRemaining = 0;
        }

        currentElapsedSec += (dt * speedMultiplier) + extraSec;

        const elapsed = currentElapsedSec;
        const firstKf = activeKeyframes[0];
        const lastKf = activeKeyframes[activeKeyframes.length - 1];

        let targetY = 0;
        if (elapsed <= firstKf.seconds) {
          targetY = firstKf.targetY;
        } else if (elapsed >= lastKf.seconds) {
          targetY = lastKf.targetY;
          window.scrollTo(0, targetY);
          lastTargetY = targetY;
          stopScroll();
          onSongComplete();
          return;
        } else {
          let i = 0;
          while (i < activeKeyframes.length - 1 && activeKeyframes[i + 1].seconds <= elapsed) {
            i++;
          }
          const k1 = activeKeyframes[i];
          const k2 = activeKeyframes[i + 1];
          const duration = k2.seconds - k1.seconds;
          const progress = duration > 0 ? (elapsed - k1.seconds) / duration : 1;
          targetY = k1.targetY + (k2.targetY - k1.targetY) * progress;
        }

        window.scrollTo(0, targetY);
        lastTargetY = targetY;

        scrollRafId = requestAnimationFrame(stepTimed);
      };

      scrollRafId = requestAnimationFrame(stepTimed);
    }

    stopScroll = function () {
      if (!scrollRafId) return;
      cancelAnimationFrame(scrollRafId);
      scrollRafId = null;
      nudgeBonusRemaining = 0;
      nudgeScrollPxRemaining = 0;
      lastTargetY = window.scrollY;
      setPlaying(false);
      removeGoBanner();
    };

    handleUserToggleScroll = function () {
      const wasCountingDown = Boolean(goTimeout);
      cancelAutoNext();

      if (scrollRafId) {
        stopScroll();
        if (isShow) showStopBanner();
      } else if (wasCountingDown) {
        removeGoBanner();
        if (isShow) showStopBanner();
      } else if (isShow && !songHasStarted && window.scrollY <= 40) {
        showGoBanner();
      } else {
        startScroll();
      }
    };

    nudgeScrollForward = function () {
      if (!scrollRafId) return;
      pauseUntil = 0;
      if (activeKeyframes && activeKeyframes.length > 0) {
        const lastKf = activeKeyframes[activeKeyframes.length - 1];
        const maxBonus = Math.max(0, lastKf.seconds - currentElapsedSec);
        nudgeBonusRemaining = Math.min(maxBonus, nudgeBonusRemaining + 5);
      } else {
        nudgeScrollPxRemaining += 280;
      }
    };

    if (playBtn) {
      playBtn.addEventListener('click', handleUserToggleScroll);
    }
  } // end buildSongContent

  let isNavigatingSong = false;
  const songHtmlCache = new Map();

  function resolveSongFetchUrl(url) {
    const urlObj = new URL(url, window.location.href);
    const isShowContext = window.location.pathname.replace(/\\/g, '/').toLowerCase().includes('/show/');
    if (isShowContext && urlObj.searchParams.has('song')) {
      const slug = urlObj.searchParams.get('song');
      return `../content/${encodeURIComponent(slug)}.html`;
    }
    return url;
  }

  function preloadSongUrl(url) {
    if (!url) return;
    const fetchUrl = resolveSongFetchUrl(url);
    if (songHtmlCache.has(fetchUrl)) return;
    fetch(fetchUrl)
      .then(r => (r.ok ? r.text() : null))
      .then(html => { if (html) songHtmlCache.set(fetchUrl, html); })
      .catch(() => { });
  }

  function getSlideTarget() {
    return document.getElementById('songView') || document.querySelector('main.wrap');
  }

  function resetSlideStyles(el) {
    if (!el) return;
    el.style.transition = '';
    el.style.transform = '';
    el.style.opacity = '';
    el.style.willChange = '';
  }

  // ── In-Place Dynamic Song Navigation (SPA) ─────────────────────────────────
  async function navigateToSong(url, slideDir = 0, slideAxis = 'x') {
    if (!url || isNavigatingSong) return;
    isNavigatingSong = true;
    const slideTarget = slideDir ? getSlideTarget() : null;
    const fn = slideAxis === 'y' ? 'translateY' : 'translateX';
    try {
      if (typeof cancelAutoNext === 'function') cancelAutoNext();
      if (typeof removeGoBanner === 'function') removeGoBanner();
      if (typeof stopScroll === 'function') stopScroll();
      if (typeof cleanupYtPlayer === 'function') cleanupYtPlayer();

      const isShowContext = window.location.pathname.replace(/\\/g, '/').toLowerCase().includes('/show/');
      const fetchUrl = resolveSongFetchUrl(url);

      // Slide current song out smoothly in parallel with fetching next/prev song (touch swipes only)
      let slideOutPromise = Promise.resolve();
      if (slideTarget && slideDir !== 0) {
        slideTarget.style.willChange = 'transform, opacity';
        slideTarget.style.transition = 'transform 0.16s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.14s ease';
        slideTarget.style.transform = `${fn}(${slideDir > 0 ? '100%' : '-100%'})`;
        slideTarget.style.opacity = '0';
        slideOutPromise = new Promise(resolve => setTimeout(resolve, 155));
      }

      const fetchHtmlPromise = songHtmlCache.has(fetchUrl)
        ? Promise.resolve(songHtmlCache.get(fetchUrl))
        : fetch(fetchUrl).then(resp => {
            if (!resp.ok) throw new Error('Fetch failed: ' + resp.status);
            return resp.text();
          }).then(text => {
            songHtmlCache.set(fetchUrl, text);
            return text;
          });

      const [htmlText] = await Promise.all([fetchHtmlPromise, slideOutPromise]);
      const doc = new DOMParser().parseFromString(htmlText, 'text/html');

      // 1. Update Title and History URL
      const newTitle = doc.title ? doc.title.trim() : '';
      if (newTitle) {
        document.title = newTitle;
      }
      window.history.pushState({ url }, '', url);

      // 2. Extract window.SONG
      let newConfig = {};
      doc.querySelectorAll('script').forEach(s => {
        const text = s.textContent || '';
        if (text.includes('window.SONG')) {
          const match = text.match(/window\.SONG\s*=\s*(\{[\s\S]*?\});/);
          if (match) {
            try {
              newConfig = new Function(`return ${match[1]}`)();
            } catch (_) { }
          }
        }
      });
      window.SONG = newConfig;

      // 3. Extract lyrics, chords, show, show-chords, and show-bass scripts
      const newLyrics = doc.getElementById('lyrics');
      const newChords = doc.getElementById('chords');
      const newShow = doc.getElementById('show');
      const newShowChords = doc.getElementById('show-chords');
      const newShowBass = doc.getElementById('show-bass');
      let curLyrics = document.getElementById('lyrics');
      let curChords = document.getElementById('chords');
      let curShow = document.getElementById('show');
      let curShowChords = document.getElementById('show-chords');
      let curShowBass = document.getElementById('show-bass');
      const mainWrap = document.querySelector('main.wrap') || document.body;
      if (!curLyrics) {
        curLyrics = document.createElement('script');
        curLyrics.type = 'text/plain';
        curLyrics.id = 'lyrics';
        mainWrap.appendChild(curLyrics);
      }
      if (!curChords) {
        curChords = document.createElement('script');
        curChords.type = 'text/plain';
        curChords.id = 'chords';
        mainWrap.appendChild(curChords);
      }
      if (!curShow) {
        curShow = document.createElement('script');
        curShow.type = 'text/plain';
        curShow.id = 'show';
        mainWrap.appendChild(curShow);
      }
      if (!curShowChords) {
        curShowChords = document.createElement('script');
        curShowChords.type = 'text/plain';
        curShowChords.id = 'show-chords';
        mainWrap.appendChild(curShowChords);
      }
      if (!curShowBass) {
        curShowBass = document.createElement('script');
        curShowBass.type = 'text/plain';
        curShowBass.id = 'show-bass';
        mainWrap.appendChild(curShowBass);
      }
      curLyrics.textContent = newLyrics ? newLyrics.textContent : '';
      curChords.textContent = newChords ? newChords.textContent : '';
      curShow.textContent = newShow ? newShow.textContent : '';
      curShowChords.textContent = newShowChords ? newShowChords.textContent : '';
      curShowBass.textContent = newShowBass ? newShowBass.textContent : '';

      // 4. Scroll to top
      window.scrollTo(0, 0);

      // 5. Rebuild song content in place
      buildSongContent();

      // 5b. Smooth slide-in from the opposite side
      if (slideTarget && slideDir !== 0) {
        const enterOffset = slideAxis === 'y' ? '32%' : '42%';
        slideTarget.style.transition = 'none';
        slideTarget.style.transform = `${fn}(${slideDir > 0 ? '-' + enterOffset : enterOffset})`;
        slideTarget.style.opacity = '0';
        void slideTarget.offsetWidth;
        slideTarget.style.transition = 'transform 0.26s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.24s ease';
        slideTarget.style.transform = `${fn}(0)`;
        slideTarget.style.opacity = '1';
        setTimeout(() => resetSlideStyles(slideTarget), 280);
      }

      // 6. Ensure pedal focus is maintained & preload adjacent songs for 0ms switching
      ensurePedalFocus();
      preloadSongUrl(nextSongUrl);
      preloadSongUrl(prevSongUrl);
    } catch (err) {
      resetSlideStyles(slideTarget);
      console.warn('In-place navigation fallback to href:', err);
      window.location.href = url;
    } finally {
      isNavigatingSong = false;
    }
  }

  function goToNextSong(axis = null) {
    if (!nextSongUrl) return;
    if (axis) {
      navigateToSong(nextSongUrl, axis === 'y' ? -1 : 1, axis);
    } else {
      navigateToSong(nextSongUrl, 0);
    }
  }

  function goToPrevSong(axis = null) {
    if (!prevSongUrl) return;
    if (axis) {
      navigateToSong(prevSongUrl, axis === 'y' ? 1 : -1, axis);
    } else {
      navigateToSong(prevSongUrl, 0);
    }
  }

  window.addEventListener('popstate', (e) => {
    if (e.state && e.state.url) {
      navigateToSong(e.state.url);
    } else {
      const isShowContext = window.location.pathname.replace(/\\/g, '/').toLowerCase().includes('/show/');
      if (!isShowContext) {
        navigateToSong(window.location.href);
      }
    }
  });

  // Expose helpers for show viewer
  window.navigateToSong = navigateToSong;
  window.buildSongContent = buildSongContent;
  window.stopScroll = () => { if (typeof stopScroll === 'function') stopScroll(); };
  window.removeGoBanner = () => { if (typeof removeGoBanner === 'function') removeGoBanner(); };
  window.handleUserToggleScroll = () => { if (typeof handleUserToggleScroll === 'function') handleUserToggleScroll(); };

  // Initial build of current song
  const isShowIndexWithoutSong = window.location.pathname.replace(/\\/g, '/').toLowerCase().includes('/show/') &&
                                !new URLSearchParams(window.location.search).has('song');
  if (!isShowIndexWithoutSong) {
    if (window.location.pathname.replace(/\\/g, '/').toLowerCase().includes('/show/') && new URLSearchParams(window.location.search).has('song')) {
      const songSlug = new URLSearchParams(window.location.search).get('song');
      navigateToSong(`?song=${encodeURIComponent(songSlug)}`);
    } else {
      buildSongContent();
    }
  }

  // ── Swipe gestures for mobile song navigation ──
  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartTime = 0;
  let isSwipeGesture = false;
  let swipeAxis = null; // 'x' | 'y' | null
  let canSwipeTrack = false;
  let touchStartedAtTop = false;
  let touchStartedAtBottom = false;
  let isVerticalEdgeDrag = false;

  // ── Screen Tap / Click to Toggle Auto-Scroll ──
  let touchStartPos = { x: 0, y: 0 };
  let touchMovedDistance = 0;

  window.addEventListener('touchstart', (e) => {
    if (e.touches && e.touches.length === 1) {
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      touchStartPos = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      touchMovedDistance = 0;
      touchStartTime = performance.now();
      swipeAxis = null;
      isVerticalEdgeDrag = false;

      const docHeight = document.documentElement.scrollHeight;
      touchStartedAtTop = window.scrollY <= 8;
      touchStartedAtBottom = (window.innerHeight + window.scrollY) >= docHeight - 12;

      const blocked =
        isNavigatingSong ||
        !document.body.classList.contains('show-song') ||
        Boolean(document.querySelector('.show-menu-overlay.open, .settings-modal-overlay.active, .chord-modal-overlay.open')) ||
        Boolean(e.target && e.target.closest('button, a, input, select, .show-menu-trigger, .speed-btn, .speed-badge'));
      canSwipeTrack = !blocked && Boolean(nextSongUrl || prevSongUrl);
    }
  }, { passive: true, capture: true });

  window.addEventListener('touchmove', (e) => {
    if (e.touches && e.touches.length === 1) {
      const dx = e.touches[0].clientX - touchStartPos.x;
      const dy = e.touches[0].clientY - touchStartPos.y;
      touchMovedDistance = Math.hypot(dx, dy);

      if (!canSwipeTrack) return;
      if (!swipeAxis && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
        swipeAxis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y';
      }

      if (swipeAxis === 'x') {
        const target = getSlideTarget();
        if (target) {
          target.style.willChange = 'transform, opacity';
          target.style.transition = 'none';
          target.style.transform = `translateX(${dx}px)`;
          const fade = Math.max(0.45, 1 - Math.abs(dx) / (window.innerWidth * 1.25));
          target.style.opacity = String(fade);
        }
      } else if (swipeAxis === 'y') {
        const pullingUpAtBottom = dy < -12 && touchStartedAtBottom && Boolean(nextSongUrl);
        const pullingDownAtTop = dy > 12 && touchStartedAtTop && Boolean(prevSongUrl);
        if (pullingUpAtBottom || pullingDownAtTop) {
          isVerticalEdgeDrag = true;
          const target = getSlideTarget();
          if (target) {
            target.style.willChange = 'transform, opacity';
            target.style.transition = 'none';
            target.style.transform = `translateY(${Math.round(dy * 0.45)}px)`;
            const fade = Math.max(0.5, 1 - Math.abs(dy) / (window.innerHeight * 1.2));
            target.style.opacity = String(fade);
          }
        }
      }
    }
  }, { passive: true, capture: true });

  document.addEventListener('click', (e) => {
    // If there was significant drag movement (scrolling/swiping), don't trigger toggle
    if (touchMovedDistance > 12) return;
    if (isSwipeGesture) return;

    // Check if menus or modals are open
    if (document.querySelector('.show-menu-overlay.open')) return;
    if (document.querySelector('.settings-modal-overlay.active')) return;
    if (document.querySelector('.chord-modal-overlay.open')) return;

    // Clicking a chord opens the chord diagram instead of toggling scroll
    if (e.target.closest('.chord')) return;

    // Check if clicked element or its parent is interactive
    const interactive = e.target.closest(
      'button, a, input, select, textarea, label, ' +
      '.show-menu-trigger, .show-exit-btn, .show-menu-overlay, .show-menu-card, ' +
      '.settings-modal, .settings-modal-overlay, .chord-modal-overlay, .chord-modal-card, ' +
      '.song-topbar, #showListTopbar, ' +
      '.color-swatches, .swatch-btn, .custom-picker-btn, ' +
      '.speed-btn, .speed-badge, .view-toggle'
    );
    if (interactive) return;

    // Only toggle if a song pre exists and is connected
    const activePre = document.querySelector('pre');
    if (!activePre || !activePre.isConnected) return;

    if (typeof handleUserToggleScroll === 'function') {
      handleUserToggleScroll();
    }
  });

  window.addEventListener('touchend', (e) => {
    if (e.changedTouches && e.changedTouches.length === 1) {
      const touchEndX = e.changedTouches[0].clientX;
      const touchEndY = e.changedTouches[0].clientY;
      const dx = touchEndX - touchStartX;
      const dy = touchEndY - touchStartY;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);
      const dt = performance.now() - touchStartTime;

      const isMenuOpen = document.querySelector('.show-menu-overlay.open');
      if (isMenuOpen) return;
      if (e.target && e.target.closest('button, a, input, select, .show-menu-trigger, .speed-btn, .speed-badge')) return;

      // Block click after any significant gesture (vertical scroll flick or horizontal swipe)
      const isSignificantMove = (absDx >= 30 || absDy >= 30) && dt < 700;
      if (isSignificantMove) {
        isSwipeGesture = true;
        setTimeout(() => { isSwipeGesture = false; }, 400);
      }

      const wasHorizontalDrag = canSwipeTrack && swipeAxis === 'x';
      const wasVerticalEdge = isVerticalEdgeDrag;
      canSwipeTrack = false;
      swipeAxis = null;
      isVerticalEdgeDrag = false;

      // Horizontal swipe: navigate between songs (swipe right = next song, swipe left = prev song)
      const shouldNavigateX = (absDx >= 55 && absDx > absDy && dt < 700) || (wasHorizontalDrag && absDx >= window.innerWidth * 0.26);
      if (shouldNavigateX) {
        if (dx > 0 && nextSongUrl) {
          goToNextSong('x');
          return;
        } else if (dx < 0 && prevSongUrl) {
          goToPrevSong('x');
          return;
        }
      }

      // Vertical edge swipe: swipe up at bottom = next song, swipe down at top = prev song
      if (wasVerticalEdge && absDy >= 70 && absDy > absDx) {
        if (dy < 0 && touchStartedAtBottom && nextSongUrl) {
          goToNextSong('y');
          return;
        } else if (dy > 0 && touchStartedAtTop && prevSongUrl) {
          goToPrevSong('y');
          return;
        }
      }

      // If user started dragging horizontally or at vertical edge but released early, smoothly spring back
      if (wasHorizontalDrag || wasVerticalEdge) {
        const target = getSlideTarget();
        if (target) {
          target.style.transition = 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease';
          target.style.transform = wasVerticalEdge ? 'translateY(0)' : 'translateX(0)';
          target.style.opacity = '1';
          setTimeout(() => resetSlideStyles(target), 240);
        }
      }
    }
  }, { passive: true });



  // ── Hardware Bluetooth Foot Pedal & Keyboard Listener ──────────────────────
  const isShowMode = Boolean(
    window.location.search.includes('mode=show') ||
    window.location.search.includes('show=') ||
    window.location.search === '?show' ||
    window.location.pathname.replace(/\\/g, '/').toLowerCase().includes('/show/')
  );

  // ── Interactive Chord Diagram Popup (regular & show modes) ────────────────
  if (typeof window.ChordPopup === 'undefined' && !document.querySelector('script[src*="chordPopup.js"]')) {
    const selfScript = document.querySelector('script[src*="songPage.js"]');
    const basePath = selfScript ? selfScript.getAttribute('src').replace(/songPage\.js.*$/, '') : '../';
    const chordScript = document.createElement('script');
    chordScript.src = `${basePath}chordPopup.js?v=1.0.12`;
    document.body.appendChild(chordScript);
  }

  document.addEventListener('click', (e) => {
    const chordEl = e.target.closest('b.chord');
    if (!chordEl) return;
    e.preventDefault();
    e.stopPropagation();
    if (window.ChordPopup && typeof window.ChordPopup.open === 'function') {
      window.ChordPopup.open(chordEl.textContent);
    }
  });

  let pedalFocusSink = null;

  // Debug logging disabled in production
  function logDebug() { }
  function logAction() { }

  function ensurePedalFocus() {
    if (!isShowMode || !pedalFocusSink) return;
    const active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) {
      if (active !== pedalFocusSink) {
        return;
      }
    }
    if (active && (active.tagName === 'BUTTON' || active.tagName === 'A')) {
      active.blur();
    }
    try {
      pedalFocusSink.focus({ preventScroll: true });
    } catch (_) {
      try { pedalFocusSink.focus(); } catch (__) { }
    }
  }

  if (isShowMode) {
    pedalFocusSink = document.createElement('input');
    pedalFocusSink.type = 'text';
    pedalFocusSink.id = 'pedal-focus-sink';
    pedalFocusSink.setAttribute('tabindex', '0');
    pedalFocusSink.setAttribute('inputmode', 'none');
    pedalFocusSink.setAttribute('virtualkeyboardpolicy', 'manual');
    pedalFocusSink.setAttribute('autofocus', 'true');
    pedalFocusSink.autofocus = true;
    pedalFocusSink.setAttribute('autocomplete', 'off');
    pedalFocusSink.setAttribute('autocorrect', 'off');
    pedalFocusSink.setAttribute('autocapitalize', 'off');
    pedalFocusSink.setAttribute('spellcheck', 'false');
    pedalFocusSink.style.cssText = 'position:fixed;bottom:10px;right:10px;width:32px;height:32px;opacity:0.01;border:none;margin:0;padding:0;background:transparent;caret-color:transparent;outline:none;z-index:9999;';
    document.body.appendChild(pedalFocusSink);

    ['touchstart', 'touchend', 'click'].forEach(evt => {
      document.addEventListener(evt, (e) => {
        if (e.target && e.target.tagName === 'INPUT' && e.target !== pedalFocusSink) return;
        ensurePedalFocus();
      }, { capture: true, passive: true });
    });

    window.addEventListener('focus', ensurePedalFocus);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') ensurePedalFocus();
    });
    document.addEventListener('fullscreenchange', ensurePedalFocus);
    window.addEventListener('resize', ensurePedalFocus);

    ensurePedalFocus();
    setTimeout(ensurePedalFocus, 60);
    setTimeout(ensurePedalFocus, 250);
  }

  let lastPedalTime = 0;

  function isPedalKey(e) {
    const code = e.code || '';
    const key = e.key || '';
    const keyCode = e.keyCode || e.which || 0;

    const isSpace = code === 'Space' || key === ' ' || key === 'Spacebar' || key === 'Space' || keyCode === 32 || (key === 'Unidentified' && keyCode === 32);
    const isEnter = code === 'Enter' || code === 'NumpadEnter' || key === 'Enter' || keyCode === 13 || (key === 'Unidentified' && keyCode === 13);
    const isPageDown = code === 'PageDown' || key === 'PageDown' || keyCode === 34;
    const isPageUp = code === 'PageUp' || key === 'PageUp' || keyCode === 33;
    const isDown = code === 'ArrowDown' || key === 'ArrowDown' || keyCode === 40;
    const isUp = code === 'ArrowUp' || key === 'ArrowUp' || keyCode === 38;
    const isLeft = code === 'ArrowLeft' || key === 'ArrowLeft' || keyCode === 37;
    const isRight = code === 'ArrowRight' || key === 'ArrowRight' || keyCode === 39;

    return { isSpace, isEnter, isPageDown, isPageUp, isDown, isUp, isLeft, isRight };
  }

  function handleEnterAction(source) {
    if (scrollRafId) {
      logAction(`ENTER (${source}) -> NUDGE SCROLL FORWARD`);
      nudgeScrollForward();
    } else {
      logAction(`ENTER (${source}) -> NEXT SONG`);
      goToNextSong();
    }
  }

  // 1. BeforeInput event (standard mobile/tablet text insertion from pedal)
  if (pedalFocusSink) {
    pedalFocusSink.addEventListener('beforeinput', (e) => {
      const data = e.data || '';
      const inputType = e.inputType || '';
      logDebug('beforeinput', `data="${data}" type="${inputType}"`);

      if (data === ' ') {
        e.preventDefault();
        pedalFocusSink.value = '';
        const now = performance.now();
        if (now - lastPedalTime < 240) return;
        lastPedalTime = now;
        logAction('SPACE (beforeinput) -> TOGGLE SCROLL');
        handleUserToggleScroll();
        return;
      }

      if (data === '\n' || data === '\r' || inputType === 'insertParagraph' || inputType === 'insertLineBreak') {
        e.preventDefault();
        pedalFocusSink.value = '';
        const now = performance.now();
        if (now - lastPedalTime < 300) return;
        lastPedalTime = now;
        handleEnterAction('beforeinput');
        return;
      }
    });

    // 2. Legacy textInput event (WebKit specific)
    pedalFocusSink.addEventListener('textInput', (e) => {
      const data = e.data || '';
      logDebug('textInput', `data="${data}"`);
      if (data === ' ') {
        e.preventDefault();
        pedalFocusSink.value = '';
        const now = performance.now();
        if (now - lastPedalTime < 240) return;
        lastPedalTime = now;
        logAction('SPACE (textInput) -> TOGGLE SCROLL');
        handleUserToggleScroll();
      } else if (data === '\n' || data === '\r') {
        e.preventDefault();
        pedalFocusSink.value = '';
        const now = performance.now();
        if (now - lastPedalTime < 300) return;
        lastPedalTime = now;
        handleEnterAction('textInput');
      }
    });

    // 3. Fallback Input event
    pedalFocusSink.addEventListener('input', () => {
      const val = pedalFocusSink.value || '';
      logDebug('input', `value="${val}"`);
      if (val.includes(' ')) {
        pedalFocusSink.value = '';
        const now = performance.now();
        if (now - lastPedalTime >= 240) {
          lastPedalTime = now;
          logAction('SPACE (input) -> TOGGLE SCROLL');
          handleUserToggleScroll();
        }
      } else if (val.includes('\n') || val.includes('\r')) {
        pedalFocusSink.value = '';
        const now = performance.now();
        if (now - lastPedalTime >= 300) {
          lastPedalTime = now;
          handleEnterAction('input');
        }
      }
    });
  }

  // 4. Keydown event
  function handlePedalKeydown(e) {
    const key = e.key || '';
    const code = e.code || '';
    const keyCode = e.keyCode || e.which || 0;
    const targetTag = (e.target && e.target.tagName) || '';

    logDebug('keydown', `key="${key}" code="${code}" which=${keyCode} target=<${targetTag}>`);

    const active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable) && active !== pedalFocusSink) {
      return;
    }

    const { isSpace, isEnter, isPageDown, isPageUp, isDown, isUp, isLeft, isRight } = isPedalKey(e);

    // Space (or PageDown): Start and stop auto-scroll
    if (isSpace || isPageDown) {
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();

      const now = performance.now();
      if (e.repeat || (now - lastPedalTime < 240)) {
        logDebug('debounce', 'space ignored (debounce)');
        return;
      }
      lastPedalTime = now;

      logAction('SPACE (keydown) -> TOGGLE SCROLL');
      handleUserToggleScroll();
      return;
    }

    // Enter: Advance scroll forward if active; otherwise go to next song
    if (isEnter) {
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();

      const now = performance.now();
      if (e.repeat || (now - lastPedalTime < 300)) {
        logDebug('debounce', 'enter ignored (debounce)');
        return;
      }
      lastPedalTime = now;

      handleEnterAction('keydown');
      return;
    }

    if (isPageUp) {
      e.preventDefault();
      e.stopPropagation();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();

      const now = performance.now();
      if (e.repeat || (now - lastPedalTime < 240)) return;
      lastPedalTime = now;

      logAction('PAGE_UP (keydown) -> SCROLL UP');
      if (scrollRafId) {
        stopScroll();
      } else {
        window.scrollBy({ top: -Math.round(window.innerHeight * 0.4), behavior: 'smooth' });
      }
      return;
    }

    if (isLeft) {
      if (nextSongUrl) {
        e.preventDefault();
        e.stopPropagation();
        const now = performance.now();
        if (now - lastPedalTime < 300) return;
        lastPedalTime = now;
        logAction('ARROW_LEFT -> NEXT SONG');
        goToNextSong();
      }
    } else if (isRight) {
      if (prevSongUrl) {
        e.preventDefault();
        e.stopPropagation();
        const now = performance.now();
        if (now - lastPedalTime < 300) return;
        lastPedalTime = now;
        logAction('ARROW_RIGHT -> PREV SONG');
        goToPrevSong();
      }
    } else if (key === '+' || key === '=' || code === 'NumpadAdd') {
      e.preventDefault();
      changeSpeed(0.01);
    } else if (key === '-' || key === '_' || code === 'NumpadSubtract') {
      e.preventDefault();
      changeSpeed(-0.01);
    }
  }

  // 5. Keypress event
  function handlePedalKeypress(e) {
    const key = e.key || '';
    const charCode = e.charCode || e.keyCode || 0;
    logDebug('keypress', `key="${key}" charCode=${charCode}`);
    if (key === ' ' || charCode === 32) {
      e.preventDefault();
      const now = performance.now();
      if (now - lastPedalTime < 240) return;
      lastPedalTime = now;
      logAction('SPACE (keypress) -> TOGGLE SCROLL');
      handleUserToggleScroll();
    } else if (key === 'Enter' || charCode === 13) {
      e.preventDefault();
      const now = performance.now();
      if (now - lastPedalTime < 300) return;
      lastPedalTime = now;
      handleEnterAction('keypress');
    }
  }

  function handlePedalKeyup(e) {
    const key = e.key || '';
    const code = e.code || '';
    const keyCode = e.keyCode || e.which || 0;
    logDebug('keyup', `key="${key}" code="${code}" which=${keyCode}`);

    const { isSpace, isEnter, isPageDown } = isPedalKey(e);
    if (isSpace || isEnter || isPageDown) {
      const active = document.activeElement;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable) && active !== pedalFocusSink) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    }
  }

  // Register on window, document, and sink in capture phase
  window.addEventListener('keydown', handlePedalKeydown, { capture: true });
  document.addEventListener('keydown', handlePedalKeydown, { capture: true });
  if (pedalFocusSink) {
    pedalFocusSink.addEventListener('keydown', handlePedalKeydown, { capture: true });
  }

  window.addEventListener('keypress', handlePedalKeypress, { capture: true });
  document.addEventListener('keypress', handlePedalKeypress, { capture: true });
  if (pedalFocusSink) {
    pedalFocusSink.addEventListener('keypress', handlePedalKeypress, { capture: true });
  }

  window.addEventListener('keyup', handlePedalKeyup, { capture: true });
  document.addEventListener('keyup', handlePedalKeyup, { capture: true });
  if (pedalFocusSink) {
    pedalFocusSink.addEventListener('keyup', handlePedalKeyup, { capture: true });
  }

  // 6. Gamepad API listener for pedals operating as HID game controllers
  let prevGamepadButtons = [];
  function pollPedalGamepad() {
    try {
      if (typeof navigator.getGamepads === 'function') {
        const gamepads = navigator.getGamepads();
        for (let i = 0; i < gamepads.length; i++) {
          const gp = gamepads[i];
          if (!gp) continue;
          for (let b = 0; b < gp.buttons.length; b++) {
            const isPressed = gp.buttons[b] && gp.buttons[b].pressed;
            const wasPressed = prevGamepadButtons[b] || false;
            if (isPressed && !wasPressed) {
              logDebug('gamepad', `Btn ${b} pressed on ${gp.id}`);
              if (b === 0) {
                logAction('GAMEPAD BTN 0 -> TOGGLE SCROLL');
                handleUserToggleScroll();
              } else if (b === 1) {
                logAction('GAMEPAD BTN 1 -> NEXT SONG');
                goToNextSong();
              }
            }
            prevGamepadButtons[b] = isPressed;
          }
        }
      }
    } catch (_) { }
    requestAnimationFrame(pollPedalGamepad);
  }
  requestAnimationFrame(pollPedalGamepad);

  // User manual scroll gestures immediately pause auto-scroll
  window.addEventListener('wheel', () => {
    cancelAutoNext();
    removeGoBanner();
    if (scrollRafId) stopScroll();
  }, { passive: true });

  window.addEventListener('touchmove', () => {
    cancelAutoNext();
    removeGoBanner();
    if (scrollRafId) stopScroll();
  }, { passive: true });

  window.addEventListener('resize', () => {
    if (activeKeyframes) activeKeyframes = getKeyframes();
  });
  // ──────────────────────────────────────────────────────────────────────────

});
