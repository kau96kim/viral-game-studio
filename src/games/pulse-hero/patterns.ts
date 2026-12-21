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
  chordRoots: [number, number, number, number];
  jamMelody: number[];
  arpNotes: number[];
  cutoffBase: number;
}

export interface EnemySpawnSpec {
  offsetInBeat: 0 | 0.5;
  kind: EnemyKind;
  lane: -1 | 0 | 1;
  jamMidi: number;
  chordRoot: number;
}

export const BEATS_PER_STAGE = 32;

const BASE_STAGES: Omit<StageThemeSpec, 'index'>[] = [
  {
    bpm: 126,
    codeName: 'STAGE 01',
    titleKo: '서울 언더그라운드',
    titleEn: 'SEOUL UNDERGROUND',
    primary: '#00f5d4',
    secondary: '#3b82f6',
    bgTop: '#050817',
    bgBottom: '#0b1838',
    bgStyle: 'grid',
    // A minor driving club bass (Am -> F -> C -> G)
    bassNotes: [33, 33, 36, 38, 33, 31, 33, 40, 33, 33, 36, 38, 43, 40, 38, 36],
    chordRoots: [45, 41, 48, 43],
    jamMelody: [69, 72, 76, 74, 72, 69, 76, 79, 81, 79, 76, 74, 72, 74, 76, 81],
    arpNotes: [57, 60, 64, 60, 53, 57, 60, 57, 60, 64, 67, 64, 55, 59, 62, 59],
    cutoffBase: 820
  },
  {
    bpm: 134,
    codeName: 'STAGE 02',
    titleKo: '신주쿠 오버드라이브',
    titleEn: 'SHINJUKU OVERDRIVE',
    primary: '#ff2e93',
    secondary: '#a855f7',
    bgTop: '#12051e',
    bgBottom: '#290b3d',
    bgStyle: 'rain',
    // F# minor neon cyber progression (F#m -> D -> A -> E)
    bassNotes: [30, 30, 33, 37, 30, 35, 33, 30, 30, 37, 35, 33, 42, 37, 35, 33],
    chordRoots: [42, 38, 45, 40],
    jamMelody: [66, 69, 73, 71, 69, 66, 73, 76, 78, 76, 73, 71, 69, 71, 73, 80],
    arpNotes: [54, 57, 61, 57, 50, 54, 57, 54, 57, 61, 64, 61, 52, 56, 59, 56],
    cutoffBase: 1020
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
    // E Phrygian hypnotic acid rave (E -> F -> G -> E)
    bassNotes: [28, 29, 28, 31, 28, 35, 29, 28, 28, 29, 31, 35, 40, 35, 31, 29],
    chordRoots: [40, 41, 43, 40],
    jamMelody: [64, 65, 67, 71, 67, 65, 64, 71, 76, 74, 71, 67, 65, 67, 71, 76],
    arpNotes: [52, 55, 59, 55, 53, 57, 60, 57, 55, 59, 62, 59, 52, 59, 64, 59],
    cutoffBase: 1260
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
    // G minor peak-time festival progression (Gm -> Eb -> Bb -> F)
    bassNotes: [31, 31, 34, 38, 31, 43, 38, 34, 31, 31, 36, 39, 43, 41, 38, 36],
    chordRoots: [43, 39, 46, 41],
    jamMelody: [67, 70, 74, 72, 70, 67, 74, 77, 79, 77, 74, 72, 70, 74, 79, 82],
    arpNotes: [55, 58, 62, 58, 51, 55, 58, 55, 58, 62, 65, 62, 53, 57, 60, 57],
    cutoffBase: 1480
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
    // D minor rave climax (Dm -> Bb -> F -> A)
    bassNotes: [26, 38, 29, 33, 26, 38, 31, 33, 26, 38, 34, 33, 41, 38, 36, 33],
    chordRoots: [38, 46, 41, 45],
    jamMelody: [62, 65, 69, 74, 77, 74, 69, 65, 69, 74, 77, 79, 81, 79, 77, 74],
    arpNotes: [50, 53, 57, 62, 58, 62, 65, 62, 53, 57, 60, 65, 57, 61, 64, 61],
    cutoffBase: 1720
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
 * Deterministic groove-locked spawn pattern for a given stage and beat index (0..31).
 * Invariant: Stage 0 uses 100% downbeats (0 only). In Stages 1+, any 0.5 twin hit ONLY
 * appears paired with a downbeat (0) on the exact same beat for natural "ta-dak!" rhythm.
 */
export function getEnemyEventsForBeat(stageIndex: number, localBeatInStage: number): EnemySpawnSpec[] {
  const stage = getStageSpec(stageIndex);
  const b = ((localBeatInStage % BEATS_PER_STAGE) + BEATS_PER_STAGE) % BEATS_PER_STAGE;
  const phraseBeat = b % 8;
  const chordRoot = stage.chordRoots[Math.floor(b / 8) % 4];
  const jamMidi = stage.jamMelody[b % stage.jamMelody.length];
  const twinMidi = stage.jamMelody[(b + 1) % stage.jamMelody.length];

  // Riser section (beats 28..31): energetic build into beat-32 Stage Drop
  if (b === 28) {
    return [{ offsetInBeat: 0, kind: 'heavy', lane: 0, jamMidi, chordRoot }];
  }
  if (b === 29) return [];
  if (b === 30) {
    return [{ offsetInBeat: 0, kind: 'drone', lane: 0, jamMidi, chordRoot }];
  }
  if (b === 31) {
    const riser: EnemySpawnSpec[] = [
      { offsetInBeat: 0, kind: 'drone', lane: 0, jamMidi, chordRoot }
    ];
    if (stageIndex >= 1) {
      riser.push({ offsetInBeat: 0.5, kind: 'twin', lane: 1, jamMidi: twinMidi, chordRoot });
    }
    return riser;
  }

  const lanes: Array<-1 | 0 | 1> = [-1, 0, 1, 0, -1, 0, 0, 0];
  const lane = lanes[phraseBeat];

  if (stageIndex === 0) {
    // Stage 0 (126 BPM): 100% integer 4/4 downbeats! 1-2-3-[rest], 5-6-HEAVY-[rest]
    if (phraseBeat === 3 || phraseBeat === 7) return [];
    return [
      {
        offsetInBeat: 0,
        kind: phraseBeat === 6 ? 'heavy' : 'drone',
        lane,
        jamMidi,
        chordRoot
      }
    ];
  }

  if (stageIndex === 1) {
    // Stage 1 (134 BPM): clean downbeats + connected 5 -> 5.5 -> 6(heavy) rave fill
    if (phraseBeat === 0 || phraseBeat === 1 || phraseBeat === 2) {
      return [{ offsetInBeat: 0, kind: 'drone', lane, jamMidi, chordRoot }];
    }
    if (phraseBeat === 5) {
      return [
        { offsetInBeat: 0, kind: 'drone', lane: -1, jamMidi, chordRoot },
        { offsetInBeat: 0.5, kind: 'twin', lane: 1, jamMidi: twinMidi, chordRoot }
      ];
    }
    if (phraseBeat === 6) {
      return [{ offsetInBeat: 0, kind: 'heavy', lane: 0, jamMidi, chordRoot }];
    }
    return [];
  }

  if (stageIndex === 2) {
    // Stage 2 (140 BPM): driving acid groove with 2 -> 2.5 -> 3(heavy)
    if (phraseBeat === 0 || phraseBeat === 1 || phraseBeat === 5) {
      return [{ offsetInBeat: 0, kind: 'drone', lane, jamMidi, chordRoot }];
    }
    if (phraseBeat === 2) {
      return [
        { offsetInBeat: 0, kind: 'drone', lane: -1, jamMidi, chordRoot },
        { offsetInBeat: 0.5, kind: 'twin', lane: 1, jamMidi: twinMidi, chordRoot }
      ];
    }
    if (phraseBeat === 3 || phraseBeat === 6) {
      return [{ offsetInBeat: 0, kind: 'heavy', lane: 0, jamMidi, chordRoot }];
    }
    return [];
  }

  if (stageIndex === 3) {
    // Stage 3 (148 BPM): peak-time 1-2-3-HEAVY + 5-6-&-HEAVY
    if (phraseBeat === 7) return [];
    if (phraseBeat === 5) {
      return [
        { offsetInBeat: 0, kind: 'drone', lane: -1, jamMidi, chordRoot },
        { offsetInBeat: 0.5, kind: 'twin', lane: 1, jamMidi: twinMidi, chordRoot }
      ];
    }
    return [
      {
        offsetInBeat: 0,
        kind: phraseBeat === 3 || phraseBeat === 6 ? 'heavy' : 'drone',
        lane,
        jamMidi,
        chordRoot
      }
    ];
  }

  // Stage 4+ (156+ BPM): euphoric climax chains with clean breath on beat 7
  if (phraseBeat === 7) return [];
  if (phraseBeat === 1 || phraseBeat === 5) {
    return [
      { offsetInBeat: 0, kind: 'drone', lane: -1, jamMidi, chordRoot },
      { offsetInBeat: 0.5, kind: 'twin', lane: 1, jamMidi: twinMidi, chordRoot }
    ];
  }
  return [
    {
      offsetInBeat: 0,
      kind: phraseBeat === 3 || phraseBeat === 6 ? 'heavy' : 'drone',
      lane,
      jamMidi,
      chordRoot
    }
  ];
}

export function computePulseHeroRank(score: number, stageReached: number, maxCombo: number): string {
  if (score >= 95000 || (stageReached >= 5 && maxCombo >= 60)) return 'S+ RAVE GOD';
  if (score >= 54000 || stageReached >= 4) return 'S';
  if (score >= 28000 || stageReached >= 3) return 'A';
  if (score >= 11000 || stageReached >= 2) return 'B';
  return 'C';
}
