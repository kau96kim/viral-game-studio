export const BOARD_ROWS = 8;
export const BOARD_COLS = 7;

export interface CellCoord {
  row: number;
  col: number;
}

export interface PixelTile {
  value: number; // 0 = empty, 1..9 = active digit
  isBomb: boolean;
}

export type PixelGrid = PixelTile[][];

export interface RectMove {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
  cells: CellCoord[];
}

export interface ValidMovesSummary {
  rectMoves: RectMove[];
  tapPairs: Array<[CellCoord, CellCoord]>;
  totalCount: number;
}

export interface PixelWaveTheme {
  waveIndex: number;
  bpm: number;
  nameKo: string;
  nameEn: string;
  bgTop: string;
  bgBottom: string;
  panelBg: string;
  accent: string;
  secondary: string;
}

const WAVE_THEMES: Omit<PixelWaveTheme, 'waveIndex'>[] = [
  {
    bpm: 126,
    nameKo: '베리 아케이드',
    nameEn: 'BERRY ARCADE',
    bgTop: '#1b1332',
    bgBottom: '#2d194d',
    panelBg: '#120d24',
    accent: '#ff4d8d',
    secondary: '#fde047'
  },
  {
    bpm: 130,
    nameKo: '민트 8비트 카페',
    nameEn: 'MINT 8-BIT CAFE',
    bgTop: '#0d2626',
    bgBottom: '#12383a',
    panelBg: '#081b1c',
    accent: '#34d399',
    secondary: '#fef08a'
  },
  {
    bpm: 134,
    nameKo: '시부야 선셋',
    nameEn: 'SHIBUYA SUNSET',
    bgTop: '#2b1224',
    bgBottom: '#431a2a',
    panelBg: '#1c0b18',
    accent: '#fb923c',
    secondary: '#f472b6'
  },
  {
    bpm: 138,
    nameKo: '스타라이트 피버',
    nameEn: 'STARLIGHT FEVER',
    bgTop: '#0b1029',
    bgBottom: '#1d1442',
    panelBg: '#070a1c',
    accent: '#38bdf8',
    secondary: '#facc15'
  }
];

export interface PixelWaveDifficultySpec {
  waveIndex: number;
  bpm: number;
  seededPairs: number;
  clearRemainingThreshold: number;
  waveClearBonusSec: number;
  refillBonusSec: number;
  onBeatWindowMs: number;
  minInitialRectMoves: number;
}

export function getWaveDifficultySpec(waveIndex: number): PixelWaveDifficultySpec {
  const safe = Math.max(0, Math.floor(waveIndex));
  const bpm = Math.min(182, 126 + safe * 4);
  const seededPairs = safe === 0 ? 4 : safe === 1 ? 2 : safe === 2 ? 1 : 0;
  const clearRemainingThreshold = safe === 0 ? 8 : safe === 1 ? 6 : safe === 2 ? 4 : 2;
  const waveClearBonusSec = safe === 0 ? 5.0 : safe === 1 ? 4.2 : safe === 2 ? 3.5 : 2.8;
  const refillBonusSec = safe === 0 ? 3.0 : safe === 1 ? 2.4 : safe === 2 ? 1.8 : 1.2;
  const onBeatWindowMs =
    safe === 0 ? 140 : safe === 1 ? 132 : safe === 2 ? 124 : safe === 3 ? 115 : 108;
  const minInitialRectMoves = safe === 0 ? 10 : safe <= 2 ? 8 : 6;
  return {
    waveIndex: safe,
    bpm,
    seededPairs,
    clearRemainingThreshold,
    waveClearBonusSec,
    refillBonusSec,
    onBeatWindowMs,
    minInitialRectMoves
  };
}

export function getPixelWaveTheme(waveIndex: number): PixelWaveTheme {
  const safe = Math.max(0, Math.floor(waveIndex));
  const tmpl = WAVE_THEMES[safe % WAVE_THEMES.length];
  return {
    waveIndex: safe,
    ...tmpl,
    bpm: getWaveDifficultySpec(safe).bpm
  };
}

export function createEmptyGrid(): PixelGrid {
  const grid: PixelGrid = [];
  for (let r = 0; r < BOARD_ROWS; r++) {
    const row: PixelTile[] = [];
    for (let c = 0; c < BOARD_COLS; c++) {
      row.push({ value: 0, isBomb: false });
    }
    grid.push(row);
  }
  return grid;
}

export function evaluateRectSelection(
  grid: PixelGrid,
  r1: number,
  c1: number,
  r2: number,
  c2: number
): { sum: number; cells: CellCoord[]; valid: boolean } {
  const minR = Math.max(0, Math.min(r1, r2));
  const maxR = Math.min(BOARD_ROWS - 1, Math.max(r1, r2));
  const minC = Math.max(0, Math.min(c1, c2));
  const maxC = Math.min(BOARD_COLS - 1, Math.max(c1, c2));

  let sum = 0;
  const cells: CellCoord[] = [];
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const val = grid[r][c].value;
      if (val > 0) {
        sum += val;
        cells.push({ row: r, col: c });
      }
    }
  }
  return {
    sum,
    cells,
    valid: sum === 10 && cells.length >= 2
  };
}

export function findValidMoves(grid: PixelGrid): ValidMovesSummary {
  // Build 2D prefix sums for value and active tile count
  const prefSum: number[][] = Array.from({ length: BOARD_ROWS + 1 }, () =>
    new Array<number>(BOARD_COLS + 1).fill(0)
  );
  const prefCnt: number[][] = Array.from({ length: BOARD_ROWS + 1 }, () =>
    new Array<number>(BOARD_COLS + 1).fill(0)
  );

  const nonEmpty: Array<{ row: number; col: number; value: number }> = [];

  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      const val = grid[r][c].value;
      const active = val > 0 ? 1 : 0;
      if (active) nonEmpty.push({ row: r, col: c, value: val });
      prefSum[r + 1][c + 1] =
        val + prefSum[r][c + 1] + prefSum[r + 1][c] - prefSum[r][c];
      prefCnt[r + 1][c + 1] =
        active + prefCnt[r][c + 1] + prefCnt[r + 1][c] - prefCnt[r][c];
    }
  }

  const rectMoves: RectMove[] = [];
  for (let r1 = 0; r1 < BOARD_ROWS; r1++) {
    for (let r2 = r1; r2 < BOARD_ROWS; r2++) {
      for (let c1 = 0; c1 < BOARD_COLS; c1++) {
        for (let c2 = c1; c2 < BOARD_COLS; c2++) {
          const sum =
            prefSum[r2 + 1][c2 + 1] -
            prefSum[r1][c2 + 1] -
            prefSum[r2 + 1][c1] +
            prefSum[r1][c1];
          if (sum !== 10) continue;
          const cnt =
            prefCnt[r2 + 1][c2 + 1] -
            prefCnt[r1][c2 + 1] -
            prefCnt[r2 + 1][c1] +
            prefCnt[r1][c1];
          if (cnt < 2) continue;
          // Ensure minimal bounding box (no completely empty outer edges)
          const cells: CellCoord[] = [];
          for (let r = r1; r <= r2; r++) {
            for (let c = c1; c <= c2; c++) {
              if (grid[r][c].value > 0) cells.push({ row: r, col: c });
            }
          }
          rectMoves.push({ r1, c1, r2, c2, cells });
        }
      }
    }
  }

  const tapPairs: Array<[CellCoord, CellCoord]> = [];
  for (let i = 0; i < nonEmpty.length; i++) {
    for (let j = i + 1; j < nonEmpty.length; j++) {
      if (nonEmpty[i].value + nonEmpty[j].value === 10) {
        tapPairs.push([
          { row: nonEmpty[i].row, col: nonEmpty[i].col },
          { row: nonEmpty[j].row, col: nonEmpty[j].col }
        ]);
      }
    }
  }

  return {
    rectMoves,
    tapPairs,
    totalCount: rectMoves.length + tapPairs.length
  };
}

export function isRectDeadlocked(grid: PixelGrid): boolean {
  return findValidMoves(grid).rectMoves.length === 0;
}

export function countRemainingTiles(grid: PixelGrid): number {
  let count = 0;
  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      if (grid[r][c].value > 0) count += 1;
    }
  }
  return count;
}

export function applyClear(
  grid: PixelGrid,
  selected: CellCoord[],
  rng: () => number = Math.random
): {
  clearedCells: Array<{ row: number; col: number; value: number }>;
  bombTriggered: boolean;
  spawnedBombPos: CellCoord | null;
} {
  const seen = new Set<string>();
  const clearedCells: Array<{ row: number; col: number; value: number }> = [];
  const bombs: CellCoord[] = [];

  for (let i = 0; i < selected.length; i++) {
    const { row, col } = selected[i];
    if (row < 0 || row >= BOARD_ROWS || col < 0 || col >= BOARD_COLS) continue;
    const key = `${row},${col}`;
    if (seen.has(key)) continue;
    const tile = grid[row][col];
    if (tile.value <= 0) continue;
    seen.add(key);
    clearedCells.push({ row, col, value: tile.value });
    if (tile.isBomb) bombs.push({ row, col });
    tile.value = 0;
    tile.isBomb = false;
  }

  // Trigger 3x3 bomb blasts
  for (let b = 0; b < bombs.length; b++) {
    const bomb = bombs[b];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const nr = bomb.row + dr;
        const nc = bomb.col + dc;
        if (nr < 0 || nr >= BOARD_ROWS || nc < 0 || nc >= BOARD_COLS) continue;
        const key = `${nr},${nc}`;
        if (seen.has(key)) continue;
        const neighbor = grid[nr][nc];
        if (neighbor.value > 0) {
          seen.add(key);
          clearedCells.push({ row: nr, col: nc, value: neighbor.value });
          if (neighbor.isBomb) {
            bombs.push({ row: nr, col: nc });
          }
          neighbor.value = 0;
          neighbor.isBomb = false;
        }
      }
    }
  }

  // Smart 3+ tile move spawns a Pixel Bomb on a remaining tile
  let spawnedBombPos: CellCoord | null = null;
  if (selected.length >= 3 && bombs.length === 0) {
    const candidates: CellCoord[] = [];
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        if (grid[r][c].value > 0 && !grid[r][c].isBomb) {
          candidates.push({ row: r, col: c });
        }
      }
    }
    if (candidates.length > 0) {
      const pick = candidates[Math.floor(rng() * candidates.length)];
      grid[pick.row][pick.col].isBomb = true;
      spawnedBombPos = pick;
    }
  }

  return {
    clearedCells,
    bombTriggered: bombs.length > 0,
    spawnedBombPos
  };
}

/**
 * Generates an enjoyable 7x8 digit board scaled by wave difficulty
 * and verifies minimum contiguous rectangle moves exist immediately.
 */
export function generateBalancedBoard(
  rng: () => number = Math.random,
  waveIndex = 0
): PixelGrid {
  const spec = getWaveDifficultySpec(waveIndex);
  const pool =
    spec.waveIndex === 0
      ? [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9]
      : spec.waveIndex <= 2
        ? [1, 1, 2, 2, 2, 3, 3, 4, 4, 5, 6, 7, 7, 8, 8, 9, 9]
        : [1, 1, 2, 2, 3, 3, 4, 6, 7, 7, 8, 8, 8, 9, 9];

  for (let attempt = 0; attempt < 45; attempt++) {
    const grid = createEmptyGrid();
    for (let r = 0; r < BOARD_ROWS; r++) {
      for (let c = 0; c < BOARD_COLS; c++) {
        const val = pool[Math.floor(rng() * pool.length)];
        grid[r][c] = { value: val, isBomb: false };
      }
    }

    // Seed wave-scaled adjacent Sum-10 pairs (4 -> 2 -> 1 -> 0 on Wave 4+)
    for (let k = 0; k < spec.seededPairs; k++) {
      const r = Math.floor(rng() * (BOARD_ROWS - 1));
      const c = Math.floor(rng() * (BOARD_COLS - 1));
      const a = 1 + Math.floor(rng() * 8); // 1..8
      grid[r][c].value = a;
      if (k % 2 === 0) {
        grid[r][c + 1].value = 10 - a;
      } else {
        grid[r + 1][c].value = 10 - a;
      }
    }

    const moves = findValidMoves(grid);
    if (moves.rectMoves.length >= spec.minInitialRectMoves) {
      return grid;
    }
  }

  // Fallback deterministic solvable seed
  const fallback = createEmptyGrid();
  for (let r = 0; r < BOARD_ROWS; r++) {
    for (let c = 0; c < BOARD_COLS; c++) {
      fallback[r][c] = { value: (r + c) % 2 === 0 ? 4 : 6, isBomb: false };
    }
  }
  return fallback;
}

export function computePixelBeatRank(score: number, wavesCleared: number): string {
  if (score >= 45000 || wavesCleared >= 5) return '10-GOD';
  if (score >= 24000 || wavesCleared >= 3) return 'BRAIN FAIRY';
  if (score >= 10000 || wavesCleared >= 2) return 'COMBO PRO';
  return 'PIXEL ROOKIE';
}
