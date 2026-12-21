import type { PsySubgenre } from '../../core/audio';

export type EnemyKind = 'drone' | 'twin' | 'heavy';
export type BassMode = 'offbeat' | 'prog_triplet' | 'fullon_gallop' | 'goa_octave' | 'hitech_fm';
export type BgStyle =
  | 'grid'
  | 'rain'
  | 'mandala'
  | 'vortex'
  | 'spores'
  | 'kaleidoscope'
  | 'glitch'
  | 'hyperspace';

export interface StageThemeSpec {
  index: number;
  bpm: number;
  codeName: string;
  titleKo: string;
  titleEn: string;
  subgenre: PsySubgenre;
  subgenreLabel: string;
  bassMode: BassMode;
  symmetryFolds: number;
  fmRatio: number;
  primary: string;
  secondary: string;
  bgTop: string;
  bgBottom: string;
  bgStyle: BgStyle;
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

const PHRYGIAN_DOM = [0, 1, 4, 5, 7, 8, 10];
const HUNGARIAN_MINOR = [0, 2, 3, 6, 7, 8, 11];

function buildScalePattern(root: number, scale: number[], degrees: number[]): number[] {
  return degrees.map((deg) => {
    const oct = Math.floor(deg / scale.length);
    const idx = ((deg % scale.length) + scale.length) % scale.length;
    return root + oct * 12 + scale[idx];
  });
}

const BASE_STAGES: Omit<StageThemeSpec, 'index'>[] = [
  {
    bpm: 128,
    codeName: 'STAGE 01',
    titleKo: '서울 언더그라운드',
    titleEn: 'SEOUL UNDERGROUND',
    subgenre: 'techno',
    subgenreLabel: 'PEAK TECHNO',
    bassMode: 'offbeat',
    symmetryFolds: 6,
    fmRatio: 1.5,
    primary: '#00f5d4',
    secondary: '#3b82f6',
    bgTop: '#050817',
    bgBottom: '#0b1838',
    bgStyle: 'grid',
    bassNotes: [33, 33, 36, 38, 33, 31, 33, 40, 33, 33, 36, 38, 43, 40, 38, 36],
    chordRoots: [45, 41, 48, 43],
    jamMelody: [69, 72, 76, 74, 72, 69, 76, 79, 81, 79, 76, 74, 72, 74, 76, 81],
    arpNotes: [57, 60, 64, 60, 53, 57, 60, 57, 60, 64, 67, 64, 55, 59, 62, 59],
    cutoffBase: 860
  },
  {
    bpm: 133,
    codeName: 'STAGE 02',
    titleKo: '베를린 애시드 벙커',
    titleEn: 'BERLIN ACID BUNKER',
    subgenre: 'acid',
    subgenreLabel: 'ACID TECHNO',
    bassMode: 'offbeat',
    symmetryFolds: 6,
    fmRatio: 2.0,
    primary: '#ff2e93',
    secondary: '#a855f7',
    bgTop: '#12051e',
    bgBottom: '#290b3d',
    bgStyle: 'rain',
    bassNotes: [30, 30, 33, 37, 30, 35, 33, 30, 30, 37, 35, 33, 42, 37, 35, 33],
    chordRoots: [42, 38, 45, 40],
    jamMelody: [66, 69, 73, 71, 69, 66, 73, 76, 78, 76, 73, 71, 69, 71, 73, 80],
    arpNotes: [54, 57, 61, 57, 50, 54, 57, 54, 57, 61, 64, 61, 52, 56, 59, 56],
    cutoffBase: 1080
  },
  {
    bpm: 138,
    codeName: 'STAGE 03',
    titleKo: '프로그레시브 포탈',
    titleEn: 'PROGRESSIVE PORTAL',
    subgenre: 'prog_psy',
    subgenreLabel: 'PROG PSYTRANCE',
    bassMode: 'prog_triplet',
    symmetryFolds: 8,
    fmRatio: 2.0,
    primary: '#38bdf8',
    secondary: '#818cf8',
    bgTop: '#060c21',
    bgBottom: '#131d47',
    bgStyle: 'vortex',
    bassNotes: [28, 28, 40, 28, 28, 35, 40, 31, 28, 28, 40, 31, 33, 35, 40, 38],
    chordRoots: [40, 48, 43, 47],
    jamMelody: [64, 67, 71, 74, 71, 67, 64, 76, 79, 76, 74, 71, 67, 71, 74, 79],
    arpNotes: [52, 59, 64, 59, 55, 62, 67, 62, 57, 64, 69, 64, 59, 64, 71, 64],
    cutoffBase: 1260
  },
  {
    bpm: 143,
    codeName: 'STAGE 04',
    titleKo: '고아 선라이즈',
    titleEn: 'GOA SUNRISE',
    subgenre: 'goa',
    subgenreLabel: 'GOA TRANCE',
    bassMode: 'goa_octave',
    symmetryFolds: 8,
    fmRatio: 2.5,
    primary: '#facc15',
    secondary: '#fb7185',
    bgTop: '#1c0914',
    bgBottom: '#3b1224',
    bgStyle: 'mandala',
    // D Phrygian Dominant (D-Eb-F#-G-A-Bb-C)
    bassNotes: [26, 38, 27, 26, 30, 38, 29, 26, 26, 38, 31, 26, 33, 38, 36, 31],
    chordRoots: [38, 39, 44, 38],
    jamMelody: buildScalePattern(62, PHRYGIAN_DOM, [0, 1, 2, 4, 5, 4, 2, 1, 4, 5, 7, 8, 9, 8, 5, 4]),
    arpNotes: buildScalePattern(50, PHRYGIAN_DOM, [0, 2, 4, 1, 0, 4, 5, 2, 0, 2, 4, 6, 7, 5, 4, 2]),
    cutoffBase: 1460
  },
  {
    bpm: 148,
    codeName: 'STAGE 05',
    titleKo: '풀온 슈퍼노바',
    titleEn: 'FULL-ON SUPERNOVA',
    subgenre: 'fullon',
    subgenreLabel: 'FULL-ON PSY',
    bassMode: 'fullon_gallop',
    symmetryFolds: 10,
    fmRatio: 2.0,
    primary: '#a3e635',
    secondary: '#00f5d4',
    bgTop: '#061a14',
    bgBottom: '#0e3628',
    bgStyle: 'kaleidoscope',
    // G Phrygian Dominant
    bassNotes: [31, 43, 32, 31, 35, 43, 36, 31, 31, 43, 38, 31, 40, 43, 38, 36],
    chordRoots: [43, 44, 49, 43],
    jamMelody: buildScalePattern(67, PHRYGIAN_DOM, [0, 2, 4, 7, 5, 4, 2, 1, 2, 4, 5, 7, 9, 7, 5, 4]),
    arpNotes: buildScalePattern(55, PHRYGIAN_DOM, [0, 4, 2, 1, 0, 4, 7, 4, 1, 5, 4, 2, 0, 2, 5, 4]),
    cutoffBase: 1620
  },
  {
    bpm: 153,
    codeName: 'STAGE 06',
    titleKo: '시바의 볼텍스',
    titleEn: "SHIVA'S VORTEX",
    subgenre: 'acid',
    subgenreLabel: 'PSY-ACID VORTEX',
    bassMode: 'goa_octave',
    symmetryFolds: 10,
    fmRatio: 3.0,
    primary: '#c084fc',
    secondary: '#22d3ee',
    bgTop: '#130726',
    bgBottom: '#2a0f4d',
    bgStyle: 'vortex',
    // E Phrygian Dominant
    bassNotes: [28, 40, 29, 28, 32, 40, 33, 28, 28, 40, 35, 28, 36, 40, 35, 32],
    chordRoots: [40, 41, 46, 40],
    jamMelody: buildScalePattern(64, PHRYGIAN_DOM, [0, 1, 4, 2, 5, 4, 6, 7, 8, 7, 5, 4, 2, 4, 7, 5]),
    arpNotes: buildScalePattern(52, PHRYGIAN_DOM, [0, 1, 2, 4, 1, 2, 4, 5, 2, 4, 5, 7, 4, 2, 1, 0]),
    cutoffBase: 1780
  },
  {
    bpm: 158,
    codeName: 'STAGE 07',
    titleKo: '에일리언 바이옴',
    titleEn: 'ALIEN BIOME',
    subgenre: 'forest',
    subgenreLabel: 'FOREST PSY',
    bassMode: 'fullon_gallop',
    symmetryFolds: 8,
    fmRatio: 3.5,
    primary: '#2dd4bf',
    secondary: '#facc15',
    bgTop: '#051618',
    bgBottom: '#0d2e29',
    bgStyle: 'spores',
    // F Hungarian Minor (alien forest feel)
    bassNotes: [29, 29, 41, 29, 32, 35, 29, 41, 29, 31, 32, 35, 36, 37, 41, 35],
    chordRoots: [41, 42, 48, 41],
    jamMelody: buildScalePattern(65, HUNGARIAN_MINOR, [0, 2, 3, 4, 6, 4, 3, 2, 0, 3, 4, 6, 7, 6, 4, 3]),
    arpNotes: buildScalePattern(53, HUNGARIAN_MINOR, [0, 3, 2, 4, 0, 6, 4, 3, 2, 3, 6, 7, 4, 3, 2, 1]),
    cutoffBase: 1850
  },
  {
    bpm: 163,
    codeName: 'STAGE 08',
    titleKo: '아스트랄 만화경',
    titleEn: 'ASTRAL KALEIDOSCOPE',
    subgenre: 'goa',
    subgenreLabel: 'EUPHORIC KALEIDOSCOPE',
    bassMode: 'fullon_gallop',
    symmetryFolds: 12,
    fmRatio: 2.5,
    primary: '#f472b6',
    secondary: '#facc15',
    bgTop: '#1e0820',
    bgBottom: '#3c0f38',
    bgStyle: 'kaleidoscope',
    // C# Phrygian Dominant
    bassNotes: [25, 37, 26, 25, 29, 37, 30, 25, 25, 37, 32, 25, 33, 37, 35, 32],
    chordRoots: [37, 38, 43, 37],
    jamMelody: buildScalePattern(61, PHRYGIAN_DOM, [0, 2, 4, 7, 8, 7, 5, 4, 7, 8, 9, 11, 9, 8, 7, 4]),
    arpNotes: buildScalePattern(49, PHRYGIAN_DOM, [0, 4, 7, 4, 1, 5, 8, 5, 2, 4, 7, 8, 4, 2, 1, 0]),
    cutoffBase: 1960
  },
  {
    bpm: 168,
    codeName: 'STAGE 09',
    titleKo: '사이버 델리리움',
    titleEn: 'CYBER DELIRIUM',
    subgenre: 'fullon',
    subgenreLabel: 'HARD PSY-TEK',
    bassMode: 'hitech_fm',
    symmetryFolds: 8,
    fmRatio: 3.0,
    primary: '#fb7185',
    secondary: '#38bdf8',
    bgTop: '#1a0611',
    bgBottom: '#330c25',
    bgStyle: 'glitch',
    // Bb Phrygian Dominant
    bassNotes: [34, 46, 35, 34, 38, 46, 39, 34, 34, 46, 41, 34, 42, 46, 41, 38],
    chordRoots: [46, 47, 40, 46],
    jamMelody: buildScalePattern(58, PHRYGIAN_DOM, [7, 8, 9, 7, 11, 9, 8, 7, 4, 7, 8, 11, 14, 11, 9, 7]),
    arpNotes: buildScalePattern(46, PHRYGIAN_DOM, [0, 7, 4, 7, 1, 8, 5, 8, 2, 9, 7, 4, 0, 4, 7, 1]),
    cutoffBase: 2100
  },
  {
    bpm: 173,
    codeName: 'STAGE 10',
    titleKo: '다크사이 특이점',
    titleEn: 'DARKPSY SINGULARITY',
    subgenre: 'darkpsy',
    subgenreLabel: 'DARKPSY',
    bassMode: 'hitech_fm',
    symmetryFolds: 10,
    fmRatio: 3.5,
    primary: '#ef4444',
    secondary: '#a855f7',
    bgTop: '#150308',
    bgBottom: '#2d061f',
    bgStyle: 'vortex',
    // F# Hungarian Gypsy Minor
    bassNotes: [30, 42, 32, 33, 36, 42, 37, 30, 30, 38, 41, 36, 37, 42, 33, 32],
    chordRoots: [42, 44, 45, 48],
    jamMelody: buildScalePattern(66, HUNGARIAN_MINOR, [0, 3, 2, 6, 4, 3, 7, 6, 4, 6, 7, 10, 9, 7, 6, 3]),
    arpNotes: buildScalePattern(54, HUNGARIAN_MINOR, [0, 6, 3, 7, 2, 6, 4, 3, 0, 7, 6, 3, 2, 4, 6, 7]),
    cutoffBase: 2250
  },
  {
    bpm: 178,
    codeName: 'STAGE 11',
    titleKo: '하이테크 타키온',
    titleEn: 'HI-TECH TACHYON',
    subgenre: 'hitech',
    subgenreLabel: 'HI-TECH PSY',
    bassMode: 'hitech_fm',
    symmetryFolds: 12,
    fmRatio: 3.0,
    primary: '#22d3ee',
    secondary: '#ff2e93',
    bgTop: '#06091e',
    bgBottom: '#1c0f3c',
    bgStyle: 'hyperspace',
    // A Phrygian Dominant
    bassNotes: [33, 45, 34, 33, 37, 45, 38, 33, 33, 45, 40, 33, 41, 45, 43, 40],
    chordRoots: [45, 46, 51, 45],
    jamMelody: buildScalePattern(69, PHRYGIAN_DOM, [0, 4, 7, 8, 7, 4, 9, 7, 11, 9, 8, 7, 4, 7, 11, 14]),
    arpNotes: buildScalePattern(57, PHRYGIAN_DOM, [0, 7, 4, 8, 7, 1, 5, 9, 7, 4, 2, 7, 0, 4, 8, 7]),
    cutoffBase: 2400
  },
  {
    bpm: 184,
    codeName: 'STAGE 12',
    titleKo: '오메가 만다라',
    titleEn: 'OMEGA MANDALA',
    subgenre: 'hitech',
    subgenreLabel: 'HYPERSPACE ODYSSEY',
    bassMode: 'goa_octave',
    symmetryFolds: 12,
    fmRatio: 2.5,
    primary: '#fde047',
    secondary: '#00f5d4',
    bgTop: '#09091f',
    bgBottom: '#241145',
    bgStyle: 'mandala',
    // C Hungarian Gypsy Minor
    bassNotes: [24, 36, 26, 27, 30, 36, 31, 24, 24, 32, 35, 31, 30, 36, 27, 26],
    chordRoots: [36, 38, 39, 43],
    jamMelody: buildScalePattern(60, HUNGARIAN_MINOR, [0, 4, 6, 7, 8, 11, 8, 7, 4, 6, 7, 11, 13, 11, 8, 7]),
    arpNotes: buildScalePattern(48, HUNGARIAN_MINOR, [0, 7, 6, 3, 2, 7, 8, 6, 0, 6, 7, 11, 8, 7, 4, 3]),
    cutoffBase: 2550
  }
];

const INFINITE_PALETTES: Array<{ primary: string; secondary: string; bgTop: string; bgBottom: string }> = [
  { primary: '#00f5d4', secondary: '#ff2e93', bgTop: '#060a1e', bgBottom: '#230d3c' },
  { primary: '#a3e635', secondary: '#38bdf8', bgTop: '#051519', bgBottom: '#13302b' },
  { primary: '#fde047', secondary: '#a855f7', bgTop: '#160722', bgBottom: '#31113b' },
  { primary: '#fb7185', secondary: '#22d3ee', bgTop: '#190616', bgBottom: '#0c243a' },
  { primary: '#f97316', secondary: '#facc15', bgTop: '#1c0906', bgBottom: '#371412' },
  { primary: '#e879f9', secondary: '#34d399', bgTop: '#150721', bgBottom: '#0e2d2c' }
];

const INFINITE_BG_STYLES: BgStyle[] = [
  'hyperspace',
  'kaleidoscope',
  'mandala',
  'vortex',
  'glitch',
  'spores'
];

const INFINITE_BASS_MODES: BassMode[] = ['fullon_gallop', 'hitech_fm', 'goa_octave', 'prog_triplet'];
const INFINITE_SUBGENRES: Array<{ subgenre: PsySubgenre; label: string }> = [
  { subgenre: 'fullon', label: 'FULL-ON HYPERDRIVE' },
  { subgenre: 'hitech', label: 'HI-TECH ODYSSEY' },
  { subgenre: 'goa', label: 'NEBULA GOA TRANCE' },
  { subgenre: 'darkpsy', label: 'QUANTUM DARKPSY' },
  { subgenre: 'forest', label: 'COSMIC FOREST PSY' }
];

export function getStageSpec(stageIndex: number): StageThemeSpec {
  const safeIdx = Math.max(0, Math.floor(stageIndex));
  if (safeIdx < BASE_STAGES.length) {
    return { index: safeIdx, ...BASE_STAGES[safeIdx] };
  }

  const extra = safeIdx - (BASE_STAGES.length - 1);
  const bpm = Math.min(208, 184 + extra * 3);
  const rootMidi = 36 + ((safeIdx * 5) % 12);
  const useHungarian = safeIdx % 2 === 1;
  const scale = useHungarian ? HUNGARIAN_MINOR : PHRYGIAN_DOM;

  // Deterministic per-stage degree shift so every stage 13..30+ has its own distinct melody!
  const degreeShift = (safeIdx * 3) % 7;
  const melodyDegrees = [0, 2, 4, 7, 8, 7, 5, 4, 2, 5, 7, 9, 11, 9, 7, 4].map(
    (d) => d + degreeShift
  );
  const arpDegrees = [0, 4, 7, 1, 5, 8, 2, 7, 0, 6, 4, 9, 7, 4, 2, 1].map((d) => d + (safeIdx % 3));
  const bassDegrees = [0, 7, 1, 0, 4, 7, 5, 0, 0, 7, 6, 0, 4, 7, 2, 1];

  const pal = INFINITE_PALETTES[safeIdx % INFINITE_PALETTES.length];
  const genre = INFINITE_SUBGENRES[safeIdx % INFINITE_SUBGENRES.length];
  const bgStyle = INFINITE_BG_STYLES[safeIdx % INFINITE_BG_STYLES.length];
  const bassMode = INFINITE_BASS_MODES[safeIdx % INFINITE_BASS_MODES.length];
  const foldsList = [6, 8, 10, 12];
  const fmList = [2.0, 2.5, 3.0, 3.5];

  return {
    index: safeIdx,
    bpm,
    codeName: `STAGE ${String(safeIdx + 1).padStart(2, '0')}`,
    titleKo: `하이퍼스페이스 차원 ${safeIdx + 1}`,
    titleEn: `HYPERSPACE SECTOR ${safeIdx + 1}`,
    subgenre: genre.subgenre,
    subgenreLabel: genre.label,
    bassMode,
    symmetryFolds: foldsList[safeIdx % foldsList.length],
    fmRatio: fmList[safeIdx % fmList.length],
    primary: pal.primary,
    secondary: pal.secondary,
    bgTop: pal.bgTop,
    bgBottom: pal.bgBottom,
    bgStyle,
    bassNotes: buildScalePattern(rootMidi - 12, scale, bassDegrees),
    chordRoots: [rootMidi, rootMidi + scale[1], rootMidi + scale[4], rootMidi + scale[3]],
    jamMelody: buildScalePattern(rootMidi + 24, scale, melodyDegrees),
    arpNotes: buildScalePattern(rootMidi + 12, scale, arpDegrees),
    cutoffBase: Math.min(3000, 2400 + extra * 75)
  };
}

function mirrorLane(lane: -1 | 0 | 1, flip: boolean): -1 | 0 | 1 {
  if (!flip || lane === 0) return lane;
  return lane === -1 ? 1 : -1;
}

/**
 * 32-beat multi-bar Psytrance choreography.
 * Every stage evolves across 4 distinct 8-beat bars (Establish -> Stereo Answer -> Peak Stream -> Riser Drop).
 * Strict Invariant: Stage 0 uses 100% downbeats; Stages 1+ pair EVERY 0.5 off-beat with a downbeat (0) on that exact beat.
 */
export function getEnemyEventsForBeat(stageIndex: number, localBeatInStage: number): EnemySpawnSpec[] {
  const stage = getStageSpec(stageIndex);
  const b = ((localBeatInStage % BEATS_PER_STAGE) + BEATS_PER_STAGE) % BEATS_PER_STAGE;
  const barIndex = Math.floor(b / 8); // 0..3
  const pb = b % 8; // 0..7
  const chordRoot = stage.chordRoots[barIndex];
  const jamMidi = stage.jamMelody[b % stage.jamMelody.length];
  const twinMidi = stage.jamMelody[(b + 1) % stage.jamMelody.length];
  const flip = (stageIndex + barIndex) % 2 === 1;

  // Bar 3 Riser Climax (beats 28..31) -> Beat 32 Stage Drop
  if (b === 28) {
    return [{ offsetInBeat: 0, kind: 'heavy', lane: 0, jamMidi, chordRoot }];
  }
  if (b === 29) return [];
  if (b === 30) {
    return [{ offsetInBeat: 0, kind: 'drone', lane: mirrorLane(-1, flip), jamMidi, chordRoot }];
  }
  if (b === 31) {
    const riser: EnemySpawnSpec[] = [
      { offsetInBeat: 0, kind: 'drone', lane: 0, jamMidi, chordRoot }
    ];
    if (stageIndex >= 1) {
      riser.push({ offsetInBeat: 0.5, kind: 'twin', lane: mirrorLane(1, flip), jamMidi: twinMidi, chordRoot });
    }
    return riser;
  }

  const down = (kind: EnemyKind, lane: -1 | 0 | 1): EnemySpawnSpec[] => [
    { offsetInBeat: 0, kind, lane: mirrorLane(lane, flip), jamMidi, chordRoot }
  ];
  const pair = (
    kindA: EnemyKind,
    laneA: -1 | 0 | 1,
    laneB: -1 | 0 | 1
  ): EnemySpawnSpec[] => [
    { offsetInBeat: 0, kind: kindA, lane: mirrorLane(laneA, flip), jamMidi, chordRoot },
    { offsetInBeat: 0.5, kind: 'twin', lane: mirrorLane(laneB, flip), jamMidi: twinMidi, chordRoot }
  ];

  // TIER 1: Stage 0 (128 BPM) — 100% downbeats, Bar 0 != Bar 2
  if (stageIndex === 0) {
    const laneSeq: Array<-1 | 0 | 1> = [-1, 0, 1, 0, -1, 0, 0, 0];
    if (barIndex === 0) {
      if (pb === 3 || pb === 7) return [];
      return down(pb === 6 ? 'heavy' : 'drone', laneSeq[pb]);
    }
    if (barIndex === 1) {
      if (pb === 3 || pb === 7) return [];
      return down(pb === 2 || pb === 6 ? 'heavy' : 'drone', laneSeq[pb]);
    }
    // Bar 2 & 3 driving 4-on-floor peak
    if (pb === 7) return [];
    return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', laneSeq[pb]);
  }

  // TIER 2: Stages 1..2 (133-138 BPM) — Connected 3-note bursts with Bar 2 double peak
  if (stageIndex <= 2) {
    if (barIndex === 0) {
      if (pb === 3 || pb === 7) return [];
      if (pb === 5) return pair('drone', -1, 1);
      return down(pb === 6 ? 'heavy' : 'drone', pb % 2 === 0 ? 0 : -1);
    }
    if (barIndex === 1) {
      if (pb === 3 || pb === 7) return [];
      if (pb === 1) return pair('drone', -1, 0);
      return down(pb === 2 || pb === 6 ? 'heavy' : 'drone', pb === 4 ? 1 : 0);
    }
    // Bar 2 & 3: double twin bursts
    if (pb === 3 || pb === 7) return [];
    if (pb === 1 || pb === 4) return pair('drone', -1, 1);
    return down(pb === 2 || pb === 6 ? 'heavy' : 'drone', 0);
  }

  // TIER 3: Stages 3..4 (143-148 BPM) — Goa Serpentine & 5-Note Rave Run in Bar 2!
  if (stageIndex <= 4) {
    if (barIndex === 0) {
      if (pb === 7) return [];
      if (pb === 5) return pair('drone', -1, 1);
      const serp: Array<-1 | 0 | 1> = [-1, 0, 1, 0, -1, 0, 0, 0];
      return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', serp[pb]);
    }
    if (barIndex === 1) {
      if (pb === 3 || pb === 7) return [];
      if (pb === 0 || pb === 5) return pair('drone', -1, 1);
      return down(pb === 2 || pb === 6 ? 'heavy' : 'drone', pb === 1 ? 0 : 1);
    }
    // Bar 2 & 3: 5-Note Goa Rave Run on beats 0..2 (b=16..18) + breath on 3!
    if (pb === 3 || pb === 7) return [];
    if (pb === 0) return pair('drone', -1, 0);
    if (pb === 1) return pair('drone', 1, 0);
    if (pb === 2) return down('heavy', 0);
    if (pb === 5) return pair('drone', -1, 1);
    return down(pb === 6 ? 'heavy' : 'drone', 0);
  }

  // TIER 4: Stages 5..7 (153-163 BPM) — Dual 5-note streams + stereo crossovers + double heavy slams
  if (stageIndex <= 7) {
    if (barIndex === 0) {
      if (pb === 7) return [];
      if (pb === 1 || pb === 4) return pair('drone', -1, 1);
      return down(pb === 2 || pb === 6 ? 'heavy' : 'drone', pb === 3 ? 0 : 1);
    }
    if (barIndex === 1) {
      if (pb === 3) return [];
      if (pb === 0 || pb === 4) return pair('drone', 1, -1);
      if (pb === 6 || pb === 7) return down('heavy', pb === 6 ? -1 : 1);
      return down('drone', 0);
    }
    // Bar 2 & 3: Dual 5-note Psy-Stream + heavy finish
    if (pb === 3) return [];
    if (pb === 0 || pb === 4) return pair('drone', -1, 0);
    if (pb === 1 || pb === 5) return pair('drone', 1, 0);
    return down('heavy', 0);
  }

  // TIER 5: Stages 8..10 (168-178 BPM) — 7-Note Full-On Psytrance Stream in Bar 2!
  if (stageIndex <= 10) {
    if (barIndex === 0) {
      if (pb === 7) return [];
      if (pb === 0 || pb === 3) return pair('drone', -1, 1);
      return down(pb === 1 || pb === 4 || pb === 6 ? 'heavy' : 'drone', pb % 2 === 0 ? 1 : 0);
    }
    if (barIndex === 1) {
      if (pb === 4 || pb === 7) return [];
      if (pb === 1 || pb === 2 || pb === 5) return pair('drone', pb === 2 ? 1 : -1, pb === 2 ? -1 : 1);
      return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', 0);
    }
    // Bar 2 & 3: 7-Note Full-On Psytrance Stream (beats 0, 0.5, 1, 1.5, 2, 2.5, 3-HEAVY) + breath on 4
    if (pb === 4) return [];
    if (pb === 0) return pair('drone', -1, 0);
    if (pb === 1) return pair('drone', 1, 0);
    if (pb === 2) return pair('drone', -1, 1);
    if (pb === 5) return pair('drone', 1, -1);
    return down('heavy', pb === 6 ? -1 : pb === 7 ? 1 : 0);
  }

  // TIER 6: Stages 11+ (184-208 BPM) — 4 rotating Master Choreography Templates
  const template = (stageIndex + barIndex) % 4;
  if (template === 0) {
    // Template A: Serpentine 5-Run + Double Heavy
    if (pb === 3) return [];
    if (pb === 0 || pb === 4) return pair('drone', -1, 0);
    if (pb === 1 || pb === 5) return pair('drone', 1, 0);
    return down('heavy', pb === 7 ? 1 : 0);
  }
  if (template === 1) {
    // Template B: Stereo Zigzag Barrage
    if (pb === 7) return [];
    if (pb === 0 || pb === 2 || pb === 4) return pair('drone', -1, 1);
    return down(pb === 6 ? 'heavy' : 'drone', pb === 3 ? 0 : -1);
  }
  if (template === 2) {
    // Template C: 7-Note Hi-Tech Tachyon Stream
    if (pb === 4) return [];
    if (pb === 0 || pb === 2) return pair('drone', -1, 1);
    if (pb === 1) return pair('drone', 0, -1);
    if (pb === 5) return pair('drone', 1, -1);
    return down('heavy', pb === 7 ? 1 : 0);
  }
  // Template D: Goa Gallop Climax
  if (pb === 3 || pb === 7) return [];
  if (pb === 1 || pb === 5) return pair('heavy', -1, 1);
  return down(pb === 2 || pb === 6 ? 'heavy' : 'drone', pb === 0 ? -1 : 1);
}

export function computePulseHeroRank(score: number, stageReached: number, maxCombo: number): string {
  if (score >= 160000 || (stageReached >= 12 && maxCombo >= 90)) return 'S+ PSY GOD';
  if (score >= 85000 || stageReached >= 7) return 'S';
  if (score >= 38000 || stageReached >= 4) return 'A';
  if (score >= 14000 || stageReached >= 2) return 'B';
  return 'C';
}
