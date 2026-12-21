import { StudioAudioEngine, VariableBpmClock } from '../../core/audio';
import { buildChallengeUrl, decodeChallengePayload, type ChallengePayload } from '../../core/challenge';
import { getLang, onLangChange, t, toggleLang } from '../../core/i18n';
import { ScreenJuice } from '../../core/juice';
import { MonetizationManager } from '../../core/monetization';
import { copyChallengeLink, shareOrDownloadCard } from '../../core/share';
import { getGameStats, getStudioPrefs, recordGameResult, updateStudioPrefs } from '../../core/storage';
import {
  applyClear,
  BOARD_COLS,
  BOARD_ROWS,
  computePixelBeatRank,
  countRemainingTiles,
  evaluateRectSelection,
  findValidMoves,
  generateBalancedBoard,
  getPixelWaveTheme,
  type CellCoord,
  type PixelGrid
} from './board';

type GamePhase = 'title' | 'playing' | 'revive_offer' | 'result';

const GAME_ID = 'pixel-beat-10';
const START_TIME_SEC = 60.0;
const MAX_TIME_SEC = 75.0;
const ON_BEAT_WINDOW_MS = 128;

// Cute retro pixel gem palette for digits 1..9
const DIGIT_COLORS: Record<number, { fill: string; border: string; text: string }> = {
  1: { fill: '#ff5d8f', border: '#ffacc5', text: '#ffffff' },
  2: { fill: '#ff9e00', border: '#ffd166', text: '#1a0f00' },
  3: { fill: '#facc15', border: '#fef08a', text: '#1e1600' },
  4: { fill: '#34d399', border: '#a7f3d0', text: '#032418' },
  5: { fill: '#22d3ee', border: '#a5f3fc', text: '#04222b' },
  6: { fill: '#60a5fa', border: '#bfdbfe', text: '#061530' },
  7: { fill: '#a78bfa', border: '#ddd6fe', text: '#170a36' },
  8: { fill: '#f472b6', border: '#fbcfe8', text: '#2e081f' },
  9: { fill: '#fb7185', border: '#fecdd3', text: '#2b0610' }
};

// Catchy 8-bit chiptune loop (C major / A minor arcade progression)
const CHIP_LEAD = [
  72, 76, 79, 76, 84, 79, 76, 72,
  74, 77, 81, 77, 83, 79, 74, 71,
  72, 76, 79, 81, 79, 76, 72, 69,
  74, 77, 79, 83, 84, 83, 79, 76
];
const CHIP_BASS = [
  48, 48, 60, 48, 43, 43, 55, 43,
  45, 45, 57, 45, 41, 41, 53, 41
];

const audio = new StudioAudioEngine(getStudioPrefs().muted);
const clock = new VariableBpmClock(getPixelWaveTheme(0).bpm, 0);
const juice = new ScreenJuice();
const monetization = new MonetizationManager();

const canvas = document.getElementById('board-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

// DOM Refs
const scoreEl = document.getElementById('hud-score')!;
const timerEl = document.getElementById('hud-timer')!;
const waveEl = document.getElementById('hud-wave')!;
const comboEl = document.getElementById('hud-combo')!;
const feverFillEl = document.getElementById('fever-fill')!;
const tapTrayEl = document.getElementById('tap-tray')!;
const beatHeartEl = document.getElementById('beat-heart')!;
const beatWindowBadgeEl = document.getElementById('beat-window-badge')!;
const rivalBoxEl = document.getElementById('rival-box')!;
const rivalLabelEl = document.getElementById('rival-label')!;
const rivalFillEl = document.getElementById('rival-fill')!;
const toastEl = document.getElementById('toast')!;

const titleOverlay = document.getElementById('title-overlay')!;
const reviveOverlay = document.getElementById('revive-overlay')!;
const resultOverlay = document.getElementById('result-overlay')!;
const startBtn = document.getElementById('btn-start') as HTMLButtonElement;
const hintBtn = document.getElementById('btn-hint') as HTMLButtonElement;
const clearTrayBtn = document.getElementById('btn-clear-tray') as HTMLButtonElement;
const langBtn = document.getElementById('btn-lang') as HTMLButtonElement;
const muteBtn = document.getElementById('btn-mute') as HTMLButtonElement;
const reviveBtn = document.getElementById('btn-revive') as HTMLButtonElement;
const skipReviveBtn = document.getElementById('btn-skip-revive') as HTMLButtonElement;
const retryBtn = document.getElementById('btn-retry') as HTMLButtonElement;
const shareCardBtn = document.getElementById('btn-share-card') as HTMLButtonElement;
const copyLinkBtn = document.getElementById('btn-copy-link') as HTMLButtonElement;

const titleBestEl = document.getElementById('title-best')!;
const titleRivalBanner = document.getElementById('title-rival')!;
const titleAdSlot = document.getElementById('title-ad-slot')!;
const resultAdSlot = document.getElementById('result-ad-slot')!;

let phase: GamePhase = 'title';
let grid: PixelGrid = generateBalancedBoard();
let waveIndex = 0;
let score = 0;
let combo = 0;
let maxCombo = 0;
let onBeatPops = 0;
let totalPops = 0;
let timeLeft = START_TIME_SEC;
let feverCharge = 0;
let feverTimeLeft = 0;
let nextChipStep = 0;

// Board layout metrics
let boardCssW = 350;
let boardCssH = 400;
let cellSize = 46;
let offsetX = 0;
let offsetY = 0;

// Pointer drag vs tap state
let isPointerDown = false;
let dragStartCell: CellCoord | null = null;
let dragCurrentCell: CellCoord | null = null;
let didDragAcrossCells = false;
let tapChain: CellCoord[] = [];
let hintCells: CellCoord[] = [];
let hintTimer = 0;

let lastFrameMs = performance.now();

const rivalChallenge: ChallengePayload | null = (() => {
  const decoded = decodeChallengePayload(window.location.search);
  return decoded && decoded.g === GAME_ID ? decoded : null;
})();

function showToast(msg: string): void {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  window.setTimeout(() => toastEl.classList.remove('show'), 2400);
}

function resizeCanvas(): void {
  const wrapper = canvas.parentElement!;
  const maxW = Math.min(wrapper.clientWidth - 8, 490);
  const maxH = Math.max(280, Math.min(wrapper.clientHeight - 4, 540));

  const sizeFromW = Math.floor((maxW - 16) / BOARD_COLS);
  const sizeFromH = Math.floor((maxH - 16) / BOARD_ROWS);
  cellSize = Math.max(32, Math.min(60, sizeFromW, sizeFromH));

  boardCssW = cellSize * BOARD_COLS + 12;
  boardCssH = cellSize * BOARD_ROWS + 12;
  offsetX = 6;
  offsetY = 6;

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(boardCssW * dpr);
  canvas.height = Math.floor(boardCssH * dpr);
  canvas.style.width = `${boardCssW}px`;
  canvas.style.height = `${boardCssH}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function setOverlayVisibility(): void {
  titleOverlay.hidden = phase !== 'title';
  reviveOverlay.hidden = phase !== 'revive_offer';
  resultOverlay.hidden = phase !== 'result';
}

function updateLanguageTexts(): void {
  const lang = getLang();
  langBtn.textContent = lang === 'ko' ? 'EN' : 'KO';
  muteBtn.textContent = audio.isMuted() ? '🔇' : '🔊';

  document.querySelectorAll<HTMLElement>('[data-ko]').forEach((el) => {
    const val = lang === 'ko' ? el.dataset.ko : el.dataset.en;
    if (val !== undefined) el.textContent = val;
  });

  const stats = getGameStats(GAME_ID);
  titleBestEl.textContent =
    stats.bestScore > 0
      ? t(
          `내 최고 기록: ${stats.bestScore.toLocaleString('en-US')} (${stats.lastRank})`,
          `BEST: ${stats.bestScore.toLocaleString('en-US')} (${stats.lastRank})`
        )
      : t('첫 10-콤보 기록을 세워보세요!', 'SET YOUR FIRST PIXEL 10 RECORD!');

  if (rivalChallenge) {
    titleRivalBanner.hidden = false;
    titleRivalBanner.textContent = t(
      `🔥 도전장 도착! 목표 점수: ${rivalChallenge.s.toLocaleString('en-US')} (${rivalChallenge.r})`,
      `🔥 RIVAL CHALLENGE! TARGET: ${rivalChallenge.s.toLocaleString('en-US')} (${rivalChallenge.r})`
    );
  }

  monetization.renderMenuBannerSlot(titleAdSlot, lang);
  monetization.renderMenuBannerSlot(resultAdSlot, lang);
  updateTapTrayUi();
  updateHud();
}

function updateTapTrayUi(): void {
  if (tapChain.length === 0) {
    tapTrayEl.innerHTML = `<span style="opacity:0.62">${t(
      '드래그로 네모를 묶거나, 숫자를 차례대로 탭해서 합을 10으로 만드세요!',
      'Drag a box or tap digits to make SUM = 10!'
    )}</span>`;
    return;
  }
  const vals = tapChain.map((c) => grid[c.row][c.col].value);
  const sum = vals.reduce((acc, v) => acc + v, 0);
  tapTrayEl.innerHTML = vals
    .map((v) => `<span class="tray-chip">${v}</span>`)
    .join('<span class="tray-plus">+</span>') + `<span class="tray-eq">= ${sum}</span>`;
}

function updateHud(): void {
  const theme = getPixelWaveTheme(waveIndex);
  scoreEl.textContent = Math.floor(score).toLocaleString('en-US');
  timerEl.textContent = `${Math.max(0, timeLeft).toFixed(1)}s`;
  timerEl.style.color = feverTimeLeft > 0 ? '#38bdf8' : timeLeft <= 10 ? '#fb7185' : '#ffffff';

  waveEl.textContent = `WAVE ${waveIndex + 1} · ${theme.bpm} BPM`;
  comboEl.textContent = `${combo} COMBO`;

  const feverPct = feverTimeLeft > 0 ? (feverTimeLeft / 8.0) * 100 : feverCharge;
  feverFillEl.style.width = `${Math.max(0, Math.min(100, feverPct)).toFixed(0)}%`;
  feverFillEl.style.background =
    feverTimeLeft > 0
      ? 'linear-gradient(90deg, #facc15, #ff4d8d, #38bdf8)'
      : `linear-gradient(90deg, ${theme.accent}, ${theme.secondary})`;

  document.body.style.background = `linear-gradient(160deg, ${theme.bgTop}, ${theme.bgBottom})`;

  if (rivalChallenge) {
    rivalBoxEl.hidden = false;
    const pct = Math.min(100, (score / Math.max(1, rivalChallenge.s)) * 100);
    rivalFillEl.style.width = `${pct.toFixed(1)}%`;
    rivalLabelEl.textContent =
      score >= rivalChallenge.s
        ? t('🏆 라이벌 추월!', '🏆 RIVAL BEATEN!')
        : t(
            `목표 ${rivalChallenge.s.toLocaleString('en-US')}`,
            `TARGET ${rivalChallenge.s.toLocaleString('en-US')}`
          );
  }
}

async function startNewRun(): Promise<void> {
  await audio.unlock();
  monetization.resetRun();
  monetization.signalGameplayStart();
  juice.reset();

  waveIndex = 0;
  const theme = getPixelWaveTheme(0);
  clock.reset(theme.bpm, audio.currentTime + 0.06);
  nextChipStep = 0;

  grid = generateBalancedBoard();
  score = 0;
  combo = 0;
  maxCombo = 0;
  onBeatPops = 0;
  totalPops = 0;
  timeLeft = START_TIME_SEC;
  feverCharge = 0;
  feverTimeLeft = 0;
  tapChain = [];
  hintCells = [];
  hintTimer = 0;

  phase = 'playing';
  setOverlayVisibility();
  updateTapTrayUi();
  updateHud();
}

function scheduleChiptuneLoop(): void {
  if (phase !== 'playing' || !audio.isReady) return;
  const horizonSec = audio.currentTime + 0.14;

  while (true) {
    const stepBeat = nextChipStep * 0.5; // 8th-note grid
    const stepTime = clock.getTimeForBeat(stepBeat);
    if (stepTime > horizonSec) break;

    const noteIdx = nextChipStep % CHIP_LEAD.length;
    const octaveLift = feverTimeLeft > 0 ? 12 : 0;
    const leadMidi = CHIP_LEAD[noteIdx] + octaveLift;
    audio.playChipPulse(stepTime, leadMidi, 0.12, 0.075, 'square');

    if (nextChipStep % 2 === 0) {
      const bassNote = CHIP_BASS[Math.floor(nextChipStep / 2) % CHIP_BASS.length];
      audio.playChipBass(stepTime, bassNote, 0.16, 0.12);
      audio.playHat(stepTime, false, 0.08);
    } else {
      audio.playHat(stepTime, true, 0.06);
    }

    nextChipStep += 1;
  }
}

function cellCenterPx(cell: CellCoord): { x: number; y: number } {
  return {
    x: offsetX + cell.col * cellSize + cellSize / 2,
    y: offsetY + cell.row * cellSize + cellSize / 2
  };
}

function executeValidClear(selected: CellCoord[]): void {
  if (selected.length < 2) return;

  const beatDeltaMs = Math.abs(clock.getNearestBeatDeltaMs(audio.currentTime, 1));
  const onBeat = beatDeltaMs <= ON_BEAT_WINDOW_MS;

  const res = applyClear(grid, selected);
  if (res.clearedCells.length === 0) return;

  combo += 1;
  maxCombo = Math.max(maxCombo, combo);
  totalPops += 1;
  if (onBeat) onBeatPops += 1;

  tapChain = [];
  hintCells = [];
  hintTimer = 0;

  // Score calculation: tiles * 100 * comboMult * beatMult * feverMult * bombMult
  const comboMult = 1 + Math.min(2.5, (combo - 1) * 0.15);
  const beatMult = onBeat ? 1.5 : 1.0;
  const feverMult = feverTimeLeft > 0 ? 2.0 : 1.0;
  const bombMult = res.bombTriggered ? 1.8 : 1.0;
  const earned = Math.round(
    res.clearedCells.length * 110 * comboMult * beatMult * feverMult * bombMult
  );
  score += earned;

  // Time bonus on-beat & bomb clears
  if (onBeat) {
    timeLeft = Math.min(MAX_TIME_SEC, timeLeft + 1.2);
  }
  if (res.bombTriggered) {
    timeLeft = Math.min(MAX_TIME_SEC, timeLeft + 2.0);
  }

  // Fever buildup
  if (feverTimeLeft <= 0) {
    feverCharge = Math.min(100, feverCharge + (onBeat ? 26 : 14) + (selected.length >= 3 ? 10 : 0));
    if (feverCharge >= 100) {
      feverCharge = 0;
      feverTimeLeft = 8.0;
      audio.playLevelUpFanfare();
      juice.addFlash('#38bdf8', 0.35, 2.2);
      juice.spawnPopup(boardCssW / 2, boardCssH * 0.35, 'FEVER RUSH!', '#38bdf8', 1.2, 'TIMER PAUSED + 2X');
    }
  }

  // Visual & Audio Juice!
  audio.playChipPopArp(combo, onBeat, res.bombTriggered);
  if (res.bombTriggered) {
    juice.addHitstop(36);
    juice.addShake(12, 220);
    juice.addFlash('#facc15', 0.32, 3.0);
    juice.vibrate([20, 15, 28]);
  } else if (onBeat) {
    juice.addHitstop(22);
    juice.addShake(7, 140);
    juice.addFlash('#ffffff', 0.14, 5.0);
    juice.vibrate(16);
  } else {
    juice.addShake(3.5, 90);
    juice.vibrate(8);
  }

  // Spawn pixel confetti per popped tile
  let avgX = 0;
  let avgY = 0;
  for (let i = 0; i < res.clearedCells.length; i++) {
    const c = res.clearedCells[i];
    const center = cellCenterPx(c);
    avgX += center.x;
    avgY += center.y;
    const col = DIGIT_COLORS[c.value]?.fill ?? '#ffffff';
    juice.spawnBurst(center.x, center.y, res.bombTriggered ? 10 : 6, [col, '#ffffff', '#facc15'], {
      speed: res.bombTriggered ? 280 : 190,
      size: 6,
      shape: 'square',
      gravity: 340,
      life: 0.42
    });
  }
  avgX /= res.clearedCells.length;
  avgY /= res.clearedCells.length;

  const label = res.bombTriggered
    ? `MEGA BLAST! +${earned}`
    : onBeat
      ? `ON-BEAT! +${earned}`
      : `+${earned}`;
  const sub = onBeat ? '+1.2s · 1.5x' : selected.length >= 3 ? 'BOMB SPAWNED!' : undefined;
  juice.spawnPopup(avgX, avgY, label, onBeat ? '#fde047' : '#ffffff', onBeat ? 1.05 : 0.9, sub);

  // Check wave completion (either zero moves OR <= 8 tiles left)
  const remaining = countRemainingTiles(grid);
  const nextMoves = findValidMoves(grid);
  if (remaining <= 8 || nextMoves.totalCount === 0) {
    advanceToNextWave();
  }

  updateTapTrayUi();
  updateHud();
}

function advanceToNextWave(): void {
  waveIndex += 1;
  const nextTheme = getPixelWaveTheme(waveIndex);
  clock.setBpm(nextTheme.bpm, audio.currentTime);
  grid = generateBalancedBoard();
  timeLeft = Math.min(MAX_TIME_SEC, timeLeft + 5.0);

  audio.playLevelUpFanfare();
  juice.addFlash(nextTheme.accent, 0.38, 2.0);
  juice.addShake(10, 220);
  juice.spawnPopup(
    boardCssW / 2,
    boardCssH * 0.46,
    `WAVE ${waveIndex + 1} CLEAR!`,
    nextTheme.secondary,
    1.2,
    `+5.0s · ${nextTheme.bpm} BPM`
  );
  updateHud();
}

function triggerTimeUp(): void {
  monetization.signalGameplayStop();
  if (monetization.canUseRewardedBoost()) {
    phase = 'revive_offer';
    setOverlayVisibility();
  } else {
    finalizeRunResult();
  }
}

function finalizeRunResult(): void {
  phase = 'result';
  const wavesCleared = waveIndex + 1;
  const rank = computePixelBeatRank(score, wavesCleared);
  const { isNewBest } = recordGameResult(GAME_ID, {
    score,
    combo: maxCombo,
    stage: wavesCleared,
    rank
  });

  document.getElementById('res-rank')!.textContent = rank;
  document.getElementById('res-score')!.textContent = Math.floor(score).toLocaleString('en-US');
  document.getElementById('res-new-best')!.hidden = !isNewBest;

  const beatPct = totalPops > 0 ? Math.round((onBeatPops / totalPops) * 100) : 0;
  document.getElementById('res-stats')!.innerHTML = `
    <div class="stat-pill"><span>${t('도달 웨이브', 'WAVE')}</span><strong>WAVE ${wavesCleared}</strong></div>
    <div class="stat-pill"><span>${t('온비트 적중', 'ON-BEAT POPS')}</span><strong>${onBeatPops} (${beatPct}%)</strong></div>
    <div class="stat-pill"><span>${t('최대 콤보', 'MAX COMBO')}</span><strong>${maxCombo}</strong></div>
    <div class="stat-pill"><span>${t('총 클리어', 'TOTAL CLEARS')}</span><strong>${totalPops}</strong></div>
  `;

  setOverlayVisibility();
  updateLanguageTexts();
  void monetization.maybeShowInterstitial();
}

function getCellFromPointer(ev: PointerEvent): CellCoord | null {
  const rect = canvas.getBoundingClientRect();
  const x = ev.clientX - rect.left - offsetX;
  const y = ev.clientY - rect.top - offsetY;
  const col = Math.floor(x / cellSize);
  const row = Math.floor(y / cellSize);
  if (row < 0 || row >= BOARD_ROWS || col < 0 || col >= BOARD_COLS) return null;
  return { row, col };
}

function handleSingleTapCell(cell: CellCoord): void {
  if (grid[cell.row][cell.col].value <= 0) return;

  const existingIdx = tapChain.findIndex((c) => c.row === cell.row && c.col === cell.col);
  if (existingIdx >= 0) {
    tapChain.splice(existingIdx, 1);
    updateTapTrayUi();
    return;
  }

  tapChain.push(cell);
  const sum = tapChain.reduce((acc, c) => acc + grid[c.row][c.col].value, 0);

  if (sum === 10 && tapChain.length >= 2) {
    executeValidClear([...tapChain]);
    return;
  }

  if (sum > 10) {
    audio.playChipError();
    combo = 0;
    juice.addShake(6, 120);
    const center = cellCenterPx(cell);
    juice.spawnPopup(center.x, center.y, `${sum} > 10!`, '#fb7185', 0.9);
    tapChain = [];
  } else {
    audio.playChipPulse(audio.currentTime, 64 + tapChain.length * 4, 0.06, 0.08, 'square');
  }
  updateTapTrayUi();
  updateHud();
}

function drawBoard(): void {
  const theme = getPixelWaveTheme(waveIndex);
  ctx.clearRect(0, 0, boardCssW, boardCssH);

  // Board cabinet backing
  ctx.fillStyle = theme.panelBg;
  ctx.fillRect(0, 0, boardCssW, boardCssH);

  const shake = juice.getShakeOffset();
  ctx.save();
  ctx.translate(shake.x, shake.y);

  const liveBeat =
    phase === 'playing' && audio.isReady
      ? clock.getBeat(audio.currentTime)
      : (performance.now() / 1000) * (theme.bpm / 60);
  const beatPulse = Math.pow(1 - (liveBeat - Math.floor(liveBeat)), 3);

  // Beat visualizer strip on Beat Heart element
  beatHeartEl.style.transform = `scale(${(1 + beatPulse * 0.25).toFixed(2)})`;
  const onBeatNow =
    phase === 'playing' && audio.isReady
      ? Math.abs(clock.getNearestBeatDeltaMs(audio.currentTime, 1)) <= ON_BEAT_WINDOW_MS
      : false;
  beatWindowBadgeEl.classList.toggle('on-beat', onBeatNow);
  beatWindowBadgeEl.textContent = onBeatNow
    ? t('⚡ ON-BEAT TIMING!', '⚡ ON-BEAT NOW!')
    : t('리듬에 맞춰 터트리세요 (+1.2초)', 'POP ON THE BEAT (+1.2s)');

  // Precompute active rectangle highlight set if dragging
  const dragEval =
    isPointerDown && didDragAcrossCells && dragStartCell && dragCurrentCell
      ? evaluateRectSelection(
          grid,
          dragStartCell.row,
          dragStartCell.col,
          dragCurrentCell.row,
          dragCurrentCell.col
        )
      : null;

  const selectedSet = new Set<string>();
  if (dragEval) {
    for (const c of dragEval.cells) selectedSet.add(`${c.row},${c.col}`);
  }
  for (const c of tapChain) selectedSet.add(`${c.row},${c.col}`);

  const hintSet = new Set<string>();
  if (hintTimer > 0) {
    for (const c of hintCells) hintSet.add(`${c.row},${c.col}`);
  }

  // Draw Tiles
  const pad = 3;
  const tileW = cellSize - pad * 2;
  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const tile = grid[r][c];
      const x = offsetX + c * cellSize + pad;
      const y = offsetY + r * cellSize + pad;

      // Empty slot pixel dot
      if (tile.value <= 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.04)';
        ctx.fillRect(x, y, tileW, tileW);
        continue;
      }

      const key = `${r},${c}`;
      const isSelected = selectedSet.has(key);
      const isHinted = hintSet.has(key);
      const pal = DIGIT_COLORS[tile.value] ?? DIGIT_COLORS[5];

      const bounceY = (isSelected ? -3 : 0) - beatPulse * ((r + c) % 2 === 0 ? 1.8 : 0.8);

      // Pixel shadow
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(x + 2, y + 4 + bounceY, tileW, tileW);

      // Tile body
      ctx.fillStyle = tile.isBomb ? '#1e1b4b' : pal.fill;
      ctx.fillRect(x, y + bounceY, tileW, tileW);

      // Crisp pixel inner top highlight
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(x + 2, y + 2 + bounceY, tileW - 4, 4);

      // Border highlight
      ctx.strokeStyle = isSelected
        ? dragEval?.valid
          ? '#4ade80'
          : '#ffffff'
        : isHinted
          ? '#fde047'
          : tile.isBomb
            ? '#facc15'
            : pal.border;
      ctx.lineWidth = isSelected || isHinted ? 3 : 2;
      ctx.strokeRect(x + 1, y + 1 + bounceY, tileW - 2, tileW - 2);

      // Digit or Bomb Badge
      ctx.fillStyle = tile.isBomb ? '#fde047' : pal.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(cellSize * 0.46)}px "Courier New", monospace`;
      ctx.fillText(String(tile.value), x + tileW / 2, y + tileW / 2 + 1 + bounceY);

      if (tile.isBomb) {
        ctx.font = `${Math.round(cellSize * 0.28)}px system-ui`;
        ctx.fillText('💣', x + tileW - 9, y + 9 + bounceY);
      }
    }
  }

  // Draw drag marquee rectangle + live sum pill
  if (dragEval && dragStartCell && dragCurrentCell) {
    const minR = Math.min(dragStartCell.row, dragCurrentCell.row);
    const maxR = Math.max(dragStartCell.row, dragCurrentCell.row);
    const minC = Math.min(dragStartCell.col, dragCurrentCell.col);
    const maxC = Math.max(dragStartCell.col, dragCurrentCell.col);

    const rx = offsetX + minC * cellSize;
    const ry = offsetY + minR * cellSize;
    const rw = (maxC - minC + 1) * cellSize;
    const rh = (maxR - minR + 1) * cellSize;

    ctx.save();
    ctx.fillStyle = dragEval.valid ? 'rgba(74, 222, 128, 0.24)' : 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = dragEval.valid ? '#4ade80' : dragEval.sum > 10 ? '#fb7185' : '#fde047';
    ctx.lineWidth = 3;
    ctx.strokeRect(rx, ry, rw, rh);

    // Floating sum badge
    const badgeX = Math.min(boardCssW - 44, Math.max(44, rx + rw / 2));
    const badgeY = Math.max(18, ry - 12);
    ctx.fillStyle = dragEval.valid ? '#22c55e' : dragEval.sum > 10 ? '#e11d48' : '#0f172a';
    ctx.fillRect(badgeX - 36, badgeY - 13, 72, 26);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.strokeRect(badgeX - 36, badgeY - 13, 72, 26);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 13px "Courier New", monospace';
    ctx.fillText(dragEval.valid ? '10! POP!' : `SUM ${dragEval.sum}`, badgeX, badgeY);
    ctx.restore();
  }

  juice.drawWorldEffects(ctx);
  ctx.restore();
  juice.drawScreenFlash(ctx, boardCssW, boardCssH);
}

function stepGame(): void {
  const now = performance.now();
  const rawDt = Math.min(0.05, (now - lastFrameMs) / 1000);
  lastFrameMs = now;

  const { simDt } = juice.step(rawDt);

  if (hintTimer > 0) {
    hintTimer = Math.max(0, hintTimer - simDt);
  }

  if (phase === 'playing') {
    scheduleChiptuneLoop();

    if (feverTimeLeft > 0) {
      feverTimeLeft = Math.max(0, feverTimeLeft - rawDt);
      // Freeze timer during first half of fever rush for massive excitement
      if (feverTimeLeft < 3.5) {
        timeLeft = Math.max(0, timeLeft - rawDt);
      }
    } else {
      timeLeft = Math.max(0, timeLeft - rawDt);
    }

    updateHud();

    if (timeLeft <= 0) {
      triggerTimeUp();
    }
  }

  drawBoard();
  requestAnimationFrame(stepGame);
}

// Pointer Input Wiring
canvas.addEventListener('pointerdown', (ev) => {
  if (phase !== 'playing') return;
  ev.preventDefault();
  canvas.setPointerCapture(ev.pointerId);
  const cell = getCellFromPointer(ev);
  if (!cell) return;
  isPointerDown = true;
  dragStartCell = cell;
  dragCurrentCell = cell;
  didDragAcrossCells = false;
});

canvas.addEventListener('pointermove', (ev) => {
  if (!isPointerDown || phase !== 'playing') return;
  const cell = getCellFromPointer(ev);
  if (!cell || !dragStartCell) return;
  dragCurrentCell = cell;
  if (cell.row !== dragStartCell.row || cell.col !== dragStartCell.col) {
    didDragAcrossCells = true;
  }
});

function finishPointer(ev: PointerEvent): void {
  if (!isPointerDown) return;
  isPointerDown = false;
  try {
    if (canvas.hasPointerCapture(ev.pointerId)) {
      canvas.releasePointerCapture(ev.pointerId);
    }
  } catch {
    // Ignore
  }

  if (phase === 'playing' && dragStartCell && dragCurrentCell) {
    if (didDragAcrossCells) {
      const evalRes = evaluateRectSelection(
        grid,
        dragStartCell.row,
        dragStartCell.col,
        dragCurrentCell.row,
        dragCurrentCell.col
      );
      if (evalRes.valid) {
        executeValidClear(evalRes.cells);
      } else if (evalRes.sum > 0) {
        audio.playChipError();
        combo = 0;
        juice.addShake(4, 90);
        updateHud();
      }
    } else {
      handleSingleTapCell(dragStartCell);
    }
  }

  dragStartCell = null;
  dragCurrentCell = null;
  didDragAcrossCells = false;
}

canvas.addEventListener('pointerup', finishPointer);
canvas.addEventListener('pointercancel', finishPointer);

// Button Events
window.addEventListener('resize', resizeCanvas);
startBtn.addEventListener('click', () => void startNewRun());
retryBtn.addEventListener('click', () => void startNewRun());

clearTrayBtn.addEventListener('click', () => {
  tapChain = [];
  updateTapTrayUi();
});

hintBtn.addEventListener('click', () => {
  if (phase !== 'playing') return;
  const moves = findValidMoves(grid);
  if (moves.rectMoves.length > 0) {
    hintCells = moves.rectMoves[0].cells;
    hintTimer = 2.5;
  } else if (moves.tapPairs.length > 0) {
    hintCells = [...moves.tapPairs[0]];
    hintTimer = 2.5;
  }
});

langBtn.addEventListener('click', () => toggleLang());

muteBtn.addEventListener('click', () => {
  const next = !audio.isMuted();
  audio.setMuted(next);
  updateStudioPrefs({ muted: next });
  muteBtn.textContent = next ? '🔇' : '🔊';
});

reviveBtn.addEventListener('click', async () => {
  const ok = await monetization.showRewardedBoost(
    '광고 보고 +12초 시간 연장!',
    'Watch Ad for +12s Bonus Time!'
  );
  if (ok) {
    timeLeft = 12.0;
    phase = 'playing';
    setOverlayVisibility();
    monetization.signalGameplayStart();
    audio.playLevelUpFanfare();
    juice.addFlash('#34d399', 0.35, 2.2);
    updateHud();
  }
});

skipReviveBtn.addEventListener('click', () => finalizeRunResult());

function getCurrentChallengeUrl(): string {
  const wavesCleared = waveIndex + 1;
  const rank = computePixelBeatRank(score, wavesCleared);
  const cleanBase = `${window.location.origin}${window.location.pathname}`;
  return buildChallengeUrl(cleanBase, {
    g: GAME_ID,
    s: Math.floor(score),
    c: maxCombo,
    r: rank
  });
}

copyLinkBtn.addEventListener('click', () => {
  void copyChallengeLink(getCurrentChallengeUrl(), getLang(), showToast);
});

shareCardBtn.addEventListener('click', () => {
  const lang = getLang();
  const wavesCleared = waveIndex + 1;
  const theme = getPixelWaveTheme(waveIndex);
  const rank = computePixelBeatRank(score, wavesCleared);
  const beatPct = totalPops > 0 ? Math.round((onBeatPops / totalPops) * 100) : 0;

  void shareOrDownloadCard(
    {
      gameId: GAME_ID,
      title: 'PIXEL BEAT 10',
      subtitle: lang === 'ko' ? '칩튠 리듬 타임어택 합-10 퍼즐' : 'CHIPTUNE RHYTHM SUM-10 PUZZLE',
      theme: 'pixel',
      accentColor: theme.accent,
      secondaryColor: theme.secondary,
      score: Math.floor(score),
      rank,
      stats: [
        { label: lang === 'ko' ? '웨이브' : 'WAVE', value: `WAVE ${wavesCleared}` },
        { label: lang === 'ko' ? '온비트 적중' : 'ON-BEAT', value: `${onBeatPops} (${beatPct}%)` },
        { label: lang === 'ko' ? '최대 콤보' : 'MAX COMBO', value: `${maxCombo}` },
        { label: lang === 'ko' ? '총 클리어' : 'CLEARS', value: `${totalPops}` }
      ],
      challengeUrl: getCurrentChallengeUrl(),
      lang
    },
    showToast
  );
});

onLangChange(() => updateLanguageTexts());
resizeCanvas();
setOverlayVisibility();
updateLanguageTexts();
requestAnimationFrame(stepGame);
