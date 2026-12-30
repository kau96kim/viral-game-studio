import { StudioAudioEngine, VariableBpmClock } from '../../core/audio';
import { buildChallengeUrl, decodeChallengePayload, type ChallengePayload } from '../../core/challenge';
import { getLang, onLangChange, t, toggleLang } from '../../core/i18n';
import { ScreenJuice } from '../../core/juice';
import { initMobileGameViewport } from '../../core/mobileApp';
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
  getWaveDifficultySpec,
  type CellCoord,
  type PixelGrid
} from './board';

interface PopTileGhost {
  row: number;
  col: number;
  value: number;
  color: string;
  life: number;
  maxLife: number;
}

interface ImplodeBoxEffect {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  life: number;
  maxLife: number;
}

type GamePhase = 'title' | 'playing' | 'revive_offer' | 'result';

const GAME_ID = 'pixel-beat-10';
const START_TIME_SEC = 60.0;
const MAX_TIME_SEC = 75.0;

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

const CHIP_PATTERNS: Array<{ lead: number[]; bass: number[] }> = [
  {
    lead: [
      72, 76, 79, 76, 84, 79, 76, 72,
      74, 77, 81, 77, 83, 79, 74, 71,
      72, 76, 79, 81, 79, 76, 72, 69,
      74, 77, 79, 83, 84, 83, 79, 76
    ],
    bass: [48, 48, 60, 48, 43, 43, 55, 43, 45, 45, 57, 45, 41, 41, 53, 41]
  },
  {
    lead: [
      74, 77, 81, 86, 81, 77, 74, 72,
      70, 74, 77, 82, 77, 74, 70, 69,
      72, 76, 79, 84, 79, 76, 72, 70,
      69, 73, 76, 81, 84, 81, 79, 76
    ],
    bass: [50, 50, 62, 50, 46, 46, 58, 46, 48, 48, 60, 48, 45, 45, 57, 45]
  },
  {
    lead: [
      76, 79, 83, 88, 83, 79, 76, 74,
      72, 76, 79, 84, 79, 76, 72, 71,
      74, 78, 81, 86, 81, 78, 74, 72,
      71, 74, 79, 83, 86, 83, 81, 79
    ],
    bass: [52, 52, 64, 52, 48, 48, 60, 48, 50, 50, 62, 50, 47, 47, 59, 47]
  },
  {
    lead: [
      75, 79, 82, 87, 82, 79, 75, 74,
      72, 75, 79, 84, 79, 75, 72, 70,
      73, 77, 80, 85, 80, 77, 73, 72,
      70, 74, 77, 82, 86, 82, 79, 77
    ],
    bass: [51, 51, 63, 51, 48, 48, 60, 48, 49, 49, 61, 49, 46, 46, 58, 46]
  }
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
const timerPillEl = document.querySelector('.timer-pill') as HTMLElement;
const waveEl = document.getElementById('hud-wave')!;
const comboEl = document.getElementById('hud-combo')!;
const feverFillEl = document.getElementById('fever-fill')!;
const tapTrayEl = document.getElementById('tap-tray')!;
const beatHeartEl = document.getElementById('beat-heart')!;
const beatDotL = document.getElementById('beat-dot-l')!;
const beatDotR = document.getElementById('beat-dot-r')!;
const beatDotC = document.getElementById('beat-dot-c')!;
const beatWindowBadgeEl = document.getElementById('beat-window-badge')!;
const rivalBoxEl = document.getElementById('rival-box')!;
const rivalLabelEl = document.getElementById('rival-label')!;
const rivalFillEl = document.getElementById('rival-fill')!;
const boardNoticeEl = document.getElementById('board-notice')!;
const noticeTitleEl = document.getElementById('notice-title')!;
const noticeSubEl = document.getElementById('notice-sub')!;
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

// VFX states
let popGhosts: PopTileGhost[] = [];
let implodeBoxes: ImplodeBoxEffect[] = [];
let onBeatSurge = 0;
let timerBoostTimer = 0;

// Board layout metrics
let boardCssW = 350;
let boardCssH = 400;
let cellSize = 46;
let offsetX = 0;
let offsetY = 0;

// Pointer contiguous rectangle drag state (single-pointer locked)
let activePointerId: number | null = null;
let isPointerDown = false;
let dragStartCell: CellCoord | null = null;
let dragCurrentCell: CellCoord | null = null;
let didDragAcrossCells = false;
let dragGuideTimer = 0;
let hintCells: CellCoord[] = [];
let hintRect: { r1: number; c1: number; r2: number; c2: number } | null = null;
let hintTimer = 0;
let availableRectMoves = 0;
let noMovesTransitionLeft = 0;

let lastFrameMs = performance.now();

const rivalChallenge: ChallengePayload | null = (() => {
  const decoded = decodeChallengePayload(window.location.search);
  return decoded && decoded.g === GAME_ID ? decoded : null;
})();

function getHeardAudioTime(): number {
  return Math.max(0, audio.currentTime - audio.getOutputLatencySec());
}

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
  clearTrayBtn.hidden = true;
  if (isPointerDown && dragStartCell && dragCurrentCell) {
    const evalRes = evaluateRectSelection(
      grid,
      dragStartCell.row,
      dragStartCell.col,
      dragCurrentCell.row,
      dragCurrentCell.col
    );
    if (evalRes.cells.length > 0) {
      const vals = evalRes.cells.map((c) => grid[c.row][c.col].value);
      const eqColor = evalRes.valid ? '#4ade80' : evalRes.sum > 10 ? '#fb7185' : '#fde047';
      tapTrayEl.innerHTML =
        vals
          .slice(0, 8)
          .map((v) => `<span class="tray-chip">${v}</span>`)
          .join('<span class="tray-plus">+</span>') +
        (vals.length > 8 ? '<span class="tray-plus">…</span>' : '') +
        `<span class="tray-eq" style="color:${eqColor}"> = ${evalRes.sum}${evalRes.valid ? ' · 10!' : ''}</span>`;
      return;
    }
  }
  const colorStyle = dragGuideTimer > 0 ? 'color:#fde047;opacity:1' : 'opacity:0.72';
  tapTrayEl.innerHTML = `<span style="${colorStyle}">${t(
    '드래그로 인접한 숫자들을 네모 박스로 묶어 합을 10으로 만드세요!',
    'Drag a rectangle box around adjacent tiles summing to 10!'
  )}</span>`;
}

function updateHintButtonUi(): void {
  hintBtn.classList.toggle('low-moves', availableRectMoves === 1 || availableRectMoves === 2);
  hintBtn.classList.toggle('no-moves', availableRectMoves === 0 && phase === 'playing');
  if (phase !== 'playing') {
    hintBtn.textContent = t('💡 힌트', '💡 HINT');
    return;
  }
  if (availableRectMoves === 0) {
    hintBtn.textContent = t('🚫 가능한 10: 0개!', '🚫 0 MOVES!');
  } else if (availableRectMoves <= 2) {
    hintBtn.textContent = t(
      `🔥 남은 10: ${availableRectMoves}개! (힌트)`,
      `🔥 LAST ${availableRectMoves}! (HINT)`
    );
  } else {
    hintBtn.textContent = t(
      `💡 힌트 · 10가능 ${availableRectMoves}개`,
      `💡 HINT · ${availableRectMoves} LEFT`
    );
  }
}

function updateHud(): void {
  const theme = getPixelWaveTheme(waveIndex);
  scoreEl.textContent = Math.floor(score).toLocaleString('en-US');
  timerEl.textContent = `${Math.max(0, timeLeft).toFixed(1)}s`;
  timerEl.style.color =
    timerBoostTimer > 0
      ? '#4ade80'
      : feverTimeLeft > 0
        ? '#38bdf8'
        : timeLeft <= 10
          ? '#fb7185'
          : '#ffffff';
  timerPillEl.classList.toggle('boost-pop', timerBoostTimer > 0);

  waveEl.textContent = `WAVE ${waveIndex + 1} · ${theme.bpm} BPM`;
  comboEl.textContent = `${combo} COMBO`;
  updateHintButtonUi();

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

  grid = generateBalancedBoard(Math.random, 0);
  score = 0;
  combo = 0;
  maxCombo = 0;
  onBeatPops = 0;
  totalPops = 0;
  timeLeft = START_TIME_SEC;
  feverCharge = 0;
  feverTimeLeft = 0;
  popGhosts = [];
  implodeBoxes = [];
  onBeatSurge = 0;
  timerBoostTimer = 0;
  activePointerId = null;
  isPointerDown = false;
  dragStartCell = null;
  dragCurrentCell = null;
  didDragAcrossCells = false;
  dragGuideTimer = 0;
  hintCells = [];
  hintRect = null;
  hintTimer = 0;
  noMovesTransitionLeft = 0;
  boardNoticeEl.hidden = true;
  availableRectMoves = findValidMoves(grid).rectMoves.length;

  phase = 'playing';
  setOverlayVisibility();
  updateTapTrayUi();
  updateHud();
}

function scheduleChiptuneLoop(): void {
  if (phase !== 'playing' || !audio.isReady) return;
  const horizonSec = audio.currentTime + 0.14;
  const pattern = CHIP_PATTERNS[waveIndex % CHIP_PATTERNS.length];

  while (true) {
    const stepBeat = nextChipStep * 0.5;
    const stepTime = clock.getTimeForBeat(stepBeat);
    if (stepTime > horizonSec) break;

    const noteIdx = nextChipStep % pattern.lead.length;
    const octaveLift = feverTimeLeft > 0 ? 12 : 0;
    const leadMidi = pattern.lead[noteIdx] + octaveLift;
    audio.playChipPulse(stepTime, leadMidi, 0.12, 0.08, 'square');

    if (nextChipStep % 2 === 0) {
      const bassNote = pattern.bass[Math.floor(nextChipStep / 2) % pattern.bass.length];
      audio.playChipBass(stepTime, bassNote, 0.16, 0.13);
      audio.playKick(stepTime, waveIndex >= 2 ? 0.78 : 0.65);
    } else {
      audio.playHat(stepTime, true, waveIndex >= 2 ? 0.12 : 0.08);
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

  const diff = getWaveDifficultySpec(waveIndex);
  const beatDeltaMs = Math.abs(clock.getNearestBeatDeltaMs(getHeardAudioTime(), 1));
  const onBeat = beatDeltaMs <= diff.onBeatWindowMs;

  // Snapshot coordinates before clearing for PopTileGhost + ImplodeBoxEffect
  const snapshotValues = selected.map((c) => ({
    row: c.row,
    col: c.col,
    value: grid[c.row][c.col].value
  }));

  const res = applyClear(grid, selected);
  if (res.clearedCells.length === 0) return;

  combo += 1;
  maxCombo = Math.max(maxCombo, combo);
  totalPops += 1;
  if (onBeat) onBeatPops += 1;

  hintCells = [];
  hintRect = null;
  hintTimer = 0;

  const comboMult = 1 + Math.min(2.5, (combo - 1) * 0.15);
  const beatMult = onBeat ? 1.5 : 1.0;
  const feverMult = feverTimeLeft > 0 ? 2.0 : 1.0;
  const bombMult = res.bombTriggered ? 1.8 : 1.0;
  const earned = Math.round(
    res.clearedCells.length * 110 * comboMult * beatMult * feverMult * bombMult
  );
  score += earned;

  if (onBeat) {
    timeLeft = Math.min(MAX_TIME_SEC, timeLeft + 1.2);
    timerBoostTimer = 0.45;
  }
  if (res.bombTriggered) {
    timeLeft = Math.min(MAX_TIME_SEC, timeLeft + 2.0);
    timerBoostTimer = 0.55;
  }

  if (feverTimeLeft <= 0) {
    feverCharge = Math.min(100, feverCharge + (onBeat ? 26 : 14) + (selected.length >= 3 ? 10 : 0));
    if (feverCharge >= 100) {
      feverCharge = 0;
      feverTimeLeft = 8.0;
      audio.playLevelUpFanfare();
      juice.addFlash('#38bdf8', 0.38, 2.2);
      juice.spawnCrossBeams(
        boardCssW / 2,
        boardCssH * 0.5,
        Math.max(boardCssW, boardCssH),
        '#38bdf8',
        '#fde047',
        Math.PI / 4
      );
      juice.spawnPopup(
        boardCssW / 2,
        boardCssH * 0.35,
        'FEVER RUSH!',
        '#38bdf8',
        1.25,
        'TIMER PAUSED + 2X',
        '#38bdf8'
      );
    }
  }

  // Spawn PopTileGhost for every cleared tile + ImplodeBoxEffect on cleared bounding box
  let minR = BOARD_ROWS;
  let maxR = -1;
  let minC = BOARD_COLS;
  let maxC = -1;
  let avgX = 0;
  let avgY = 0;

  for (let i = 0; i < res.clearedCells.length; i++) {
    const c = res.clearedCells[i];
    minR = Math.min(minR, c.row);
    maxR = Math.max(maxR, c.row);
    minC = Math.min(minC, c.col);
    maxC = Math.max(maxC, c.col);
    const center = cellCenterPx(c);
    avgX += center.x;
    avgY += center.y;
    const tileCol = DIGIT_COLORS[c.value]?.fill ?? '#ffffff';

    popGhosts.push({
      row: c.row,
      col: c.col,
      value: c.value,
      color: tileCol,
      life: 0.24,
      maxLife: 0.24
    });

    // Tile burst particles differentiated cleanly by Tier!
    if (res.bombTriggered) {
      juice.spawnBurst(center.x, center.y, 12, ['#f97316', '#ef4444', '#fde047'], {
        speed: 340,
        size: 7,
        shape: 'square',
        gravity: 340,
        life: 0.52
      });
      juice.spawnBurst(center.x, center.y, 6, ['#fde047', '#ffffff'], {
        speed: 380,
        size: 6,
        shape: 'shard',
        gravity: 280,
        life: 0.45
      });
    } else if (onBeat) {
      juice.spawnBurst(center.x, center.y, 8, [tileCol, '#00f5d4', '#ff2e93', '#fde047'], {
        speed: 280,
        size: 6.5,
        shape: 'shard',
        gravity: 260,
        life: 0.48
      });
    } else {
      juice.spawnBurst(center.x, center.y, 7, [tileCol, '#ffffff'], {
        speed: 230,
        size: 5.5,
        shape: 'square',
        gravity: 340,
        life: 0.42
      });
      juice.spawnBurst(center.x, center.y, 3, [tileCol, '#fde047'], {
        speed: 260,
        size: 5,
        shape: 'shard',
        gravity: 290,
        life: 0.38
      });
    }
  }
  void snapshotValues;

  avgX /= res.clearedCells.length;
  avgY /= res.clearedCells.length;

  implodeBoxes.push({
    x: offsetX + minC * cellSize,
    y: offsetY + minR * cellSize,
    w: (maxC - minC + 1) * cellSize,
    h: (maxR - minR + 1) * cellSize,
    color: res.bombTriggered ? '#f97316' : onBeat ? '#00f5d4' : '#ffffff',
    life: onBeat ? 0.36 : 0.24,
    maxLife: onBeat ? 0.36 : 0.24
  });

  // Audio + 3-Tier Distinct Visual Spectacle!
  audio.playChipPopArp(combo, onBeat, res.bombTriggered);

  if (res.bombTriggered) {
    // Tier 3: Fiery 3x3 Mega Bomb Blast
    juice.addHitstop(46);
    juice.addShake(17, 260);
    juice.addFlash('#f97316', 0.36, 3.0);
    juice.spawnRing(avgX, avgY, 210, '#ef4444', 6, 0.45);
    juice.spawnRing(avgX, avgY, 135, '#fde047', 4, 0.36);
    juice.vibrate([26, 18, 34]);
    if (onBeat) {
      onBeatSurge = 1.0;
      juice.spawnCrossBeams(avgX, avgY, Math.max(boardCssW, boardCssH), '#00f5d4', '#ff2e93', 0);
    }
    juice.spawnPopup(
      avgX,
      avgY,
      `💣 MEGA BLAST! +${earned}`,
      '#f97316',
      1.26,
      onBeat ? 'ON-BEAT +3.2s!' : '+2.0s CRATER!',
      '#ef4444'
    );
  } else if (onBeat) {
    // Tier 2: Unmistakable Electric Rhythm Spectacle!
    onBeatSurge = 1.0;
    juice.addHitstop(34);
    juice.addShake(12.5, 200);
    juice.addFlash('#00f5d4', 0.24, 4.5);

    // Dual neon cross-lasers + diagonal X slice!
    const beamLen = Math.max(boardCssW, boardCssH) * 1.05;
    juice.spawnCrossBeams(avgX, avgY, beamLen, '#00f5d4', '#ff2e93', 0);
    juice.spawnCrossBeams(avgX, avgY, beamLen * 0.8, '#fde047', '#00f5d4', Math.PI / 4);

    // Triple concentric shockwave rings
    juice.spawnRing(avgX, avgY, 190, '#00f5d4', 6, 0.44);
    juice.spawnRing(avgX, avgY, 145, '#ff2e93', 5, 0.38);
    juice.spawnRing(avgX, avgY, 95, '#fde047', 4, 0.3);

    // Exclusive rhythm star + floating musical note particles!
    juice.spawnBurst(avgX, avgY, 16, ['#fde047', '#00f5d4', '#ff2e93', '#ffffff'], {
      speed: 360,
      size: 7.5,
      shape: 'star',
      gravity: 170,
      life: 0.56
    });
    juice.spawnBurst(avgX, avgY, 8, ['#00f5d4', '#fde047', '#ff2e93'], {
      speed: 250,
      size: 8.5,
      shape: 'note',
      gravity: 140,
      life: 0.68
    });

    juice.vibrate([20, 22, 30]);
    juice.spawnPopup(
      avgX,
      avgY,
      `⚡ RHYTHM 10! +${earned}`,
      '#fde047',
      1.24,
      'x1.5 SCORE · +1.2s TIME!',
      '#ff2e93'
    );
  } else {
    // Tier 1: Crisp Arcade Shatter
    juice.addHitstop(16);
    juice.addShake(6.5, 130);
    juice.addFlash('#ffffff', 0.1, 6.0);
    juice.spawnRing(avgX, avgY, 105, '#ffffff', 4, 0.3);
    juice.vibrate(10);
    const sub = selected.length >= 3 ? '💣 BOMB SPAWNED!' : undefined;
    juice.spawnPopup(avgX, avgY, `MAKE 10! +${earned}`, '#ffffff', 0.98, sub);
  }

  const remaining = countRemainingTiles(grid);
  const nextMoves = findValidMoves(grid);
  availableRectMoves = nextMoves.rectMoves.length;

  if (remaining <= diff.clearRemainingThreshold) {
    advanceToNextWave();
  } else if (nextMoves.rectMoves.length === 0) {
    triggerNoMoreMovesNotice();
  }

  updateTapTrayUi();
  updateHud();
}

function triggerNoMoreMovesNotice(): void {
  if (noMovesTransitionLeft > 0) return;
  noMovesTransitionLeft = 1.25;
  activePointerId = null;
  isPointerDown = false;
  dragStartCell = null;
  dragCurrentCell = null;
  didDragAcrossCells = false;
  hintCells = [];
  hintRect = null;
  hintTimer = 0;
  availableRectMoves = 0;

  const nextDiff = getWaveDifficultySpec(waveIndex + 1);
  audio.playNoMovesAlert();
  juice.addShake(8, 160);
  noticeTitleEl.textContent = t('🚫 더 이상 10을 만들 수 없어요!', '🚫 NO MORE 10-BOXES LEFT!');
  noticeSubEl.textContent = t(
    `✨ 새 보드로 자동 교체합니다! (+${nextDiff.refillBonusSec.toFixed(1)}초)`,
    `✨ AUTO-REFRESHING BOARD! (+${nextDiff.refillBonusSec.toFixed(1)}s)`
  );
  boardNoticeEl.hidden = false;
  updateTapTrayUi();
  updateHud();
}

function completeNoMovesRefill(): void {
  boardNoticeEl.hidden = true;
  waveIndex += 1;
  const nextTheme = getPixelWaveTheme(waveIndex);
  const nextDiff = getWaveDifficultySpec(waveIndex);
  clock.setBpmAtBeat(nextTheme.bpm, nextChipStep * 0.5);
  grid = generateBalancedBoard(Math.random, waveIndex);
  availableRectMoves = findValidMoves(grid).rectMoves.length;
  timeLeft = Math.min(MAX_TIME_SEC, timeLeft + nextDiff.refillBonusSec);
  timerBoostTimer = 0.55;

  audio.playLevelUpFanfare();
  juice.addFlash(nextTheme.accent, 0.34, 2.2);
  juice.addShake(9, 200);
  juice.spawnPopup(
    boardCssW / 2,
    boardCssH * 0.46,
    t(
      `✨ 새 보드 리필! +${nextDiff.refillBonusSec.toFixed(1)}초`,
      `✨ NEW BOARD! +${nextDiff.refillBonusSec.toFixed(1)}s`
    ),
    nextTheme.secondary,
    1.18,
    `WAVE ${waveIndex + 1} · ${nextTheme.bpm} BPM`,
    nextTheme.accent
  );
  updateHud();
}

function advanceToNextWave(): void {
  waveIndex += 1;
  const nextTheme = getPixelWaveTheme(waveIndex);
  const nextDiff = getWaveDifficultySpec(waveIndex);
  clock.setBpmAtBeat(nextTheme.bpm, nextChipStep * 0.5);
  grid = generateBalancedBoard(Math.random, waveIndex);
  availableRectMoves = findValidMoves(grid).rectMoves.length;
  timeLeft = Math.min(MAX_TIME_SEC, timeLeft + nextDiff.waveClearBonusSec);
  timerBoostTimer = 0.6;

  audio.playLevelUpFanfare();
  juice.addFlash(nextTheme.accent, 0.38, 2.0);
  juice.addShake(11, 240);
  juice.spawnCrossBeams(
    boardCssW / 2,
    boardCssH / 2,
    Math.max(boardCssW, boardCssH),
    nextTheme.accent,
    nextTheme.secondary,
    Math.PI / 4
  );
  juice.spawnPopup(
    boardCssW / 2,
    boardCssH * 0.46,
    `WAVE ${waveIndex + 1} CLEAR!`,
    nextTheme.secondary,
    1.22,
    `+${nextDiff.waveClearBonusSec.toFixed(1)}s · ${nextTheme.bpm} BPM`,
    nextTheme.accent
  );
  updateHud();
}

function triggerTimeUp(): void {
  boardNoticeEl.hidden = true;
  noMovesTransitionLeft = 0;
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

function getClampedCellFromPointer(ev: PointerEvent): CellCoord {
  const rect = canvas.getBoundingClientRect();
  const x = ev.clientX - rect.left - offsetX;
  const y = ev.clientY - rect.top - offsetY;
  const col = Math.max(0, Math.min(BOARD_COLS - 1, Math.floor(x / cellSize)));
  const row = Math.max(0, Math.min(BOARD_ROWS - 1, Math.floor(y / cellSize)));
  return { row, col };
}

function drawBoard(): void {
  const theme = getPixelWaveTheme(waveIndex);
  ctx.clearRect(0, 0, boardCssW, boardCssH);

  ctx.fillStyle = theme.panelBg;
  ctx.fillRect(0, 0, boardCssW, boardCssH);

  const shake = juice.getShakeOffset();
  ctx.save();
  ctx.translate(shake.x, shake.y);

  const liveBeat =
    phase === 'playing' && audio.isReady
      ? clock.getBeat(getHeardAudioTime())
      : (performance.now() / 1000) * (theme.bpm / 60);
  const beatFrac = liveBeat - Math.floor(liveBeat);
  const beatPulse = Math.pow(1 - beatFrac, 3);

  // Beat Strip Visual Convergence (two dots converging onto center ⚡ every beat!)
  const convergeDist = (1 - Math.abs(beatFrac - 0.5) * 2) * 30;
  beatDotL.style.left = `${8 + convergeDist}px`;
  beatDotR.style.right = `${8 + convergeDist}px`;
  beatDotC.style.transform = `scale(${(1 + beatPulse * 0.35).toFixed(2)})`;
  beatHeartEl.style.transform = `scale(${(1 + beatPulse * 0.25).toFixed(2)})`;

  const onBeatNow =
    phase === 'playing' && audio.isReady
      ? Math.abs(clock.getNearestBeatDeltaMs(getHeardAudioTime(), 1)) <=
        getWaveDifficultySpec(waveIndex).onBeatWindowMs
      : false;
  beatWindowBadgeEl.classList.toggle('on-beat', onBeatNow);
  beatWindowBadgeEl.textContent = onBeatNow
    ? t('⚡ 지금 터트리면 RHYTHM 10!', '⚡ POP NOW · RHYTHM 10!')
    : t('리듬에 맞춰 합 10! (+1.2초)', 'POP ON BEAT (+1.2s)');

  canvas.classList.toggle('on-beat-ready', onBeatNow && onBeatSurge <= 0.05);
  canvas.classList.toggle('rhythm-surge', onBeatSurge > 0.05);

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
  } else if (isPointerDown && dragStartCell) {
    selectedSet.add(`${dragStartCell.row},${dragStartCell.col}`);
  }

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

      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(x + 2, y + 4 + bounceY, tileW, tileW);

      ctx.fillStyle = tile.isBomb ? '#1e1b4b' : pal.fill;
      ctx.fillRect(x, y + bounceY, tileW, tileW);

      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(x + 2, y + 2 + bounceY, tileW - 4, 4);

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

  // Dim deadlocked board softly behind the "No More 10s" notice
  if (noMovesTransitionLeft > 0) {
    ctx.save();
    ctx.fillStyle = 'rgba(7, 5, 18, 0.45)';
    ctx.fillRect(0, 0, boardCssW, boardCssH);
    ctx.restore();
  }

  // Golden dashed bounding box around suggested hint rectangle
  if (hintTimer > 0 && hintRect) {
    const rx = offsetX + hintRect.c1 * cellSize + 2;
    const ry = offsetY + hintRect.r1 * cellSize + 2;
    const rw = (hintRect.c2 - hintRect.c1 + 1) * cellSize - 4;
    const rh = (hintRect.r2 - hintRect.r1 + 1) * cellSize - 4;
    const pulse = 0.65 + 0.35 * Math.sin(performance.now() * 0.015);
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([8, 5]);
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.restore();
  }

  // Draw PopTileGhosts (tiles expand & flash bright white as they shatter!)
  for (let i = 0; i < popGhosts.length; i++) {
    const g = popGhosts[i];
    const prog = 1 - g.life / g.maxLife;
    const alpha = Math.max(0, 1 - prog);
    const scale = 1 + prog * 0.48;
    const cx = offsetX + g.col * cellSize + cellSize / 2;
    const cy = offsetY + g.row * cellSize + cellSize / 2;
    const size = tileW * scale;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = prog < 0.35 ? '#ffffff' : g.color;
    ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(cx - size / 2, cy - size / 2, size, size);
    ctx.restore();
  }

  // Draw Implode/Expand Neon Clear Frames
  for (let i = 0; i < implodeBoxes.length; i++) {
    const b = implodeBoxes[i];
    const prog = 1 - b.life / b.maxLife;
    const alpha = Math.max(0, 1 - prog);
    const padOut = prog * 14;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 4 * alpha + 1;
    ctx.strokeRect(b.x - padOut, b.y - padOut, b.w + padOut * 2, b.h + padOut * 2);
    ctx.restore();
  }

  // ON-BEAT Signature Electric Prism Frame Surge + Side Equalizer Bars
  if (onBeatSurge > 0.02) {
    ctx.save();
    ctx.globalAlpha = onBeatSurge * 0.9;
    ctx.strokeStyle = '#00f5d4';
    ctx.lineWidth = 6 * onBeatSurge + 2;
    ctx.strokeRect(3, 3, boardCssW - 6, boardCssH - 6);
    ctx.strokeStyle = '#ff2e93';
    ctx.lineWidth = 3 * onBeatSurge + 1;
    ctx.strokeRect(8, 8, boardCssW - 16, boardCssH - 16);

    // Side Equalizer Spectrum Bars along left & right edges!
    const barCount = 8;
    const barGap = boardCssH / barCount;
    for (let i = 0; i < barCount; i++) {
      const wave = 0.45 + 0.55 * Math.abs(Math.sin(i * 1.1 + performance.now() * 0.018));
      const barLen = (14 + wave * 24) * onBeatSurge;
      const by = i * barGap + barGap * 0.2;
      const bh = barGap * 0.6;
      ctx.fillStyle = i % 2 === 0 ? '#00f5d4' : '#fde047';
      ctx.fillRect(0, by, barLen, bh);
      ctx.fillStyle = i % 2 === 0 ? '#ff2e93' : '#00f5d4';
      ctx.fillRect(boardCssW - barLen, by, barLen, bh);
    }
    ctx.restore();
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
  if (dragGuideTimer > 0) {
    dragGuideTimer = Math.max(0, dragGuideTimer - simDt);
    if (dragGuideTimer === 0) updateTapTrayUi();
  }
  if (onBeatSurge > 0) {
    onBeatSurge = Math.max(0, onBeatSurge - rawDt * 1.65);
  }
  if (timerBoostTimer > 0) {
    timerBoostTimer = Math.max(0, timerBoostTimer - rawDt);
  }

  for (let i = popGhosts.length - 1; i >= 0; i--) {
    popGhosts[i].life -= simDt;
    if (popGhosts[i].life <= 0) popGhosts.splice(i, 1);
  }
  for (let i = implodeBoxes.length - 1; i >= 0; i--) {
    implodeBoxes[i].life -= simDt;
    if (implodeBoxes[i].life <= 0) implodeBoxes.splice(i, 1);
  }

  if (phase === 'playing') {
    scheduleChiptuneLoop();

    if (noMovesTransitionLeft > 0) {
      // Pause timer countdown fairly while showing "No more 10s!" notice & refreshing
      noMovesTransitionLeft = Math.max(0, noMovesTransitionLeft - rawDt);
      if (noMovesTransitionLeft <= 0) {
        completeNoMovesRefill();
      }
    } else if (feverTimeLeft > 0) {
      feverTimeLeft = Math.max(0, feverTimeLeft - rawDt);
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

// Single-Pointer Locked Contiguous Rectangle Drag Input
canvas.addEventListener('pointerdown', (ev) => {
  if (phase !== 'playing' || noMovesTransitionLeft > 0 || activePointerId !== null) return;
  ev.preventDefault();
  const cell = getCellFromPointer(ev);
  if (!cell) return;
  activePointerId = ev.pointerId;
  try {
    canvas.setPointerCapture(ev.pointerId);
  } catch {
    // Ignore
  }
  isPointerDown = true;
  dragStartCell = cell;
  dragCurrentCell = cell;
  didDragAcrossCells = false;
  updateTapTrayUi();
});

canvas.addEventListener('pointermove', (ev) => {
  if (!isPointerDown || phase !== 'playing' || ev.pointerId !== activePointerId) return;
  if (!dragStartCell) return;
  const cell = getClampedCellFromPointer(ev);
  dragCurrentCell = cell;
  if (cell.row !== dragStartCell.row || cell.col !== dragStartCell.col) {
    didDragAcrossCells = true;
  }
  updateTapTrayUi();
});

function finishPointer(ev: PointerEvent): void {
  if (!isPointerDown || ev.pointerId !== activePointerId) return;
  activePointerId = null;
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
      // Single tap without dragging: show clear drag guidance without clearing far tiles or breaking combo
      dragGuideTimer = 1.6;
    }
  }

  dragStartCell = null;
  dragCurrentCell = null;
  didDragAcrossCells = false;
  updateTapTrayUi();
}

canvas.addEventListener('pointerup', finishPointer);
canvas.addEventListener('pointercancel', finishPointer);

// Button Events
window.addEventListener('resize', resizeCanvas);
startBtn.addEventListener('click', () => void startNewRun());
retryBtn.addEventListener('click', () => void startNewRun());

clearTrayBtn.addEventListener('click', () => {
  dragStartCell = null;
  dragCurrentCell = null;
  didDragAcrossCells = false;
  updateTapTrayUi();
});

hintBtn.addEventListener('click', () => {
  if (phase !== 'playing' || noMovesTransitionLeft > 0) return;
  const moves = findValidMoves(grid);
  availableRectMoves = moves.rectMoves.length;
  if (moves.rectMoves.length > 0) {
    const pick = moves.rectMoves[0];
    hintCells = pick.cells;
    hintRect = { r1: pick.r1, c1: pick.c1, r2: pick.r2, c2: pick.c2 };
    hintTimer = 2.6;
  } else {
    triggerNoMoreMovesNotice();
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
initMobileGameViewport({
  canvas,
  onFirstUnlock: () => {
    void audio.unlock();
  }
});
resizeCanvas();
setOverlayVisibility();
updateLanguageTexts();
requestAnimationFrame(stepGame);
