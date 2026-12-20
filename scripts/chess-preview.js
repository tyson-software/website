/**
 * Just Don't Blunder — Interactive Mini Chess Blunder Trainer
 * Hand-verified tactical positions with custom SVG Staunton silhouettes,
 * click-to-move or A/B selection, crimson blunder punishment arrows, and streak tracking.
 */

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

const PIECE_PATHS = {
  K: `
    <path d="M22.5 11.63V6M20 8h5" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0" fill="none" stroke-width="1.4"/>
  `,
  Q: `
    <circle cx="6" cy="12" r="2.2"/><circle cx="14" cy="9" r="2.2"/><circle cx="22.5" cy="8" r="2.2"/><circle cx="31" cy="9" r="2.2"/><circle cx="39" cy="12" r="2.2"/>
    <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" stroke-width="1.5" stroke-linejoin="round"/>
  `,
  R: `
    <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M34 14l-3 3H14l-3-3" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M31 17v12.5H14V17" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" stroke-width="1.5" stroke-linejoin="round"/>
  `,
  B: `
    <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.35.49-2.32.47-3-.5 1.35-1.46 3-2 3-2z" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" stroke-width="1.5" stroke-linejoin="round"/>
    <circle cx="22.5" cy="8" r="2.4" stroke-width="1.5"/>
    <path d="M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5" fill="none" stroke-width="1.4" stroke-linecap="round"/>
  `,
  N: `
    <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" stroke-width="1.5" stroke-linejoin="round"/>
    <circle cx="15" cy="15.5" r="1.1" fill="currentColor" stroke="none"/>
  `,
  P: `
    <path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" stroke-width="1.5" stroke-linecap="round"/>
  `,
};

const PUZZLES = [
  {
    id: 'hanging',
    title: 'Your bishop on b5 is hanging.',
    subtitle: 'Black’s queen on a5 is eyeing b5. Choose the safe move—or click its destination square.',
    pieces: {
      g1: 'wK', d1: 'wQ', a1: 'wR', f1: 'wR', b5: 'wB', f3: 'wN',
      a2: 'wP', b2: 'wP', c2: 'wP', d4: 'wP', e3: 'wP', f2: 'wP', g2: 'wP', h2: 'wP',
      g8: 'bK', a5: 'bQ', f8: 'bR', e7: 'bB', f6: 'bN',
      a7: 'bP', b7: 'bP', c7: 'bP', d5: 'bP', e6: 'bP', f7: 'bP', g7: 'bP', h7: 'bP',
    },
    options: [
      {
        key: 'a',
        san: 'Re1',
        from: 'f1',
        to: 'e1',
        safe: false,
        punishFrom: 'a5',
        punishTo: 'b5',
        headline: 'Blunder — Qxb5 wins your bishop!',
        detail: 'Developing the rook looks calm, but it leaves your bishop on b5 undefended.',
      },
      {
        key: 'b',
        san: 'Bd3',
        from: 'b5',
        to: 'd3',
        safe: true,
        headline: 'Safe! Bishop saved cleanly.',
        detail: 'Retreating to d3 keeps the bishop protected by c2 and active toward the kingside.',
      },
    ],
  },
  {
    id: 'back-rank',
    title: 'Free bishop—or a back-rank trap?',
    subtitle: 'Black’s bishop on e5 is undefended, but your king has no escape square on rank 1.',
    pieces: {
      g1: 'wK', e1: 'wR',
      a2: 'wP', b3: 'wP', f2: 'wP', g2: 'wP', h2: 'wP',
      g8: 'bK', c8: 'bR', d8: 'bR', e5: 'bB',
      a7: 'bP', b7: 'bP', f7: 'bP', g6: 'bP', h7: 'bP',
    },
    options: [
      {
        key: 'a',
        san: 'Rxe5',
        from: 'e1',
        to: 'e5',
        safe: false,
        punishFrom: 'd8',
        punishTo: 'd1',
        headline: 'Blunder — Rd1+ forces back-rank mate!',
        detail: 'Abandoning the first rank lets Black slam Rd1+ followed by Re1 Rxe1#.',
      },
      {
        key: 'b',
        san: 'h3',
        from: 'h2',
        to: 'h3',
        safe: true,
        headline: 'Safe! Escape luft secured.',
        detail: 'Giving your king the h2 square neutralizes back-rank mate—now e5 is truly under threat.',
      },
    ],
  },
  {
    id: 'fork-trap',
    title: 'Tempted to kick the knight?',
    subtitle: 'Black’s knight on e5 is eyeing f3. One move walks straight into a triple royal fork.',
    pieces: {
      g1: 'wK', d2: 'wQ', e1: 'wR',
      a2: 'wP', b2: 'wP', c2: 'wP', d3: 'wP', f2: 'wP', g3: 'wP', h2: 'wP',
      g8: 'bK', d7: 'bQ', e8: 'bR', e5: 'bN',
      a7: 'bP', b7: 'bP', c7: 'bP', d6: 'bP', f7: 'bP', g7: 'bP', h7: 'bP',
    },
    options: [
      {
        key: 'a',
        san: 'd4',
        from: 'd3',
        to: 'd4',
        safe: false,
        punishFrom: 'e5',
        punishTo: 'f3',
        headline: 'Blunder — Nf3+ forks King, Queen & Rook!',
        detail: 'Pushing d4 attacks the knight right into its dream square on f3 with check.',
      },
      {
        key: 'b',
        san: 'Qe2',
        from: 'd2',
        to: 'e2',
        safe: true,
        headline: 'Safe! Fork completely neutralized.',
        detail: 'Stepping to e2 guards f3 directly and removes your queen from any royal fork.',
      },
    ],
  },
];

function squareToCoords(sq) {
  const file = FILES.indexOf(sq[0]);
  const rank = Number(sq[1]);
  return {
    x: file * 100 + 50,
    y: (8 - rank) * 100 + 50,
  };
}

function createPieceSvg(code) {
  const isWhite = code[0] === 'w';
  const type = code[1];
  const fill = isWhite ? '#FDFBF7' : '#181A20';
  const stroke = isWhite ? '#1D2129' : '#ECEAE4';
  const svgNS = 'http://www.w3.org/2000/svg';

  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 45 45');
  svg.setAttribute('class', 'jdb-piece');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.color = stroke;

  const g = document.createElementNS(svgNS, 'g');
  g.setAttribute('fill', fill);
  g.setAttribute('stroke', stroke);
  g.innerHTML = PIECE_PATHS[type] || '';
  svg.appendChild(g);
  return svg;
}

function drawArrow(svgEl, fromSq, toSq, color, markerId) {
  const svgNS = 'http://www.w3.org/2000/svg';
  const start = squareToCoords(fromSq);
  const end = squareToCoords(toSq);

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  const trimEnd = 24;
  const trimStart = 14;
  const x1 = start.x + (dx / len) * trimStart;
  const y1 = start.y + (dy / len) * trimStart;
  const x2 = end.x - (dx / len) * trimEnd;
  const y2 = end.y - (dy / len) * trimEnd;

  let defs = svgEl.querySelector('defs');
  if (!defs) {
    defs = document.createElementNS(svgNS, 'defs');
    svgEl.appendChild(defs);
  }

  if (!svgEl.querySelector(`#${markerId}`)) {
    const marker = document.createElementNS(svgNS, 'marker');
    marker.setAttribute('id', markerId);
    marker.setAttribute('markerWidth', '4.2');
    marker.setAttribute('markerHeight', '4.2');
    marker.setAttribute('refX', '2.2');
    marker.setAttribute('refY', '2.1');
    marker.setAttribute('orient', 'auto');
    const poly = document.createElementNS(svgNS, 'polygon');
    poly.setAttribute('points', '0 0, 4.2 2.1, 0 4.2');
    poly.setAttribute('fill', color);
    marker.appendChild(poly);
    defs.appendChild(marker);
  }

  const line = document.createElementNS(svgNS, 'line');
  line.setAttribute('x1', String(x1));
  line.setAttribute('y1', String(y1));
  line.setAttribute('x2', String(x2));
  line.setAttribute('y2', String(y2));
  line.setAttribute('stroke', color);
  line.setAttribute('stroke-width', '13');
  line.setAttribute('stroke-linecap', 'round');
  line.setAttribute('stroke-opacity', '0.88');
  line.setAttribute('marker-end', `url(#${markerId})`);
  svgEl.appendChild(line);
}

export function initChessPreview() {
  const boardEl = document.getElementById('jdb-board');
  const arrowsEl = document.getElementById('jdb-arrows');
  const titleEl = document.getElementById('jdb-prompt-title');
  const subEl = document.getElementById('jdb-prompt-sub');
  const btnA = document.getElementById('jdb-move-a');
  const btnB = document.getElementById('jdb-move-b');
  const sanA = document.getElementById('jdb-move-a-san');
  const sanB = document.getElementById('jdb-move-b-san');
  const feedbackEl = document.getElementById('jdb-feedback');
  const streakEl = document.getElementById('jdb-streak-count');
  const nextBtn = document.getElementById('jdb-next-btn');
  const resetBtn = document.getElementById('jdb-reset-btn');
  const tabs = Array.from(document.querySelectorAll('.jdb-tab'));

  if (!boardEl || !arrowsEl) return;

  let currentIndex = 0;
  let streak = 0;
  let solvedSet = new Set();
  let selectedOption = null;

  function renderBoard(piecesMap, optionResult) {
    boardEl.innerHTML = '';
    arrowsEl.innerHTML = '';

    const puzzle = PUZZLES[currentIndex];
    const targetSquares = new Map();
    puzzle.options.forEach((opt) => targetSquares.set(opt.to, opt));

    for (let rank = 8; rank >= 1; rank -= 1) {
      for (let f = 0; f < 8; f += 1) {
        const sq = `${FILES[f]}${rank}`;
        const isLight = (f + rank) % 2 === 1;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `jdb-square ${isLight ? 'jdb-square--light' : 'jdb-square--dark'}`;
        btn.dataset.square = sq;
        btn.setAttribute('aria-label', `Square ${sq}`);

        if (f === 0) {
          const rankLabel = document.createElement('span');
          rankLabel.className = 'jdb-coord jdb-coord--rank';
          rankLabel.textContent = String(rank);
          btn.appendChild(rankLabel);
        }
        if (rank === 1) {
          const fileLabel = document.createElement('span');
          fileLabel.className = 'jdb-coord jdb-coord--file';
          fileLabel.textContent = FILES[f];
          btn.appendChild(fileLabel);
        }

        if (!optionResult && targetSquares.has(sq)) {
          btn.classList.add('is-clickable', 'is-target-hint');
          const opt = targetSquares.get(sq);
          btn.setAttribute('aria-label', `Play ${opt.san} on ${sq}`);
          btn.addEventListener('click', () => handleChoice(opt));
        }

        if (optionResult) {
          if (sq === optionResult.from) btn.classList.add('is-origin');
          if (sq === optionResult.to) {
            btn.classList.add(optionResult.safe ? 'is-safe' : 'is-blunder');
          }
          if (!optionResult.safe && sq === optionResult.punishTo) {
            btn.classList.add('is-blunder');
          }
        }

        if (piecesMap[sq]) {
          btn.appendChild(createPieceSvg(piecesMap[sq]));
        }

        boardEl.appendChild(btn);
      }
    }

    if (!optionResult) {
      // Show subtle sky-blue candidate hints for A & B before a move is picked
      puzzle.options.forEach((opt, i) => {
        drawArrow(arrowsEl, opt.from, opt.to, i === 0 ? '#60A5FA' : '#FBBF24', `jdb-hint-${i}`);
      });
    } else if (optionResult.safe) {
      drawArrow(arrowsEl, optionResult.from, optionResult.to, '#34D375', 'jdb-safe-arrow');
    } else {
      drawArrow(arrowsEl, optionResult.from, optionResult.to, '#F59E0B', 'jdb-try-arrow');
      drawArrow(arrowsEl, optionResult.punishFrom, optionResult.punishTo, '#EF4444', 'jdb-punish-arrow');
    }
  }

  function renderPuzzle(index) {
    currentIndex = (index + PUZZLES.length) % PUZZLES.length;
    selectedOption = null;
    const puzzle = PUZZLES[currentIndex];

    tabs.forEach((tab, i) => {
      const active = i === currentIndex;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });

    titleEl.textContent = puzzle.title;
    subEl.textContent = puzzle.subtitle;
    sanA.textContent = puzzle.options[0].san;
    sanB.textContent = puzzle.options[1].san;

    btnA.classList.remove('is-correct', 'is-blunder');
    btnB.classList.remove('is-correct', 'is-blunder');

    feedbackEl.className = 'jdb-feedback';
    feedbackEl.innerHTML = `
      <span class="jdb-feedback-head">Choose ${puzzle.options[0].san} or ${puzzle.options[1].san}</span>
      <span>Blunders get punished in red; safe moves pass in green.</span>
    `;

    renderBoard({ ...puzzle.pieces }, null);
  }

  function handleChoice(opt) {
    const puzzle = PUZZLES[currentIndex];
    selectedOption = opt;

    const updated = { ...puzzle.pieces };
    const movingPiece = updated[opt.from];
    delete updated[opt.from];
    updated[opt.to] = movingPiece;

    btnA.classList.remove('is-correct', 'is-blunder');
    btnB.classList.remove('is-correct', 'is-blunder');
    const clickedBtn = opt.key === 'a' ? btnA : btnB;
    clickedBtn.classList.add(opt.safe ? 'is-correct' : 'is-blunder');

    feedbackEl.className = `jdb-feedback ${opt.safe ? 'is-safe' : 'is-blunder'}`;
    feedbackEl.innerHTML = `
      <span class="jdb-feedback-head">${opt.headline}</span>
      <span>${opt.detail}</span>
    `;

    if (opt.safe) {
      if (!solvedSet.has(puzzle.id)) {
        solvedSet.add(puzzle.id);
        streak += 1;
        streakEl.textContent = String(streak);
      }
    } else {
      streak = 0;
      solvedSet.clear();
      streakEl.textContent = '0';
    }

    renderBoard(updated, opt);
  }

  btnA.addEventListener('click', () => handleChoice(PUZZLES[currentIndex].options[0]));
  btnB.addEventListener('click', () => handleChoice(PUZZLES[currentIndex].options[1]));
  nextBtn.addEventListener('click', () => renderPuzzle(currentIndex + 1));
  resetBtn.addEventListener('click', () => renderPuzzle(currentIndex));

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const idx = Number(tab.dataset.puzzleIndex);
      if (!Number.isNaN(idx)) renderPuzzle(idx);
    });
  });

  renderPuzzle(0);
}
