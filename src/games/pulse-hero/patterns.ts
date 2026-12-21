import type { ClubSynthStyle, PsySubgenre, SequencedLeadVoice } from '../../core/audio';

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
  leadVoice: SequencedLeadVoice;
  patternId: number;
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
  offsetInBeat: 0 | 0.5;
  kind: EnemyKind;
  lane: -1 | 0 | 1;
  jamMidi: number;
  chordRoot: number;
}

export const BEATS_PER_STAGE = 32;

type StepToken = number | '-' | '.';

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
 * Extracts 16 distinct non-rest lead pitches (>= 48) for stage summary & chart metadata.
 */
function extractJamMelody16(leadNotes64: number[], fallbackRoot: number): number[] {
  const out: number[] = [];
  for (let b = 0; b < 16; b++) {
    const step0 = leadNotes64[b * 4];
    const step2 = leadNotes64[b * 4 + 2];
    const chosen = step0 > 0 ? step0 : step2 > 0 ? step2 : fallbackRoot;
    out.push(Math.max(48, chosen));
  }
  return out;
}

// Archetype 0: SAMURAI TECHNO (Rhythm Doctor 1-1 vibe — crisp minor-pentatonic cyber-koto call & response)
const HOOK_SAMURAI_TECHNO: StepToken[] = [
  // Beats 0..3
  0, '-', 7, '-',
  0, '-', '.', '.',
  3, '-', 0, '-',
  -2, '-', '-', '.',
  // Beats 4..7 (7th beat rests for dramatic count/echo!)
  -5, '-', 0, '-',
  0, '-', 3, '-',
  7, '-', '-', '.',
  '.', '.', '.', '.',
  // Beats 8..11
  0, '-', 5, '-',
  7, '-', '.', '.',
  3, '-', 5, '-',
  3, '-', '-', '.',
  // Beats 12..15
  5, '-', 3, '-',
  0, '-', -2, '-',
  0, '-', '-', '.',
  '.', '.', '.', '.'
];

// Archetype 1: SHADOW APPLE (Taiko Bad Apple!! — driving 8th-note minor scalar climb + octave peak)
const HOOK_SHADOW_APPLE: StepToken[] = [
  // Beats 0..3
  0, '-', 2, '-',
  3, '-', 5, '-',
  7, '-', 12, '-',
  10, '-', '-', '.',
  // Beats 4..7
  7, '-', 5, '-',
  7, '-', 3, '-',
  2, '-', '-', '.',
  '.', '.', '.', '.',
  // Beats 8..11
  0, '-', 2, '-',
  3, '-', 5, '-',
  7, '-', 8, '-',
  10, '-', '-', '.',
  // Beats 12..15
  12, '-', 10, '-',
  7, '-', 5, '-',
  3, '-', '-', '.',
  '.', '.', '.', '.'
];

// Archetype 2: MAU P TECH-HOUSE BRASS (Gritty minor club syncopation with Phrygian sting)
const HOOK_MAUP_BRASS: StepToken[] = [
  // Beats 0..3
  0, '-', 0, '-',
  3, '-', 0, '-',
  7, '-', 5, '-',
  3, '-', '-', '.',
  // Beats 4..7
  0, '-', 1, '-',
  0, '-', 3, '-',
  7, '-', '-', '.',
  '.', '.', '.', '.',
  // Beats 8..11
  0, '-', 3, '-',
  5, '-', 3, '-',
  7, '-', 10, '-',
  7, '-', '-', '.',
  // Beats 12..15
  5, '-', 3, '-',
  1, '-', 0, '-',
  0, '-', '-', '.',
  '.', '.', '.', '.'
];

// Archetype 3: BORIS BREJCHA MINIMAL PLUCK (Hypnotic octave bounce + minor 2nd/6th tension)
const HOOK_BORIS_PLUCK: StepToken[] = [
  // Beats 0..3
  0, '-', 12, '-',
  3, '-', 2, '-',
  0, '-', '.', '.',
  7, '-', '-', '.',
  // Beats 4..7
  8, '-', 7, '-',
  5, '-', 3, '-',
  2, '-', '-', '.',
  '.', '.', '.', '.',
  // Beats 8..11
  0, '-', 3, '-',
  7, '-', 10, '-',
  12, '-', 10, '-',
  7, '-', '-', '.',
  // Beats 12..15
  8, '-', 7, '-',
  3, '-', 2, '-',
  0, '-', '-', '.',
  '.', '.', '.', '.'
];

// Archetype 4: FRED AGAIN.. EUPHORIA ANTHEM (Soaring UK rave m9 supersaw melody)
const HOOK_FRED_ANTHEM: StepToken[] = [
  // Beats 0..3
  0, '-', 7, '-',
  10, '-', 7, '-',
  3, '-', 5, '-',
  7, '-', '-', '.',
  // Beats 4..7
  12, '-', 10, '-',
  7, '-', 5, '-',
  3, '-', '-', '.',
  '.', '.', '.', '.',
  // Beats 8..11
  -2, '-', 3, '-',
  7, '-', 10, '-',
  14, '-', 12, '-',
  10, '-', '-', '.',
  // Beats 12..15
  7, '-', 5, '-',
  3, '-', 2, '-',
  0, '-', '-', '.',
  '.', '.', '.', '.'
];

// Archetype 5: 303 ACID / PSY ODYSSEY (Phrygian Dominant razor rave lead)
const HOOK_ACID_PSY: StepToken[] = [
  // Beats 0..3
  0, '-', 1, '-',
  4, '-', 1, '-',
  7, '-', 5, '-',
  4, '-', 1, '-',
  // Beats 4..7
  0, '-', 7, '-',
  8, '-', 7, '-',
  12, '-', '-', '.',
  '.', '.', '.', '.',
  // Beats 8..11
  0, '-', 4, '-',
  7, '-', 8, '-',
  10, '-', 8, '-',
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
    codeName: 'STAGE 01',
    titleKo: '사무라이 테크노',
    titleEn: 'SAMURAI TECHNO',
    subgenre: 'techno',
    subgenreLabel: 'CYBER KOTO GROOVE',
    artistVibe: 'RHYTHM DOCTOR',
    synthStyle: 'maup_stab',
    leadVoice: 'samurai_tech',
    patternId: 0,
    bassMode: 'maup_glide',
    swingMs: 10,
    symmetryFolds: 6,
    fmRatio: 2.0,
    primary: '#ff3366',
    secondary: '#00f5d4',
    bgTop: '#060818',
    bgBottom: '#131636',
    bgStyle: 'grid',
    rootMidi: 69, // A4
    bassNotes: [33, 33, 33, 33, 36, 33, 31, 33, 33, 33, 40, 38, 36, 33, 31, 28],
    chordRoots: [45, 43, 41, 43],
    arpNotes: [57, 60, 64, 60, 55, 59, 62, 59, 53, 57, 60, 57, 55, 59, 64, 59],
    cutoffBase: 1450
  },
  {
    bpm: 134,
    codeName: 'STAGE 02',
    titleKo: '섀도우 애플 레이브',
    titleEn: 'SHADOW APPLE RAVE',
    subgenre: 'fullon',
    subgenreLabel: 'EURO-TECHNO DRIVE',
    artistVibe: 'BAD APPLE!!',
    synthStyle: 'psy_hybrid',
    leadVoice: 'euro_apple',
    patternId: 1,
    bassMode: 'goa_octave',
    swingMs: 4,
    symmetryFolds: 8,
    fmRatio: 2.0,
    primary: '#f43f5e',
    secondary: '#38bdf8',
    bgTop: '#0a0718',
    bgBottom: '#220f38',
    bgStyle: 'mandala',
    rootMidi: 66, // F#4
    bassNotes: [30, 42, 30, 42, 32, 44, 33, 45, 35, 47, 33, 45, 32, 44, 30, 42],
    chordRoots: [42, 44, 45, 47],
    arpNotes: [54, 57, 61, 66, 56, 59, 63, 68, 57, 61, 64, 69, 59, 63, 66, 71],
    cutoffBase: 1680
  },
  {
    bpm: 138,
    codeName: 'STAGE 03',
    titleKo: '암스테르담 애프터아워스',
    titleEn: 'AMSTERDAM AFTERHOURS',
    subgenre: 'techno',
    subgenreLabel: 'MAU P TECH-HOUSE',
    artistVibe: 'MAU P',
    synthStyle: 'maup_stab',
    leadVoice: 'maup_brass',
    patternId: 2,
    bassMode: 'maup_glide',
    swingMs: 12,
    symmetryFolds: 6,
    fmRatio: 1.5,
    primary: '#00f5d4',
    secondary: '#3b82f6',
    bgTop: '#050919',
    bgBottom: '#0d2240',
    bgStyle: 'rain',
    rootMidi: 67, // G4
    bassNotes: [31, 31, 31, 32, 31, 31, 34, 29, 31, 31, 38, 36, 34, 32, 31, 29],
    chordRoots: [43, 44, 46, 41],
    arpNotes: [55, 58, 62, 58, 56, 60, 63, 60, 58, 62, 65, 62, 53, 56, 60, 56],
    cutoffBase: 1520
  },
  {
    bpm: 142,
    codeName: 'STAGE 04',
    titleKo: '퍼플 하이테크 미니멀',
    titleEn: 'PURPLE MINIMAL',
    subgenre: 'prog_psy',
    subgenreLabel: 'BORIS HIGH-TECH MINIMAL',
    artistVibe: 'BORIS BREJCHA',
    synthStyle: 'boris_minimal',
    leadVoice: 'boris_pluck',
    patternId: 3,
    bassMode: 'boris_minimal',
    swingMs: 6,
    symmetryFolds: 10,
    fmRatio: 2.0,
    primary: '#c084fc',
    secondary: '#00f5d4',
    bgTop: '#110624',
    bgBottom: '#290d44',
    bgStyle: 'vortex',
    rootMidi: 62, // D4
    bassNotes: [26, 38, 26, 26, 29, 38, 28, 26, 26, 38, 33, 26, 34, 38, 36, 33],
    chordRoots: [38, 41, 45, 46],
    arpNotes: [50, 57, 62, 57, 53, 57, 65, 57, 55, 62, 69, 62, 58, 62, 65, 62],
    cutoffBase: 1740
  },
  {
    bpm: 145,
    codeName: 'STAGE 05',
    titleKo: '턴 온 더 라이츠',
    titleEn: 'TURN ON THE LIGHTS',
    subgenre: 'fullon',
    subgenreLabel: 'FRED AGAIN UK RAVE',
    artistVibe: 'FRED AGAIN..',
    synthStyle: 'fred_euphoria',
    leadVoice: 'fred_anthem',
    patternId: 4,
    bassMode: 'fred_rumble',
    swingMs: 11,
    symmetryFolds: 8,
    fmRatio: 2.0,
    primary: '#38bdf8',
    secondary: '#f472b6',
    bgTop: '#070f26',
    bgBottom: '#261442',
    bgStyle: 'kaleidoscope',
    rootMidi: 60, // C4
    bassNotes: [24, 24, 24, 27, 24, 24, 31, 22, 24, 27, 31, 29, 24, 22, 20, 22],
    chordRoots: [36, 44, 43, 46],
    arpNotes: [48, 55, 58, 55, 51, 58, 62, 58, 55, 62, 65, 62, 53, 60, 63, 60],
    cutoffBase: 1620
  },
  {
    bpm: 148,
    codeName: 'STAGE 06',
    titleKo: '베를린 하드그루브',
    titleEn: 'BERLIN HARDGROOVE',
    subgenre: 'techno',
    subgenreLabel: '909 WAREHOUSE TECH',
    artistVibe: 'MAU P',
    synthStyle: 'maup_stab',
    leadVoice: 'maup_brass',
    patternId: 2,
    bassMode: 'offbeat',
    swingMs: 8,
    symmetryFolds: 8,
    fmRatio: 2.5,
    primary: '#facc15',
    secondary: '#ff2e93',
    bgTop: '#1a0a07',
    bgBottom: '#391313',
    bgStyle: 'glitch',
    rootMidi: 65, // F4
    bassNotes: [29, 29, 41, 29, 32, 41, 34, 29, 29, 41, 36, 29, 39, 36, 32, 29],
    chordRoots: [41, 44, 48, 46],
    arpNotes: [53, 60, 63, 60, 56, 63, 67, 63, 60, 67, 70, 67, 58, 65, 68, 65],
    cutoffBase: 1860
  },
  {
    bpm: 152,
    codeName: 'STAGE 07',
    titleKo: '그래비티 마스크',
    titleEn: 'GRAVITY MASK',
    subgenre: 'goa',
    subgenreLabel: 'DARK MINIMAL EUPHORIA',
    artistVibe: 'BORIS BREJCHA',
    synthStyle: 'boris_minimal',
    leadVoice: 'boris_pluck',
    patternId: 3,
    bassMode: 'boris_minimal',
    swingMs: 5,
    symmetryFolds: 10,
    fmRatio: 2.5,
    primary: '#a3e635',
    secondary: '#00f5d4',
    bgTop: '#061813',
    bgBottom: '#103628',
    bgStyle: 'spores',
    rootMidi: 64, // E4
    bassNotes: [28, 40, 28, 28, 31, 40, 30, 28, 28, 40, 35, 28, 36, 40, 35, 31],
    chordRoots: [40, 48, 43, 47],
    arpNotes: [52, 59, 64, 59, 55, 62, 67, 62, 57, 64, 69, 64, 59, 66, 71, 66],
    cutoffBase: 1940
  },
  {
    bpm: 156,
    codeName: 'STAGE 08',
    titleKo: '보일러 유포리아',
    titleEn: 'BOILER EUPHORIA',
    subgenre: 'fullon',
    subgenreLabel: 'UK RAVE ANTHEM',
    artistVibe: 'FRED AGAIN..',
    synthStyle: 'fred_euphoria',
    leadVoice: 'fred_anthem',
    patternId: 4,
    bassMode: 'fred_rumble',
    swingMs: 8,
    symmetryFolds: 10,
    fmRatio: 2.0,
    primary: '#fb7185',
    secondary: '#38bdf8',
    bgTop: '#16071c',
    bgBottom: '#311340',
    bgStyle: 'mandala',
    rootMidi: 63, // Eb4
    bassNotes: [27, 27, 27, 30, 27, 27, 34, 25, 27, 30, 34, 32, 27, 25, 23, 25],
    chordRoots: [39, 47, 46, 49],
    arpNotes: [51, 58, 61, 58, 54, 61, 65, 61, 58, 65, 68, 65, 56, 63, 66, 63],
    cutoffBase: 1980
  },
  {
    bpm: 162,
    codeName: 'STAGE 09',
    titleKo: '사이버 사무라이 II',
    titleEn: 'CYBER SAMURAI II',
    subgenre: 'techno',
    subgenreLabel: 'HYPER KOTO TECHNO',
    artistVibe: 'SAMURAI II',
    synthStyle: 'acid_warehouse',
    leadVoice: 'samurai_tech',
    patternId: 0,
    bassMode: 'fullon_gallop',
    swingMs: 4,
    symmetryFolds: 12,
    fmRatio: 3.0,
    primary: '#22d3ee',
    secondary: '#ff2e93',
    bgTop: '#050b1f',
    bgBottom: '#1c1240',
    bgStyle: 'hyperspace',
    rootMidi: 71, // B4
    bassNotes: [35, 35, 47, 35, 38, 47, 40, 35, 35, 47, 42, 35, 43, 47, 40, 38],
    chordRoots: [47, 45, 43, 45],
    arpNotes: [59, 62, 66, 62, 57, 61, 64, 61, 55, 59, 62, 59, 57, 61, 66, 61],
    cutoffBase: 2150
  },
  {
    bpm: 168,
    codeName: 'STAGE 10',
    titleKo: '303 애시드 리액터',
    titleEn: '303 ACID REACTOR',
    subgenre: 'acid',
    subgenreLabel: 'PEAK ACID WAREHOUSE',
    artistVibe: 'ACID 303',
    synthStyle: 'acid_warehouse',
    leadVoice: 'acid_psy',
    patternId: 5,
    bassMode: 'goa_octave',
    swingMs: 4,
    symmetryFolds: 12,
    fmRatio: 3.0,
    primary: '#2dd4bf',
    secondary: '#facc15',
    bgTop: '#051618',
    bgBottom: '#0e322b',
    bgStyle: 'vortex',
    rootMidi: 64, // E4 Phrygian
    bassNotes: [28, 40, 29, 28, 31, 40, 34, 28, 28, 40, 33, 28, 35, 34, 31, 29],
    chordRoots: [40, 41, 46, 40],
    arpNotes: [52, 59, 64, 59, 53, 60, 65, 60, 55, 62, 67, 62, 52, 59, 64, 59],
    cutoffBase: 2280
  },
  {
    bpm: 174,
    codeName: 'STAGE 11',
    titleKo: '스페이스 다이버 싸이',
    titleEn: 'SPACE DIVER PSY',
    subgenre: 'darkpsy',
    subgenreLabel: 'HI-TECH EURO PSY',
    artistVibe: 'SHADOW PSY',
    synthStyle: 'psy_hybrid',
    leadVoice: 'euro_apple',
    patternId: 1,
    bassMode: 'fullon_gallop',
    swingMs: 4,
    symmetryFolds: 12,
    fmRatio: 3.5,
    primary: '#f472b6',
    secondary: '#22d3ee',
    bgTop: '#160722',
    bgBottom: '#0f2840',
    bgStyle: 'kaleidoscope',
    rootMidi: 68, // G#4
    bassNotes: [32, 44, 33, 32, 36, 44, 37, 32, 32, 44, 39, 32, 40, 44, 39, 36],
    chordRoots: [44, 45, 51, 44],
    arpNotes: [56, 63, 66, 63, 57, 64, 68, 64, 60, 66, 71, 66, 56, 63, 68, 63],
    cutoffBase: 2420
  },
  {
    bpm: 180,
    codeName: 'STAGE 12',
    titleKo: '오메가 리듬 오디세이',
    titleEn: 'OMEGA RHYTHM ODYSSEY',
    subgenre: 'hitech',
    subgenreLabel: 'HYPERSPACE PSY-TECHNO',
    artistVibe: 'CLUB ODYSSEY',
    synthStyle: 'acid_warehouse',
    leadVoice: 'acid_psy',
    patternId: 5,
    bassMode: 'hitech_fm',
    swingMs: 4,
    symmetryFolds: 12,
    fmRatio: 3.5,
    primary: '#fde047',
    secondary: '#00f5d4',
    bgTop: '#09091f',
    bgBottom: '#261248',
    bgStyle: 'hyperspace',
    rootMidi: 61, // C#4
    bassNotes: [25, 37, 27, 28, 31, 37, 32, 25, 25, 33, 36, 32, 31, 37, 28, 27],
    chordRoots: [37, 39, 40, 44],
    arpNotes: [49, 56, 61, 56, 50, 57, 62, 57, 52, 59, 64, 59, 49, 56, 61, 56],
    cutoffBase: 2560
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
  const leadVoice = ARCHETYPE_VOICES[patternId];
  // Rotate musical keys cleanly across stages 12..25+ in bright lead register (MIDI 57..68)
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
    codeName: `STAGE ${String(safeIdx + 1).padStart(2, '0')}`,
    titleKo: `클럽 오디세이 섹터 ${safeIdx + 1}`,
    titleEn: `CLUB ODYSSEY ${safeIdx + 1}`,
    subgenre: genre.subgenre,
    subgenreLabel: genre.label,
    artistVibe: 'CLUB ODYSSEY',
    synthStyle,
    leadVoice,
    patternId,
    bassMode,
    swingMs: 4,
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
    cutoffBase: Math.min(2850, 2400 + extra * 50)
  };
}

/**
 * Returns the sequenced lead note at any 16th-note step in a 32-beat stage,
 * guaranteed to emit an onset (> 0 MIDI) on every beat/half-beat where a target spawns.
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

  // Bar 3 Build-up (beats 24..30): rising tension synth synchronized 1:1 with build targets
  if (b >= 24 && b <= 30) {
    let buildRoot = stage.chordRoots[3] + 12;
    while (buildRoot < 56) buildRoot += 12;
    while (buildRoot > 72) buildRoot -= 12;

    if (b === 24 && s === 0) return { midi: buildRoot, holdSteps: 2, accent: true };
    if (b === 26 && s === 0) return { midi: buildRoot + 3, holdSteps: 2, accent: true };
    if (b === 28 && s === 0) return { midi: buildRoot + 7, holdSteps: 2, accent: true };
    if (b === 29 && s === 0) return { midi: buildRoot + 7, holdSteps: 2, accent: false };
    if (b === 30 && s === 0) return { midi: buildRoot + 10, holdSteps: 2, accent: true };
    if (b === 30 && s === 2 && stage.index >= 1) {
      return { midi: buildRoot + 12, holdSteps: 2, accent: true };
    }
    return null;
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

  // Energize Phrase 2 climax (beats 16..23) by lifting low/mid register an octave cleanly
  const isPhrase2 = b >= 16 && b <= 23;
  const midi = isPhrase2 && rawMidi <= 67 ? rawMidi + 12 : rawMidi;

  return {
    midi,
    holdSteps,
    accent: s === 0
  };
}

function mirrorLane(lane: -1 | 0 | 1, flip: boolean): -1 | 0 | 1 {
  if (!flip || lane === 0) return lane;
  return lane === -1 ? 1 : -1;
}

/**
 * 32-beat rhythm choreography locked 1:1 to every stage's sequenced lead melody hook:
 * - Stage 0 uses 100% downbeats so the Samurai call-and-response groove clicks immediately.
 * - Stages 1+ spawn a monumental 'drop' target on Beat 0 and pair every 0.5 KA with a 0 DON anchor.
 * - Beats 24..30 execute the DJ build-up; Beat 31 is ALWAYS empty [] (Pre-Drop Vacuum!).
 */
export function getEnemyEventsForBeat(stageIndex: number, localBeatInStage: number): EnemySpawnSpec[] {
  const stage = getStageSpec(stageIndex);
  const b = ((localBeatInStage % BEATS_PER_STAGE) + BEATS_PER_STAGE) % BEATS_PER_STAGE;
  const barIndex = Math.floor(b / 8); // 0..3
  const pb = b % 8; // 0..7
  const chordRoot = stage.chordRoots[barIndex];
  const downNote = getLeadNoteAtStep(stage, b, 0);
  const offNote = getLeadNoteAtStep(stage, b, 2);
  const jamMidi = Math.max(48, downNote ? downNote.midi : stage.jamMelody[b % stage.jamMelody.length]);
  const twinMidi = Math.max(48, offNote ? offNote.midi : jamMidi);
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

  const pid = stage.patternId;

  // ARCHETYPE 0 (Stage 0 = Samurai Techno 100% Downbeats; higher stages unlock 8th pairs!)
  if (pid === 0) {
    if (stageIndex === 0) {
      if (barIndex === 0) {
        if (pb === 7) return [];
        return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', pb % 2 === 0 ? 0 : pb === 1 ? -1 : 1);
      }
      if (barIndex === 1) {
        if (pb === 7) return [];
        return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', pb % 2 === 0 ? 0 : -1);
      }
      // Bar 2 Samurai Call-and-Response (distinct from Bar 0!)
      if (pb === 1 || pb === 7) return [];
      return down(pb === 0 || pb === 3 || pb === 6 ? 'heavy' : 'drone', 0);
    }
    // High-BPM Cyber Samurai II (pairs aligned toHOOK_SAMURAI_TECHNO 8th onsets)
    if (barIndex === 0) {
      if (pb === 7) return [];
      if (pb === 2 || pb === 5) return pair('drone', -1, 1);
      return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', 0);
    }
    if (barIndex === 1) {
      if (pb === 7) return [];
      if (pb === 0 || pb === 5) return pair('drone', 1, -1);
      return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', 0);
    }
    if (pb === 3 || pb === 7) return [];
    if (pb === 0 || pb === 2 || pb === 4 || pb === 5) return pair('drone', -1, 1);
    return down('heavy', 0);
  }

  // ARCHETYPE 1 (Shadow Apple — Taiko Extreme driving streams)
  if (pid === 1) {
    if (barIndex === 0) {
      if (pb === 7) return [];
      if (pb === 2 || pb === 5) return pair('drone', -1, 1);
      return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', 0);
    }
    if (barIndex === 1) {
      if (pb === 7) return [];
      if (pb === 0 || pb === 2 || pb === 5) return pair('drone', 1, -1);
      return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', 0);
    }
    // Bar 2: 5-hit Taiko DON-KA-DON-KA-HEAVY! + breath + 4-hit finish
    if (pb === 3 || pb === 7) return [];
    if (pb === 0 || pb === 1 || pb === 5) return pair('drone', -1, 1);
    return down(pb === 2 || pb === 6 ? 'heavy' : 'drone', 0);
  }

  // ARCHETYPE 2 (Mau P Tech-House Brass)
  if (pid === 2) {
    if (barIndex === 0) {
      if (pb === 3 || pb === 7) return [];
      if (pb === 1 || pb === 5) return pair('drone', -1, 1);
      return down(pb === 6 ? 'heavy' : 'drone', 0);
    }
    if (barIndex === 1) {
      if (pb === 7) return [];
      if (pb === 0 || pb === 2 || pb === 5) return pair('drone', 1, -1);
      return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', 0);
    }
    // Bar 2: 7-hit club stream (beats 16..19) + breath + heavy finish
    if (pb === 7) return [];
    if (pb === 0 || pb === 1 || pb === 2 || pb === 5) return pair('drone', -1, 1);
    return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', 0);
  }

  // ARCHETYPE 3 (Boris Minimal Pluck — Note pb=2 is quarter rest on s2, pb=7 is rest)
  if (pid === 3) {
    if (barIndex === 0) {
      if (pb === 4 || pb === 7) return [];
      if (pb === 1 || pb === 5) return pair('drone', -1, 1);
      return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', 0);
    }
    if (barIndex === 1) {
      if (pb === 4 || pb === 7) return [];
      if (pb === 0 || pb === 2 || pb === 5) return pair('drone', 1, -1);
      return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', 0);
    }
    // Bar 2: twin 5-hit minimal pluck runs (16..18 and 20..22)
    if (pb === 3 || pb === 7) return [];
    if (pb === 0 || pb === 1 || pb === 4 || pb === 5) return pair('drone', -1, 1);
    return down(pb === 2 || pb === 6 ? 'heavy' : 'drone', 0);
  }

  // ARCHETYPE 4 (Fred again.. UK Rave Anthem)
  if (pid === 4) {
    if (barIndex === 0) {
      if (pb === 7) return [];
      if (pb === 1 || pb === 5) return pair('drone', -1, 1);
      return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', 0);
    }
    if (barIndex === 1) {
      if (pb === 7) return [];
      if (pb === 0 || pb === 2 || pb === 5) return pair('drone', 1, -1);
      return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', 0);
    }
    // Bar 2: 7-hit euphoric stream (16..19) + breath + heavy finish
    if (pb === 7) return [];
    if (pb === 0 || pb === 1 || pb === 2 || pb === 5) return pair('drone', -1, 1);
    return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', 0);
  }

  // ARCHETYPE 5 (303 Acid / Omega Psy Odyssey)
  if (barIndex === 0) {
    if (pb === 4 || pb === 7) return [];
    if (pb === 1 || pb === 2 || pb === 5) return pair('drone', -1, 1);
    return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', 0);
  }
  if (barIndex === 1) {
    if (pb === 4 || pb === 7) return [];
    if (pb === 0 || pb === 1 || pb === 2 || pb === 5) return pair('drone', 1, -1);
    return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', 0);
  }
  // Bar 2: 7-hit acid peak stream (16..19) + 4-hit finish
  if (pb === 7) return [];
  if (pb === 0 || pb === 1 || pb === 2 || pb === 5) return pair('drone', -1, 1);
  return down(pb === 3 || pb === 6 ? 'heavy' : 'drone', 0);
}

export function computePulseHeroRank(score: number, stageReached: number, maxCombo: number): string {
  if (score >= 160000 || (stageReached >= 12 && maxCombo >= 90)) return 'S+ DROP GOD';
  if (score >= 85000 || stageReached >= 7) return 'S';
  if (score >= 38000 || stageReached >= 4) return 'A';
  if (score >= 14000 || stageReached >= 2) return 'B';
  return 'C';
}
