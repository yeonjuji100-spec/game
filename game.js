/**
 * Minesweeper Game Logic
 * Replicates minesweeper.online gameplay and design
 */

// ============================================================
// Game State
// ============================================================
let state = {
  rows: 16,
  cols: 30,
  mineCount: 99,
  board: [],       // 2D array of cell objects
  mines: new Set(),
  revealed: new Set(),
  flagged: new Set(),
  questioned: new Set(),
  gameStatus: 'idle', // idle | playing | won | lost
  timerInterval: null,
  timeElapsed: 0,
  firstClick: true,
  flagMode: false,   // mobile flag mode toggle
  currentDifficulty: 'expert',
  zoomLevel: 100,
};

const DIFFICULTIES = {
  beginner:     { rows: 9,  cols: 9,  mines: 10  },
  intermediate: { rows: 16, cols: 16, mines: 40  },
  expert:       { rows: 16, cols: 30, mines: 99  },
};

const NUM_COLORS = ['', '#0000ff','#007b00','#ff0000','#00007b','#7b0000','#007b7b','#000','#7b7b7b'];

// ============================================================
// Initialization
// ============================================================
window.addEventListener('DOMContentLoaded', () => {
  initGame(state.rows, state.cols, state.mineCount);
  updateNavActive('expert');
});

function initGame(rows, cols, mineCount) {
  clearInterval(state.timerInterval);
  state.rows = rows;
  state.cols = cols;
  state.mineCount = mineCount;
  state.mines = new Set();
  state.revealed = new Set();
  state.flagged = new Set();
  state.questioned = new Set();
  state.gameStatus = 'idle';
  state.timeElapsed = 0;
  state.firstClick = true;
  state.timerInterval = null;

  updateDisplay('mine', mineCount);
  updateDisplay('timer', 0);
  setSmiley('🙂');

  hideResult();
  buildBoard();
}

// ============================================================
// Board Building
// ============================================================
function buildBoard() {
  const board = document.getElementById('board');
  board.innerHTML = '';
  board.style.gridTemplateColumns = `repeat(${state.cols}, 18px)`;

  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell unrevealed';
      cell.id = `c-${r}-${c}`;
      cell.dataset.row = r;
      cell.dataset.col = c;

      // Left click: reveal
      cell.addEventListener('mousedown', onCellMouseDown);
      cell.addEventListener('mouseup', onCellMouseUp);
      cell.addEventListener('contextmenu', onRightClick);

      // Touch support
      cell.addEventListener('touchstart', onTouchStart, { passive: false });
      cell.addEventListener('touchend', onTouchEnd, { passive: false });

      board.appendChild(cell);
    }
  }
}

// ============================================================
// Mine Placement (after first click to ensure safe start)
// ============================================================
function placeMines(safeRow, safeCol) {
  const totalCells = state.rows * state.cols;
  // Safe zone: the clicked cell and its neighbors
  const safeSet = new Set();
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const nr = safeRow + dr;
      const nc = safeCol + dc;
      if (nr >= 0 && nr < state.rows && nc >= 0 && nc < state.cols) {
        safeSet.add(nr * state.cols + nc);
      }
    }
  }

  const available = [];
  for (let i = 0; i < totalCells; i++) {
    if (!safeSet.has(i)) available.push(i);
  }

  // Fisher-Yates shuffle then take first mineCount
  for (let i = available.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [available[i], available[j]] = [available[j], available[i]];
  }

  state.mines = new Set(available.slice(0, state.mineCount));
}

// ============================================================
// Cell Interaction
// ============================================================
let mouseDownCell = null;
let longPressTimer = null;

function onCellMouseDown(e) {
  if (e.button === 0) {
    const r = +this.dataset.row;
    const c = +this.dataset.col;
    mouseDownCell = { r, c };

    if (state.gameStatus === 'lost' || state.gameStatus === 'won') return;

    if (!state.flagged.has(r * state.cols + c) && !state.questioned.has(r * state.cols + c)) {
      if (!state.revealed.has(r * state.cols + c)) {
        this.classList.add('pressing');
        setSmiley('😮');
      }
    }

    // Chord: reveal neighbors on already-revealed cell
    if (state.revealed.has(r * state.cols + c)) {
      highlightNeighbors(r, c, true);
    }
  }
}

function onCellMouseUp(e) {
  if (mouseDownCell === null) return;
  const r = +this.dataset.row;
  const c = +this.dataset.col;

  if (state.gameStatus === 'lost' || state.gameStatus === 'won') return;

  document.querySelectorAll('.cell.pressing').forEach(el => el.classList.remove('pressing'));
  highlightNeighbors(r, c, false);

  if (e.button === 0) {
    if (state.flagMode) {
      cycleFlag(r, c);
    } else {
      if (state.revealed.has(r * state.cols + c)) {
        // Chord reveal
        chordReveal(r, c);
      } else {
        revealCell(r, c);
      }
    }
  }

  setSmiley('🙂');
  mouseDownCell = null;
}

function onRightClick(e) {
  e.preventDefault();
  if (state.gameStatus === 'lost' || state.gameStatus === 'won') return;
  const r = +this.dataset.row;
  const c = +this.dataset.col;
  cycleFlag(r, c);
}

// Touch support for mobile
let touchStartTime = 0;
let touchCell = null;

function onTouchStart(e) {
  e.preventDefault();
  touchStartTime = Date.now();
  touchCell = { r: +this.dataset.row, c: +this.dataset.col };
  longPressTimer = setTimeout(() => {
    const { r, c } = touchCell;
    cycleFlag(r, c);
    touchCell = null;
  }, 500);
}

function onTouchEnd(e) {
  e.preventDefault();
  clearTimeout(longPressTimer);
  if (!touchCell) return;
  const elapsed = Date.now() - touchStartTime;
  if (elapsed < 500) {
    const { r, c } = touchCell;
    if (state.gameStatus === 'lost' || state.gameStatus === 'won') return;
    if (state.revealed.has(r * state.cols + c)) {
      chordReveal(r, c);
    } else {
      revealCell(r, c);
    }
  }
  touchCell = null;
}

function highlightNeighbors(r, c, on) {
  getNeighbors(r, c).forEach(([nr, nc]) => {
    const el = getCellEl(nr, nc);
    if (!el) return;
    if (on && !state.revealed.has(nr * state.cols + nc) && !state.flagged.has(nr * state.cols + nc)) {
      el.classList.add('pressing');
    } else {
      el.classList.remove('pressing');
    }
  });
}

// ============================================================
// Reveal Logic
// ============================================================
function revealCell(r, c) {
  const idx = r * state.cols + c;
  if (state.revealed.has(idx) || state.flagged.has(idx)) return;

  // First click: place mines
  if (state.firstClick) {
    state.firstClick = false;
    placeMines(r, c);
    startTimer();
    if (state.gameStatus === 'idle') state.gameStatus = 'playing';
  }

  if (state.mines.has(idx)) {
    // Hit a mine!
    state.gameStatus = 'lost';
    state.revealed.add(idx);
    renderCell(r, c);
    const cellEl = getCellEl(r, c);
    if (cellEl) cellEl.classList.add('mine-hit');
    revealAllMines(r, c);
    stopTimer();
    setSmiley('😵');
    showResult(false, state.timeElapsed);
    return;
  }

  // BFS flood fill for blank areas
  const queue = [[r, c]];
  while (queue.length > 0) {
    const [cr, cc] = queue.shift();
    const cidx = cr * state.cols + cc;
    if (state.revealed.has(cidx) || state.flagged.has(cidx)) continue;
    state.revealed.add(cidx);
    renderCell(cr, cc);

    if (getAdjacentMineCount(cr, cc) === 0 && !state.mines.has(cidx)) {
      getNeighbors(cr, cc).forEach(([nr, nc]) => {
        const nidx = nr * state.cols + nc;
        if (!state.revealed.has(nidx) && !state.flagged.has(nidx)) {
          queue.push([nr, nc]);
        }
      });
    }
  }

  checkWin();
}

function chordReveal(r, c) {
  const idx = r * state.cols + c;
  if (!state.revealed.has(idx)) return;
  const adjMines = getAdjacentMineCount(r, c);
  if (adjMines === 0) return;

  const neighbors = getNeighbors(r, c);
  const flaggedCount = neighbors.filter(([nr, nc]) => state.flagged.has(nr * state.cols + nc)).length;

  if (flaggedCount === adjMines) {
    neighbors.forEach(([nr, nc]) => {
      const nidx = nr * state.cols + nc;
      if (!state.revealed.has(nidx) && !state.flagged.has(nidx)) {
        revealCell(nr, nc);
      }
    });
  }
}

function cycleFlag(r, c) {
  const idx = r * state.cols + c;
  if (state.revealed.has(idx)) return;

  if (state.flagged.has(idx)) {
    state.flagged.delete(idx);
    state.questioned.add(idx);
  } else if (state.questioned.has(idx)) {
    state.questioned.delete(idx);
  } else {
    state.flagged.add(idx);
  }
  renderCell(r, c);
  updateDisplay('mine', state.mineCount - state.flagged.size);
}

// ============================================================
// Game Over: Reveal All Mines
// ============================================================
function revealAllMines(hitR, hitC) {
  const hitIdx = hitR * state.cols + hitC;
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const idx = r * state.cols + c;
      const isMine = state.mines.has(idx);
      const isFlagged = state.flagged.has(idx);

      if (isMine && !isFlagged && !state.revealed.has(idx)) {
        state.revealed.add(idx);
        renderCell(r, c);
      } else if (!isMine && isFlagged) {
        // Wrong flag
        renderCell(r, c, true);
      }
    }
  }
}

// ============================================================
// Win Check
// ============================================================
function checkWin() {
  const totalSafe = state.rows * state.cols - state.mineCount;
  if (state.revealed.size >= totalSafe) {
    state.gameStatus = 'won';
    stopTimer();
    setSmiley('😎');
    // Auto-flag remaining mines
    state.mines.forEach(idx => {
      if (!state.flagged.has(idx)) {
        state.flagged.add(idx);
        const r = Math.floor(idx / state.cols);
        const c = idx % state.cols;
        renderCell(r, c);
      }
    });
    updateDisplay('mine', 0);
    showResult(true, state.timeElapsed);
  }
}

// ============================================================
// Cell Rendering
// ============================================================
function renderCell(r, c, wrongFlag = false) {
  const idx = r * state.cols + c;
  const el = getCellEl(r, c);
  if (!el) return;

  el.className = 'cell';
  el.innerHTML = '';
  el.style.color = '';
  el.style.fontSize = '';

  const isMine = state.mines.has(idx);
  const isRevealed = state.revealed.has(idx);
  const isFlagged = state.flagged.has(idx);
  const isQuestioned = state.questioned.has(idx);

  if (isRevealed) {
    if (isMine) {
      el.classList.add('revealed');
      el.innerHTML = getMineHTML();
    } else {
      el.classList.add('revealed');
      const n = getAdjacentMineCount(r, c);
      if (n > 0) {
        el.textContent = n;
        el.style.color = NUM_COLORS[n];
        el.style.fontSize = '12px';
      }
    }
  } else if (wrongFlag) {
    el.classList.add('revealed', 'mine-wrong');
    el.innerHTML = getWrongFlagHTML();
  } else if (isFlagged) {
    el.classList.add('unrevealed');
    el.innerHTML = getFlagHTML();
  } else if (isQuestioned) {
    el.classList.add('unrevealed');
    el.textContent = '?';
    el.style.color = '#000';
    el.style.fontSize = '13px';
    el.style.fontWeight = 'bold';
  } else {
    el.classList.add('unrevealed');
  }
}

function getMineHTML() {
  return `<svg viewBox="0 0 16 16" width="13" height="13" xmlns="http://www.w3.org/2000/svg">
    <circle cx="8" cy="8" r="5" fill="#000"/>
    <line x1="8" y1="1" x2="8" y2="15" stroke="#000" stroke-width="1.5"/>
    <line x1="1" y1="8" x2="15" y2="8" stroke="#000" stroke-width="1.5"/>
    <line x1="3" y1="3" x2="13" y2="13" stroke="#000" stroke-width="1.5"/>
    <line x1="13" y1="3" x2="3" y2="13" stroke="#000" stroke-width="1.5"/>
    <circle cx="6" cy="6" r="1.5" fill="#fff"/>
  </svg>`;
}

function getFlagHTML() {
  return `<svg viewBox="0 0 16 16" width="13" height="13" xmlns="http://www.w3.org/2000/svg">
    <rect x="7" y="3" width="7" height="5" fill="#ff0000"/>
    <rect x="6" y="2" width="1.5" height="11" fill="#000"/>
    <rect x="4" y="13" width="6" height="1.5" fill="#000"/>
  </svg>`;
}

function getWrongFlagHTML() {
  return `<div style="position:relative;width:13px;height:13px;display:flex;align-items:center;justify-content:center;">
    ${getFlagHTML()}
    <svg viewBox="0 0 16 16" width="13" height="13" style="position:absolute;top:0;left:0" xmlns="http://www.w3.org/2000/svg">
      <line x1="2" y1="2" x2="14" y2="14" stroke="#ff0000" stroke-width="2"/>
      <line x1="14" y1="2" x2="2" y2="14" stroke="#ff0000" stroke-width="2"/>
    </svg>
  </div>`;
}

// ============================================================
// Helpers
// ============================================================
function getCellEl(r, c) {
  return document.getElementById(`c-${r}-${c}`);
}

function getNeighbors(r, c) {
  const neighbors = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < state.rows && nc >= 0 && nc < state.cols) {
        neighbors.push([nr, nc]);
      }
    }
  }
  return neighbors;
}

function getAdjacentMineCount(r, c) {
  return getNeighbors(r, c).filter(([nr, nc]) => state.mines.has(nr * state.cols + nc)).length;
}

// ============================================================
// Display (7-segment style)
// ============================================================
function updateDisplay(type, value) {
  const clamped = Math.max(-99, Math.min(999, value));
  const isNeg = clamped < 0;
  const abs = Math.abs(clamped);
  const str = abs.toString().padStart(3, '0');

  if (type === 'mine') {
    document.getElementById('mine-d1').textContent = isNeg ? '-' : str[0];
    document.getElementById('mine-d2').textContent = str[1];
    document.getElementById('mine-d3').textContent = str[2];
  } else {
    const timerStr = Math.min(999, abs).toString().padStart(3, '0');
    document.getElementById('timer-d1').textContent = timerStr[0];
    document.getElementById('timer-d2').textContent = timerStr[1];
    document.getElementById('timer-d3').textContent = timerStr[2];
  }
}

// ============================================================
// Timer
// ============================================================
function startTimer() {
  state.timerInterval = setInterval(() => {
    state.timeElapsed++;
    updateDisplay('timer', state.timeElapsed);
  }, 1000);
}

function stopTimer() {
  clearInterval(state.timerInterval);
  state.timerInterval = null;
}

// ============================================================
// Smiley
// ============================================================
function setSmiley(emoji) {
  document.getElementById('smiley').textContent = emoji;
}

// ============================================================
// Result overlay
// ============================================================
function showResult(won, time) {
  const overlay = document.getElementById('result-overlay');
  const emoji = document.getElementById('result-emoji');
  const title = document.getElementById('result-title');
  const timeEl = document.getElementById('result-time');

  overlay.style.display = 'flex';

  if (won) {
    emoji.textContent = '😎';
    title.textContent = '승리!';
    timeEl.textContent = `시간: ${time}초`;
  } else {
    emoji.textContent = '😵';
    title.textContent = '지뢰 폭발!';
    timeEl.textContent = `시간: ${time}초`;
  }
}

function hideResult() {
  document.getElementById('result-overlay').style.display = 'none';
}

// ============================================================
// Difficulty / Custom
// ============================================================
function setDifficulty(level) {
  state.currentDifficulty = level;
  updateNavActive(level);
  const d = DIFFICULTIES[level];
  initGame(d.rows, d.cols, d.mines);
}

function updateNavActive(level) {
  document.querySelectorAll('.nav-link').forEach(el => el.classList.remove('active'));
  const map = {
    beginner: 'nav-beginner',
    intermediate: 'nav-intermediate',
    expert: 'nav-expert',
    custom: 'nav-custom',
  };
  const el = document.getElementById(map[level]);
  if (el) el.classList.add('active');
}

function openCustom() {
  document.getElementById('custom-modal').style.display = 'flex';
}

function closeCustom() {
  document.getElementById('custom-modal').style.display = 'none';
}

function applyCustom() {
  const rows = Math.min(50, Math.max(5, parseInt(document.getElementById('custom-rows').value) || 16));
  const cols = Math.min(100, Math.max(5, parseInt(document.getElementById('custom-cols').value) || 30));
  const mines = Math.min(rows * cols - 9, Math.max(1, parseInt(document.getElementById('custom-mines').value) || 99));

  closeCustom();
  updateNavActive('custom');
  initGame(rows, cols, mines);
}

// ============================================================
// Reset
// ============================================================
function resetGame() {
  hideResult();
  initGame(state.rows, state.cols, state.mineCount);
}

// ============================================================
// Zoom
// ============================================================
function setZoom(val) {
  state.zoomLevel = parseInt(val);
  const scale = state.zoomLevel / 100;
  const gc = document.getElementById('game-container');
  gc.style.transform = `scale(${scale})`;
  gc.style.transformOrigin = 'top center';
}

function zoomOut() {
  const sel = document.getElementById('zoom-select');
  const opts = Array.from(sel.options).map(o => parseInt(o.value));
  const cur = state.zoomLevel;
  const smaller = opts.filter(v => v < cur);
  if (smaller.length) {
    const next = Math.max(...smaller);
    sel.value = next;
    setZoom(next);
  }
}

// ============================================================
// Flag Mode Toggle (mobile)
// ============================================================
function toggleFlag() {
  state.flagMode = !state.flagMode;
  const btn = document.getElementById('note-btn');
  if (state.flagMode) {
    btn.classList.add('active');
    btn.title = '깃발 모드 ON';
  } else {
    btn.classList.remove('active');
    btn.title = '메모';
  }
}

// ============================================================
// Hint
// ============================================================
function useHint() {
  if (state.gameStatus !== 'playing') return;
  // Find a safe unrevealed cell and reveal it
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const idx = r * state.cols + c;
      if (!state.mines.has(idx) && !state.revealed.has(idx) && !state.flagged.has(idx)) {
        revealCell(r, c);
        return;
      }
    }
  }
}

// ============================================================
// Share
// ============================================================
function shareGame() {
  const text = `지뢰찾기 ${state.currentDifficulty} 모드 - ${state.timeElapsed}초!`;
  if (navigator.share) {
    navigator.share({ title: '지뢰찾기', text });
  } else {
    navigator.clipboard.writeText(text).then(() => alert('클립보드에 복사되었습니다!'));
  }
}

// ============================================================
// Screenshot (basic)
// ============================================================
function takeScreenshot() {
  alert('스크린샷 기능: 브라우저의 화면 캡처 도구를 사용하세요 (PrintScreen 또는 F12).');
}

// ============================================================
// Keyboard shortcuts
// ============================================================
document.addEventListener('keydown', (e) => {
  if (e.key === 'F2' || e.key === 'r' || e.key === 'R') {
    resetGame();
  }
  if (e.key === 'f' || e.key === 'F') {
    toggleFlag();
  }
});

// Prevent context menu on board
document.getElementById('board') && document.getElementById('board').addEventListener('contextmenu', e => e.preventDefault());

// Make sure context menu is prevented
document.addEventListener('contextmenu', e => {
  if (e.target.classList.contains('cell')) e.preventDefault();
});
