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
export type DrumGrooveStyle =
  | 'tech_house'
  | 'minimal_tech'
  | 'uk_garage_break'
  | 'broken_techno'
  | 'hardgroove_acid';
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
  drumGroove: DrumGrooveStyle;
  difficultyTier: 1 | 2 | 3 | 4 | 5;
  leadBeats: number;
  greatWindowMs: number;
  patternId: number;
  buildId: number;
  transitionId: number;
  bassMode: BassMode;
  bassMask16: number[];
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
  leadNotes128: number[];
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

interface ChartHitCell {
  step: 0 | 1 | 2 | 3;
  kind: EnemyKind;
  semitone: number;
  holdSteps?: number;
}

interface GhostNoteCell {
  step: 0 | 1 | 2 | 3;
  semitone: number;
  holdSteps?: number;
}

interface BeatArrangement {
  hits: ChartHitCell[];
  ghosts?: GhostNoteCell[];
}

// Sparse rhythmic bass masks (0 = rest/pocket, 1 = groove note, 2 = accented glide/stab)
const BASS_MASKS: Record<DrumGrooveStyle, number[]> = {
  // Mau P style bouncy offbeat + syncopated pocket
  tech_house: [0, 0, 2, 1, 0, 1, 2, 0, 0, 0, 2, 1, 0, 1, 0, 2],
  // Boris Brejcha spacious minimal call-and-echo
  minimal_tech: [0, 0, 2, 0, 0, 1, 2, 0, 0, 1, 2, 0, 0, 0, 2, 1],
  // Fred again.. UK garage 2-step sub + Reese tail
  uk_garage_break: [2, 0, 0, 1, 0, 0, 2, 0, 0, 1, 0, 0, 2, 0, 1, 0],
  // Rumble dub-techno sub knocks
  broken_techno: [2, 0, 0, 0, 0, 0, 2, 1, 0, 0, 0, 2, 0, 1, 0, 0],
  // Berlin hardgroove / 303 rolling momentum
  hardgroove_acid: [0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 0, 2, 1, 2]
};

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
  drumGroove: DrumGrooveStyle;
  transitionId: number;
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
    bpm: 124,
    codeName: '01 // MAU P BOUNCE',
    titleKo: '암스테르담 바운스',
    titleEn: 'MAU P BOUNCE',
    subgenre: 'techno',
    subgenreLabel: 'TECH-HOUSE POCKET',
    artistVibe: 'MAU P',
    synthStyle: 'maup_stab',
    leadVoice: 'maup_brass',
    drumGroove: 'tech_house',
    transitionId: 0,
    bassMode: 'maup_glide',
    swingMs: 12,
    symmetryFolds: 6,
    fmRatio: 1.5,
    primary: '#ff2a5f',
    secondary: '#00f0ff',
    bgTop: '#040508',
    bgBottom: '#0a0b12',
    bgStyle: 'samurai_ecg',
    rootMidi: 66, // F#4
    bassNotes: [30, 30, 30, 31, 30, 30, 33, 28, 30, 30, 30, 31, 37, 35, 33, 28],
    chordRoots: [42, 43, 45, 40],
    arpNotes: [54, 57, 61, 57, 55, 59, 62, 59, 57, 61, 64, 61, 52, 55, 59, 55],
    cutoffBase: 1420
  },
  {
    bpm: 128,
    codeName: '02 // BORIS MINIMAL',
    titleKo: '하이테크 미니멀 에코',
    titleEn: 'BORIS MINIMAL ECHO',
    subgenre: 'prog_psy',
    subgenreLabel: 'HIGH-TECH MINIMAL',
    artistVibe: 'BORIS BREJCHA',
    synthStyle: 'boris_minimal',
    leadVoice: 'boris_pluck',
    drumGroove: 'minimal_tech',
    transitionId: 1,
    bassMode: 'boris_minimal',
    swingMs: 6,
    symmetryFolds: 8,
    fmRatio: 2.0,
    primary: '#00f0ff',
    secondary: '#ff2a5f',
    bgTop: '#040406',
    bgBottom: '#09090d',
    bgStyle: 'monochrome_invert',
    rootMidi: 62, // D4
    bassNotes: [26, 38, 26, 26, 29, 38, 28, 26, 26, 38, 33, 26, 34, 38, 36, 33],
    chordRoots: [38, 41, 45, 46],
    arpNotes: [50, 57, 62, 57, 53, 57, 65, 57, 55, 62, 69, 62, 58, 62, 65, 62],
    cutoffBase: 1580
  },
  {
    bpm: 132,
    codeName: '03 // UK GARAGE',
    titleKo: '보일러 2-스텝 개러지',
    titleEn: 'FRED UK GARAGE',
    subgenre: 'fullon',
    subgenreLabel: 'UK 2-STEP TRESILLO',
    artistVibe: 'FRED AGAIN..',
    synthStyle: 'fred_euphoria',
    leadVoice: 'fred_anthem',
    drumGroove: 'uk_garage_break',
    transitionId: 2,
    bassMode: 'fred_rumble',
    swingMs: 11,
    symmetryFolds: 6,
    fmRatio: 1.5,
    primary: '#00f0ff',
    secondary: '#fde047',
    bgTop: '#040508',
    bgBottom: '#08101c',
    bgStyle: 'motion_4096',
    rootMidi: 60, // C4
    bassNotes: [24, 24, 24, 27, 24, 24, 31, 22, 24, 27, 31, 29, 24, 22, 20, 22],
    chordRoots: [36, 44, 43, 46],
    arpNotes: [48, 55, 58, 55, 51, 58, 62, 58, 55, 62, 65, 62, 53, 60, 63, 60],
    cutoffBase: 1620
  },
  {
    bpm: 136,
    codeName: '04 // METRO HORNS',
    titleKo: '메트로 웨어하우스 혼',
    titleEn: 'METRO HORN DROP',
    subgenre: 'techno',
    subgenreLabel: 'WAREHOUSE TECH-HOUSE',
    artistVibe: 'MAU P',
    synthStyle: 'maup_stab',
    leadVoice: 'samurai_tech',
    drumGroove: 'tech_house',
    transitionId: 3,
    bassMode: 'maup_glide',
    swingMs: 9,
    symmetryFolds: 8,
    fmRatio: 2.0,
    primary: '#ff2a5f',
    secondary: '#00f0ff',
    bgTop: '#04050a',
    bgBottom: '#100c20',
    bgStyle: 'saber_tunnel',
    rootMidi: 67, // G4
    bassNotes: [31, 31, 31, 32, 31, 31, 34, 29, 31, 31, 38, 36, 34, 32, 31, 29],
    chordRoots: [43, 44, 46, 41],
    arpNotes: [55, 58, 62, 58, 56, 60, 63, 60, 58, 62, 65, 62, 53, 56, 60, 56],
    cutoffBase: 1690
  },
  {
    bpm: 140,
    codeName: '05 // RUMBLE',
    titleKo: '럼블 브로큰 베이스라인',
    titleEn: 'RUMBLE BASSLINE',
    subgenre: 'darkpsy',
    subgenreLabel: 'BROKEN DUB TECHNO',
    artistVibe: 'FRED AGAIN..',
    synthStyle: 'fred_euphoria',
    leadVoice: 'euro_apple',
    drumGroove: 'broken_techno',
    transitionId: 4,
    bassMode: 'fred_rumble',
    swingMs: 6,
    symmetryFolds: 8,
    fmRatio: 2.5,
    primary: '#fde047',
    secondary: '#00f0ff',
    bgTop: '#040508',
    bgBottom: '#141008',
    bgStyle: 'minimal_laser_cage',
    rootMidi: 65, // F4
    bassNotes: [29, 29, 29, 32, 29, 29, 36, 27, 29, 32, 36, 34, 29, 27, 25, 27],
    chordRoots: [41, 37, 44, 39],
    arpNotes: [53, 60, 63, 60, 49, 56, 60, 56, 56, 63, 67, 63, 51, 58, 63, 58],
    cutoffBase: 1820
  },
  {
    bpm: 144,
    codeName: '06 // PURPLE NOISE',
    titleKo: '퍼플 노이즈 클라이맥스',
    titleEn: 'PURPLE NOISE',
    subgenre: 'goa',
    subgenreLabel: 'MELODIC MINIMAL',
    artistVibe: 'BORIS BREJCHA',
    synthStyle: 'boris_minimal',
    leadVoice: 'boris_pluck',
    drumGroove: 'minimal_tech',
    transitionId: 5,
    bassMode: 'boris_minimal',
    swingMs: 4,
    symmetryFolds: 10,
    fmRatio: 2.5,
    primary: '#00f0ff',
    secondary: '#ff2a5f',
    bgTop: '#040508',
    bgBottom: '#081312',
    bgStyle: 'samurai_ecg',
    rootMidi: 64, // E4
    bassNotes: [28, 40, 28, 28, 31, 40, 30, 28, 28, 40, 35, 28, 36, 40, 35, 31],
    chordRoots: [40, 48, 43, 47],
    arpNotes: [52, 59, 64, 59, 55, 62, 67, 62, 57, 64, 69, 64, 59, 66, 71, 66],
    cutoffBase: 1940
  },
  {
    bpm: 148,
    codeName: '07 // TURN ON LIGHTS',
    titleKo: '턴 온 더 라이츠 유포리아',
    titleEn: 'TURN ON THE LIGHTS',
    subgenre: 'fullon',
    subgenreLabel: 'UK RAVE ANTHEM',
    artistVibe: 'FRED AGAIN..',
    synthStyle: 'fred_euphoria',
    leadVoice: 'fred_anthem',
    drumGroove: 'uk_garage_break',
    transitionId: 6,
    bassMode: 'goa_octave',
    swingMs: 6,
    symmetryFolds: 10,
    fmRatio: 2.5,
    primary: '#f8fafc',
    secondary: '#ff2a5f',
    bgTop: '#040406',
    bgBottom: '#0b0b10',
    bgStyle: 'monochrome_invert',
    rootMidi: 63, // Eb4
    bassNotes: [27, 27, 27, 30, 27, 27, 34, 25, 27, 30, 34, 32, 27, 25, 23, 25],
    chordRoots: [39, 47, 46, 49],
    arpNotes: [51, 58, 61, 58, 54, 61, 65, 61, 58, 65, 68, 65, 56, 63, 66, 63],
    cutoffBase: 2050
  },
  {
    bpm: 152,
    codeName: '08 // BERLIN 303',
    titleKo: '베를린 303 애시드 케이지',
    titleEn: 'BERLIN 303 ACID',
    subgenre: 'acid',
    subgenreLabel: '303 HARDGROOVE',
    artistVibe: 'ACID WAREHOUSE',
    synthStyle: 'acid_warehouse',
    leadVoice: 'acid_psy',
    drumGroove: 'hardgroove_acid',
    transitionId: 7,
    bassMode: 'offbeat',
    swingMs: 0,
    symmetryFolds: 12,
    fmRatio: 3.0,
    primary: '#fde047',
    secondary: '#00f0ff',
    bgTop: '#040508',
    bgBottom: '#08141c',
    bgStyle: 'minimal_laser_cage',
    rootMidi: 69, // A4 Phrygian
    bassNotes: [33, 45, 34, 33, 36, 45, 39, 33, 33, 45, 38, 33, 40, 39, 36, 34],
    chordRoots: [45, 46, 51, 45],
    arpNotes: [57, 64, 69, 64, 58, 65, 70, 65, 60, 67, 72, 67, 57, 64, 69, 64],
    cutoffBase: 2180
  },
  {
    bpm: 156,
    codeName: '09 // SAMURAI HYPER',
    titleKo: '사이버 카타나 156',
    titleEn: 'CYBER KATANA 156',
    subgenre: 'techno',
    subgenreLabel: 'CYBER TECH-HOUSE',
    artistVibe: 'MAU P // TAIKO',
    synthStyle: 'psy_hybrid',
    leadVoice: 'samurai_tech',
    drumGroove: 'broken_techno',
    transitionId: 2,
    bassMode: 'fullon_gallop',
    swingMs: 0,
    symmetryFolds: 12,
    fmRatio: 3.0,
    primary: '#ff2a5f',
    secondary: '#00f0ff',
    bgTop: '#040509',
    bgBottom: '#140814',
    bgStyle: 'saber_tunnel',
    rootMidi: 71, // B4
    bassNotes: [35, 35, 47, 35, 38, 47, 40, 35, 35, 47, 42, 35, 43, 47, 40, 38],
    chordRoots: [47, 45, 43, 45],
    arpNotes: [59, 62, 66, 62, 57, 61, 64, 61, 55, 59, 62, 59, 57, 61, 66, 61],
    cutoffBase: 2260
  },
  {
    bpm: 162,
    codeName: '10 // VECTOR 162',
    titleKo: '4096 벡터 오버드라이브',
    titleEn: 'VECTOR OVERDRIVE',
    subgenre: 'hitech',
    subgenreLabel: 'HYPER MINIMAL',
    artistVibe: 'BORIS x 4096',
    synthStyle: 'boris_minimal',
    leadVoice: 'euro_apple',
    drumGroove: 'hardgroove_acid',
    transitionId: 4,
    bassMode: 'goa_octave',
    swingMs: 0,
    symmetryFolds: 12,
    fmRatio: 3.0,
    primary: '#00f0ff',
    secondary: '#fde047',
    bgTop: '#040508',
    bgBottom: '#08141c',
    bgStyle: 'motion_4096',
    rootMidi: 68, // G#4
    bassNotes: [32, 44, 33, 32, 36, 44, 37, 32, 32, 44, 39, 32, 40, 44, 39, 36],
    chordRoots: [44, 45, 51, 44],
    arpNotes: [56, 63, 66, 63, 57, 64, 68, 64, 60, 66, 71, 66, 56, 63, 68, 63],
    cutoffBase: 2360
  },
  {
    bpm: 168,
    codeName: '11 // ECLIPSE RAVE',
    titleKo: '이클립스 브레이크 레이브',
    titleEn: 'ECLIPSE BREAK RAVE',
    subgenre: 'forest',
    subgenreLabel: 'HYPER UK BREAK',
    artistVibe: 'FRED x PSY',
    synthStyle: 'fred_euphoria',
    leadVoice: 'maup_brass',
    drumGroove: 'uk_garage_break',
    transitionId: 6,
    bassMode: 'hitech_fm',
    swingMs: 0,
    symmetryFolds: 12,
    fmRatio: 3.5,
    primary: '#ff2a5f',
    secondary: '#f8fafc',
    bgTop: '#040406',
    bgBottom: '#140814',
    bgStyle: 'minimal_laser_cage',
    rootMidi: 61, // C#4
    bassNotes: [25, 37, 27, 28, 31, 37, 32, 25, 25, 33, 36, 32, 31, 37, 28, 27],
    chordRoots: [37, 39, 40, 44],
    arpNotes: [49, 56, 61, 56, 50, 57, 62, 57, 52, 59, 64, 59, 49, 56, 61, 56],
    cutoffBase: 2480
  },
  {
    bpm: 172,
    codeName: '12 // OMEGA DROP',
    titleKo: '오메가 보이드 172',
    titleEn: 'OMEGA VOID 172',
    subgenre: 'hitech',
    subgenreLabel: 'HYPERSPACE SABER',
    artistVibe: 'CLUB ODYSSEY',
    synthStyle: 'acid_warehouse',
    leadVoice: 'acid_psy',
    drumGroove: 'hardgroove_acid',
    transitionId: 7,
    bassMode: 'hitech_fm',
    swingMs: 0,
    symmetryFolds: 12,
    fmRatio: 3.5,
    primary: '#fde047',
    secondary: '#ff2a5f',
    bgTop: '#040508',
    bgBottom: '#120816',
    bgStyle: 'saber_tunnel',
    rootMidi: 64, // E4
    bassNotes: [28, 40, 29, 28, 31, 40, 34, 28, 28, 40, 33, 28, 35, 34, 31, 29],
    chordRoots: [40, 41, 46, 40],
    arpNotes: [52, 59, 64, 59, 53, 60, 65, 60, 55, 62, 67, 62, 52, 59, 64, 59],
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

const INFINITE_GROOVES: DrumGrooveStyle[] = [
  'tech_house',
  'minimal_tech',
  'uk_garage_break',
  'broken_techno',
  'hardgroove_acid'
];

const INFINITE_VOICES: SequencedLeadVoice[] = [
  'maup_brass',
  'boris_pluck',
  'fred_anthem',
  'samurai_tech',
  'euro_apple',
  'acid_psy'
];

const INFINITE_SYNTH_STYLES: ClubSynthStyle[] = [
  'maup_stab',
  'boris_minimal',
  'fred_euphoria',
  'acid_warehouse',
  'psy_hybrid'
];

const INFINITE_BASS_MODES: BassMode[] = [
  'maup_glide',
  'boris_minimal',
  'fred_rumble',
  'fullon_gallop',
  'goa_octave',
  'hitech_fm'
];

const INFINITE_SUBGENRES: Array<{ subgenre: PsySubgenre; label: string }> = [
  { subgenre: 'fullon', label: 'HYPERSPACE SABER' },
  { subgenre: 'hitech', label: 'HI-TECH VECTOR' },
  { subgenre: 'goa', label: 'MONOCHROME MINIMAL' },
  { subgenre: 'darkpsy', label: 'LASER WAREHOUSE' },
  { subgenre: 'forest', label: 'ACID ODYSSEY' }
];

/**
 * 8 completely distinct 4-beat (Beats 28..31) Pre-Drop DJ Transition choreographies.
 * Beat 31 is ALWAYS silent Vacuum ([]).
 */
function buildTransitionBeats(
  transitionId: number,
  rootOffset: number
): BeatArrangement[] {
  const t = ((transitionId % 8) + 8) % 8;
  const r = rootOffset;

  if (t === 0) {
    // 0: Mau P Bass-Kill Tresillo (28.0, 28.75, 29.5 -> 30.0 SLAM)
    return [
      { hits: [{ step: 0, kind: 'heavy', semitone: r }, { step: 3, kind: 'twin', semitone: r + 3 }] },
      { hits: [{ step: 2, kind: 'drone', semitone: r + 5 }] },
      { hits: [{ step: 0, kind: 'heavy', semitone: r + 7, holdSteps: 2 }] },
      { hits: [] }
    ];
  }
  if (t === 1) {
    // 1: Fred again.. Chord-Chop Gate (steady 8ths opening filter)
    return [
      { hits: [{ step: 0, kind: 'drone', semitone: r }, { step: 2, kind: 'twin', semitone: r + 3 }] },
      { hits: [{ step: 0, kind: 'drone', semitone: r + 5 }, { step: 2, kind: 'twin', semitone: r + 7 }] },
      { hits: [{ step: 0, kind: 'heavy', semitone: r + 10, holdSteps: 2 }] },
      { hits: [] }
    ];
  }
  if (t === 2) {
    // 2: Boris Rimshot Tresillo
    return [
      { hits: [{ step: 0, kind: 'drone', semitone: r }, { step: 3, kind: 'twin', semitone: r + 12 }] },
      { hits: [{ step: 2, kind: 'twin', semitone: r + 7 }] },
      { hits: [{ step: 0, kind: 'drone', semitone: r + 10 }, { step: 2, kind: 'heavy', semitone: r + 12 }] },
      { hits: [] }
    ];
  }
  if (t === 3) {
    // 3: UK Breakbeat Snare Fill (28.0, 28.5, 29.5 -> 30.0+30.5 double slam!)
    return [
      { hits: [{ step: 0, kind: 'drone', semitone: r + 3 }, { step: 2, kind: 'twin', semitone: r + 5 }] },
      { hits: [{ step: 2, kind: 'drone', semitone: r + 7 }] },
      { hits: [{ step: 0, kind: 'heavy', semitone: r + 10 }, { step: 2, kind: 'heavy', semitone: r + 12 }] },
      { hits: [] }
    ];
  }
  if (t === 4) {
    // 4: Sudden 2-Beat Blackout (beats 30 & 31 completely silent club tension!)
    return [
      { hits: [{ step: 0, kind: 'heavy', semitone: r + 7, holdSteps: 2 }] },
      { hits: [{ step: 0, kind: 'heavy', semitone: r + 12, holdSteps: 2 }] },
      { hits: [] },
      { hits: [] }
    ];
  }
  if (t === 5) {
    // 5: 303 Acid Climb
    return [
      { hits: [{ step: 0, kind: 'drone', semitone: r + 1 }] },
      { hits: [{ step: 0, kind: 'drone', semitone: r + 4 }, { step: 2, kind: 'twin', semitone: r + 7 }] },
      { hits: [{ step: 0, kind: 'drone', semitone: r + 10 }, { step: 2, kind: 'heavy', semitone: r + 12 }] },
      { hits: [] }
    ];
  }
  if (t === 6) {
    // 6: Half-Time Giant Stomps (dotted quarter spaced heavy slams!)
    return [
      { hits: [{ step: 0, kind: 'heavy', semitone: r, holdSteps: 3 }] },
      { hits: [{ step: 2, kind: 'heavy', semitone: r + 7, holdSteps: 2 }] },
      { hits: [{ step: 2, kind: 'heavy', semitone: r + 12, holdSteps: 2 }] },
      { hits: [] }
    ];
  }
  // 7: Mainstage Rave Crescendo
  return [
    { hits: [{ step: 0, kind: 'drone', semitone: r }, { step: 2, kind: 'twin', semitone: r + 3 }] },
    { hits: [{ step: 0, kind: 'drone', semitone: r + 5 }, { step: 2, kind: 'twin', semitone: r + 7 }] },
    { hits: [{ step: 0, kind: 'drone', semitone: r + 10 }, { step: 2, kind: 'heavy', semitone: r + 12 }] },
    { hits: [] }
  ];
}

function hit(step: 0 | 1 | 2 | 3, kind: EnemyKind, semitone: number, holdSteps?: number): ChartHitCell {
  return holdSteps ? { step, kind, semitone, holdSteps } : { step, kind, semitone };
}

function ghost(step: 0 | 1 | 2 | 3, semitone: number, holdSteps?: number): GhostNoteCell {
  return holdSteps ? { step, semitone, holdSteps } : { step, semitone };
}

/**
 * Generates the complete 32-beat (Bar 0 + Bar 1 + Hard Drop Climax 16..27 + Transition 28..31)
 * arrangement for any stage index, guaranteeing monotonic difficulty & zero static loops.
 */
function buildStageBeats(
  stageIdx: number,
  transitionId: number,
  drumGroove: DrumGrooveStyle
): BeatArrangement[] {
  const highBpm = stageIdx >= 9;
  const beats: BeatArrangement[] = new Array<BeatArrangement>(32)
    .fill(null as unknown as BeatArrangement)
    .map(() => ({ hits: [] }));

  // Build Beats 0..27 per calibrated tier + per-stage groove variation
  if (stageIdx === 0) {
    // Stage 0 (Tier 1, 124 BPM, Mau P Bounce): ~26 hits, spacious infectious tech-house pocket
    // Bar 0 (0..7)
    beats[0] = { hits: [hit(0, 'drone', 0, 2)], ghosts: [ghost(2, 7)] };
    beats[2] = { hits: [hit(0, 'drone', 3, 2)] };
    beats[3] = { hits: [hit(0, 'heavy', 7, 2)] };
    beats[5] = { hits: [hit(2, 'twin', 10)] };
    beats[6] = { hits: [hit(0, 'heavy', 7, 2)] };
    // Bar 1 (8..15) Switch-up
    beats[8] = { hits: [hit(0, 'drone', 0, 2)] };
    beats[9] = { hits: [hit(0, 'drone', 3), hit(2, 'twin', 5)] };
    beats[10] = { hits: [hit(0, 'heavy', 7, 2)], ghosts: [ghost(2, 3)] };
    beats[13] = { hits: [hit(0, 'drone', 5, 2)] };
    beats[14] = { hits: [hit(0, 'heavy', 0, 3)] };
    // Drop (16..27) — Step up into infectious Mau P "Kung - Kung-Dak - BBANG!"
    beats[16] = { hits: [hit(0, 'drone', 0, 2)], ghosts: [ghost(2, 12)] };
    beats[17] = { hits: [hit(2, 'twin', 7)] };
    beats[18] = { hits: [hit(0, 'heavy', 10, 2)] };
    beats[20] = { hits: [hit(0, 'drone', 7), hit(2, 'twin', 10)] };
    beats[21] = { hits: [hit(0, 'drone', 12, 2)] };
    beats[22] = { hits: [hit(0, 'heavy', 7, 2)] };
    beats[24] = { hits: [hit(0, 'drone', 0), hit(2, 'twin', 3)] };
    beats[25] = { hits: [hit(0, 'drone', 5, 2)] };
    beats[26] = { hits: [hit(0, 'heavy', 7, 2)] };
  } else if (stageIdx === 1) {
    // Stage 1 (Tier 1, 128 BPM, Boris Minimal): ~31 hits, minimal call-and-echo
    beats[0] = { hits: [hit(0, 'drop', 0, 2)], ghosts: [ghost(2, 12)] };
    beats[2] = { hits: [hit(0, 'drone', 3), hit(2, 'twin', 10)] };
    beats[3] = { hits: [hit(0, 'heavy', 7, 2)] };
    beats[4] = { hits: [hit(0, 'drone', 8, 2)] };
    beats[6] = { hits: [hit(0, 'heavy', 2, 2)] };
    // Bar 1
    beats[8] = { hits: [hit(0, 'drone', 0), hit(2, 'twin', 12)] };
    beats[9] = { hits: [hit(0, 'heavy', 7, 2)] };
    beats[11] = { hits: [hit(2, 'twin', 10)] };
    beats[12] = { hits: [hit(0, 'drone', 8, 2)] };
    beats[13] = { hits: [hit(0, 'drone', 5), hit(2, 'twin', 3)] };
    beats[14] = { hits: [hit(0, 'heavy', 0, 3)] };
    // Drop (16..27)
    beats[16] = { hits: [hit(0, 'drone', 12), hit(2, 'twin', 10)] };
    beats[17] = { hits: [hit(0, 'drone', 7, 2)] };
    beats[18] = { hits: [hit(0, 'heavy', 15, 2)] };
    beats[20] = { hits: [hit(0, 'drone', 10), hit(2, 'twin', 12)] };
    beats[21] = { hits: [hit(2, 'twin', 7)] };
    beats[22] = { hits: [hit(0, 'drone', 8), hit(2, 'twin', 10)] };
    beats[23] = { hits: [hit(0, 'heavy', 12, 2)] };
    beats[24] = { hits: [hit(0, 'drone', 7, 2)] };
    beats[25] = { hits: [hit(0, 'drone', 8), hit(2, 'twin', 10)] };
    beats[26] = { hits: [hit(0, 'heavy', 12, 2)] };
  } else if (stageIdx === 2) {
    // Stage 2 (Tier 2, 132 BPM, Fred again.. UK Garage): ~34 hits, Tresillo 3-3-2 bounce
    beats[0] = { hits: [hit(0, 'drop', 0), hit(3, 'twin', 7)] };
    beats[1] = { hits: [hit(2, 'drone', 10)] };
    beats[2] = { hits: [hit(0, 'heavy', 12, 2)] };
    beats[4] = { hits: [hit(0, 'drone', 7, 2)] };
    beats[5] = { hits: [hit(2, 'twin', 5)] };
    beats[6] = { hits: [hit(0, 'heavy', 3, 2)] };
    // Bar 1
    beats[8] = { hits: [hit(0, 'drone', -2), hit(2, 'twin', 3)] };
    beats[9] = { hits: [hit(2, 'twin', 7)] };
    beats[10] = { hits: [hit(0, 'heavy', 10, 2)] };
    beats[12] = { hits: [hit(0, 'drone', 12), hit(3, 'twin', 10)] };
    beats[13] = { hits: [hit(2, 'drone', 7)] };
    beats[14] = { hits: [hit(0, 'heavy', 3, 2)] };
    // Drop (16..27)
    beats[16] = { hits: [hit(0, 'drone', 12), hit(3, 'twin', 10)] };
    beats[17] = { hits: [hit(2, 'drone', 7)] };
    beats[18] = { hits: [hit(0, 'heavy', 15, 2)] };
    beats[20] = { hits: [hit(0, 'drone', 10), hit(2, 'twin', 12)] };
    beats[21] = { hits: [hit(0, 'drone', 14), hit(2, 'twin', 12)] };
    beats[22] = { hits: [hit(0, 'heavy', 10, 2)] };
    beats[24] = { hits: [hit(0, 'drone', 7), hit(3, 'twin', 10)] };
    beats[25] = { hits: [hit(2, 'drone', 12)] };
    beats[26] = { hits: [hit(0, 'heavy', 15, 2)] };
    beats[27] = { hits: [hit(0, 'twin', 12)] };
  } else if (stageIdx === 3) {
    // Stage 3 (Tier 2, 136 BPM, Metro Horn Drop): ~37 hits, Twin Heavy Horn Slams + pickups
    beats[0] = { hits: [hit(0, 'drop', 0, 2)] };
    beats[1] = { hits: [hit(0, 'drone', 3, 2)] };
    beats[2] = { hits: [hit(0, 'drone', 7), hit(2, 'twin', 5)] };
    beats[3] = { hits: [hit(0, 'heavy', 3, 2)] };
    beats[4] = { hits: [hit(0, 'drone', 0, 2)] };
    beats[5] = { hits: [hit(0, 'drone', 1), hit(2, 'twin', 3)] };
    beats[6] = { hits: [hit(0, 'heavy', 7, 2)] };
    // Bar 1
    beats[8] = { hits: [hit(0, 'drone', 0), hit(2, 'twin', 3)] };
    beats[9] = { hits: [hit(0, 'drone', 5, 2)] };
    beats[10] = { hits: [hit(0, 'heavy', 7, 2)] };
    beats[11] = { hits: [hit(2, 'twin', 10)] };
    beats[12] = { hits: [hit(0, 'drone', 7, 2)] };
    beats[13] = { hits: [hit(0, 'drone', 5), hit(2, 'twin', 3)] };
    beats[14] = { hits: [hit(0, 'heavy', 0, 2)] };
    // Drop (16..27)
    beats[16] = { hits: [hit(0, 'heavy', 12, 2)] };
    beats[17] = { hits: [hit(0, 'heavy', 10, 2)] };
    beats[18] = { hits: [hit(0, 'drone', 7), hit(2, 'twin', 12)] };
    beats[19] = { hits: [hit(2, 'drone', 10)] };
    beats[20] = { hits: [hit(0, 'heavy', 15, 2)] };
    beats[21] = { hits: [hit(0, 'drone', 12), hit(2, 'twin', 10)] };
    beats[22] = { hits: [hit(0, 'heavy', 7, 2)] };
    beats[23] = { hits: [hit(0, 'twin', 10)] };
    beats[24] = { hits: [hit(0, 'drone', 7), hit(2, 'twin', 10)] };
    beats[25] = { hits: [hit(0, 'drone', 12), hit(2, 'twin', 15)] };
    beats[26] = { hits: [hit(0, 'heavy', 12, 2)] };
    beats[27] = { hits: [hit(0, 'heavy', 10, 2)] };
  } else if (stageIdx === 4) {
    // Stage 4 (Tier 3, 140 BPM, Rumble Bassline): ~40 hits, pickup gallops + Blackout
    beats[0] = { hits: [hit(0, 'drop', 0), hit(3, 'twin', 7)] };
    beats[1] = { hits: [hit(2, 'twin', 10)] };
    beats[2] = { hits: [hit(0, 'drone', 12), hit(3, 'twin', 10)] };
    beats[3] = { hits: [hit(0, 'heavy', 7, 2)] };
    beats[4] = { hits: [hit(0, 'drone', 3, 2)] };
    beats[5] = { hits: [hit(2, 'twin', 5)] };
    beats[6] = { hits: [hit(0, 'heavy', 7, 2)] };
    beats[7] = { hits: [hit(0, 'twin', 3)] };
    // Bar 1
    beats[8] = { hits: [hit(0, 'drone', 0), hit(3, 'twin', 3)] };
    beats[9] = { hits: [hit(0, 'heavy', 7, 2)] };
    beats[10] = { hits: [hit(2, 'drone', 10)] };
    beats[11] = { hits: [hit(0, 'drone', 12), hit(3, 'twin', 10)] };
    beats[12] = { hits: [hit(0, 'heavy', 7, 2)] };
    beats[13] = { hits: [hit(2, 'twin', 5)] };
    beats[14] = { hits: [hit(0, 'heavy', 3, 2)] };
    // Drop (16..27)
    beats[16] = { hits: [hit(0, 'drone', 12), hit(3, 'twin', 10)] };
    beats[17] = { hits: [hit(0, 'heavy', 15, 2)] };
    beats[18] = { hits: [hit(0, 'drone', 12), hit(3, 'twin', 10)] };
    beats[19] = { hits: [hit(2, 'drone', 7)] };
    beats[20] = { hits: [hit(0, 'heavy', 15, 2)] };
    beats[21] = { hits: [hit(0, 'drone', 12), hit(2, 'twin', 10)] };
    beats[22] = { hits: [hit(0, 'drone', 7), hit(3, 'twin', 10)] };
    beats[23] = { hits: [hit(0, 'heavy', 12, 2)] };
    beats[24] = { hits: [hit(0, 'drone', 10), hit(2, 'twin', 12)] };
    beats[25] = { hits: [hit(0, 'drone', 15), hit(2, 'twin', 12)] };
    beats[26] = { hits: [hit(0, 'drone', 10), hit(3, 'twin', 7)] };
    beats[27] = { hits: [hit(0, 'heavy', 12, 2)] };
  } else if (stageIdx === 5) {
    // Stage 5 (Tier 3, 144 BPM, Purple Noise): ~44 hits, 3-hit club burst on climax!
    beats[0] = { hits: [hit(0, 'drop', 0, 2)] };
    beats[1] = { hits: [hit(0, 'drone', 3), hit(2, 'twin', 12)] };
    beats[2] = { hits: [hit(0, 'drone', 7), hit(2, 'twin', 10)] };
    beats[3] = { hits: [hit(0, 'heavy', 12, 2)] };
    beats[4] = { hits: [hit(0, 'drone', 8, 2)] };
    beats[5] = { hits: [hit(0, 'drone', 7), hit(2, 'twin', 5)] };
    beats[6] = { hits: [hit(0, 'heavy', 3, 2)] };
    // Bar 1
    beats[8] = { hits: [hit(0, 'drone', 0), hit(3, 'twin', 2)] };
    beats[9] = { hits: [hit(2, 'drone', 3)] };
    beats[10] = { hits: [hit(0, 'heavy', 7, 2)] };
    beats[11] = { hits: [hit(0, 'twin', 12)] };
    beats[12] = { hits: [hit(0, 'drone', 10), hit(2, 'twin', 8)] };
    beats[13] = { hits: [hit(0, 'drone', 7), hit(2, 'twin', 5)] };
    beats[14] = { hits: [hit(0, 'heavy', 2, 2)] };
    // Drop (16..27) with 3-hit 16th club burst on beat 16!
    beats[16] = { hits: [hit(0, 'drone', 12), hit(1, 'twin', 14), hit(2, 'drone', 15)] };
    beats[17] = { hits: [hit(0, 'heavy', 12, 2)] };
    beats[18] = { hits: [hit(2, 'twin', 10)] };
    beats[19] = { hits: [hit(0, 'drone', 7), hit(2, 'twin', 12)] };
    beats[20] = { hits: [hit(0, 'drone', 14), hit(2, 'twin', 12)] };
    beats[21] = { hits: [hit(0, 'drone', 10), hit(2, 'twin', 7)] };
    beats[22] = { hits: [hit(0, 'heavy', 15, 2)] };
    beats[23] = { hits: [hit(0, 'heavy', 12, 2)] };
    beats[24] = { hits: [hit(0, 'drone', 7), hit(2, 'twin', 10)] };
    beats[25] = { hits: [hit(0, 'drone', 12), hit(2, 'twin', 14)] };
    beats[26] = { hits: [hit(0, 'drone', 15), hit(2, 'twin', 12)] };
    beats[27] = { hits: [hit(0, 'heavy', 19, 2)] };
  } else if (stageIdx === 6) {
    // Stage 6 (Tier 4, 148 BPM, Turn On The Lights): ~48 hits, 5-hit UK rave runs
    beats[0] = { hits: [hit(0, 'drop', 0, 2)] };
    beats[1] = { hits: [hit(0, 'drone', 7), hit(2, 'twin', 10)] };
    beats[2] = { hits: [hit(0, 'drone', 12), hit(3, 'twin', 10)] };
    beats[3] = { hits: [hit(0, 'heavy', 7, 2)] };
    beats[4] = { hits: [hit(0, 'drone', 5), hit(2, 'twin', 7)] };
    beats[5] = { hits: [hit(0, 'drone', 10), hit(2, 'twin', 12)] };
    beats[6] = { hits: [hit(0, 'heavy', 14, 2)] };
    beats[7] = { hits: [hit(0, 'twin', 10)] };
    // Bar 1
    beats[8] = { hits: [hit(0, 'drone', 12), hit(3, 'twin', 10)] };
    beats[9] = { hits: [hit(2, 'drone', 7)] };
    beats[10] = { hits: [hit(0, 'drone', 10), hit(2, 'twin', 12)] };
    beats[11] = { hits: [hit(0, 'heavy', 15, 2)] };
    beats[12] = { hits: [hit(0, 'drone', 14), hit(2, 'twin', 12)] };
    beats[13] = { hits: [hit(0, 'drone', 10), hit(2, 'twin', 7)] };
    beats[14] = { hits: [hit(0, 'heavy', 5, 2)] };
    beats[15] = { hits: [hit(0, 'twin', 7)] };
    // Drop (16..27) — twin 5-hit rave runs
    beats[16] = { hits: [hit(0, 'drone', 12), hit(2, 'twin', 14)] };
    beats[17] = { hits: [hit(0, 'drone', 15), hit(2, 'twin', 14)] };
    beats[18] = { hits: [hit(0, 'heavy', 12, 2)] };
    beats[19] = { hits: [hit(0, 'drone', 10), hit(2, 'twin', 12)] };
    beats[20] = { hits: [hit(0, 'drone', 15), hit(2, 'twin', 14)] };
    beats[21] = { hits: [hit(0, 'drone', 12), hit(2, 'twin', 10)] };
    beats[22] = { hits: [hit(0, 'heavy', 19, 2)] };
    beats[23] = { hits: [hit(0, 'drone', 15), hit(2, 'twin', 14)] };
    beats[24] = { hits: [hit(0, 'drone', 12), hit(1, 'twin', 14), hit(2, 'drone', 15)] };
    beats[25] = { hits: [hit(0, 'heavy', 19, 2)] };
    beats[26] = { hits: [hit(0, 'drone', 15), hit(2, 'twin', 14)] };
    beats[27] = { hits: [hit(0, 'heavy', 12, 2)] };
  } else if (stageIdx === 7) {
    // Stage 7 (Tier 4, 152 BPM, Berlin 303 Acid): ~52 hits
    beats[0] = { hits: [hit(0, 'drop', 0), hit(3, 'twin', 1)] };
    beats[1] = { hits: [hit(2, 'drone', 4)] };
    beats[2] = { hits: [hit(0, 'drone', 7), hit(2, 'twin', 5)] };
    beats[3] = { hits: [hit(0, 'heavy', 4, 2)] };
    beats[4] = { hits: [hit(0, 'drone', 0), hit(2, 'twin', 7)] };
    beats[5] = { hits: [hit(0, 'drone', 8), hit(2, 'twin', 7)] };
    beats[6] = { hits: [hit(0, 'heavy', 12, 2)] };
    beats[7] = { hits: [hit(0, 'twin', 10)] };
    // Bar 1
    beats[8] = { hits: [hit(0, 'drone', 0), hit(2, 'twin', 4)] };
    beats[9] = { hits: [hit(0, 'drone', 7), hit(3, 'twin', 8)] };
    beats[10] = { hits: [hit(2, 'drone', 10)] };
    beats[11] = { hits: [hit(0, 'heavy', 12, 2)] };
    beats[12] = { hits: [hit(0, 'drone', 10), hit(2, 'twin', 8)] };
    beats[13] = { hits: [hit(0, 'drone', 7), hit(2, 'twin', 4)] };
    beats[14] = { hits: [hit(0, 'heavy', 1, 2)] };
    beats[15] = { hits: [hit(0, 'drone', 0)] };
    // Drop (16..27)
    beats[16] = { hits: [hit(0, 'drone', 12), hit(2, 'twin', 13)] };
    beats[17] = { hits: [hit(0, 'drone', 16), hit(2, 'twin', 13)] };
    beats[18] = { hits: [hit(0, 'drone', 12), hit(2, 'twin', 15)] };
    beats[19] = { hits: [hit(0, 'heavy', 19, 2)] };
    beats[20] = { hits: [hit(0, 'drone', 16), hit(2, 'twin', 13)] };
    beats[21] = { hits: [hit(0, 'drone', 12), hit(2, 'twin', 10)] };
    beats[22] = { hits: [hit(0, 'heavy', 15, 2)] };
    beats[23] = { hits: [hit(0, 'drone', 13), hit(2, 'twin', 12)] };
    beats[24] = { hits: [hit(0, 'drone', 12), hit(2, 'twin', 16)] };
    beats[25] = { hits: [hit(0, 'heavy', 19, 2)] };
    beats[26] = { hits: [hit(0, 'drone', 16), hit(1, 'twin', 15), hit(2, 'drone', 13)] };
    beats[27] = { hits: [hit(0, 'heavy', 12), hit(2, 'twin', 15)] };
  } else {
    // Stages 8..24+ (Tier 4 -> Tier 5): 54 -> 62+ hits with dynamic Drop & Groove mutations per stage!
    const mut = (stageIdx * 3 + (drumGroove.length % 5)) % 6;
    const scaleNotes = stageIdx % 2 === 0 ? [0, 3, 5, 7, 10, 12, 14, 15] : [0, 1, 4, 5, 7, 8, 10, 12];
    const sn = (idx: number, oct = 0) => scaleNotes[((idx % scaleNotes.length) + scaleNotes.length) % scaleNotes.length] + oct;

    // Bar 0 (0..7)
    beats[0] = { hits: [hit(0, 'drop', sn(0)), hit(2, 'twin', sn(2))] };
    beats[1] = { hits: [hit(0, 'drone', sn(3)), hit(3, 'twin', sn(1))] };
    beats[2] = { hits: [hit(2, 'drone', sn(4))] };
    beats[3] = { hits: [hit(0, 'heavy', sn(5))] };
    beats[4] = { hits: [hit(0, 'drone', sn(2)), hit(2, 'twin', sn(4))] };
    beats[5] = { hits: [hit(0, 'drone', sn(5)), hit(2, 'twin', sn(3))] };
    beats[6] = { hits: [hit(0, 'heavy', sn(6))] };
    beats[7] = { hits: mut % 2 === 0 ? [hit(0, 'drone', sn(4)), hit(2, 'twin', sn(2))] : [hit(2, 'twin', sn(5))] };

    // Bar 1 (8..15) — contrasting phrase
    beats[8] = { hits: [hit(0, 'drone', sn(1)), hit(2, 'twin', sn(5))] };
    beats[9] = { hits: [hit(0, 'drone', sn(4)), hit(2, 'twin', sn(6))] };
    beats[10] = { hits: [hit(0, 'heavy', sn(7))] };
    beats[11] = { hits: [hit(0, 'drone', sn(5)), hit(3, 'twin', sn(3))] };
    beats[12] = { hits: [hit(2, 'drone', sn(2))] };
    beats[13] = { hits: [hit(0, 'drone', sn(4)), hit(2, 'twin', sn(5))] };
    beats[14] = { hits: [hit(0, 'heavy', sn(7))] };
    beats[15] = { hits: [hit(0, 'drone', sn(5)), hit(2, 'twin', sn(3))] };

    // Drop (16..27) — full Tier 5 octave climax with evolving pattern mutations
    beats[16] = {
      hits:
        !highBpm && mut < 3
          ? [hit(0, 'drone', sn(0, 12)), hit(1, 'twin', sn(2, 12)), hit(2, 'drone', sn(4, 12))]
          : [hit(0, 'drone', sn(0, 12)), hit(2, 'twin', sn(4, 12))]
    };
    beats[17] = { hits: [hit(0, 'drone', sn(5, 12)), hit(2, 'twin', sn(4, 12))] };
    beats[18] = { hits: [hit(0, 'heavy', sn(7, 12))] };
    beats[19] = { hits: [hit(0, 'drone', sn(4, 12)), hit(2, 'twin', sn(2, 12))] };
    beats[20] = { hits: [hit(0, 'drone', sn(3, 12)), hit(2, 'twin', sn(5, 12))] };
    beats[21] = { hits: [hit(0, 'drone', sn(6, 12)), hit(2, 'twin', sn(4, 12))] };
    beats[22] = { hits: [hit(0, 'heavy', sn(7, 12)), hit(2, 'twin', sn(5, 12))] };
    beats[23] = { hits: [hit(0, 'drone', sn(3, 12)), hit(2, 'twin', sn(2, 12))] };
    beats[24] = { hits: [hit(0, 'drone', sn(1, 12)), hit(2, 'twin', sn(4, 12))] };
    beats[25] = { hits: [hit(0, 'drone', sn(5, 12)), hit(2, 'twin', sn(6, 12))] };
    beats[26] = { hits: [hit(0, 'heavy', sn(7, 12)), hit(2, 'twin', sn(5, 12))] };
    beats[27] = {
      hits:
        stageIdx >= 10
          ? [hit(0, 'drone', sn(4, 12)), hit(2, 'heavy', sn(7, 12))]
          : [hit(0, 'heavy', sn(5, 12))]
    };
  }

  // Beats 28..31: 8 Unique Pre-Drop DJ Transitions!
  const transOctave = stageIdx >= 4 ? 12 : 0;
  const trans = buildTransitionBeats(transitionId, transOctave);
  beats[28] = trans[0];
  beats[29] = trans[1];
  beats[30] = trans[2];
  beats[31] = trans[3];

  return beats;
}

function compileLead128FromBeats(rootMidi: number, stageBeats: BeatArrangement[]): number[] {
  const out = new Array<number>(128).fill(0);
  const clamp = (midi: number) => Math.max(48, Math.min(84, midi));

  for (let b = 0; b < 32; b++) {
    const arr = stageBeats[b];
    if (!arr) continue;

    // 1) Write ghost shimmer notes first
    if (arr.ghosts) {
      for (const g of arr.ghosts) {
        const idx = b * 4 + g.step;
        if (idx < 124 && out[idx] === 0) {
          out[idx] = clamp(rootMidi + g.semitone);
          const len = g.holdSteps ?? 1;
          for (let h = 1; h < len && idx + h < 124; h++) {
            if (out[idx + h] === 0) out[idx + h] = -1;
          }
        }
      }
    }

    // 2) Write chart hit notes cleanly (overwriting ties/rests so 100% chart-locked!)
    for (const ev of arr.hits) {
      const idx = b * 4 + ev.step;
      if (idx < 124) {
        out[idx] = clamp(rootMidi + ev.semitone);
        const len = ev.holdSteps ?? 1;
        for (let h = 1; h < len && idx + h < 124; h++) {
          if (out[idx + h] <= 0) out[idx + h] = -1;
        }
      }
    }
  }

  // Beat 31 (steps 124..127) ALWAYS Pre-Drop Vacuum
  out[124] = 0;
  out[125] = 0;
  out[126] = 0;
  out[127] = 0;

  return out;
}

function extractJamMelody16(leadNotes128: number[], fallbackRoot: number): number[] {
  const out: number[] = [];
  for (let b = 0; b < 16; b++) {
    let chosen = fallbackRoot;
    for (let s = 0; s < 4; s++) {
      const val = leadNotes128[b * 4 + s];
      if (val > 0) {
        chosen = val;
        break;
      }
    }
    out.push(Math.max(48, chosen));
  }
  return out;
}

interface CachedStageData {
  spec: StageThemeSpec;
  spawnsByBeat: EnemySpawnSpec[][];
}

const stageCache = new Map<number, CachedStageData>();

function computeStageData(stageIndex: number): CachedStageData {
  const safeIdx = Math.max(0, Math.floor(stageIndex));
  const cached = stageCache.get(safeIdx);
  if (cached) return cached;

  const extra = Math.max(0, safeIdx - (STAGE_BLUEPRINTS.length - 1));
  const bp: StageBlueprint =
    safeIdx < STAGE_BLUEPRINTS.length
      ? STAGE_BLUEPRINTS[safeIdx]
      : {
          bpm: Math.min(192, 172 + extra * 2),
          codeName: `${String(safeIdx + 1).padStart(2, '0')} // SECTOR ${safeIdx + 1}`,
          titleKo: `보이드 섹터 ${safeIdx + 1}`,
          titleEn: `VOID SECTOR ${safeIdx + 1}`,
          subgenre: INFINITE_SUBGENRES[safeIdx % INFINITE_SUBGENRES.length].subgenre,
          subgenreLabel: INFINITE_SUBGENRES[safeIdx % INFINITE_SUBGENRES.length].label,
          artistVibe: 'VOID ODYSSEY',
          synthStyle: INFINITE_SYNTH_STYLES[safeIdx % INFINITE_SYNTH_STYLES.length],
          leadVoice: INFINITE_VOICES[(safeIdx * 3) % INFINITE_VOICES.length],
          drumGroove: INFINITE_GROOVES[(safeIdx * 2) % INFINITE_GROOVES.length],
          transitionId: (safeIdx * 5) % 8,
          bassMode: INFINITE_BASS_MODES[safeIdx % INFINITE_BASS_MODES.length],
          swingMs: safeIdx % 2 === 0 ? 4 : 0,
          symmetryFolds: [6, 8, 10, 12][safeIdx % 4],
          fmRatio: [2.0, 2.5, 3.0, 3.5][safeIdx % 4],
          primary: INFINITE_PALETTES[safeIdx % INFINITE_PALETTES.length].primary,
          secondary: INFINITE_PALETTES[safeIdx % INFINITE_PALETTES.length].secondary,
          bgTop: INFINITE_PALETTES[safeIdx % INFINITE_PALETTES.length].bgTop,
          bgBottom: INFINITE_PALETTES[safeIdx % INFINITE_PALETTES.length].bgBottom,
          bgStyle: INFINITE_BG_STYLES[safeIdx % INFINITE_BG_STYLES.length],
          rootMidi: 57 + ((safeIdx * 5) % 12),
          bassNotes: [0, 12, 1, 0, 5, 12, 7, 0, 0, 12, 8, 0, 10, 12, 7, 3].map(
            (iv) => 57 + ((safeIdx * 5) % 12) - 36 + iv
          ),
          chordRoots: [
            57 + ((safeIdx * 5) % 12) - 24,
            57 + ((safeIdx * 5) % 12) - 23,
            57 + ((safeIdx * 5) % 12) - 19,
            57 + ((safeIdx * 5) % 12) - 21
          ],
          arpNotes: [0, 3, 7, 12, 1, 5, 8, 13, 3, 7, 10, 15, 0, 5, 7, 12].map(
            (iv) => 57 + ((safeIdx * 5) % 12) - 12 + iv
          ),
          cutoffBase: Math.min(2850, 2480 + extra * 35)
        };

  const difficultyTier: 1 | 2 | 3 | 4 | 5 =
    safeIdx <= 1 ? 1 : safeIdx <= 3 ? 2 : safeIdx <= 5 ? 3 : safeIdx <= 8 ? 4 : 5;
  const leadBeats = Math.max(1.9, Number((2.65 - Math.min(15, safeIdx) * 0.055).toFixed(2)));
  const greatWindowMs = Math.max(108, Math.round(134 - Math.min(13, safeIdx) * 2));

  const stageBeats = buildStageBeats(safeIdx, bp.transitionId, bp.drumGroove);
  const leadNotes128 = compileLead128FromBeats(bp.rootMidi, stageBeats);
  const bassMask16 = BASS_MASKS[bp.drumGroove];

  const spec: StageThemeSpec = {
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
    drumGroove: bp.drumGroove,
    difficultyTier,
    leadBeats,
    greatWindowMs,
    patternId: safeIdx % 6,
    buildId: bp.transitionId % 6,
    transitionId: bp.transitionId,
    bassMode: bp.bassMode,
    bassMask16,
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
    leadNotes128,
    leadNotes64: leadNotes128.slice(0, 64),
    jamMelody: extractJamMelody16(leadNotes128, bp.rootMidi),
    arpNotes: bp.arpNotes,
    cutoffBase: bp.cutoffBase
  };

  const spawnsByBeat: EnemySpawnSpec[][] = [];
  for (let b = 0; b < BEATS_PER_STAGE; b++) {
    if (b === 31) {
      spawnsByBeat.push([]);
      continue;
    }
    const barIndex = Math.floor(b / 8);
    const chordRoot = bp.chordRoots[barIndex];
    const list: EnemySpawnSpec[] = [];
    const hits = stageBeats[b]?.hits ?? [];
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      const offsetInBeat = (h.step * 0.25) as BeatSubdivision;
      const midi = Math.max(48, leadNotes128[b * 4 + h.step]);
      let lane: -1 | 0 | 1 = 0;
      if (h.kind !== 'heavy' && h.kind !== 'drop' && h.step !== 0) {
        lane = h.step === 2 ? -1 : 1;
        if (i > 0 && list[i - 1].lane === -1) lane = 1;
      }
      list.push({
        offsetInBeat,
        kind: h.kind,
        lane,
        jamMidi: midi,
        chordRoot
      });
    }
    spawnsByBeat.push(list);
  }

  const data = { spec, spawnsByBeat };
  stageCache.set(safeIdx, data);
  return data;
}

export function getStageSpec(stageIndex: number): StageThemeSpec {
  return computeStageData(stageIndex).spec;
}

/**
 * Reads the full 128-step (32-beat) arranged lead synth event at any 16th-note step,
 * 100% locked to every spawned target across Intro, Switch-up, Drop, and Transition!
 */
export function getLeadNoteAtStep(
  stage: StageThemeSpec,
  localBeat: number,
  stepInBeat: number
): { midi: number; holdSteps: number; accent: boolean } | null {
  const b = ((localBeat % BEATS_PER_STAGE) + BEATS_PER_STAGE) % BEATS_PER_STAGE;
  const s = ((stepInBeat % 4) + 4) % 4;
  if (b === 31) return null;

  const idx = b * 4 + s;
  const rawMidi = stage.leadNotes128[idx];
  if (rawMidi <= 0) return null;

  let holdSteps = 1;
  for (let k = idx + 1; k < Math.min(124, idx + 8); k++) {
    if (stage.leadNotes128[k] === -1) {
      holdSteps += 1;
    } else {
      break;
    }
  }

  return {
    midi: rawMidi,
    holdSteps,
    accent: s === 0 || b >= 16
  };
}

export function getEnemyEventsForBeat(stageIndex: number, localBeatInStage: number): EnemySpawnSpec[] {
  const b = ((localBeatInStage % BEATS_PER_STAGE) + BEATS_PER_STAGE) % BEATS_PER_STAGE;
  return computeStageData(stageIndex).spawnsByBeat[b];
}

export function computePulseHeroRank(score: number, stageReached: number, maxCombo: number): string {
  if (score >= 160000 || (stageReached >= 12 && maxCombo >= 90)) return 'S+ DROP GOD';
  if (score >= 85000 || stageReached >= 7) return 'S';
  if (score >= 38000 || stageReached >= 4) return 'A';
  if (score >= 14000 || stageReached >= 2) return 'B';
  return 'C';
}
