import type { ClubSynthStyle, PsySubgenre } from '../../core/audio';

export type EnemyKind = 'drone' | 'twin' | 'heavy' | 'drop';
export type BassMode =
  | 'maup_glide'
  | 'boris_minimal'
  | 'fred_rumble'
  | 'offbeat'
  | 'fullon_gallop'
  | 'goa_octave'
  | 'hitech_fm';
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
  artistVibe: string;
  synthStyle: ClubSynthStyle;
  bassMode: BassMode;
  swingMs: number;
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
    bpm: 126,
    codeName: 'STAGE 01',
    titleKo: '암스테르담 애프터아워스',
    titleEn: 'AMSTERDAM AFTERHOURS',
    subgenre: 'techno',
    subgenreLabel: 'MAU P TECH-HOUSE',
    artistVibe: 'MAU P',
    synthStyle: 'maup_stab',
    bassMode: 'maup_glide',
    swingMs: 13,
    symmetryFolds: 6,
    fmRatio: 1.5,
    primary: '#00f5d4',
    secondary: '#3b82f6',
    bgTop: '#050817',
    bgBottom: '#0b1838',
    bgStyle: 'grid',
    // F# Minor gritty tech-house bassline
    bassNotes: [30, 30, 30, 31, 30, 30, 33, 28, 30, 30, 30, 31, 37, 35, 33, 28],
    chordRoots: [42, 43, 45, 40],
    jamMelody: [54, 54, 55, 54, 57, 55, 54, 52, 54, 54, 55, 54, 61, 59, 57, 54],
    arpNotes: [54, 57, 61, 57, 55, 59, 62, 59, 57, 61, 64, 61, 52, 55, 59, 55],
    cutoffBase: 1180
  },
  {
    bpm: 128,
    codeName: 'STAGE 02',
    titleKo: '퍼플 하이테크 미니멀',
    titleEn: 'PURPLE MINIMAL',
    subgenre: 'prog_psy',
    subgenreLabel: 'BORIS HIGH-TECH MINIMAL',
    artistVibe: 'BORIS BREJCHA',
    synthStyle: 'boris_minimal',
    bassMode: 'boris_minimal',
    swingMs: 8,
    symmetryFolds: 8,
    fmRatio: 2.0,
    primary: '#c084fc',
    secondary: '#00f5d4',
    bgTop: '#100621',
    bgBottom: '#240c3d',
    bgStyle: 'mandala',
    // D Minor bouncy minimal growl
    bassNotes: [26, 38, 26, 26, 29, 38, 28, 26, 26, 38, 33, 26, 34, 38, 36, 33],
    chordRoots: [38, 41, 45, 46],
    jamMelody: [62, 62, 65, 64, 62, 57, 58, 60, 62, 62, 65, 64, 69, 65, 64, 62],
    arpNotes: [50, 57, 62, 57, 53, 57, 65, 57, 55, 62, 69, 62, 58, 62, 65, 62],
    cutoffBase: 1450
  },
  {
    bpm: 132,
    codeName: 'STAGE 03',
    titleKo: '보일러 룸블',
    titleEn: 'BOILER RUMBLE',
    subgenre: 'techno',
    subgenreLabel: 'FRED AGAIN UK CLUB',
    artistVibe: 'FRED AGAIN..',
    synthStyle: 'fred_euphoria',
    bassMode: 'fred_rumble',
    swingMs: 14,
    symmetryFolds: 6,
    fmRatio: 1.5,
    primary: '#38bdf8',
    secondary: '#f472b6',
    bgTop: '#060c21',
    bgBottom: '#1a123b',
    bgStyle: 'rain',
    // A Minor 9 emotional UK sub-knock
    bassNotes: [33, 33, 33, 36, 33, 33, 40, 31, 33, 33, 36, 38, 33, 31, 29, 31],
    chordRoots: [45, 41, 48, 43],
    jamMelody: [57, 60, 64, 62, 60, 55, 57, 60, 57, 60, 64, 67, 64, 62, 60, 57],
    arpNotes: [57, 64, 67, 64, 53, 60, 64, 60, 60, 67, 71, 67, 55, 62, 67, 62],
    cutoffBase: 1120
  },
  {
    bpm: 136,
    codeName: 'STAGE 04',
    titleKo: '메트로 웨어하우스',
    titleEn: 'METRO WAREHOUSE',
    subgenre: 'acid',
    subgenreLabel: 'PEAK-TIME RAVE STABS',
    artistVibe: 'MAU P',
    synthStyle: 'maup_stab',
    bassMode: 'maup_glide',
    swingMs: 12,
    symmetryFolds: 8,
    fmRatio: 2.0,
    primary: '#ff2e93',
    secondary: '#fde047',
    bgTop: '#17051a',
    bgBottom: '#330c29',
    bgStyle: 'vortex',
    // G Minor warehouse horn drops
    bassNotes: [31, 31, 32, 31, 34, 32, 31, 29, 31, 31, 38, 31, 36, 34, 31, 29],
    chordRoots: [43, 44, 46, 41],
    jamMelody: [55, 55, 56, 55, 58, 56, 55, 53, 55, 55, 58, 62, 60, 58, 55, 53],
    arpNotes: [55, 58, 62, 58, 56, 60, 63, 60, 58, 62, 65, 62, 53, 56, 60, 56],
    cutoffBase: 1480
  },
  {
    bpm: 140,
    codeName: 'STAGE 05',
    titleKo: '그래비티 마스크',
    titleEn: 'GRAVITY MASK',
    subgenre: 'goa',
    subgenreLabel: 'DARK MINIMAL EUPHORIA',
    artistVibe: 'BORIS BREJCHA',
    synthStyle: 'boris_minimal',
    bassMode: 'boris_minimal',
    swingMs: 7,
    symmetryFolds: 10,
    fmRatio: 2.5,
    primary: '#a3e635',
    secondary: '#00f5d4',
    bgTop: '#061712',
    bgBottom: '#0e3226',
    bgStyle: 'kaleidoscope',
    // E Minor euphoric minimal delay motif
    bassNotes: [28, 40, 28, 28, 31, 40, 30, 28, 28, 40, 35, 28, 36, 40, 35, 31],
    chordRoots: [40, 48, 43, 47],
    jamMelody: [64, 64, 67, 66, 64, 59, 60, 62, 64, 64, 67, 66, 71, 67, 66, 64],
    arpNotes: [52, 59, 64, 59, 55, 62, 67, 62, 57, 64, 69, 64, 59, 66, 71, 66],
    cutoffBase: 1620
  },
  {
    bpm: 144,
    codeName: 'STAGE 06',
    titleKo: '턴 온 더 라이츠',
    titleEn: 'TURN ON THE LIGHTS',
    subgenre: 'fullon',
    subgenreLabel: 'EUPHORIC RAVE ANTHEM',
    artistVibe: 'FRED AGAIN..',
    synthStyle: 'fred_euphoria',
    bassMode: 'fred_rumble',
    swingMs: 11,
    symmetryFolds: 10,
    fmRatio: 2.0,
    primary: '#fb7185',
    secondary: '#38bdf8',
    bgTop: '#16071c',
    bgBottom: '#2d123a',
    bgStyle: 'mandala',
    // F Minor 9 soaring rave progression
    bassNotes: [29, 29, 29, 32, 29, 29, 36, 27, 29, 32, 36, 34, 29, 27, 25, 27],
    chordRoots: [41, 37, 44, 39],
    jamMelody: [53, 56, 60, 58, 56, 51, 53, 56, 53, 56, 60, 63, 60, 58, 56, 53],
    arpNotes: [53, 60, 63, 60, 49, 56, 60, 56, 56, 63, 67, 63, 51, 58, 63, 58],
    cutoffBase: 1520
  },
  {
    bpm: 148,
    codeName: 'STAGE 07',
    titleKo: '베를린 하드그루브',
    titleEn: 'BERLIN HARDGROOVE',
    subgenre: 'techno',
    subgenreLabel: '909 TRIBAL TECHNO',
    artistVibe: 'MAU P',
    synthStyle: 'maup_stab',
    bassMode: 'offbeat',
    swingMs: 10,
    symmetryFolds: 8,
    fmRatio: 2.5,
    primary: '#facc15',
    secondary: '#ff2e93',
    bgTop: '#1a0a07',
    bgBottom: '#361311',
    bgStyle: 'glitch',
    // C Minor tribal warehouse groove
    bassNotes: [24, 24, 36, 24, 27, 36, 29, 24, 24, 36, 31, 24, 34, 31, 27, 24],
    chordRoots: [36, 39, 43, 46],
    jamMelody: [48, 48, 51, 48, 55, 53, 51, 48, 48, 51, 55, 58, 55, 53, 51, 48],
    arpNotes: [48, 55, 58, 55, 51, 58, 62, 58, 55, 62, 65, 62, 53, 60, 63, 60],
    cutoffBase: 1750
  },
  {
    bpm: 153,
    codeName: 'STAGE 08',
    titleKo: '303 애시드 리액터',
    titleEn: '303 ACID REACTOR',
    subgenre: 'acid',
    subgenreLabel: 'PEAK ACID WAREHOUSE',
    artistVibe: 'ACID TECHNO',
    synthStyle: 'acid_warehouse',
    bassMode: 'goa_octave',
    swingMs: 6,
    symmetryFolds: 12,
    fmRatio: 3.0,
    primary: '#2dd4bf',
    secondary: '#facc15',
    bgTop: '#051618',
    bgBottom: '#0d2e29',
    bgStyle: 'spores',
    // E Phrygian distorted 303 slide
    bassNotes: [28, 40, 29, 28, 31, 40, 34, 28, 28, 40, 33, 28, 35, 34, 31, 29],
    chordRoots: [40, 41, 46, 40],
    jamMelody: [52, 53, 52, 55, 52, 58, 57, 53, 52, 53, 55, 59, 57, 55, 53, 52],
    arpNotes: [52, 59, 64, 59, 53, 60, 65, 60, 55, 62, 67, 62, 52, 59, 64, 59],
    cutoffBase: 1920
  },
  {
    bpm: 158,
    codeName: 'STAGE 09',
    titleKo: '스페이스 다이버',
    titleEn: 'SPACE DIVER',
    subgenre: 'fullon',
    subgenreLabel: 'MINIMAL PSY-TECHNO',
    artistVibe: 'BORIS x PSY',
    synthStyle: 'psy_hybrid',
    bassMode: 'fullon_gallop',
    swingMs: 5,
    symmetryFolds: 10,
    fmRatio: 3.0,
    primary: '#f472b6',
    secondary: '#22d3ee',
    bgTop: '#160722',
    bgBottom: '#0e243a',
    bgStyle: 'vortex',
    // F# Phrygian Dominant K-B-B-B dark minimal psy
    bassNotes: [30, 42, 31, 30, 34, 42, 35, 30, 30, 42, 37, 30, 38, 42, 37, 34],
    chordRoots: [42, 43, 49, 42],
    jamMelody: [54, 55, 58, 54, 61, 59, 58, 55, 54, 55, 58, 61, 64, 61, 58, 55],
    arpNotes: [54, 61, 64, 61, 55, 62, 66, 62, 58, 64, 69, 64, 54, 61, 66, 61],
    cutoffBase: 2050
  },
  {
    bpm: 164,
    codeName: 'STAGE 10',
    titleKo: '어웨이크닝스 메인룸',
    titleEn: 'AWAKENINGS MAINROOM',
    subgenre: 'darkpsy',
    subgenreLabel: 'HARD RAVE HOOVER',
    artistVibe: 'HARD TECHNO',
    synthStyle: 'acid_warehouse',
    bassMode: 'hitech_fm',
    swingMs: 4,
    symmetryFolds: 12,
    fmRatio: 3.5,
    primary: '#ef4444',
    secondary: '#fde047',
    bgTop: '#180408',
    bgBottom: '#33081a',
    bgStyle: 'glitch',
    // Bb Minor hard rave hoover
    bassNotes: [34, 46, 36, 37, 41, 46, 39, 34, 34, 41, 42, 39, 41, 46, 37, 36],
    chordRoots: [46, 49, 53, 46],
    jamMelody: [58, 58, 61, 60, 58, 53, 54, 56, 58, 58, 61, 65, 63, 61, 58, 56],
    arpNotes: [58, 65, 68, 65, 60, 67, 70, 67, 61, 68, 72, 68, 58, 65, 70, 65],
    cutoffBase: 2220
  },
  {
    bpm: 170,
    codeName: 'STAGE 11',
    titleKo: '다크 고아 볼텍스',
    titleEn: 'DARK GOA VORTEX',
    subgenre: 'hitech',
    subgenreLabel: 'CYBER PSY-RAVE',
    artistVibe: 'PSYTRANCE',
    synthStyle: 'psy_hybrid',
    bassMode: 'goa_octave',
    swingMs: 4,
    symmetryFolds: 12,
    fmRatio: 3.0,
    primary: '#22d3ee',
    secondary: '#ff2e93',
    bgTop: '#06091e',
    bgBottom: '#1c0f3c',
    bgStyle: 'hyperspace',
    bassNotes: [26, 38, 27, 26, 30, 38, 31, 26, 26, 38, 33, 26, 34, 38, 33, 30],
    chordRoots: [38, 39, 45, 38],
    jamMelody: buildScalePattern(50, PHRYGIAN_DOM, [0, 1, 2, 4, 5, 4, 2, 1, 4, 5, 7, 5, 4, 2, 1, 0]),
    arpNotes: buildScalePattern(50, PHRYGIAN_DOM, [0, 4, 7, 4, 1, 5, 8, 5, 2, 6, 9, 6, 0, 4, 7, 4]),
    cutoffBase: 2380
  },
  {
    bpm: 176,
    codeName: 'STAGE 12',
    titleKo: '오메가 클럽 오디세이',
    titleEn: 'OMEGA CLUB ODYSSEY',
    subgenre: 'hitech',
    subgenreLabel: 'HYPERSPACE TECHNO',
    artistVibe: 'CLUB ODYSSEY',
    synthStyle: 'maup_stab',
    bassMode: 'hitech_fm',
    swingMs: 5,
    symmetryFolds: 12,
    fmRatio: 2.5,
    primary: '#fde047',
    secondary: '#00f5d4',
    bgTop: '#09091f',
    bgBottom: '#241145',
    bgStyle: 'kaleidoscope',
    bassNotes: [24, 36, 26, 27, 30, 36, 31, 24, 24, 32, 35, 31, 30, 36, 27, 26],
    chordRoots: [36, 38, 39, 43],
    jamMelody: buildScalePattern(48, HUNGARIAN_MINOR, [0, 2, 3, 6, 4, 3, 2, 0, 3, 4, 6, 7, 6, 4, 3, 0]),
    arpNotes: buildScalePattern(48, HUNGARIAN_MINOR, [0, 4, 7, 4, 2, 6, 9, 6, 3, 7, 10, 7, 0, 4, 7, 4]),
    cutoffBase: 2520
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

const INFINITE_SYNTH_STYLES: ClubSynthStyle[] = [
  'maup_stab',
  'boris_minimal',
  'fred_euphoria',
  'acid_warehouse',
  'psy_hybrid'
];

const INFINITE_BASS_MODES: BassMode[] = [
  'fullon_gallop',
  'maup_glide',
  'boris_minimal',
  'fred_rumble',
  'hitech_fm',
  'goa_octave'
];

const INFINITE_SUBGENRES: Array<{ subgenre: PsySubgenre; label: string }> = [
  { subgenre: 'fullon', label: 'HYPERSPACE CLUB' },
  { subgenre: 'hitech', label: 'HI-TECH ODYSSEY' },
  { subgenre: 'goa', label: 'NEBULA MINIMAL' },
  { subgenre: 'darkpsy', label: 'QUANTUM WAREHOUSE' },
  { subgenre: 'forest', label: 'COSMIC RAVE' }
];

export function getStageSpec(stageIndex: number): StageThemeSpec {
  const safeIdx = Math.max(0, Math.floor(stageIndex));
  if (safeIdx < BASE_STAGES.length) {
    return { index: safeIdx, ...BASE_STAGES[safeIdx] };
  }

  const extra = safeIdx - (BASE_STAGES.length - 1);
  const bpm = Math.min(196, 176 + extra * 3);
  const rootMidi = 36 + ((safeIdx * 5) % 12);
  const useHungarian = safeIdx % 2 === 1;
  const scale = useHungarian ? HUNGARIAN_MINOR : PHRYGIAN_DOM;

  const degreeShift = (safeIdx * 3) % 7;
  const melodyDegrees = [0, 0, 1, 0, 4, 2, 1, 0, 0, 2, 4, 5, 4, 2, 1, 0].map(
    (d) => d + degreeShift
  );
  const arpDegrees = [0, 4, 7, 1, 5, 8, 2, 7, 0, 6, 4, 9, 7, 4, 2, 1].map((d) => d + (safeIdx % 3));
  const bassDegrees = [0, 7, 1, 0, 4, 7, 5, 0, 0, 7, 6, 0, 4, 7, 2, 1];

  const pal = INFINITE_PALETTES[safeIdx % INFINITE_PALETTES.length];
  const genre = INFINITE_SUBGENRES[safeIdx % INFINITE_SUBGENRES.length];
  const bgStyle = INFINITE_BG_STYLES[safeIdx % INFINITE_BG_STYLES.length];
  const synthStyle = INFINITE_SYNTH_STYLES[safeIdx % INFINITE_SYNTH_STYLES.length];
  const bassMode = INFINITE_BASS_MODES[safeIdx % INFINITE_BASS_MODES.length];
  const foldsList = [6, 8, 10, 12];
  const fmList = [2.0, 2.5, 3.0, 3.5];

  return {
    index: safeIdx,
    bpm,
    codeName: `STAGE ${String(safeIdx + 1).padStart(2, '0')}`,
    titleKo: `클럽 오디세이 섹터 ${safeIdx + 1}`,
    titleEn: `CLUB ODYSSEY ${safeIdx + 1}`,
    subgenre: genre.subgenre,
    subgenreLabel: genre.label,
    artistVibe: 'CLUB ODYSSEY',
    synthStyle,
    bassMode,
    swingMs: synthStyle === 'maup_stab' || synthStyle === 'fred_euphoria' ? 10 : 5,
    symmetryFolds: foldsList[safeIdx % foldsList.length],
    fmRatio: fmList[safeIdx % fmList.length],
    primary: pal.primary,
    secondary: pal.secondary,
    bgTop: pal.bgTop,
    bgBottom: pal.bgBottom,
    bgStyle,
    bassNotes: buildScalePattern(rootMidi - 12, scale, bassDegrees),
    chordRoots: [rootMidi, rootMidi + scale[1], rootMidi + scale[4], rootMidi + scale[3]],
    // Keep jamMelody in rich mid club register (MIDI 48..67)
    jamMelody: buildScalePattern(rootMidi + 12, scale, melodyDegrees),
    arpNotes: buildScalePattern(rootMidi + 12, scale, arpDegrees),
    cutoffBase: Math.min(2800, 2200 + extra * 60)
  };
}

function mirrorLane(lane: -1 | 0 | 1, flip: boolean): -1 | 0 | 1 {
  if (!flip || lane === 0) return lane;
  return lane === -1 ? 1 : -1;
}

/**
 * 32-beat high-pocket club choreography:
 * - Beats 0..23: Call-and-response club pockets leaving off-beat hat space (Bar 0 != Bar 2).
 * - Beats 24..30: Tension build-up into the DJ booth filter sweep.
 * - Beat 31: ALWAYS empty [] (1-beat Pre-Drop Vacuum!).
 * - Beat 0 (Stage 1+): Spawns giant 'drop' target for monumental Beat-1 Club Drop!
 * Strict Invariant: Stage 0 uses 100% downbeats; Stages 1+ pair EVERY 0.5 note with a 0 note on that beat.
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

  // Beat 31: ALWAYS 1-beat Pre-Drop Vacuum!
  if (b === 31) return [];

  // Beat 0 on Stages 1+: Beat-1 Club Drop Slam!
  if (b === 0 && stageIndex >= 1) {
    return [{ offsetInBeat: 0, kind: 'drop', lane: 0, jamMidi, chordRoot }];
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

  // Bar 3 (beats 24..30): Build-up hits into Beat 31 Vacuum
  if (barIndex === 3) {
    if (b === 24) return down('drone', -1);
    if (b === 26) return down('drone', 1);
    if (b === 28) return down('heavy', 0);
    if (b === 30) {
      return stageIndex === 0 ? down('drone', 0) : pair('drone', -1, 1);
    }
    return [];
  }

  // TIER 1: Stage 0 (126 BPM) — Mau P club pocket (100% downbeats, punchy clap spaces)
  if (stageIndex === 0) {
    if (barIndex === 0) {
      if (pb === 2) return [];
      const lanes: Array<-1 | 0 | 1> = [0, -1, 0, 1, 0, -1, 1, 0];
      return down(pb === 3 || pb === 7 ? 'heavy' : 'drone', lanes[pb]);
    }
    if (barIndex === 1) {
      if (pb === 3 || pb === 7) return [];
      return down(pb === 2 || pb === 6 ? 'heavy' : 'drone', pb % 2 === 0 ? -1 : 1);
    }
    // Bar 2: driving 4-on-floor buildup into Bar 3
    if (pb === 7) return [];
    return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', pb % 3 === 0 ? 0 : pb % 2 === 0 ? 1 : -1);
  }

  // TIER 2: Stages 1..2 (128-132 BPM — Boris & Fred UK/Minimal Pockets)
  if (stageIndex <= 2) {
    if (barIndex === 0) {
      if (pb === 2 || pb === 7) return [];
      if (pb === 5) return pair('drone', -1, 1);
      return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', pb === 1 ? -1 : 0);
    }
    if (barIndex === 1) {
      if (pb === 2 || pb === 7) return [];
      if (pb === 0 || pb === 5) return pair('drone', -1, 1);
      return down(pb === 1 || pb === 6 ? 'heavy' : 'drone', pb === 3 ? 1 : 0);
    }
    // Bar 2: "Kung - Ta-Dak-BBANG! / Ta-Dak-Ta-Dak-BBANG!"
    if (pb === 3 || pb === 7) return [];
    if (pb === 1 || pb === 4 || pb === 5) return pair('drone', -1, 1);
    return down(pb === 2 || pb === 6 ? 'heavy' : 'drone', 0);
  }

  // TIER 3: Stages 3..5 (136-144 BPM — Peak-time Club Stabs + 5-Hit Rave Runs)
  if (stageIndex <= 5) {
    if (barIndex === 0) {
      if (pb === 2 || pb === 7) return [];
      if (pb === 5) return pair('drone', -1, 1);
      return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', pb === 1 ? 1 : -1);
    }
    if (barIndex === 1) {
      if (pb === 3 || pb === 7) return [];
      if (pb === 0 || pb === 5) return pair('drone', 1, -1);
      return down(pb === 2 || pb === 6 ? 'heavy' : 'drone', 0);
    }
    // Bar 2: 5-hit Rave Drop Run on beats 16..18 + heavy finish on 22
    if (pb === 3 || pb === 7) return [];
    if (pb === 0) return pair('drone', -1, 0);
    if (pb === 1) return pair('drone', 1, 0);
    if (pb === 2) return down('heavy', 0);
    if (pb === 5) return pair('drone', -1, 1);
    return down(pb === 6 ? 'heavy' : 'drone', 0);
  }

  // TIER 4: Stages 6..10 (148-170 BPM — Hardgroove / Acid / Minimal Psy)
  if (stageIndex <= 10) {
    if (barIndex === 0) {
      if (pb === 7) return [];
      if (pb === 2 || pb === 5) return pair('drone', -1, 1);
      return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', pb % 2 === 0 ? 1 : 0);
    }
    if (barIndex === 1) {
      if (pb === 4 || pb === 7) return [];
      if (pb === 1 || pb === 5) return pair('drone', 1, -1);
      return down(pb === 2 || pb === 6 ? 'heavy' : 'drone', 0);
    }
    // Bar 2: 7-hit peak stream on beats 16..19 + breath on 20
    if (pb === 4 || pb === 7) return [];
    if (pb === 0 || pb === 2) return pair('drone', -1, 1);
    if (pb === 1) return pair('drone', 0, -1);
    if (pb === 5) return pair('drone', 1, -1);
    return down('heavy', pb === 6 ? 1 : 0);
  }

  // TIER 5: Stages 11+ (176-196 BPM — 4 rotating Master Club Drop Templates)
  const template = (stageIndex + barIndex) % 4;
  if (template === 0) {
    if (pb === 3 || pb === 7) return [];
    if (pb === 1 || pb === 4) return pair('drone', -1, 1);
    return down(pb === 2 || pb === 6 ? 'heavy' : 'drone', 0);
  }
  if (template === 1) {
    if (pb === 7) return [];
    if (pb === 1 || pb === 5) return pair('drone', 1, -1);
    return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', pb % 2 === 0 ? -1 : 1);
  }
  if (template === 2) {
    if (pb === 4 || pb === 7) return [];
    if (pb === 0 || pb === 2) return pair('drone', -1, 1);
    if (pb === 1 || pb === 5) return pair('drone', 0, -1);
    return down('heavy', pb === 6 ? 1 : 0);
  }
  if (pb === 2 || pb === 7) return [];
  if (pb === 5) return pair('heavy', -1, 1);
  return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', pb % 2 === 0 ? -1 : 1);
}

export function computePulseHeroRank(score: number, stageReached: number, maxCombo: number): string {
  if (score >= 160000 || (stageReached >= 12 && maxCombo >= 90)) return 'S+ DROP GOD';
  if (score >= 85000 || stageReached >= 7) return 'S';
  if (score >= 38000 || stageReached >= 4) return 'A';
  if (score >= 14000 || stageReached >= 2) return 'B';
  return 'C';
}
