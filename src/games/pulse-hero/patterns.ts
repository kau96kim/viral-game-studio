import type { ClubSynthStyle, PsySubgenre, SequencedLeadVoice } from '../../core/audio';

export type EnemyKind = 'drone' | 'twin' | 'heavy' | 'drop';
export type BeatSubdivision = 0 | 0.25 | 0.5 | 0.75;
export type BassMode =
  | 'maup_glide'
  | 'boris_minimal'
  | 'fred_rumble'
  | 'offbeat'
  | 'fullon_gallop'
  | 'goa_octave'
  | 'hitech_fm';
export type BgStyle =
  | 'samurai_ecg'
  | 'monochrome_invert'
  | 'saber_tunnel'
  | 'motion_4096'
  | 'minimal_laser_cage';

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
  leadVoice: SequencedLeadVoice;
  patternId: number;
  buildId: number;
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
  leadNotes64: number[];
  jamMelody: number[];
  arpNotes: number[];
  cutoffBase: number;
}

export interface EnemySpawnSpec {
  offsetInBeat: BeatSubdivision;
  kind: EnemyKind;
  lane: -1 | 0 | 1;
  jamMidi: number;
  chordRoot: number;
}

export const BEATS_PER_STAGE = 32;

type StepToken = number | '-' | '.';

interface BuildStepSpec {
  step: 0 | 1 | 2 | 3;
  kind: EnemyKind;
  semitoneOffset: number;
}

/**
 * Expands a 64-step (16-beat, 16th-note) relative interval pattern into MIDI notes,
 * sustain ties (-1), and rests (0).
 */
function compileHook64(rootMidi: number, tokens: StepToken[]): number[] {
  const out = new Array<number>(64).fill(0);
  for (let i = 0; i < 64; i++) {
    const tok = tokens[i % tokens.length];
    if (tok === '.') {
      out[i] = 0;
    } else if (tok === '-') {
      out[i] = -1;
    } else {
      out[i] = Math.max(48, Math.min(84, rootMidi + tok));
    }
  }
  return out;
}

/**
 * Extracts 16 representative non-rest lead pitches (>= 48) per stage for stage identity & tests.
 */
function extractJamMelody16(leadNotes64: number[], fallbackRoot: number): number[] {
  const out: number[] = [];
  for (let b = 0; b < 16; b++) {
    let chosen = fallbackRoot;
    for (let s = 0; s < 4; s++) {
      const val = leadNotes64[b * 4 + s];
      if (val > 0) {
        chosen = val;
        break;
      }
    }
    out.push(Math.max(48, chosen));
  }
  return out;
}

// Archetype 0: SAMURAI TECHNO (Rhythm Doctor 1-1 vibe + Tresillo + 16th katana bursts)
const HOOK_SAMURAI_TECHNO: StepToken[] = [
  // Beats 0..3
  0, 3, 7, '-',
  0, '-', '.', '.',
  3, '-', 0, -2,
  -2, '-', -5, '.',
  // Beats 4..7
  0, '-', '-', 3,
  5, '-', 7, '-',
  10, '-', '-', '.',
  '.', '.', '.', '.',
  // Beats 8..11
  0, '-', 5, '-',
  7, '-', '.', '.',
  '.', '.', '.', '.',
  3, '-', 5, '-',
  // Beats 12..15
  3, '-', '-', '.',
  5, '-', 3, '-',
  0, '-', '-', '.',
  '.', '.', '.', '.'
];

// Archetype 1: BAD SHADOW (Bad Apple!! Beat Saber x Taiko driving minor streams)
const HOOK_SHADOW_APPLE: StepToken[] = [
  // Beats 0..3
  0, 2, 3, '-',
  3, '-', 5, '-',
  7, 10, 12, '-',
  10, '-', '-', '.',
  // Beats 4..7
  7, '-', 5, '-',
  7, 5, 3, '-',
  2, '-', '-', '.',
  '.', '.', '.', '.',
  // Beats 8..11
  0, '-', 2, 3,
  5, '-', '-', '.',
  7, '-', 8, '-',
  10, '-', 12, '-',
  // Beats 12..15
  10, '-', '-', '.',
  7, '-', 5, '-',
  3, '-', '-', '.',
  '.', '.', '.', '.'
];

// Archetype 2: AMSTERDAM LASER (Mau P Tresillo 3-3-2 tech-house brass)
const HOOK_MAUP_BRASS: StepToken[] = [
  // Beats 0..3
  0, '-', '.', 3,
  '.', '.', 0, '-',
  7, '-', '-', '.',
  5, '-', 3, '-',
  // Beats 4..7
  0, '-', 1, 3,
  0, '-', 3, '-',
  7, '-', '-', '.',
  '.', '.', '.', '.',
  // Beats 8..11
  0, '-', '.', 3,
  5, '-', 3, '-',
  7, '-', '-', '.',
  '.', '.', '.', '.',
  // Beats 12..15
  10, 7, 5, '-',
  '.', '.', 3, '-',
  0, '-', '-', '.',
  '.', '.', '.', '.'
];

// Archetype 3: 4096 VECTOR (Boris Brejcha minimal micro-snaps + delay)
const HOOK_BORIS_PLUCK: StepToken[] = [
  // Beats 0..3
  0, '-', 12, '-',
  3, 2, 0, '-',
  7, '-', 12, '-',
  10, '-', '-', '.',
  // Beats 4..7
  8, 7, '.', 5,
  3, 2, 5, '-',
  2, '-', '-', '.',
  '.', '.', '.', '.',
  // Beats 8..11
  0, '-', 3, '-',
  '.', '.', 7, '-',
  10, '-', 12, '-',
  7, '-', '-', '.',
  // Beats 12..15
  8, 7, 3, '-',
  '.', '.', '.', '.',
  0, '-', '-', '.',
  '.', '.', '.', '.'
];

// Archetype 4: SABER EUPHORIA (Beat Saber x Fred again.. UK rave anthem)
const HOOK_FRED_ANTHEM: StepToken[] = [
  // Beats 0..3
  0, 3, 7, 10,
  12, '-', 10, 7,
  7, '-', '-', '.',
  3, '-', '.', 5,
  // Beats 4..7
  7, '-', 10, '-',
  12, '-', 10, '-',
  7, '-', '-', '.',
  '.', '.', '.', '.',
  // Beats 8..11
  -2, '-', '.', 3,
  '.', '.', 7, '-',
  10, '-', 14, '-',
  12, '-', '-', '.',
  // Beats 12..15
  7, '-', 5, '-',
  3, '-', 2, '-',
  0, '-', '-', '.',
  '.', '.', '.', '.'
];

// Archetype 5: ACID OVERDRIVE (303 Acid / Psy Tresillo + alternating streams)
const HOOK_ACID_PSY: StepToken[] = [
  // Beats 0..3
  0, '-', 1, 4,
  1, '-', 4, '-',
  7, '-', 5, '-',
  4, '-', '-', '.',
  // Beats 4..7
  0, '-', 7, '-',
  8, '-', 7, '-',
  12, '-', '-', '.',
  '.', '.', '.', '.',
  // Beats 8..11
  0, '-', 4, '-',
  7, '-', '.', 8,
  '.', '.', 10, '-',
  7, '-', '-', '.',
  // Beats 12..15
  5, '-', 4, '-',
  1, '-', 4, '-',
  0, '-', '-', '.',
  '.', '.', '.', '.'
];

const HOOK_TEMPLATES: StepToken[][] = [
  HOOK_SAMURAI_TECHNO,
  HOOK_SHADOW_APPLE,
  HOOK_MAUP_BRASS,
  HOOK_BORIS_PLUCK,
  HOOK_FRED_ANTHEM,
  HOOK_ACID_PSY
];

const ARCHETYPE_VOICES: SequencedLeadVoice[] = [
  'samurai_tech',
  'euro_apple',
  'maup_brass',
  'boris_pluck',
  'fred_anthem',
  'acid_psy'
];

interface StageBlueprint {
  bpm: number;
  codeName: string;
  titleKo: string;
  titleEn: string;
  subgenre: PsySubgenre;
  subgenreLabel: string;
  artistVibe: string;
  synthStyle: ClubSynthStyle;
  leadVoice: SequencedLeadVoice;
  patternId: number;
  buildId: number;
  bassMode: BassMode;
  swingMs: number;
  symmetryFolds: number;
  fmRatio: number;
  primary: string;
  secondary: string;
  bgTop: string;
  bgBottom: string;
  bgStyle: BgStyle;
  rootMidi: number;
  bassNotes: number[];
  chordRoots: [number, number, number, number];
  arpNotes: number[];
  cutoffBase: number;
}

const STAGE_BLUEPRINTS: StageBlueprint[] = [
  {
    bpm: 128,
    codeName: '01 // SAMURAI',
    titleKo: '사무라이 테크노',
    titleEn: 'SAMURAI TECHNO',
    subgenre: 'techno',
    subgenreLabel: 'CYBER KOTO TRESILLO',
    artistVibe: 'RHYTHM DOCTOR',
    synthStyle: 'maup_stab',
    leadVoice: 'samurai_tech',
    patternId: 0,
    buildId: 0,
    bassMode: 'maup_glide',
    swingMs: 8,
    symmetryFolds: 6,
    fmRatio: 2.0,
    primary: '#ff2a5f',
    secondary: '#00f0ff',
    bgTop: '#040508',
    bgBottom: '#0a0b12',
    bgStyle: 'samurai_ecg',
    rootMidi: 69,
    bassNotes: [33, 33, 33, 33, 36, 33, 31, 33, 33, 33, 40, 38, 36, 33, 31, 28],
    chordRoots: [45, 43, 41, 43],
    arpNotes: [57, 60, 64, 60, 55, 59, 62, 59, 53, 57, 60, 57, 55, 59, 64, 59],
    cutoffBase: 1480
  },
  {
    bpm: 135,
    codeName: '02 // SHADOW APPLE',
    titleKo: '배드 섀도우',
    titleEn: 'BAD SHADOW',
    subgenre: 'fullon',
    subgenreLabel: 'MONOCHROME EURO-TECH',
    artistVibe: 'BAD APPLE // TAIKO',
    synthStyle: 'psy_hybrid',
    leadVoice: 'euro_apple',
    patternId: 1,
    buildId: 1,
    bassMode: 'goa_octave',
    swingMs: 0,
    symmetryFolds: 8,
    fmRatio: 2.0,
    primary: '#ff2a5f',
    secondary: '#00f0ff',
    bgTop: '#040406',
    bgBottom: '#09090d',
    bgStyle: 'monochrome_invert',
    rootMidi: 66,
    bassNotes: [30, 42, 30, 42, 32, 44, 33, 45, 35, 47, 33, 45, 32, 44, 30, 42],
    chordRoots: [42, 44, 45, 47],
    arpNotes: [54, 57, 61, 66, 56, 59, 63, 68, 57, 61, 64, 69, 59, 63, 66, 71],
    cutoffBase: 1700
  },
  {
    bpm: 138,
    codeName: '03 // AMSTERDAM',
    titleKo: '암스테르담 레이저',
    titleEn: 'AMSTERDAM LASER',
    subgenre: 'techno',
    subgenreLabel: '3-3-2 TECH-HOUSE',
    artistVibe: 'MAU P',
    synthStyle: 'maup_stab',
    leadVoice: 'maup_brass',
    patternId: 2,
    buildId: 2,
    bassMode: 'maup_glide',
    swingMs: 10,
    symmetryFolds: 6,
    fmRatio: 1.5,
    primary: '#00f0ff',
    secondary: '#fde047',
    bgTop: '#040508',
    bgBottom: '#08101c',
    bgStyle: 'minimal_laser_cage',
    rootMidi: 67,
    bassNotes: [31, 31, 31, 32, 31, 31, 34, 29, 31, 31, 38, 36, 34, 32, 31, 29],
    chordRoots: [43, 44, 46, 41],
    arpNotes: [55, 58, 62, 58, 56, 60, 63, 60, 58, 62, 65, 62, 53, 56, 60, 56],
    cutoffBase: 1550
  },
  {
    bpm: 142,
    codeName: '04 // 4096 VECTOR',
    titleKo: '4096 벡터 미니멀',
    titleEn: '4096 VECTOR',
    subgenre: 'prog_psy',
    subgenreLabel: 'MINIMAL VECTOR GROOVE',
    artistVibe: 'BORIS x 4096',
    synthStyle: 'boris_minimal',
    leadVoice: 'boris_pluck',
    patternId: 3,
    buildId: 3,
    bassMode: 'boris_minimal',
    swingMs: 4,
    symmetryFolds: 8,
    fmRatio: 2.0,
    primary: '#00f0ff',
    secondary: '#ff2a5f',
    bgTop: '#040508',
    bgBottom: '#0d0919',
    bgStyle: 'motion_4096',
    rootMidi: 62,
    bassNotes: [26, 38, 26, 26, 29, 38, 28, 26, 26, 38, 33, 26, 34, 38, 36, 33],
    chordRoots: [38, 41, 45, 46],
    arpNotes: [50, 57, 62, 57, 53, 57, 65, 57, 55, 62, 69, 62, 58, 62, 65, 62],
    cutoffBase: 1760
  },
  {
    bpm: 146,
    codeName: '05 // SABER TUNNEL',
    titleKo: '세이버 유포리아',
    titleEn: 'SABER EUPHORIA',
    subgenre: 'fullon',
    subgenreLabel: 'UK SABER ANTHEM',
    artistVibe: 'BEAT SABER x FRED',
    synthStyle: 'fred_euphoria',
    leadVoice: 'fred_anthem',
    patternId: 4,
    buildId: 4,
    bassMode: 'fred_rumble',
    swingMs: 8,
    symmetryFolds: 8,
    fmRatio: 2.0,
    primary: '#ff2a5f',
    secondary: '#00f0ff',
    bgTop: '#04050a',
    bgBottom: '#100c20',
    bgStyle: 'saber_tunnel',
    rootMidi: 60,
    bassNotes: [24, 24, 24, 27, 24, 24, 31, 22, 24, 27, 31, 29, 24, 22, 20, 22],
    chordRoots: [36, 44, 43, 46],
    arpNotes: [48, 55, 58, 55, 51, 58, 62, 58, 55, 62, 65, 62, 53, 60, 63, 60],
    cutoffBase: 1650
  },
  {
    bpm: 152,
    codeName: '06 // 303 REACTOR',
    titleKo: '303 애시드 오버드라이브',
    titleEn: 'ACID OVERDRIVE',
    subgenre: 'acid',
    subgenreLabel: 'ACID WAREHOUSE CAGE',
    artistVibe: 'ACID 303',
    synthStyle: 'acid_warehouse',
    leadVoice: 'acid_psy',
    patternId: 5,
    buildId: 5,
    bassMode: 'offbeat',
    swingMs: 4,
    symmetryFolds: 10,
    fmRatio: 2.5,
    primary: '#fde047',
    secondary: '#00f0ff',
    bgTop: '#040508',
    bgBottom: '#141008',
    bgStyle: 'minimal_laser_cage',
    rootMidi: 65,
    bassNotes: [29, 29, 41, 29, 32, 41, 34, 29, 29, 41, 36, 29, 39, 36, 32, 29],
    chordRoots: [41, 44, 48, 46],
    arpNotes: [53, 60, 63, 60, 56, 63, 67, 63, 60, 67, 70, 67, 58, 65, 68, 65],
    cutoffBase: 1920
  },
  {
    bpm: 156,
    codeName: '07 // CARDIO PULSE',
    titleKo: '하이테크 심전도',
    titleEn: 'CYBER CARDIO II',
    subgenre: 'goa',
    subgenreLabel: 'MINIMAL SYNCOPATION',
    artistVibe: 'BORIS BREJCHA',
    synthStyle: 'boris_minimal',
    leadVoice: 'boris_pluck',
    patternId: 3,
    buildId: 2,
    bassMode: 'boris_minimal',
    swingMs: 4,
    symmetryFolds: 10,
    fmRatio: 2.5,
    primary: '#00f0ff',
    secondary: '#ff2a5f',
    bgTop: '#040508',
    bgBottom: '#081312',
    bgStyle: 'samurai_ecg',
    rootMidi: 64,
    bassNotes: [28, 40, 28, 28, 31, 40, 30, 28, 28, 40, 35, 28, 36, 40, 35, 31],
    chordRoots: [40, 48, 43, 47],
    arpNotes: [52, 59, 64, 59, 55, 62, 67, 62, 57, 64, 69, 64, 59, 66, 71, 66],
    cutoffBase: 2020
  },
  {
    bpm: 160,
    codeName: '08 // MONOCHROME II',
    titleKo: '섀도우 반전 트립',
    titleEn: 'INVERT EUPHORIA',
    subgenre: 'darkpsy',
    subgenreLabel: 'FAST UK RAVE',
    artistVibe: 'FRED AGAIN..',
    synthStyle: 'fred_euphoria',
    leadVoice: 'fred_anthem',
    patternId: 4,
    buildId: 0,
    bassMode: 'fred_rumble',
    swingMs: 6,
    symmetryFolds: 10,
    fmRatio: 2.5,
    primary: '#f8fafc',
    secondary: '#ff2a5f',
    bgTop: '#040406',
    bgBottom: '#0b0b10',
    bgStyle: 'monochrome_invert',
    rootMidi: 63,
    bassNotes: [27, 27, 27, 30, 27, 27, 34, 25, 27, 30, 34, 32, 27, 25, 23, 25],
    chordRoots: [39, 47, 46, 49],
    arpNotes: [51, 58, 61, 58, 54, 61, 65, 61, 58, 65, 68, 65, 56, 63, 66, 63],
    cutoffBase: 2080
  },
  {
    bpm: 164,
    codeName: '09 // HYPER KOTO',
    titleKo: '사이버 사무라이 II',
    titleEn: 'CYBER SAMURAI II',
    subgenre: 'techno',
    subgenreLabel: 'KATANA TECHNO 164',
    artistVibe: 'SAMURAI II',
    synthStyle: 'acid_warehouse',
    leadVoice: 'samurai_tech',
    patternId: 0,
    buildId: 4,
    bassMode: 'fullon_gallop',
    swingMs: 0,
    symmetryFolds: 12,
    fmRatio: 3.0,
    primary: '#ff2a5f',
    secondary: '#00f0ff',
    bgTop: '#040509',
    bgBottom: '#140814',
    bgStyle: 'saber_tunnel',
    rootMidi: 71,
    bassNotes: [35, 35, 47, 35, 38, 47, 40, 35, 35, 47, 42, 35, 43, 47, 40, 38],
    chordRoots: [47, 45, 43, 45],
    arpNotes: [59, 62, 66, 62, 57, 61, 64, 61, 55, 59, 62, 59, 57, 61, 66, 61],
    cutoffBase: 2180
  },
  {
    bpm: 168,
    codeName: '10 // MOTION MATRIX',
    titleKo: '모션 매트릭스 168',
    titleEn: 'MOTION MATRIX',
    subgenre: 'hitech',
    subgenreLabel: 'VECTOR HARDGROOVE',
    artistVibe: 'MAU P // 4096',
    synthStyle: 'maup_stab',
    leadVoice: 'maup_brass',
    patternId: 2,
    buildId: 5,
    bassMode: 'goa_octave',
    swingMs: 4,
    symmetryFolds: 12,
    fmRatio: 3.0,
    primary: '#00f0ff',
    secondary: '#fde047',
    bgTop: '#040508',
    bgBottom: '#08141c',
    bgStyle: 'motion_4096',
    rootMidi: 68,
    bassNotes: [32, 44, 33, 32, 36, 44, 37, 32, 32, 44, 39, 32, 40, 44, 39, 36],
    chordRoots: [44, 45, 51, 44],
    arpNotes: [56, 63, 66, 63, 57, 64, 68, 64, 60, 66, 71, 66, 56, 63, 68, 63],
    cutoffBase: 2300
  },
  {
    bpm: 174,
    codeName: '11 // ECLIPSE',
    titleKo: '이클립스 싸이 레이브',
    titleEn: 'ECLIPSE PSY DRIVE',
    subgenre: 'forest',
    subgenreLabel: 'HI-TECH EURO PSY',
    artistVibe: 'BAD APPLE PSY',
    synthStyle: 'psy_hybrid',
    leadVoice: 'euro_apple',
    patternId: 1,
    buildId: 3,
    bassMode: 'fullon_gallop',
    swingMs: 0,
    symmetryFolds: 12,
    fmRatio: 3.5,
    primary: '#ff2a5f',
    secondary: '#f8fafc',
    bgTop: '#040406',
    bgBottom: '#140814',
    bgStyle: 'minimal_laser_cage',
    rootMidi: 64,
    bassNotes: [28, 40, 29, 28, 31, 40, 34, 28, 28, 40, 33, 28, 35, 34, 31, 29],
    chordRoots: [40, 41, 46, 40],
    arpNotes: [52, 59, 64, 59, 53, 60, 65, 60, 55, 62, 67, 62, 52, 59, 64, 59],
    cutoffBase: 2440
  },
  {
    bpm: 180,
    codeName: '12 // OMEGA VOID',
    titleKo: '오메가 보이드 180',
    titleEn: 'OMEGA VOID',
    subgenre: 'hitech',
    subgenreLabel: 'HYPERSPACE SABER',
    artistVibe: 'CLUB ODYSSEY',
    synthStyle: 'acid_warehouse',
    leadVoice: 'acid_psy',
    patternId: 5,
    buildId: 1,
    bassMode: 'hitech_fm',
    swingMs: 0,
    symmetryFolds: 12,
    fmRatio: 3.5,
    primary: '#fde047',
    secondary: '#ff2a5f',
    bgTop: '#040508',
    bgBottom: '#120816',
    bgStyle: 'saber_tunnel',
    rootMidi: 61,
    bassNotes: [25, 37, 27, 28, 31, 37, 32, 25, 25, 33, 36, 32, 31, 37, 28, 27],
    chordRoots: [37, 39, 40, 44],
    arpNotes: [49, 56, 61, 56, 50, 57, 62, 57, 52, 59, 64, 59, 49, 56, 61, 56],
    cutoffBase: 2580
  }
];

const INFINITE_PALETTES: Array<{ primary: string; secondary: string; bgTop: string; bgBottom: string }> = [
  { primary: '#ff2a5f', secondary: '#00f0ff', bgTop: '#040508', bgBottom: '#0c0b16' },
  { primary: '#00f0ff', secondary: '#fde047', bgTop: '#040508', bgBottom: '#08131a' },
  { primary: '#f8fafc', secondary: '#ff2a5f', bgTop: '#040406', bgBottom: '#0d0b12' },
  { primary: '#fde047', secondary: '#00f0ff', bgTop: '#040508', bgBottom: '#11100a' },
  { primary: '#ff2a5f', secondary: '#f8fafc', bgTop: '#040508', bgBottom: '#140812' },
  { primary: '#38bdf8', secondary: '#ff2a5f', bgTop: '#040508', bgBottom: '#08101c' }
];

const INFINITE_BG_STYLES: BgStyle[] = [
  'samurai_ecg',
  'monochrome_invert',
  'saber_tunnel',
  'motion_4096',
  'minimal_laser_cage'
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
  { subgenre: 'fullon', label: 'HYPERSPACE SABER' },
  { subgenre: 'hitech', label: 'HI-TECH VECTOR' },
  { subgenre: 'goa', label: 'MONOCHROME MINIMAL' },
  { subgenre: 'darkpsy', label: 'LASER WAREHOUSE' },
  { subgenre: 'forest', label: 'ACID ODYSSEY' }
];

export function getStageSpec(stageIndex: number): StageThemeSpec {
  const safeIdx = Math.max(0, Math.floor(stageIndex));
  if (safeIdx < STAGE_BLUEPRINTS.length) {
    const bp = STAGE_BLUEPRINTS[safeIdx];
    const leadNotes64 = compileHook64(bp.rootMidi, HOOK_TEMPLATES[bp.patternId % HOOK_TEMPLATES.length]);
    return {
      index: safeIdx,
      bpm: bp.bpm,
      codeName: bp.codeName,
      titleKo: bp.titleKo,
      titleEn: bp.titleEn,
      subgenre: bp.subgenre,
      subgenreLabel: bp.subgenreLabel,
      artistVibe: bp.artistVibe,
      synthStyle: bp.synthStyle,
      leadVoice: bp.leadVoice,
      patternId: bp.patternId,
      buildId: bp.buildId,
      bassMode: bp.bassMode,
      swingMs: bp.swingMs,
      symmetryFolds: bp.symmetryFolds,
      fmRatio: bp.fmRatio,
      primary: bp.primary,
      secondary: bp.secondary,
      bgTop: bp.bgTop,
      bgBottom: bp.bgBottom,
      bgStyle: bp.bgStyle,
      bassNotes: bp.bassNotes,
      chordRoots: bp.chordRoots,
      leadNotes64,
      jamMelody: extractJamMelody16(leadNotes64, bp.rootMidi),
      arpNotes: bp.arpNotes,
      cutoffBase: bp.cutoffBase
    };
  }

  const extra = safeIdx - (STAGE_BLUEPRINTS.length - 1);
  const bpm = Math.min(196, 180 + extra * 2);
  const patternId = safeIdx % HOOK_TEMPLATES.length;
  const buildId = (safeIdx * 5) % 6;
  const leadVoice = ARCHETYPE_VOICES[patternId];
  const rootMidi = 57 + ((safeIdx * 5) % 12);
  const bassRoot = rootMidi - 36;
  const leadNotes64 = compileHook64(rootMidi, HOOK_TEMPLATES[patternId]);

  const bassIntervals = [0, 12, 1, 0, 5, 12, 7, 0, 0, 12, 8, 0, 10, 12, 7, 3];
  const arpIntervals = [0, 3, 7, 12, 1, 5, 8, 13, 3, 7, 10, 15, 0, 5, 7, 12];
  const bassNotes = bassIntervals.map((iv) => bassRoot + iv);
  const arpNotes = arpIntervals.map((iv) => rootMidi - 12 + iv);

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
    codeName: `${String(safeIdx + 1).padStart(2, '0')} // SECTOR ${safeIdx + 1}`,
    titleKo: `보이드 섹터 ${safeIdx + 1}`,
    titleEn: `VOID SECTOR ${safeIdx + 1}`,
    subgenre: genre.subgenre,
    subgenreLabel: genre.label,
    artistVibe: 'VOID ODYSSEY',
    synthStyle,
    leadVoice,
    patternId,
    buildId,
    bassMode,
    swingMs: 0,
    symmetryFolds: foldsList[safeIdx % foldsList.length],
    fmRatio: fmList[safeIdx % fmList.length],
    primary: pal.primary,
    secondary: pal.secondary,
    bgTop: pal.bgTop,
    bgBottom: pal.bgBottom,
    bgStyle,
    bassNotes,
    chordRoots: [bassRoot + 12, bassRoot + 13, bassRoot + 17, bassRoot + 15],
    leadNotes64,
    jamMelody: extractJamMelody16(leadNotes64, rootMidi),
    arpNotes,
    cutoffBase: Math.min(2850, 2440 + extra * 50)
  };
}

/**
 * Single source of truth for all 6 unique Bar-3 (beats 24..30) Pre-Drop Build choreographies.
 * Beat 31 is always silent Pre-Drop Vacuum ([]).
 */
function getBuildSteps(buildId: number, beat: number, bpm: number): BuildStepSpec[] {
  const bId = ((buildId % 6) + 6) % 6;

  if (bId === 0) {
    // Build 0: Samurai Heartbeat Freeze (30..31 total blackout hold into Beat-1 Drop!)
    if (beat === 24) return [{ step: 0, kind: 'drone', semitoneOffset: 0 }];
    if (beat === 25) return [{ step: 0, kind: 'drone', semitoneOffset: 0 }];
    if (beat === 26) return [{ step: 0, kind: 'drone', semitoneOffset: 3 }];
    if (beat === 27) return [{ step: 0, kind: 'twin', semitoneOffset: 5 }];
    if (beat === 28) {
      return [
        { step: 0, kind: 'drone', semitoneOffset: 7 },
        { step: 2, kind: 'twin', semitoneOffset: 10 }
      ];
    }
    if (beat === 29) return [{ step: 0, kind: 'heavy', semitoneOffset: 12 }];
    return [];
  }

  if (bId === 1) {
    // Build 1: Accelerating Snare Crescendo
    if (beat === 24) return [{ step: 0, kind: 'drone', semitoneOffset: 0 }];
    if (beat === 26) return [{ step: 0, kind: 'drone', semitoneOffset: 3 }];
    if (beat === 28) {
      return [
        { step: 0, kind: 'drone', semitoneOffset: 5 },
        { step: 2, kind: 'twin', semitoneOffset: 7 }
      ];
    }
    if (beat === 29) {
      return [
        { step: 0, kind: 'drone', semitoneOffset: 7 },
        { step: 2, kind: 'twin', semitoneOffset: 10 }
      ];
    }
    if (beat === 30) {
      if (bpm < 158) {
        return [
          { step: 0, kind: 'drone', semitoneOffset: 10 },
          { step: 1, kind: 'twin', semitoneOffset: 11 },
          { step: 2, kind: 'heavy', semitoneOffset: 12 }
        ];
      }
      return [
        { step: 0, kind: 'drone', semitoneOffset: 10 },
        { step: 2, kind: 'heavy', semitoneOffset: 12 }
      ];
    }
    return [];
  }

  if (bId === 2) {
    // Build 2: Tresillo Brass Stutter
    if (beat === 24) {
      return [
        { step: 0, kind: 'heavy', semitoneOffset: 0 },
        { step: 3, kind: 'twin', semitoneOffset: 3 }
      ];
    }
    if (beat === 25) return [{ step: 2, kind: 'drone', semitoneOffset: 5 }];
    if (beat === 27) return [{ step: 0, kind: 'heavy', semitoneOffset: 7 }];
    if (beat === 28) {
      return [
        { step: 0, kind: 'drone', semitoneOffset: 7 },
        { step: 3, kind: 'twin', semitoneOffset: 10 }
      ];
    }
    if (beat === 29) return [{ step: 2, kind: 'drone', semitoneOffset: 10 }];
    if (beat === 30) return [{ step: 0, kind: 'heavy', semitoneOffset: 12 }];
    return [];
  }

  if (bId === 3) {
    // Build 3: Minimal Ping-Pong Off-Beat Build
    if (beat === 24) {
      return [
        { step: 0, kind: 'drone', semitoneOffset: 0 },
        { step: 2, kind: 'twin', semitoneOffset: 12 }
      ];
    }
    if (beat === 26) {
      return [
        { step: 0, kind: 'drone', semitoneOffset: 3 },
        { step: 2, kind: 'twin', semitoneOffset: 15 }
      ];
    }
    if (beat === 27) return [{ step: 0, kind: 'heavy', semitoneOffset: 7 }];
    if (beat === 28) return [{ step: 2, kind: 'twin', semitoneOffset: 10 }];
    if (beat === 29) {
      return [
        { step: 0, kind: 'drone', semitoneOffset: 7 },
        { step: 2, kind: 'twin', semitoneOffset: 12 }
      ];
    }
    if (beat === 30) {
      return [
        { step: 0, kind: 'drone', semitoneOffset: 10 },
        { step: 2, kind: 'heavy', semitoneOffset: 15 }
      ];
    }
    return [];
  }

  if (bId === 4) {
    // Build 4: Beat Saber Anthem Chopper
    if (beat === 24) return [{ step: 0, kind: 'heavy', semitoneOffset: 0 }];
    if (beat === 25) return [{ step: 0, kind: 'drone', semitoneOffset: 3 }];
    if (beat === 26) return [{ step: 0, kind: 'heavy', semitoneOffset: 5 }];
    if (beat === 27) return [{ step: 0, kind: 'drone', semitoneOffset: 7 }];
    if (beat === 28) {
      return [
        { step: 0, kind: 'drone', semitoneOffset: 7 },
        { step: 2, kind: 'twin', semitoneOffset: 10 }
      ];
    }
    if (beat === 29) {
      return [
        { step: 0, kind: 'drone', semitoneOffset: 10 },
        { step: 2, kind: 'twin', semitoneOffset: 12 }
      ];
    }
    if (beat === 30) return [{ step: 0, kind: 'heavy', semitoneOffset: 14 }];
    return [];
  }

  // Build 5: 303 Acid Gatling Riser
  if (beat === 24) {
    return [
      { step: 0, kind: 'drone', semitoneOffset: 0 },
      { step: 3, kind: 'twin', semitoneOffset: 1 }
    ];
  }
  if (beat === 25) return [{ step: 2, kind: 'heavy', semitoneOffset: 4 }];
  if (beat === 27) {
    return [
      { step: 0, kind: 'drone', semitoneOffset: 7 },
      { step: 3, kind: 'twin', semitoneOffset: 8 }
    ];
  }
  if (beat === 28) return [{ step: 2, kind: 'heavy', semitoneOffset: 10 }];
  if (beat === 29) return [{ step: 2, kind: 'twin', semitoneOffset: 12 }];
  if (beat === 30) {
    return [
      { step: 0, kind: 'drone', semitoneOffset: 12 },
      { step: 2, kind: 'heavy', semitoneOffset: 13 }
    ];
  }
  return [];
}

/**
 * Returns the sequenced lead note at any 16th-note step in a 32-beat stage,
 * guaranteed to emit an onset (> 0 MIDI) on every beat/16th subdivision where a target spawns.
 */
export function getLeadNoteAtStep(
  stage: StageThemeSpec,
  localBeat: number,
  stepInBeat: number
): { midi: number; holdSteps: number; accent: boolean } | null {
  const b = ((localBeat % BEATS_PER_STAGE) + BEATS_PER_STAGE) % BEATS_PER_STAGE;
  const s = ((stepInBeat % 4) + 4) % 4;

  // Pre-Drop Vacuum on Beat 31: total melodic silence before Beat 0 Drop!
  if (b === 31) return null;

  // Bar 3 Build-up (beats 24..30): read directly from stage's buildId choreography!
  if (b >= 24 && b <= 30) {
    let buildRoot = stage.chordRoots[3] + 12;
    while (buildRoot < 56) buildRoot += 12;
    while (buildRoot > 70) buildRoot -= 12;

    const specs = getBuildSteps(stage.buildId, b, stage.bpm);
    const match = specs.find((sp) => sp.step === s);
    if (!match) return null;
    return {
      midi: Math.max(48, Math.min(84, buildRoot + match.semitoneOffset)),
      holdSteps: match.kind === 'heavy' ? 2 : 1,
      accent: s === 0 || match.kind === 'heavy'
    };
  }

  // Phrases 1 & 2 (beats 0..23): index into 64-step (16-beat) hook
  const idx64 = ((b % 16) * 4 + s) % 64;
  const rawMidi = stage.leadNotes64[idx64];
  if (rawMidi <= 0) return null;

  let holdSteps = 1;
  for (let k = idx64 + 1; k < Math.min(64, idx64 + 8); k++) {
    if (stage.leadNotes64[k] === -1) {
      holdSteps += 1;
    } else {
      break;
    }
  }

  const isPhrase2 = b >= 16 && b <= 23;
  const midi = isPhrase2 && rawMidi <= 67 ? rawMidi + 12 : rawMidi;

  return {
    midi,
    holdSteps,
    accent: s === 0
  };
}

interface RawEventSpec {
  step: 0 | 1 | 2 | 3;
  kind: EnemyKind;
}

/**
 * 32-beat syncopated rhythm choreography (16th-note subdivisions, Tresillo grooves,
 * Katana bursts, and 6 distinct Pre-Drop Builds) locked 1:1 to each stage's lead hook.
 */
export function getEnemyEventsForBeat(stageIndex: number, localBeatInStage: number): EnemySpawnSpec[] {
  const stage = getStageSpec(stageIndex);
  const b = ((localBeatInStage % BEATS_PER_STAGE) + BEATS_PER_STAGE) % BEATS_PER_STAGE;
  const barIndex = Math.floor(b / 8); // 0..3
  const pb = b % 8; // 0..7
  const chordRoot = stage.chordRoots[barIndex];
  const highBpm = stage.bpm >= 158;

  // Beat 31: ALWAYS 1-beat Pre-Drop Vacuum!
  if (b === 31) return [];

  const toSpawnSpecs = (rawList: RawEventSpec[]): EnemySpawnSpec[] => {
    const out: EnemySpawnSpec[] = [];
    for (let i = 0; i < rawList.length; i++) {
      const item = rawList[i];
      const offsetInBeat = (item.step * 0.25) as BeatSubdivision;
      const lead = getLeadNoteAtStep(stage, b, item.step);
      const jamMidi = Math.max(48, lead ? lead.midi : stage.jamMelody[b % stage.jamMelody.length]);
      let lane: -1 | 0 | 1 = 0;
      if (item.kind !== 'heavy' && item.kind !== 'drop' && item.step !== 0) {
        lane = item.step === 2 ? -1 : 1;
        if (i > 0 && out[i - 1].lane === -1) lane = 1;
      }
      out.push({
        offsetInBeat,
        kind: item.kind,
        lane,
        jamMidi,
        chordRoot
      });
    }
    return out;
  };

  // Beat 0 on Stages 1+: Beat-1 Drop Detonation!
  if (b === 0 && stageIndex >= 1) {
    return toSpawnSpecs([{ step: 0, kind: 'drop' }]);
  }

  // Bar 3 (beats 24..30): 6 Unique Stage-Specific Pre-Drop Builds!
  if (barIndex === 3) {
    const buildSpecs = getBuildSteps(stage.buildId, b, stage.bpm);
    return toSpawnSpecs(buildSpecs.map((sp) => ({ step: sp.step, kind: sp.kind })));
  }

  const pid = stage.patternId;

  // ARCHETYPE 0: SAMURAI TECHNO (Tresillo + Katana 16th Bursts + 7th-beat freeze)
  if (pid === 0) {
    if (barIndex === 0) {
      if (pb === 0) return toSpawnSpecs([{ step: 0, kind: 'drone' }]);
      if (pb === 1) return toSpawnSpecs([{ step: 0, kind: 'drone' }]);
      if (pb === 2) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 3) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      if (pb === 4) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 3, kind: 'twin' }]);
      if (pb === 5) return toSpawnSpecs([{ step: 2, kind: 'drone' }]);
      if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      return [];
    }
    if (barIndex === 1) {
      if (pb === 0) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 1) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      if (pb === 2) return [];
      if (pb === 3) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 4) return toSpawnSpecs([{ step: 0, kind: 'drone' }]);
      if (pb === 5) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      return [];
    }
    // Bar 2: Katana 16th Burst + Tresillo answer
    if (pb === 0) {
      return toSpawnSpecs(
        highBpm
          ? [{ step: 0, kind: 'drone' }, { step: 2, kind: 'drone' }]
          : [{ step: 0, kind: 'drone' }, { step: 1, kind: 'twin' }, { step: 2, kind: 'drone' }]
      );
    }
    if (pb === 1) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
    if (pb === 2) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 3, kind: 'twin' }]);
    if (pb === 3) return toSpawnSpecs([{ step: 2, kind: 'drone' }]);
    if (pb === 4) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
    if (pb === 5) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
    if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
    return [];
  }

  // ARCHETYPE 1: BAD SHADOW (Bad Apple!! x Taiko gallops & clusters)
  if (pid === 1) {
    if (barIndex === 0) {
      if (pb === 1) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 2) {
        return toSpawnSpecs(
          highBpm
            ? [{ step: 0, kind: 'drone' }, { step: 2, kind: 'drone' }]
            : [{ step: 0, kind: 'drone' }, { step: 1, kind: 'twin' }, { step: 2, kind: 'drone' }]
        );
      }
      if (pb === 3) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      if (pb === 4) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 5) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      return [];
    }
    if (barIndex === 1) {
      if (pb === 0) {
        return toSpawnSpecs(
          highBpm
            ? [{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]
            : [{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }, { step: 3, kind: 'twin' }]
        );
      }
      if (pb === 1) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      if (pb === 2) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 3) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 4) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      if (pb === 5) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      return [];
    }
    // Bar 2: Twin Taiko clusters
    if (pb === 0) {
      return toSpawnSpecs(
        highBpm
          ? [{ step: 0, kind: 'drone' }, { step: 2, kind: 'drone' }]
          : [{ step: 0, kind: 'drone' }, { step: 1, kind: 'twin' }, { step: 2, kind: 'drone' }]
      );
    }
    if (pb === 1) return toSpawnSpecs([{ step: 2, kind: 'twin' }]);
    if (pb === 2) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
    if (pb === 4) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
    if (pb === 5) {
      return toSpawnSpecs(
        highBpm
          ? [{ step: 0, kind: 'drone' }, { step: 2, kind: 'drone' }]
          : [{ step: 0, kind: 'drone' }, { step: 1, kind: 'twin' }, { step: 2, kind: 'drone' }]
      );
    }
    if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
    return [];
  }

  // ARCHETYPE 2: AMSTERDAM LASER (Mau P Tresillo 3-3-2 club pocket)
  if (pid === 2) {
    if (barIndex === 0) {
      // beat 0 already spawned 'drop'; add .75 KA if Stage > 0 or Tresillo flow on beats 0..3
      if (pb === 1) return toSpawnSpecs([{ step: 2, kind: 'drone' }]);
      if (pb === 2) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      if (pb === 3) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 4) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 3, kind: 'twin' }]);
      if (pb === 5) return toSpawnSpecs([{ step: 2, kind: 'drone' }]);
      if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      return [];
    }
    if (barIndex === 1) {
      if (pb === 0) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 3, kind: 'twin' }]);
      if (pb === 1) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 2) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      if (pb === 4) {
        return toSpawnSpecs(
          highBpm
            ? [{ step: 0, kind: 'drone' }, { step: 2, kind: 'drone' }]
            : [{ step: 0, kind: 'drone' }, { step: 1, kind: 'twin' }, { step: 2, kind: 'drone' }]
        );
      }
      if (pb === 5) return toSpawnSpecs([{ step: 2, kind: 'twin' }]);
      if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      return [];
    }
    // Bar 2: Double Tresillo -> 5-hit rush
    if (pb === 0) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 3, kind: 'twin' }]);
    if (pb === 1) return toSpawnSpecs([{ step: 2, kind: 'drone' }]);
    if (pb === 2) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
    if (pb === 4) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
    if (pb === 5) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
    if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
    return [];
  }

  // ARCHETYPE 3: 4096 VECTOR (Reverse-gallop minimal micro-snaps)
  if (pid === 3) {
    if (barIndex === 0) {
      if (pb === 1) return toSpawnSpecs([{ step: 2, kind: 'twin' }]);
      if (pb === 2) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 3) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      if (pb === 4) {
        return toSpawnSpecs(
          highBpm ? [{ step: 0, kind: 'drone' }] : [{ step: 0, kind: 'drone' }, { step: 1, kind: 'twin' }]
        );
      }
      if (pb === 5) {
        return toSpawnSpecs(
          highBpm ? [{ step: 0, kind: 'drone' }] : [{ step: 0, kind: 'drone' }, { step: 1, kind: 'twin' }]
        );
      }
      if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      return [];
    }
    if (barIndex === 1) {
      if (pb === 0) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 1) return toSpawnSpecs([{ step: 2, kind: 'twin' }]);
      if (pb === 2) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 3) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      if (pb === 4) {
        return toSpawnSpecs(
          highBpm
            ? [{ step: 0, kind: 'drone' }, { step: 2, kind: 'drone' }]
            : [{ step: 0, kind: 'drone' }, { step: 1, kind: 'twin' }, { step: 2, kind: 'drone' }]
        );
      }
      if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      return [];
    }
    // Bar 2
    if (pb === 0) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
    if (pb === 1) {
      return toSpawnSpecs(
        highBpm
          ? [{ step: 0, kind: 'drone' }, { step: 2, kind: 'drone' }]
          : [{ step: 0, kind: 'drone' }, { step: 1, kind: 'twin' }, { step: 2, kind: 'drone' }]
      );
    }
    if (pb === 2) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
    if (pb === 4) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 3, kind: 'twin' }]);
    if (pb === 5) return toSpawnSpecs([{ step: 2, kind: 'drone' }]);
    if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
    return [];
  }

  // ARCHETYPE 4: SABER EUPHORIA (Gallops + Climax 16th/8th saber bursts)
  if (pid === 4) {
    if (barIndex === 0) {
      if (pb === 1) {
        return toSpawnSpecs(
          highBpm
            ? [{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]
            : [{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }, { step: 3, kind: 'twin' }]
        );
      }
      if (pb === 2) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      if (pb === 4) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 5) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      return [];
    }
    if (barIndex === 1) {
      if (pb === 0) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 3, kind: 'twin' }]);
      if (pb === 1) return toSpawnSpecs([{ step: 2, kind: 'drone' }]);
      if (pb === 2) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 3) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      if (pb === 4) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 5) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
      if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
      return [];
    }
    // Bar 2: Climax saber burst
    if (pb === 0) {
      return toSpawnSpecs(
        highBpm
          ? [{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]
          : [
              { step: 0, kind: 'drone' },
              { step: 1, kind: 'twin' },
              { step: 2, kind: 'drone' },
              { step: 3, kind: 'twin' }
            ]
      );
    }
    if (pb === 1) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
    if (pb === 3) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 3, kind: 'twin' }]);
    if (pb === 4) return toSpawnSpecs([{ step: 2, kind: 'drone' }]);
    if (pb === 5) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
    if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
    return [];
  }

  // ARCHETYPE 5: ACID OVERDRIVE (Fast playable Tresillo + alternating 8th streams)
  if (barIndex === 0) {
    if (pb === 1) return toSpawnSpecs([{ step: 2, kind: 'drone' }]);
    if (pb === 2) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
    if (pb === 3) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
    if (pb === 4) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
    if (pb === 5) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
    if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
    return [];
  }
  if (barIndex === 1) {
    if (pb === 0) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
    if (pb === 1) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 3, kind: 'twin' }]);
    if (pb === 2) return toSpawnSpecs([{ step: 2, kind: 'drone' }]);
    if (pb === 3) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
    if (pb === 4) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
    if (pb === 5) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
    if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
    return [];
  }
  // Bar 2
  if (pb === 0) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
  if (pb === 1) return toSpawnSpecs([{ step: 2, kind: 'drone' }]);
  if (pb === 2) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
  if (pb === 3) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
  if (pb === 4) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
  if (pb === 5) return toSpawnSpecs([{ step: 0, kind: 'drone' }, { step: 2, kind: 'twin' }]);
  if (pb === 6) return toSpawnSpecs([{ step: 0, kind: 'heavy' }]);
  return [];
}

export function computePulseHeroRank(score: number, stageReached: number, maxCombo: number): string {
  if (score >= 160000 || (stageReached >= 12 && maxCombo >= 90)) return 'S+ DROP GOD';
  if (score >= 85000 || stageReached >= 7) return 'S';
  if (score >= 38000 || stageReached >= 4) return 'A';
  if (score >= 14000 || stageReached >= 2) return 'B';
  return 'C';
}
