// Stage Guitar Tuner (Live Chromatic Mic YIN + Reference Pitch Strings)
(function () {
  'use strict';

  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  let modalEl = null;
  let activeDisplayEl = null;
  let audioCtx = null;
  let micStream = null;
  let micSource = null;
  let analyser = null;
  let timeBuf = null;
  let freqBuf = null;
  let rafId = null;
  let isListening = false;
  let smoothedCents = 0;
  let lastValidTime = 0;

  function getAudioContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }

  // Peak FFT dB energy near a target frequency (within ±1 bin)
  function getBinEnergyDb(freqData, targetFreq, sampleRate, fftSize) {
    const bin = Math.round((targetFreq * fftSize) / sampleRate);
    const lo = Math.max(1, bin - 1);
    const hi = Math.min(freqData.length - 1, bin + 1);
    let peak = -Infinity;
    for (let i = lo; i <= hi; i++) {
      if (freqData[i] > peak) peak = freqData[i];
    }
    return peak;
  }

  // YIN pitch detection with FFT sub-harmonic verification (high accuracy for guitar E2..E4)
  function detectPitchYIN(buf, freqData, sampleRate) {
    const len = buf.length;
    let rms = 0;
    for (let i = 0; i < len; i++) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / len);
    if (rms < 0.012) return -1;

    const maxTau = Math.min(Math.floor(len / 2), Math.floor(sampleRate / 65)); // down to ~65 Hz
    const minTau = Math.max(2, Math.floor(sampleRate / 420));                  // up to ~420 Hz (open guitar strings E2..E4)
    if (maxTau <= minTau) return -1;

    const diff = new Float32Array(maxTau + 1);
    for (let tau = minTau; tau <= maxTau; tau++) {
      let sum = 0;
      for (let i = 0; i < maxTau; i++) {
        const d = buf[i] - buf[i + tau];
        sum += d * d;
      }
      diff[tau] = sum;
    }

    // Cumulative mean normalized difference
    const cmnd = new Float32Array(maxTau + 1);
    cmnd[0] = 1;
    let runningSum = 0;
    for (let tau = 1; tau <= maxTau; tau++) {
      runningSum += diff[tau];
      cmnd[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
    }

    // Find first dip below threshold
    const threshold = 0.14;
    let bestTau = -1;
    for (let tau = minTau; tau < maxTau; tau++) {
      if (cmnd[tau] < threshold) {
        while (tau + 1 < maxTau && cmnd[tau + 1] < cmnd[tau]) tau++;
        bestTau = tau;
        break;
      }
    }

    // Fallback to global minimum if reasonably confident
    if (bestTau === -1) {
      let minVal = 0.25;
      for (let tau = minTau; tau < maxTau; tau++) {
        if (cmnd[tau] < minVal) {
          minVal = cmnd[tau];
          bestTau = tau;
        }
      }
    }

    if (bestTau <= minTau || bestTau >= maxTau) return -1;

    // Sub-harmonic check using FFT spectral verification:
    // Only drop to f/2 or f/3 if real acoustic energy exists at the lower fundamental (distinguishes real E2 from real B3!)
    const checkSubHarmonic = (mult) => {
      const target = Math.round(bestTau * mult);
      if (target < minTau + 2 || target > maxTau - 2) return -1;
      let localBest = target;
      const radius = Math.max(2, Math.round(mult * 2));
      const lo = Math.max(minTau + 1, target - radius);
      const hi = Math.min(maxTau - 1, target + radius);
      for (let t = lo; t <= hi; t++) {
        if (cmnd[t] < cmnd[localBest]) localBest = t;
      }
      if (cmnd[localBest] > 0.22) return -1;

      if (freqData) {
        const candFreq = sampleRate / bestTau;
        const subFreq = sampleRate / localBest;
        const candDb = getBinEnergyDb(freqData, candFreq, sampleRate, len);
        const subDb = getBinEnergyDb(freqData, subFreq, sampleRate, len);
        // For mult===3 (e.g. B3 -> E2), also check 2nd harmonic of subFreq (E3 = 164.8Hz), which is absent in a real B3
        const sub2Db = mult === 3 ? getBinEnergyDb(freqData, subFreq * 2, sampleRate, len) : -Infinity;
        const strongestSubDb = Math.max(subDb, sub2Db);
        if (strongestSubDb < candDb - 18) return -1;
      }
      return localBest;
    };

    const sub3 = checkSubHarmonic(3);
    if (sub3 !== -1) {
      bestTau = sub3;
    } else {
      const sub2 = checkSubHarmonic(2);
      if (sub2 !== -1) bestTau = sub2;
    }

    // Parabolic interpolation around bestTau
    const s0 = cmnd[bestTau - 1];
    const s1 = cmnd[bestTau];
    const s2 = cmnd[bestTau + 1];
    const denom = 2 * (s0 - 2 * s1 + s2);
    const shift = Math.abs(denom) > 1e-6 ? (s0 - s2) / denom : 0;
    const betterTau = bestTau + Math.max(-0.5, Math.min(0.5, shift));

    return sampleRate / betterTau;
  }

  function freqToNoteInfo(freq) {
    const midiFloat = 69 + 12 * Math.log2(freq / 440);
    const midi = Math.round(midiFloat);
    const cents = Math.round((midiFloat - midi) * 100);
    const name = NOTE_NAMES[((midi % 12) + 12) % 12];
    const octave = Math.floor(midi / 12) - 1;
    return { midi, name, octave, cents, freq };
  }

  function updateUIIdle(statusText) {
    if (!activeDisplayEl) return;
    const noteEl = activeDisplayEl.querySelector('.tuner-note');
    const freqEl = activeDisplayEl.querySelector('.tuner-freq');
    const statusEl = activeDisplayEl.querySelector('.tuner-status');
    const needleEl = activeDisplayEl.querySelector('.tuner-needle');

    if (noteEl) noteEl.textContent = '--';
    if (freqEl) freqEl.textContent = '440 Hz';
    if (statusEl) statusEl.textContent = statusText || 'פרוט על מיתר לכיוון';
    if (needleEl) needleEl.style.left = '50%';
    activeDisplayEl.classList.remove('in-tune', 'close-tune', 'out-tune');
  }

  function updatePitchLoop() {
    if (!isListening || !analyser || !timeBuf || !activeDisplayEl) return;

    analyser.getFloatTimeDomainData(timeBuf);
    analyser.getFloatFrequencyData(freqBuf);
    const freq = detectPitchYIN(timeBuf, freqBuf, audioCtx.sampleRate);
    const now = performance.now();

    if (freq > 0) {
      lastValidTime = now;
      const info = freqToNoteInfo(freq);
      smoothedCents = smoothedCents * 0.65 + info.cents * 0.35;
      const displayCents = Math.round(smoothedCents);
      const absCents = Math.abs(displayCents);

      const noteEl = activeDisplayEl.querySelector('.tuner-note');
      const freqEl = activeDisplayEl.querySelector('.tuner-freq');
      const statusEl = activeDisplayEl.querySelector('.tuner-status');
      const needleEl = activeDisplayEl.querySelector('.tuner-needle');

      if (noteEl) noteEl.innerHTML = `${info.name}<span class="tuner-octave">${info.octave}</span>`;
      if (freqEl) freqEl.textContent = `${info.freq.toFixed(1)} Hz`;

      // Clamp needle to [-50, +50] cents -> [4%, 96%]
      const clamped = Math.max(-50, Math.min(50, smoothedCents));
      const pct = 50 + (clamped / 50) * 46;
      if (needleEl) needleEl.style.left = `${pct}%`;

      activeDisplayEl.classList.remove('in-tune', 'close-tune', 'out-tune');
      if (absCents <= 4) {
        activeDisplayEl.classList.add('in-tune');
        if (statusEl) statusEl.textContent = 'מכוון! ✓';
      } else if (absCents <= 15) {
        activeDisplayEl.classList.add('close-tune');
        if (statusEl) statusEl.textContent = displayCents < 0 ? `נמוך מעט (${displayCents}¢) ↑` : `גבוה מעט (+${displayCents}¢) ↓`;
      } else {
        activeDisplayEl.classList.add('out-tune');
        if (statusEl) statusEl.textContent = displayCents < 0 ? `נמוך (${displayCents}¢) ↑` : `גבוה (+${displayCents}¢) ↓`;
      }
    } else if (now - lastValidTime > 1200) {
      updateUIIdle('פרוט על מיתר לכיוון...');
    }

    rafId = requestAnimationFrame(updatePitchLoop);
  }

  async function startMic() {
    if (isListening) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      updateUIIdle('המיקרופון לא נתמך בדפדפן זה');
      return;
    }

    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      updateUIIdle('מתחבר למיקרופון...');

      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        }
      });

      micSource = ctx.createMediaStreamSource(micStream);

      // Compensate for phone/laptop mic bass roll-off & attenuate high overtones
      const bassBoost = ctx.createBiquadFilter();
      bassBoost.type = 'lowshelf';
      bassBoost.frequency.value = 160;
      bassBoost.gain.value = 8;

      const lowPass = ctx.createBiquadFilter();
      lowPass.type = 'lowpass';
      lowPass.frequency.value = 460;
      lowPass.Q.value = 0.7;

      analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      analyser.smoothingTimeConstant = 0;

      micSource.connect(bassBoost);
      bassBoost.connect(lowPass);
      lowPass.connect(analyser);

      timeBuf = new Float32Array(analyser.fftSize);
      freqBuf = new Float32Array(analyser.frequencyBinCount);
      isListening = true;
      smoothedCents = 0;
      lastValidTime = performance.now();

      updateUIIdle('מקשיב... פרוט על מיתר');
      rafId = requestAnimationFrame(updatePitchLoop);
    } catch (err) {
      stopMic();
      updateUIIdle('אין גישה למיקרופון – בדוק הרשאות בדפדפן');
    }
  }

  function stopMic() {
    isListening = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (micSource) {
      try { micSource.disconnect(); } catch (_) {}
      micSource = null;
    }
    if (micStream) {
      micStream.getTracks().forEach(t => t.stop());
      micStream = null;
    }
    analyser = null;
  }

  function ensureModal() {
    if (modalEl && document.body.contains(modalEl)) return modalEl;

    modalEl = document.createElement('div');
    modalEl.id = 'tunerModal';
    modalEl.className = 'settings-modal-overlay';
    modalEl.setAttribute('aria-hidden', 'true');

    modalEl.innerHTML = `
      <div class="settings-modal tuner-modal" role="dialog" aria-modal="true" aria-labelledby="tunerModalTitle">
        <div class="modal-header">
          <h3 id="tunerModalTitle">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#a5b0c4" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M9 3v7a3 3 0 0 0 6 0V3"/>
              <path d="M12 13v8"/>
              <circle cx="12" cy="21" r="1" fill="#a5b0c4"/>
            </svg>
            כיוון גיטרה
          </h3>
          <button type="button" id="closeTunerModal" class="modal-close-btn" aria-label="סגור">&times;</button>
        </div>

        <div class="modal-body tuner-body">
          <div class="tuner-display" id="tunerDisplay">
            <div class="tuner-note" id="tunerNote" dir="ltr">--</div>
            <div class="tuner-freq" id="tunerFreq" dir="ltr">440 Hz</div>

            <div class="tuner-meter" dir="ltr">
              <div class="tuner-meter-track">
                <div class="tuner-meter-center-zone"></div>
                <div class="tuner-meter-tick tick-l2"></div>
                <div class="tuner-meter-tick tick-l1"></div>
                <div class="tuner-meter-tick tick-c"></div>
                <div class="tuner-meter-tick tick-r1"></div>
                <div class="tuner-meter-tick tick-r2"></div>
                <div class="tuner-needle" id="tunerNeedle"></div>
              </div>
              <div class="tuner-meter-labels">
                <span>♭ נמוך</span>
                <span>מכוון</span>
                <span>גבוה ♯</span>
              </div>
            </div>

            <div class="tuner-status" id="tunerStatus">פרוט על מיתר לכיוון</div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(modalEl);

    modalEl.querySelector('#closeTunerModal').addEventListener('click', closeTuner);
    modalEl.addEventListener('click', (e) => {
      if (e.target === modalEl) closeTuner();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modalEl && modalEl.classList.contains('active')) {
        closeTuner();
      }
    });

    return modalEl;
  }

  function openTuner() {
    stopMic();
    ensureModal();
    activeDisplayEl = modalEl.querySelector('#tunerDisplay');
    updateUIIdle('פרוט על מיתר לכיוון...');
    modalEl.classList.add('active');
    modalEl.setAttribute('aria-hidden', 'false');
    startMic();
  }

  function closeTuner() {
    stopMic();
    activeDisplayEl = null;
    if (!modalEl) return;
    modalEl.classList.remove('active');
    modalEl.setAttribute('aria-hidden', 'true');
  }

  function mountInlineTuner(containerEl) {
    if (!containerEl) return;
    stopMic();
    containerEl.innerHTML = `
      <div class="tuner-display tuner-inline">
        <div class="tuner-inline-top" dir="ltr">
          <div class="tuner-note">--</div>
          <div class="tuner-freq">440 Hz</div>
        </div>
        <div class="tuner-meter" dir="ltr">
          <div class="tuner-meter-track">
            <div class="tuner-meter-center-zone"></div>
            <div class="tuner-meter-tick tick-l2"></div>
            <div class="tuner-meter-tick tick-l1"></div>
            <div class="tuner-meter-tick tick-c"></div>
            <div class="tuner-meter-tick tick-r1"></div>
            <div class="tuner-meter-tick tick-r2"></div>
            <div class="tuner-needle"></div>
          </div>
          <div class="tuner-meter-labels">
            <span>♭ נמוך</span>
            <span>מכוון</span>
            <span>גבוה ♯</span>
          </div>
        </div>
      </div>
    `;
    activeDisplayEl = containerEl.querySelector('.tuner-display');
    updateUIIdle();
    startMic();
  }

  function unmountInlineTuner() {
    stopMic();
    if (activeDisplayEl && activeDisplayEl.classList.contains('tuner-inline')) {
      activeDisplayEl = null;
    }
  }

  window.openGuitarTuner = openTuner;
  window.closeGuitarTuner = closeTuner;
  window.mountInlineTuner = mountInlineTuner;
  window.unmountInlineTuner = unmountInlineTuner;

  document.addEventListener('DOMContentLoaded', () => {
    const btn = document.getElementById('showTunerBtn');
    if (btn) {
      btn.addEventListener('click', openTuner);
    }
  });
})();
