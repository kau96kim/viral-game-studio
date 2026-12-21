export type EnemyKind = 'drone' | 'twin' | 'heavy';

export interface StageThemeSpec {
  index: number;
  bpm: number;
  codeName: string;
  titleKo: string;
  titleEn: string;
  primary: string;
  secondary: string;
  bgTop: string;
  bgBottom: string;
  bgStyle: 'grid' | 'rain' | 'tunnel' | 'warp' | 'prism';
  bassNotes: number[];
  cutoffBase: number;
}

export interface EnemySpawnSpec {
  offsetInBeat: 0 | 0.5;
  kind: EnemyKind;
  lane: -1 | 0 | 1;
}

export const BEATS_PER_STAGE = 32;

const BASE_STAGES: Omit<StageThemeSpec, 'index'>[] = [
  {
    bpm: 124,
    codeName: 'STAGE 01',
    titleKo: '서울 언더그라운드',
    titleEn: 'SEOUL UNDERGROUND',
    primary: '#00f5d4',
    secondary: '#3b82f6',
    bgTop: '#050817',
    bgBottom: '#0b1838',
    bgStyle: 'grid',
    // A minor driving techno riff (A1, A1, C2, D2, A1, G1, A1, E2)
    bassNotes: [33, 33, 36, 38, 33, 31, 33, 40, 33, 33, 36, 38, 43, 40, 38, 36],
    cutoffBase: 760
  },
  {
    bpm: 132,
    codeName: 'STAGE 02',
    titleKo: '신주쿠 오버드라이브',
    titleEn: 'SHINJUKU OVERDRIVE',
    primary: '#ff2e93',
    secondary: '#a855f7',
    bgTop: '#12051e',
    bgBottom: '#290b3d',
    bgStyle: 'rain',
    // F# minor dark cyber riff
    bassNotes: [30, 30, 33, 37, 30, 35, 33, 30, 30, 37, 35, 33, 42, 37, 35, 33],
    cutoffBase: 980
  },
  {
    bpm: 140,
    codeName: 'STAGE 03',
    titleKo: '애시드 리액터',
    titleEn: 'ACID REACTOR',
    primary: '#a3e635',
    secondary: '#facc15',
    bgTop: '#06140c',
    bgBottom: '#162b10',
    bgStyle: 'tunnel',
    // Phrygian acid squelch (E1, F1, G1, E1, B1, F1)
    bassNotes: [28, 29, 28, 31, 28, 35, 29, 28, 28, 29, 31, 35, 40, 35, 31, 29],
    cutoffBase: 1220
  },
  {
    bpm: 148,
    codeName: 'STAGE 04',
    titleKo: '아스트랄 레이브 코어',
    titleEn: 'ASTRAL RAVE CORE',
    primary: '#fb7185',
    secondary: '#f97316',
    bgTop: '#1a060b',
    bgBottom: '#330c14',
    bgStyle: 'warp',
    // G minor high energy riff
    bassNotes: [31, 31, 34, 38, 31, 43, 38, 34, 31, 31, 36, 39, 43, 41, 38, 36],
    cutoffBase: 1450
  },
  {
    bpm: 156,
    codeName: 'STAGE 05+',
    titleKo: '하이퍼 트랜센던스',
    titleEn: 'HYPER TRANSCENDENCE',
    primary: '#22d3ee',
    secondary: '#f472b6',
    bgTop: '#070a1c',
    bgBottom: '#1e103b',
    bgStyle: 'prism',
    // D minor rave climax
    bassNotes: [26, 38, 29, 33, 26, 38, 31, 33, 26, 38, 34, 33, 41, 38, 36, 33],
    cutoffBase: 1700
  }
];

export function getStageSpec(stageIndex: number): StageThemeSpec {
  const safeIdx = Math.max(0, Math.floor(stageIndex));
  if (safeIdx < BASE_STAGES.length) {
    return { index: safeIdx, ...BASE_STAGES[safeIdx] };
  }
  const extraCycles = safeIdx - (BASE_STAGES.length - 1);
  const template = BASE_STAGES[BASE_STAGES.length - 1];
  const bpm = Math.min(172, template.bpm + extraCycles * 4);
  return {
    ...template,
    index: safeIdx,
    bpm,
    codeName: `STAGE ${String(safeIdx + 1).padStart(2, '0')}`,
    cutoffBase: Math.min(2200, template.cutoffBase + extraCycles * 120)
  };
}

/**
 * Deterministic musical spawn pattern for a given stage and beat index (0..31).
 * Beats 29..31 ease slightly during riser sweep, ending with a satisfying beat-32 drop!
 */
export function getEnemyEventsForBeat(stageIndex: number, localBeatInStage: number): EnemySpawnSpec[] {
  const b = ((localBeatInStage % BEATS_PER_STAGE) + BEATS_PER_STAGE) % BEATS_PER_STAGE;
  const phraseBeat = b % 8;

  // Riser section (beats 28..31): dramatic 2-hit build into the Stage Drop
  if (b === 28) return [{ offsetInBeat: 0, kind: 'heavy', lane: 0 }];
  if (b === 29) return [];
  if (b === 30) return [{ offsetInBeat: 0, kind: 'drone', lane: 0 }];
  if (b === 31) return [{ offsetInBeat: 0, kind: 'twin', lane: 0 }];

  const lanes: Array<-1 | 0 | 1> = [-1, 0, 1, 0, 1, 0, -1, 0];
  const lane = lanes[phraseBeat];

  if (stageIndex === 0) {
    // Stage 1 (124 BPM): clean groovy quarters + breathing space
    if (phraseBeat === 0 || phraseBeat === 2 || phraseBeat === 4 || phraseBeat === 6) {
      return [{ offsetInBeat: 0, kind: 'drone', lane }];
    }
    if (b >= 16 && phraseBeat === 7) {
      return [{ offsetInBeat: 0, kind: 'heavy', lane: 0 }];
    }
    return [];
  }

  if (stageIndex === 1) {
    // Stage 2 (132 BPM): introduces off-beat twin strikers on phrase beat 5.5
    if (phraseBeat === 0 || phraseBeat === 2 || phraseBeat === 4) {
      return [{ offsetInBeat: 0, kind: 'drone', lane }];
    }
    if (phraseBeat === 5) {
      return [{ offsetInBeat: 0.5, kind: 'twin', lane: 1 }];
    }
    if (phraseBeat === 6) {
      return [{ offsetInBeat: 0, kind: 'heavy', lane: 0 }];
    }
    return [];
  }

  if (stageIndex === 2) {
    // Stage 3 (140 BPM): syncopated acid groove + heavy guards
    if (phraseBeat === 0 || phraseBeat === 3 || phraseBeat === 6) {
      return [{ offsetInBeat: 0, kind: phraseBeat === 6 ? 'heavy' : 'drone', lane }];
    }
    if (phraseBeat === 1) {
      return [{ offsetInBeat: 0.5, kind: 'twin', lane: -1 }];
    }
    if (phraseBeat === 4) {
      return [
        { offsetInBeat: 0, kind: 'drone', lane: 0 },
        { offsetInBeat: 0.5, kind: 'twin', lane: 1 }
      ];
    }
    return [];
  }

  if (stageIndex === 3) {
    // Stage 4 (148 BPM): dense double-time calls
    if (phraseBeat === 0 || phraseBeat === 2 || phraseBeat === 4) {
      return [
        { offsetInBeat: 0, kind: phraseBeat === 4 ? 'heavy' : 'drone', lane },
        ...(phraseBeat === 2 ? [{ offsetInBeat: 0.5 as const, kind: 'twin' as const, lane: -1 as const }] : [])
      ];
    }
    if (phraseBeat === 5) {
      return [{ offsetInBeat: 0, kind: 'drone', lane: 1 }];
    }
    if (phraseBeat === 6) {
      return [
        { offsetInBeat: 0, kind: 'heavy', lane: 0 },
        { offsetInBeat: 0.5, kind: 'twin', lane: 1 }
      ];
    }
    return [];
  }

  // Stage 5+ (156+ BPM): intense peak-time rave flow with 1-beat breath on 7
  if (phraseBeat === 7) return [];
  if (phraseBeat === 1 || phraseBeat === 5) {
    return [
      { offsetInBeat: 0, kind: 'drone', lane },
      { offsetInBeat: 0.5, kind: 'twin', lane: (lane === 1 ? -1 : 1) }
    ];
  }
  return [{ offsetInBeat: 0, kind: phraseBeat === 6 ? 'heavy' : 'drone', lane }];
}

export function computePulseHeroRank(score: number, stageReached: number, maxCombo: number): string {
  if (score >= 90000 || (stageReached >= 5 && maxCombo >= 60)) return 'S+ RAVE GOD';
  if (score >= 52000 || stageReached >= 4) return 'S';
  if (score >= 26000 || stageReached >= 3) return 'A';
  if (score >= 10000 || stageReached >= 2) return 'B';
  return 'C';
}
