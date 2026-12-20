/**
 * Lyria Journal — Interactive Entry-to-Soundtrack Preview
 * Features 3 curated journal moods, DPR-scaled Canvas 2D harmonic waveform ribbon,
 * and an optional Web Audio API warm electric-piano chord progression (muted by default).
 */

const MOODS = [
  {
    id: 'rain',
    label: 'Late-Night Rain',
    style: 'INDIE ACOUSTIC · 84 BPM',
    title: 'Porchlight & Glass',
    entry:
      'Rain tapping against the kitchen window while the house finally goes quiet. I used to rush past evenings like this—tonight I just sat with a warm mug and felt grateful to breathe.',
    lyrics:
      'Silver threads along the windowpane,\nEvery heavy hour washed clean in rain,\nPorchlight glowing soft against the dark,\nQuiet mercy finding where we are.',
    // Warm Fmaj7 -> Dm9 -> Bbmaj7 -> C6 chord frequencies (Hz)
    chords: [
      [174.61, 220.0, 261.63, 329.63],
      [146.83, 220.0, 261.63, 329.63],
      [116.54, 174.61, 220.0, 293.66],
      [130.81, 196.0, 220.0, 261.63],
    ],
    colors: ['rgba(240, 123, 39, 0.85)', 'rgba(223, 67, 98, 0.55)', 'rgba(218, 152, 82, 0.45)'],
  },
  {
    id: 'golden-hour',
    label: 'Golden Hour Drive',
    style: 'WARM FOLK POP · 98 BPM',
    title: 'Amber Highway',
    entry:
      'Windows cracked open on the drive home while the clouds turned bright copper. We laughed at nothing for twenty straight miles and wished the road stretched just a little farther.',
    lyrics:
      'Copper sky across the dashboard glow,\nMiles ahead and nowhere we must go,\nKeep this sunset folded in our hands,\nGolden light across the open land.',
    // Gmaj7 -> Em9 -> Cmaj7 -> D6
    chords: [
      [196.0, 246.94, 293.66, 369.99],
      [164.81, 246.94, 293.66, 369.99],
      [130.81, 196.0, 246.94, 329.63],
      [146.83, 220.0, 246.94, 293.66],
    ],
    colors: ['rgba(242, 140, 40, 0.88)', 'rgba(232, 92, 68, 0.58)', 'rgba(236, 178, 72, 0.5)'],
  },
  {
    id: 'breakthrough',
    label: 'Quiet Breakthrough',
    style: 'PIANO BALLAD · 72 BPM',
    title: 'After the Fog',
    entry:
      'Spent weeks unsure if this new chapter would click. Today something finally settled into place—not loud or dramatic, just a calm certainty that every small step mattered.',
    lyrics:
      'Brick by brick before the morning came,\nQuiet courage whispered out my name,\nNow the fog is lifting from the hill,\nAll along the road was standing still.',
    // Cmaj9 -> Am7 -> Fmaj7 -> G6
    chords: [
      [130.81, 196.0, 246.94, 293.66],
      [110.0, 164.81, 196.0, 261.63],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 329.63],
    ],
    colors: ['rgba(217, 108, 52, 0.84)', 'rgba(196, 72, 92, 0.52)', 'rgba(229, 165, 92, 0.45)'],
  },
];

const PREVIEW_DURATION_SEC = 16;

export function initLyriaPreview() {
  const journalEl = document.getElementById('lyria-journal-text');
  const lyricsEl = document.getElementById('lyria-lyric-lines');
  const stylePillEl = document.getElementById('lyria-style-pill');
  const trackTitleEl = document.getElementById('lyria-track-title');
  const trackMetaEl = document.getElementById('lyria-track-meta');
  const timeEl = document.getElementById('lyria-time');
  const playBtn = document.getElementById('lyria-play-btn');
  const playIcon = document.getElementById('lyria-play-icon');
  const canvas = document.getElementById('lyria-wave-canvas');
  const moodBtns = Array.from(document.querySelectorAll('.lyria-mood-btn'));

  if (!canvas || !playBtn) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let currentIndex = 0;
  let isPlaying = false;
  let elapsedSec = 0;
  let lastFrameTime = performance.now();
  let phase = 0;
  let isVisible = true;

  // Web Audio API warm synth state
  let audioCtx = null;
  let masterGain = null;
  let chordInterval = null;
  let activeNodes = [];
  let chordStep = 0;

  function formatTime(sec) {
    const clamped = Math.min(PREVIEW_DURATION_SEC, Math.max(0, Math.floor(sec)));
    return `0:${String(clamped).padStart(2, '0')} / 0:${PREVIEW_DURATION_SEC}`;
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function stopAudio() {
    if (chordInterval) {
      clearInterval(chordInterval);
      chordInterval = null;
    }
    activeNodes.forEach((osc) => {
      try {
        osc.stop();
      } catch {
        // Already stopped
      }
    });
    activeNodes = [];
    if (masterGain && audioCtx) {
      try {
        masterGain.gain.cancelScheduledValues(audioCtx.currentTime);
        masterGain.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.08);
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  function playChord(freqs) {
    if (!audioCtx || !masterGain) return;
    const now = audioCtx.currentTime;
    const dur = 3.85;

    freqs.forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const filter = audioCtx.createBiquadFilter();

      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1150, now);

      const peak = idx === 0 ? 0.075 : 0.048;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(peak, now + 0.25 + idx * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);

      osc.start(now + idx * 0.045);
      osc.stop(now + dur + 0.1);
      activeNodes.push(osc);
    });
  }

  function startAudio() {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return;
    try {
      if (!audioCtx) {
        audioCtx = new AudioContextCtor();
        masterGain = audioCtx.createGain();
        masterGain.gain.setValueAtTime(0.9, audioCtx.currentTime);
        masterGain.connect(audioCtx.destination);
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume();
      }
      masterGain.gain.cancelScheduledValues(audioCtx.currentTime);
      masterGain.gain.setTargetAtTime(0.9, audioCtx.currentTime, 0.05);

      const mood = MOODS[currentIndex];
      chordStep = 0;
      playChord(mood.chords[0]);
      chordInterval = setInterval(() => {
        if (!isPlaying) return;
        chordStep = (chordStep + 1) % mood.chords.length;
        playChord(mood.chords[chordStep]);
      }, 4000);
    } catch {
      // Visual playback continues smoothly even if audio context is unavailable
    }
  }

  function updatePlayButton() {
    playBtn.setAttribute('aria-pressed', String(isPlaying));
    playBtn.setAttribute('aria-label', isPlaying ? 'Pause ambient chord preview' : 'Play ambient chord preview');
    if (isPlaying) {
      playIcon.innerHTML = '<rect x="3.5" y="3" width="3.2" height="10" rx="1"/><rect x="9.3" y="3" width="3.2" height="10" rx="1"/>';
      trackMetaEl.textContent = 'Synthesizing ambient chords · playing';
    } else {
      playIcon.innerHTML = '<path d="M4.5 3.1L12.8 8L4.5 12.9V3.1Z"/>';
      trackMetaEl.textContent = 'Ambient synth chord preview · click to listen';
    }
  }

  function setPlaying(nextPlaying) {
    isPlaying = nextPlaying;
    if (isPlaying) {
      if (elapsedSec >= PREVIEW_DURATION_SEC) elapsedSec = 0;
      startAudio();
    } else {
      stopAudio();
    }
    updatePlayButton();
  }

  function selectMood(index) {
    currentIndex = (index + MOODS.length) % MOODS.length;
    const mood = MOODS[currentIndex];
    const wasPlaying = isPlaying;

    if (wasPlaying) {
      stopAudio();
      elapsedSec = 0;
    }

    moodBtns.forEach((btn, i) => {
      const active = i === currentIndex;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    stylePillEl.textContent = mood.style;
    trackTitleEl.textContent = mood.title;
    journalEl.textContent = mood.entry;
    lyricsEl.textContent = mood.lyrics;
    timeEl.textContent = formatTime(elapsedSec);

    if (wasPlaying) {
      startAudio();
    }
    drawWave(0);
  }

  function drawWave(dt) {
    const rect = canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    if (!w || !h) return;

    const mood = MOODS[currentIndex];
    const speed = isPlaying ? 2.8 : 0.75;
    const ampScale = isPlaying ? 1 : 0.34;
    if (!prefersReduced || isPlaying) {
      phase += dt * speed;
    }

    ctx.clearRect(0, 0, w, h);

    // Subtle playback progress wash
    const progress = elapsedSec / PREVIEW_DURATION_SEC;
    if (progress > 0) {
      ctx.fillStyle = 'rgba(240, 123, 39, 0.08)';
      ctx.fillRect(0, 0, w * progress, h);
    }

    // Draw 3 layered harmonic ribbons
    const layers = [
      { freq: 0.015, amp: h * 0.27 * ampScale, phaseMul: 1.0, width: 2.2, color: mood.colors[0] },
      { freq: 0.022, amp: h * 0.21 * ampScale, phaseMul: -1.35, width: 1.6, color: mood.colors[1] },
      { freq: 0.031, amp: h * 0.14 * ampScale, phaseMul: 0.65, width: 1.3, color: mood.colors[2] },
    ];

    layers.forEach((layer) => {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 3) {
        const normX = x / w;
        const envelope = Math.sin(normX * Math.PI);
        const y =
          h / 2 +
          Math.sin(x * layer.freq + phase * layer.phaseMul) * layer.amp * envelope +
          Math.cos(x * layer.freq * 0.55 - phase * 0.8) * (layer.amp * 0.35) * envelope;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = layer.color;
      ctx.lineWidth = layer.width;
      ctx.lineCap = 'round';
      ctx.stroke();
    });

    // Playhead cursor line
    if (progress > 0) {
      const px = w * progress;
      ctx.beginPath();
      ctx.moveTo(px, 8);
      ctx.lineTo(px, h - 8);
      ctx.strokeStyle = 'rgba(25, 25, 32, 0.35)';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
    lastFrameTime = now;

    if (isPlaying) {
      elapsedSec += dt;
      if (elapsedSec >= PREVIEW_DURATION_SEC) {
        elapsedSec = 0;
        setPlaying(false);
      }
      timeEl.textContent = formatTime(elapsedSec);
    }

    if (isVisible && (!prefersReduced || isPlaying)) {
      drawWave(dt);
    }
    requestAnimationFrame(tick);
  }

  playBtn.addEventListener('click', () => setPlaying(!isPlaying));
  moodBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.moodIndex);
      if (!Number.isNaN(idx)) selectMood(idx);
    });
  });

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 }
    );
    observer.observe(canvas);
  }

  window.addEventListener('resize', () => {
    resizeCanvas();
    drawWave(0);
  });

  resizeCanvas();
  selectMood(0);
  requestAnimationFrame(tick);
}
