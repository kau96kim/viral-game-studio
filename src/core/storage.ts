export interface GameStats {
  bestScore: number;
  bestCombo: number;
  bestStage: number;
  plays: number;
  lastRank: string;
}

export interface StudioPrefs {
  audioOffsetMs: number;
  muted: boolean;
}

const STATS_PREFIX = 'vgs_stats_';
const PREFS_KEY = 'vgs_prefs';

const DEFAULT_STATS: GameStats = {
  bestScore: 0,
  bestCombo: 0,
  bestStage: 0,
  plays: 0,
  lastRank: '-'
};

const DEFAULT_PREFS: StudioPrefs = {
  audioOffsetMs: 0,
  muted: false
};

export function getGameStats(gameId: string): GameStats {
  try {
    const raw = localStorage.getItem(`${STATS_PREFIX}${gameId}`);
    if (!raw) return { ...DEFAULT_STATS };
    const parsed = JSON.parse(raw) as Partial<GameStats>;
    return {
      bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
      bestCombo: typeof parsed.bestCombo === 'number' ? parsed.bestCombo : 0,
      bestStage: typeof parsed.bestStage === 'number' ? parsed.bestStage : 0,
      plays: typeof parsed.plays === 'number' ? parsed.plays : 0,
      lastRank: typeof parsed.lastRank === 'string' ? parsed.lastRank : '-'
    };
  } catch {
    return { ...DEFAULT_STATS };
  }
}

export function recordGameResult(
  gameId: string,
  result: { score: number; combo: number; stage: number; rank: string }
): { stats: GameStats; isNewBest: boolean } {
  const prev = getGameStats(gameId);
  const isNewBest = result.score > prev.bestScore && result.score > 0;
  const next: GameStats = {
    bestScore: Math.max(prev.bestScore, Math.floor(result.score)),
    bestCombo: Math.max(prev.bestCombo, Math.floor(result.combo)),
    bestStage: Math.max(prev.bestStage, Math.floor(result.stage)),
    plays: prev.plays + 1,
    lastRank: result.rank
  };
  try {
    localStorage.setItem(`${STATS_PREFIX}${gameId}`, JSON.stringify(next));
  } catch {
    // Ignore quota/private mode errors
  }
  return { stats: next, isNewBest };
}

export function getStudioPrefs(): StudioPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<StudioPrefs>;
    return {
      audioOffsetMs:
        typeof parsed.audioOffsetMs === 'number'
          ? Math.max(-120, Math.min(160, Math.round(parsed.audioOffsetMs)))
          : 0,
      muted: Boolean(parsed.muted)
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function updateStudioPrefs(partial: Partial<StudioPrefs>): StudioPrefs {
  const prev = getStudioPrefs();
  const next: StudioPrefs = {
    audioOffsetMs:
      typeof partial.audioOffsetMs === 'number'
        ? Math.max(-120, Math.min(160, Math.round(partial.audioOffsetMs)))
        : prev.audioOffsetMs,
    muted: typeof partial.muted === 'boolean' ? partial.muted : prev.muted
  };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}
