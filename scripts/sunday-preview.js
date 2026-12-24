/**
 * Sunday Voice — Interactive Vocal Pitch-Lane Preview & Early-Access Waitlist
 * Inspired by interactive vocal trainers like Simply Sing, crafted for uplifting Christian music.
 */

const NOTE_SCALE = [
  { name: 'G3', freq: 196.0 },
  { name: 'A3', freq: 220.0 },
  { name: 'B3', freq: 246.94 },
  { name: 'C4', freq: 261.63 },
  { name: 'D4', freq: 293.66 },
  { name: 'E4', freq: 329.63 },
  { name: 'F#4', freq: 369.99 },
  { name: 'G4', freq: 392.0 },
  { name: 'A4', freq: 440.0 },
  { name: 'B4', freq: 493.88 },
  { name: 'C5', freq: 523.25 },
  { name: 'D5', freq: 587.33 },
  { name: 'E5', freq: 659.25 },
];

// Each note bar uses normalized horizontal position [start, end] in [0, 1] and scale index [0..12]
const PRESETS = [
  {
    id: 'warmup',
    range: 'RANGE G3 – D5',
    lyric: '"Every morning brings a new song to sing."',
    notes: [
      { start: 0.08, end: 0.21, idx: 3, syllable: 'Ev-' },
      { start: 0.23, end: 0.36, idx: 5, syllable: 'ry' },
      { start: 0.39, end: 0.56, idx: 7, syllable: 'morn-' },
      { start: 0.59, end: 0.72, idx: 8, syllable: 'ing' },
      { start: 0.75, end: 0.93, idx: 7, syllable: 'sings' },
    ],
  },
  {
    id: 'worship',
    range: 'RANGE A3 – E5',
    lyric: '"Grace rises higher than the morning light."',
    notes: [
      { start: 0.07, end: 0.23, idx: 4, syllable: 'Grace' },
      { start: 0.26, end: 0.42, idx: 7, syllable: 'ri-' },
      { start: 0.45, end: 0.64, idx: 9, syllable: 'ses' },
      { start: 0.67, end: 0.80, idx: 11, syllable: 'high-' },
      { start: 0.82, end: 0.94, idx: 9, syllable: 'er' },
    ],
  },
  {
    id: 'harmony',
    range: 'RANGE C4 – E5',
    lyric: '"Voices lifted up in harmony and praise."',
    notes: [
      { start: 0.08, end: 0.24, idx: 5, syllable: 'Voi-' },
      { start: 0.27, end: 0.43, idx: 7, syllable: 'ces' },
      { start: 0.46, end: 0.61, idx: 10, syllable: 'lift-' },
      { start: 0.64, end: 0.78, idx: 9, syllable: 'ed' },
      { start: 0.81, end: 0.94, idx: 12, syllable: 'up' },
    ],
  },
];

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function initSundayPreview() {
  const canvasShell = document.getElementById('sunday-canvas-shell');
  const canvas = document.getElementById('sunday-canvas');
  const rangeEl = document.getElementById('sunday-range-label');
  const lyricEl = document.getElementById('sunday-phrase-lyric');
  const readoutEl = document.getElementById('sunday-readout');
  const noteNameEl = document.getElementById('sunday-note-name');
  const tuneStateEl = document.getElementById('sunday-tune-state');
  const demoBtn = document.getElementById('sunday-demo-btn');
  const demoIcon = document.getElementById('sunday-demo-icon');
  const demoLabel = document.getElementById('sunday-demo-label');
  const presetBtns = Array.from(document.querySelectorAll('.sunday-preset-btn'));

  initWaitlistForm();

  if (!canvas || !canvasShell) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let presetIndex = 0;
  let isDemoPlaying = false;
  let isPointerSteering = false;
  let pointerPitchIdx = 5;
  let smoothedPitchIdx = 5;
  let progress = 0.28;
  let trail = [];
  let lastFrame = performance.now();
  let isVisible = true;
  let lastSungNoteKey = null;

  // Optional subtle vocal chime AudioContext for Sing Demo
  let audioCtx = null;

  function playNoteTone(freq) {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return;
    try {
      if (!audioCtx) audioCtx = new AudioContextCtor();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const osc2 = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const filter = audioCtx.createBiquadFilter();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq * 2, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(980, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.055, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);

      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(audioCtx.destination);

      osc.start(now);
      osc2.start(now);
      osc.stop(now + 0.78);
      osc2.stop(now + 0.78);
    } catch {
      // Ignore if audio is blocked
    }
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function idxToY(idx, h) {
    const padTop = 26;
    const padBottom = 26;
    const usable = h - padTop - padBottom;
    const norm = idx / (NOTE_SCALE.length - 1);
    return h - padBottom - norm * usable;
  }

  function yToIdx(y, h) {
    const padTop = 26;
    const padBottom = 26;
    const usable = Math.max(1, h - padTop - padBottom);
    const norm = (h - padBottom - y) / usable;
    return Math.min(NOTE_SCALE.length - 1, Math.max(0, norm * (NOTE_SCALE.length - 1)));
  }

  function getActiveNoteAt(preset, xNorm) {
    return preset.notes.find((n) => xNorm >= n.start && xNorm <= n.end) || null;
  }

  function getTargetPitchForDemo(preset, xNorm) {
    const direct = getActiveNoteAt(preset, xNorm);
    if (direct) return direct.idx;
    // Smooth glide between neighboring note bars
    let prev = preset.notes[0];
    let next = preset.notes[preset.notes.length - 1];
    for (let i = 0; i < preset.notes.length; i += 1) {
      if (preset.notes[i].end < xNorm) prev = preset.notes[i];
      if (preset.notes[i].start > xNorm) {
        next = preset.notes[i];
        break;
      }
    }
    if (xNorm <= prev.start) return prev.idx;
    if (xNorm >= next.end) return next.idx;
    const span = Math.max(0.001, next.start - prev.end);
    const t = Math.min(1, Math.max(0, (xNorm - prev.end) / span));
    return prev.idx + (next.idx - prev.idx) * t;
  }

  function setDemoPlaying(nextState) {
    isDemoPlaying = nextState;
    demoBtn.setAttribute('aria-pressed', String(isDemoPlaying));
    if (isDemoPlaying) {
      isPointerSteering = false;
      progress = 0.04;
      trail = [];
      lastSungNoteKey = null;
      demoLabel.textContent = 'Stop demo';
      demoIcon.innerHTML = '<rect x="3.5" y="3.5" width="9" height="9" rx="1.5"/>';
    } else {
      demoLabel.textContent = 'Sing demo';
      demoIcon.innerHTML = '<path d="M4.2 3L13 8L4.2 13V3Z"/>';
    }
  }

  function selectPreset(index) {
    presetIndex = (index + PRESETS.length) % PRESETS.length;
    const preset = PRESETS[presetIndex];

    presetBtns.forEach((btn, i) => {
      const active = i === presetIndex;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    rangeEl.textContent = preset.range;
    lyricEl.textContent = preset.lyric;
    trail = [];
    lastSungNoteKey = null;
    progress = isDemoPlaying ? 0.04 : 0.30;
    smoothedPitchIdx = getTargetPitchForDemo(preset, progress);
    drawFrame(0);
  }

  function drawFrame(dt) {
    const rect = canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    if (!w || !h) return;

    const preset = PRESETS[presetIndex];

    if (isDemoPlaying) {
      progress += dt * 0.16;
      if (progress > 0.98) {
        progress = 0.04;
        trail = [];
        lastSungNoteKey = null;
      }
    } else if (!isPointerSteering && !prefersReduced) {
      // Gentle idle hover breathing along the lane
      progress = 0.08 + ((progress - 0.08 + dt * 0.055) % 0.88);
    }

    const demoTarget = getTargetPitchForDemo(preset, progress);
    const desiredIdx = isPointerSteering
      ? pointerPitchIdx
      : demoTarget + Math.sin(performance.now() * 0.005) * (isDemoPlaying ? 0.12 : 0.22);

    smoothedPitchIdx += (desiredIdx - smoothedPitchIdx) * Math.min(1, dt * 11 + 0.15);

    const activeNote = getActiveNoteAt(preset, progress);
    const inTune = Boolean(activeNote && Math.abs(smoothedPitchIdx - activeNote.idx) <= 0.72);

    if (isDemoPlaying && activeNote && inTune) {
      const noteKey = `${preset.id}-${activeNote.start}`;
      if (lastSungNoteKey !== noteKey) {
        lastSungNoteKey = noteKey;
        playNoteTone(NOTE_SCALE[activeNote.idx].freq);
      }
    }

    // Update live pitch badge
    const nearestIdx = Math.min(NOTE_SCALE.length - 1, Math.max(0, Math.round(smoothedPitchIdx)));
    noteNameEl.textContent = NOTE_SCALE[nearestIdx].name;
    tuneStateEl.textContent = inTune ? 'In Tune' : isDemoPlaying ? 'Gliding' : isPointerSteering ? 'Match bar' : 'Preview';
    readoutEl.classList.toggle('is-in-tune', inTune);

    // Clear canvas
    ctx.clearRect(0, 0, w, h);

    // Horizontal pitch guide lines & left staff labels
    const labelIndices = [0, 3, 7, 10, 12];
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    labelIndices.forEach((idx) => {
      const y = idxToY(idx, h);
      ctx.beginPath();
      ctx.moveTo(40, y);
      ctx.lineTo(w - 14, y);
      ctx.strokeStyle = 'rgba(244, 242, 236, 0.065)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = 'rgba(244, 242, 236, 0.34)';
      ctx.fillText(NOTE_SCALE[idx].name, 10, y);
    });

    const laneLeft = 44;
    const laneWidth = w - laneLeft - 16;

    // Target melody note bars
    preset.notes.forEach((note) => {
      const x = laneLeft + note.start * laneWidth;
      const bw = Math.max(24, (note.end - note.start) * laneWidth);
      const cy = idxToY(note.idx, h);
      const bh = 22;
      const isActive = activeNote === note;
      const isHit = isActive && inTune;

      drawRoundedRect(ctx, x, cy - bh / 2, bw, bh, 11);
      if (isHit) {
        ctx.fillStyle = 'rgba(90, 208, 155, 0.32)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(90, 208, 155, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (isActive) {
        ctx.fillStyle = 'rgba(226, 172, 107, 0.28)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(243, 205, 145, 0.72)';
        ctx.lineWidth = 1.35;
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(226, 172, 107, 0.14)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(226, 172, 107, 0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.font = '600 11px "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isHit ? '#D9FCEB' : 'rgba(246, 240, 228, 0.84)';
      ctx.fillText(note.syllable, x + bw / 2, cy + 0.5);
    });

    // Current voice pitch orb + smooth ribbon trail
    const cursorX = laneLeft + progress * laneWidth;
    const cursorY = idxToY(smoothedPitchIdx, h);

    if (trail.length > 0 && cursorX < trail[trail.length - 1].x - 20) {
      trail = [];
    }
    trail.push({ x: cursorX, y: cursorY });
    if (trail.length > 42) trail.shift();

    // Vertical playhead hairline
    ctx.beginPath();
    ctx.moveTo(cursorX, 14);
    ctx.lineTo(cursorX, h - 14);
    ctx.strokeStyle = inTune ? 'rgba(90, 208, 155, 0.38)' : 'rgba(226, 172, 107, 0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Glowing trail
    if (trail.length > 1) {
      ctx.beginPath();
      trail.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      const grad = ctx.createLinearGradient(trail[0].x, 0, cursorX, 0);
      grad.addColorStop(0, 'rgba(226, 172, 107, 0)');
      grad.addColorStop(1, inTune ? 'rgba(90, 208, 155, 0.95)' : 'rgba(243, 205, 145, 0.92)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    // Soft halo behind pitch orb
    const halo = ctx.createRadialGradient(cursorX, cursorY, 2, cursorX, cursorY, 20);
    halo.addColorStop(0, inTune ? 'rgba(90, 208, 155, 0.55)' : 'rgba(243, 205, 145, 0.45)');
    halo.addColorStop(1, 'rgba(226, 172, 107, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cursorX, cursorY, 20, 0, Math.PI * 2);
    ctx.fill();

    // Pitch orb center
    ctx.beginPath();
    ctx.arc(cursorX, cursorY, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = inTune ? '#5AD09B' : '#F3CD91';
    ctx.fill();
    ctx.strokeStyle = '#141210';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  function handlePointer(event) {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const laneLeft = 44;
    const laneWidth = Math.max(1, rect.width - laneLeft - 16);

    if (isDemoPlaying) setDemoPlaying(false);
    isPointerSteering = true;
    progress = Math.min(0.96, Math.max(0.04, (x - laneLeft) / laneWidth));
    pointerPitchIdx = yToIdx(y, rect.height);
    if (prefersReduced) drawFrame(0.016);
  }

  canvasShell.addEventListener('pointerdown', handlePointer);
  canvasShell.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse' || event.buttons > 0) {
      handlePointer(event);
    }
  });
  canvasShell.addEventListener('pointerleave', () => {
    isPointerSteering = false;
  });

  demoBtn.addEventListener('click', () => setDemoPlaying(!isDemoPlaying));
  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.presetIndex);
      if (!Number.isNaN(idx)) selectPreset(idx);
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
    drawFrame(0);
  });

  function tick(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    if (isVisible && (!prefersReduced || isDemoPlaying)) {
      drawFrame(dt);
    }
    requestAnimationFrame(tick);
  }

  resizeCanvas();
  selectPreset(0);
  requestAnimationFrame(tick);
}

function initWaitlistForm() {
  const form = document.getElementById('sunday-waitlist-form');
  const input = document.getElementById('sunday-email-input');
  const submitBtn = document.getElementById('sunday-waitlist-submit');
  const feedback = document.getElementById('sunday-waitlist-feedback');

  if (!form || !input || !submitBtn || !feedback) return;

  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function setFeedback(message, type = '') {
    feedback.textContent = message;
    feedback.className = `waitlist-feedback${type ? ` is-${type}` : ''}`;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = input.value.trim();
    const honeypot = form.querySelector('input[name="website"]')?.value || '';

    if (!email || !emailPattern.test(email)) {
      setFeedback('Please enter a valid email address so we can notify you.', 'error');
      input.focus();
      return;
    }

    submitBtn.disabled = true;
    const originalLabel = submitBtn.textContent;
    submitBtn.textContent = 'Joining…';
    setFeedback('Saving your spot on the Sunday Voice updates list…');

    try {
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, app: 'sunday-voice', website: honeypot }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Unable to save your signup right now. Please try again.');
      }

      input.value = '';
      setFeedback(data.message || "You're on the Sunday Voice updates list.", 'success');
    } catch (err) {
      setFeedback(err.message || 'Something went wrong. Please email tyson@tyson.software directly.', 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = originalLabel;
    }
  });
}
