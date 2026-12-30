import type { ClubSynthStyle, PsySubgenre, SequencedLeadVoice } from '../../core/audio';

export type EnemyKind = 'drone' | 'twin' | 'heavy' | 'drop';
export type BeatSubdivision = 0 | 0.25 | 0.5 | 0.75;
export type DiatonicChordDegree = 0 | 3 | 5 | 7 | 8 | 10;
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
  chordDegrees: [DiatonicChordDegree, DiatonicChordDegree, DiatonicChordDegree, DiatonicChordDegree];
  chordIsMajor: [boolean, boolean, boolean, boolean];
  scalePitchClasses: number[];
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

// Pure 7-note Natural Minor (Aeolian) intervals
const AEOLIAN_INTERVALS = [0, 2, 3, 5, 7, 8, 10] as const;

// Kick-safe bass masks: steps 0, 4, 8, 12 are ALWAYS 0 so sub never fights the 4-on-floor kick
const BASS_MASKS: Record<DrumGrooveStyle, number[]> = {
  tech_house: [0, 0, 2, 1, 0, 0, 2, 0, 0, 0, 2, 1, 0, 1, 2, 0],
  minimal_tech: [0, 0, 2, 0, 0, 1, 2, 0, 0, 0, 2, 0, 0, 1, 2, 1],
  uk_garage_break: [0, 0, 2, 0, 0, 1, 2, 0, 0, 0, 2, 1, 0, 0, 2, 0],
  broken_techno: [0, 1, 2, 0, 0, 1, 2, 1, 0, 1, 2, 0, 0, 1, 2, 1],
  hardgroove_acid: [0, 1, 2, 1, 0, 0, 2, 1, 0, 1, 2, 1, 0, 2, 1, 2]
};

interface MelodicNoteSpec {
  beat: number;
  step: 0 | 1 | 2 | 3;
  semitone: number;
  holdSteps: number;
  minTier: 1 | 2 | 3 | 4 | 5;
  kind?: EnemyKind;
}

interface ComposedTrack {
  id: number;
  codeTag: string;
  titleKo: string;
  titleEn: string;
  subgenre: PsySubgenre;
  subgenreLabel: string;
  artistVibe: string;
  synthStyle: ClubSynthStyle;
  leadVoice: SequencedLeadVoice;
  drumGroove: DrumGrooveStyle;
  bassMode: BassMode;
  swingMs: number;
  chordDegrees: [DiatonicChordDegree, DiatonicChordDegree, DiatonicChordDegree, DiatonicChordDegree];
  bgStyle: BgStyle;
  primary: string;
  secondary: string;
  bgBottom: string;
  notes: MelodicNoteSpec[];
}

function n(
  beat: number,
  step: 0 | 1 | 2 | 3,
  semitone: number,
  holdSteps = 2,
  minTier: 1 | 2 | 3 | 4 | 5 = 1,
  kind: EnemyKind = 'drone'
): MelodicNoteSpec {
  return { beat, step, semitone, holdSteps, minTier, kind };
}

function wrapSubBassMidi(midi: number): number {
  let m = midi;
  while (m < 28) m += 12;
  while (m > 39) m -= 12;
  return m;
}

function wrapMidRoot(midi: number): number {
  let m = midi;
  while (m < 36) m += 12;
  while (m > 47) m -= 12;
  return m;
}

function wrapMelodicMidi(midi: number): number {
  let m = midi;
  while (m < 48) m += 12;
  while (m > 84) m -= 12;
  return m;
}

function isDiatonicMinorInterval(semitone: number): boolean {
  const pc = ((semitone % 12) + 12) % 12;
  return pc === 0 || pc === 2 || pc === 3 || pc === 5 || pc === 7 || pc === 8 || pc === 10;
}

// 8 Full 32-Beat Composed Diatonic Club Tracks (~54-58 continuous melody notes each;
// minTier 1..5 reveals ~27 -> ~36 -> ~43 -> ~50 -> ~56 playable targets smoothly)
const COMPOSED_TRACKS: ComposedTrack[] = [
  // TRACK 0: MAU P BOUNCE (Dirty Tech-House Brass Pocket, i - i - VI - VII)
  {
    id: 0,
    codeTag: 'MAU P BOUNCE',
    titleKo: '암스테르담 바운스',
    titleEn: 'MAU P BOUNCE',
    subgenre: 'techno',
    subgenreLabel: 'TECH-HOUSE POCKET',
    artistVibe: 'MAU P',
    synthStyle: 'maup_stab',
    leadVoice: 'maup_brass',
    drumGroove: 'tech_house',
    bassMode: 'maup_glide',
    swingMs: 10,
    chordDegrees: [0, 0, 8, 10],
    bgStyle: 'samurai_ecg',
    primary: '#ff2a5f',
    secondary: '#00f0ff',
    bgBottom: '#0a0b14',
    notes: [
      // Bar 0 (0..7) — i chord
      n(0, 0, 0, 2, 1, 'drone'),
      n(0, 2, 3, 2, 3, 'twin'),
      n(1, 0, 7, 2, 2, 'drone'),
      n(1, 3, 5, 1, 5, 'twin'),
      n(2, 0, 3, 2, 1, 'drone'),
      n(2, 2, 0, 2, 4, 'twin'),
      n(3, 0, 7, 2, 1, 'heavy'),
      n(4, 0, 0, 2, 2, 'drone'),
      n(4, 2, 3, 2, 4, 'twin'),
      n(5, 2, 10, 2, 1, 'twin'),
      n(6, 0, 7, 2, 1, 'heavy'),
      n(6, 2, 5, 2, 5, 'twin'),
      n(7, 2, 3, 2, 3, 'twin'),
      // Bar 1 (8..15) — i chord switch-up
      n(8, 0, 0, 2, 1, 'drone'),
      n(8, 2, 5, 2, 4, 'twin'),
      n(9, 0, 3, 2, 1, 'drone'),
      n(9, 2, 5, 2, 1, 'twin'),
      n(10, 0, 7, 2, 1, 'heavy'),
      n(10, 2, 10, 2, 5, 'twin'),
      n(11, 2, 7, 2, 2, 'drone'),
      n(12, 0, 3, 2, 3, 'drone'),
      n(12, 2, 5, 2, 4, 'twin'),
      n(13, 0, 5, 2, 1, 'drone'),
      n(13, 3, 3, 1, 5, 'twin'),
      n(14, 0, 0, 3, 1, 'heavy'),
      n(15, 2, 7, 2, 2, 'twin'),
      // Drop Bar 2 (16..23) — VI chord lift
      n(16, 0, 12, 2, 1, 'heavy'),
      n(16, 2, 10, 2, 3, 'twin'),
      n(17, 0, 8, 2, 2, 'drone'),
      n(17, 2, 12, 2, 1, 'twin'),
      n(18, 0, 15, 2, 1, 'heavy'),
      n(18, 2, 12, 2, 4, 'twin'),
      n(19, 0, 10, 2, 3, 'drone'),
      n(19, 2, 12, 2, 5, 'twin'),
      n(20, 0, 8, 2, 1, 'drone'),
      n(20, 2, 12, 2, 1, 'twin'),
      n(21, 0, 15, 2, 1, 'drone'),
      n(21, 2, 12, 2, 4, 'twin'),
      n(22, 0, 10, 2, 1, 'heavy'),
      n(22, 2, 8, 2, 5, 'twin'),
      n(23, 2, 12, 2, 2, 'twin'),
      // Drop Tail Bar 3a (24..27) — VII chord resolve
      n(24, 0, 10, 2, 1, 'drone'),
      n(24, 2, 14, 2, 1, 'twin'),
      n(25, 0, 15, 2, 1, 'drone'),
      n(25, 2, 14, 2, 3, 'twin'),
      n(26, 0, 12, 2, 1, 'heavy'),
      n(26, 2, 10, 2, 4, 'twin'),
      n(27, 0, 7, 2, 2, 'drone'),
      n(27, 2, 10, 2, 5, 'twin'),
      // Pre-Drop Build (28..30) -> Beat 31 Vacuum
      n(28, 0, 7, 2, 1, 'drone'),
      n(28, 2, 10, 2, 2, 'twin'),
      n(29, 0, 12, 2, 1, 'drone'),
      n(29, 2, 14, 2, 3, 'twin'),
      n(30, 0, 15, 2, 1, 'heavy'),
      n(30, 2, 12, 2, 2, 'heavy'),
      // Extra Tier 5 melodic embellishments (diatonic)
      n(1, 2, 5, 2, 5, 'twin'),
      n(3, 2, 3, 2, 5, 'twin'),
      n(5, 0, 7, 2, 5, 'drone'),
      n(7, 0, 5, 2, 5, 'drone'),
      n(11, 0, 5, 2, 5, 'drone')
    ]
  },

  // TRACK 1: BORIS MINIMAL ECHO (High-Tech Minimal Octave Pluck, i - VI - III - VII)
  {
    id: 1,
    codeTag: 'BORIS MINIMAL',
    titleKo: '하이테크 미니멀 에코',
    titleEn: 'BORIS MINIMAL ECHO',
    subgenre: 'prog_psy',
    subgenreLabel: 'HIGH-TECH MINIMAL',
    artistVibe: 'BORIS BREJCHA',
    synthStyle: 'boris_minimal',
    leadVoice: 'boris_pluck',
    drumGroove: 'minimal_tech',
    bassMode: 'boris_minimal',
    swingMs: 4,
    chordDegrees: [0, 8, 3, 10],
    bgStyle: 'monochrome_invert',
    primary: '#00f0ff',
    secondary: '#ff2a5f',
    bgBottom: '#090910',
    notes: [
      // Bar 0 (0..7) — i chord
      n(0, 0, 0, 2, 1, 'drone'),
      n(0, 2, 12, 2, 2, 'twin'),
      n(1, 2, 10, 2, 4, 'twin'),
      n(2, 0, 3, 2, 1, 'drone'),
      n(2, 2, 12, 2, 1, 'twin'),
      n(3, 0, 7, 2, 1, 'heavy'),
      n(3, 2, 5, 2, 5, 'twin'),
      n(4, 0, 8, 2, 1, 'drone'),
      n(4, 2, 7, 2, 3, 'twin'),
      n(5, 0, 5, 2, 2, 'drone'),
      n(5, 2, 3, 2, 4, 'twin'),
      n(6, 0, 2, 2, 1, 'heavy'),
      n(7, 2, 7, 2, 3, 'twin'),
      // Bar 1 (8..15) — VI chord (0, 3, 8, 12 fit Ab/VI cleanly)
      n(8, 0, 8, 2, 1, 'drone'),
      n(8, 2, 12, 2, 1, 'twin'),
      n(9, 0, 15, 2, 1, 'heavy'),
      n(9, 2, 12, 2, 5, 'twin'),
      n(10, 2, 8, 2, 2, 'drone'),
      n(11, 2, 10, 2, 1, 'twin'),
      n(12, 0, 8, 2, 1, 'drone'),
      n(12, 2, 7, 2, 4, 'twin'),
      n(13, 0, 3, 2, 1, 'drone'),
      n(13, 2, 2, 2, 2, 'twin'),
      n(14, 0, 0, 3, 1, 'heavy'),
      n(15, 2, 7, 2, 3, 'twin'),
      // Drop Bar 2 (16..23) — III chord (3, 7, 10, 15)
      n(16, 0, 15, 2, 1, 'heavy'),
      n(16, 2, 14, 2, 1, 'twin'),
      n(17, 0, 10, 2, 1, 'drone'),
      n(17, 2, 12, 2, 4, 'twin'),
      n(18, 0, 15, 2, 1, 'heavy'),
      n(18, 2, 12, 2, 5, 'twin'),
      n(19, 0, 7, 2, 2, 'drone'),
      n(19, 2, 10, 2, 3, 'twin'),
      n(20, 0, 10, 2, 1, 'drone'),
      n(20, 2, 12, 2, 1, 'twin'),
      n(21, 0, 15, 2, 2, 'drone'),
      n(21, 2, 7, 2, 1, 'twin'),
      n(22, 0, 8, 2, 1, 'drone'),
      n(22, 2, 10, 2, 1, 'twin'),
      n(23, 0, 12, 2, 1, 'heavy'),
      n(23, 2, 15, 2, 5, 'twin'),
      // Drop Bar 3a (24..27) — VII chord (2, 5, 10, 14)
      n(24, 0, 10, 2, 1, 'drone'),
      n(24, 2, 14, 2, 3, 'twin'),
      n(25, 0, 10, 2, 1, 'drone'),
      n(25, 2, 12, 2, 1, 'twin'),
      n(26, 0, 14, 2, 1, 'heavy'),
      n(26, 2, 10, 2, 4, 'twin'),
      n(27, 0, 7, 2, 2, 'drone'),
      n(27, 2, 5, 2, 5, 'twin'),
      // Pre-Drop Build (28..30)
      n(28, 0, 7, 2, 1, 'drone'),
      n(28, 2, 10, 2, 2, 'twin'),
      n(29, 0, 12, 2, 1, 'drone'),
      n(29, 2, 15, 2, 3, 'twin'),
      n(30, 0, 14, 2, 1, 'heavy'),
      n(30, 2, 15, 2, 2, 'heavy'),
      // Extra Tier 5 melodic embellishments (diatonic)
      n(1, 0, 7, 2, 5, 'drone'),
      n(7, 0, 3, 2, 5, 'drone'),
      n(10, 0, 10, 2, 5, 'drone'),
      n(11, 0, 8, 2, 5, 'drone'),
      n(15, 0, 3, 2, 5, 'drone')
    ]
  },

  // TRACK 2: FRED EUPHORIA (Euphoric UK Club House, i - VI - VII - v)
  {
    id: 2,
    codeTag: 'FRED EUPHORIA',
    titleKo: '라이츠 유포리아',
    titleEn: 'FRED EUPHORIA',
    subgenre: 'fullon',
    subgenreLabel: 'UK EUPHORIC CLUB',
    artistVibe: 'FRED AGAIN..',
    synthStyle: 'fred_euphoria',
    leadVoice: 'fred_anthem',
    drumGroove: 'uk_garage_break',
    bassMode: 'fred_rumble',
    swingMs: 8,
    chordDegrees: [0, 8, 10, 7],
    bgStyle: 'motion_4096',
    primary: '#00f0ff',
    secondary: '#fde047',
    bgBottom: '#08101c',
    notes: [
      // Bar 0 (0..7) — i chord
      n(0, 0, 0, 1, 1, 'drone'),
      n(0, 3, 7, 1, 1, 'twin'),
      n(1, 2, 10, 2, 1, 'drone'),
      n(2, 0, 12, 2, 1, 'heavy'),
      n(2, 2, 10, 2, 4, 'twin'),
      n(3, 2, 7, 2, 3, 'twin'),
      n(4, 0, 7, 2, 1, 'drone'),
      n(4, 2, 10, 2, 5, 'twin'),
      n(5, 2, 5, 2, 1, 'twin'),
      n(6, 0, 3, 2, 1, 'heavy'),
      n(6, 2, 5, 2, 4, 'twin'),
      n(7, 2, 7, 2, 2, 'twin'),
      // Bar 1 (8..15) — VI chord
      n(8, 0, 8, 2, 1, 'drone'),
      n(8, 2, 3, 2, 1, 'twin'),
      n(9, 0, 7, 2, 3, 'drone'),
      n(9, 2, 12, 2, 1, 'twin'),
      n(10, 0, 15, 2, 1, 'heavy'),
      n(10, 2, 12, 2, 5, 'twin'),
      n(11, 2, 8, 2, 2, 'drone'),
      n(12, 0, 12, 1, 1, 'drone'),
      n(12, 3, 10, 1, 1, 'twin'),
      n(13, 2, 7, 2, 1, 'drone'),
      n(14, 0, 3, 2, 1, 'heavy'),
      n(14, 2, 7, 2, 4, 'twin'),
      n(15, 2, 10, 2, 3, 'twin'),
      // Drop Bar 2 (16..23) — VII chord anthem
      n(16, 0, 14, 1, 1, 'heavy'),
      n(16, 3, 12, 1, 1, 'twin'),
      n(17, 2, 10, 2, 1, 'drone'),
      n(18, 0, 15, 2, 1, 'heavy'),
      n(18, 2, 14, 2, 4, 'twin'),
      n(19, 2, 10, 2, 2, 'twin'),
      n(20, 0, 10, 2, 1, 'drone'),
      n(20, 2, 12, 2, 1, 'twin'),
      n(21, 0, 14, 2, 1, 'drone'),
      n(21, 2, 12, 2, 1, 'twin'),
      n(22, 0, 10, 2, 1, 'heavy'),
      n(22, 2, 7, 2, 5, 'twin'),
      n(23, 2, 10, 2, 3, 'twin'),
      // Drop Bar 3a (24..27) — v chord resolve
      n(24, 0, 7, 1, 1, 'drone'),
      n(24, 3, 10, 1, 1, 'twin'),
      n(25, 2, 12, 2, 1, 'drone'),
      n(26, 0, 15, 2, 1, 'heavy'),
      n(26, 2, 14, 2, 4, 'twin'),
      n(27, 0, 12, 2, 1, 'twin'),
      n(27, 2, 10, 2, 5, 'twin'),
      // Pre-Drop Build (28..30)
      n(28, 0, 7, 2, 1, 'drone'),
      n(28, 2, 10, 2, 2, 'twin'),
      n(29, 0, 12, 2, 1, 'drone'),
      n(29, 2, 14, 2, 3, 'twin'),
      n(30, 0, 15, 2, 1, 'heavy'),
      n(30, 2, 17, 2, 2, 'heavy'),
      // Extra Tier 5 melodic embellishments (diatonic)
      n(1, 0, 7, 2, 5, 'drone'),
      n(3, 0, 10, 2, 5, 'drone'),
      n(5, 0, 7, 2, 5, 'drone'),
      n(7, 0, 5, 2, 5, 'drone'),
      n(11, 0, 10, 2, 5, 'drone'),
      n(13, 0, 8, 2, 5, 'drone'),
      n(15, 0, 12, 2, 5, 'drone'),
      n(19, 0, 12, 2, 5, 'drone'),
      n(23, 0, 14, 2, 5, 'drone'),
      n(25, 0, 10, 2, 5, 'drone')
    ]
  },

  // TRACK 3: METRO HORN DROP (Warehouse Tech Anthem, i - i - iv - VII)
  {
    id: 3,
    codeTag: 'METRO HORNS',
    titleKo: '메트로 웨어하우스 혼',
    titleEn: 'METRO HORN DROP',
    subgenre: 'techno',
    subgenreLabel: 'WAREHOUSE TECHNO',
    artistVibe: 'MAU P // TAIKO',
    synthStyle: 'maup_stab',
    leadVoice: 'samurai_tech',
    drumGroove: 'broken_techno',
    bassMode: 'maup_glide',
    swingMs: 6,
    chordDegrees: [0, 0, 5, 10],
    bgStyle: 'saber_tunnel',
    primary: '#ff2a5f',
    secondary: '#00f0ff',
    bgBottom: '#100c20',
    notes: [
      // Bar 0 (0..7)
      n(0, 0, 0, 2, 1, 'drone'),
      n(1, 0, 3, 2, 1, 'drone'),
      n(1, 2, 5, 2, 4, 'twin'),
      n(2, 0, 7, 2, 1, 'drone'),
      n(2, 2, 5, 2, 1, 'twin'),
      n(3, 0, 3, 2, 1, 'heavy'),
      n(4, 0, 0, 2, 1, 'drone'),
      n(4, 2, 2, 2, 3, 'twin'),
      n(5, 0, 3, 2, 1, 'drone'),
      n(5, 2, 5, 2, 1, 'twin'),
      n(6, 0, 7, 2, 1, 'heavy'),
      n(6, 2, 10, 2, 5, 'twin'),
      n(7, 2, 7, 2, 2, 'twin'),
      // Bar 1 (8..15)
      n(8, 0, 0, 2, 1, 'drone'),
      n(8, 2, 3, 2, 1, 'twin'),
      n(9, 0, 5, 2, 1, 'drone'),
      n(9, 2, 7, 2, 4, 'twin'),
      n(10, 0, 8, 2, 1, 'heavy'),
      n(10, 2, 7, 2, 3, 'twin'),
      n(11, 2, 10, 2, 1, 'twin'),
      n(12, 0, 7, 2, 1, 'drone'),
      n(12, 2, 5, 2, 4, 'twin'),
      n(13, 0, 3, 2, 1, 'drone'),
      n(13, 2, 2, 2, 1, 'twin'),
      n(14, 0, 0, 2, 1, 'heavy'),
      n(15, 2, 5, 2, 3, 'twin'),
      // Drop Bar 2 (16..23) — iv chord
      n(16, 0, 12, 2, 1, 'heavy'),
      n(16, 2, 8, 2, 4, 'twin'),
      n(17, 0, 10, 2, 1, 'heavy'),
      n(17, 2, 12, 2, 5, 'twin'),
      n(18, 0, 8, 2, 1, 'drone'),
      n(18, 2, 12, 2, 1, 'twin'),
      n(19, 2, 10, 2, 1, 'drone'),
      n(20, 0, 15, 2, 1, 'heavy'),
      n(20, 2, 14, 2, 4, 'twin'),
      n(21, 0, 12, 2, 1, 'drone'),
      n(21, 2, 10, 2, 1, 'twin'),
      n(22, 0, 8, 2, 1, 'heavy'),
      n(22, 2, 10, 2, 5, 'twin'),
      n(23, 0, 12, 2, 1, 'twin'),
      // Drop Bar 3a (24..27) — VII chord
      n(24, 0, 10, 2, 1, 'drone'),
      n(24, 2, 14, 2, 1, 'twin'),
      n(25, 0, 12, 2, 1, 'drone'),
      n(25, 2, 15, 2, 1, 'twin'),
      n(26, 0, 14, 2, 1, 'heavy'),
      n(26, 2, 12, 2, 3, 'twin'),
      n(27, 0, 10, 2, 1, 'heavy'),
      n(27, 2, 7, 2, 5, 'twin'),
      // Pre-Drop Build (28..30)
      n(28, 0, 5, 2, 1, 'drone'),
      n(28, 2, 7, 2, 2, 'twin'),
      n(29, 0, 10, 2, 1, 'drone'),
      n(29, 2, 12, 2, 3, 'twin'),
      n(30, 0, 15, 2, 1, 'heavy'),
      n(30, 2, 14, 2, 2, 'heavy'),
      // Extra Tier 5 melodic embellishments (diatonic)
      n(3, 2, 5, 2, 5, 'twin'),
      n(7, 0, 5, 2, 5, 'drone'),
      n(11, 0, 8, 2, 5, 'drone'),
      n(15, 0, 3, 2, 5, 'drone'),
      n(19, 0, 12, 2, 5, 'drone')
    ]
  },

  // TRACK 4: SAMURAI PULSE (Driving 140 BPM Cyber-Koto Techno, i - iv - VI - v)
  {
    id: 4,
    codeTag: 'SAMURAI PULSE',
    titleKo: '사이버 사무라이 펄스',
    titleEn: 'SAMURAI PULSE',
    subgenre: 'darkpsy',
    subgenreLabel: 'CYBER TECHNO DRIVE',
    artistVibe: 'SAMURAI // TECHNO',
    synthStyle: 'fred_euphoria',
    leadVoice: 'samurai_tech',
    drumGroove: 'tech_house',
    bassMode: 'fullon_gallop',
    swingMs: 4,
    chordDegrees: [0, 5, 8, 7],
    bgStyle: 'minimal_laser_cage',
    primary: '#fde047',
    secondary: '#00f0ff',
    bgBottom: '#141008',
    notes: [
      // Bar 0 (0..7)
      n(0, 0, 0, 2, 1, 'drone'),
      n(0, 3, 7, 1, 1, 'twin'),
      n(1, 2, 10, 2, 1, 'twin'),
      n(2, 0, 12, 2, 1, 'drone'),
      n(2, 3, 10, 1, 1, 'twin'),
      n(3, 0, 7, 2, 1, 'heavy'),
      n(4, 0, 3, 2, 1, 'drone'),
      n(4, 2, 5, 2, 4, 'twin'),
      n(5, 2, 7, 2, 1, 'twin'),
      n(6, 0, 10, 2, 1, 'heavy'),
      n(6, 2, 7, 2, 3, 'twin'),
      n(7, 0, 3, 2, 1, 'twin'),
      // Bar 1 (8..15) — iv chord
      n(8, 0, 5, 2, 1, 'drone'),
      n(8, 3, 8, 1, 1, 'twin'),
      n(9, 0, 12, 2, 1, 'heavy'),
      n(9, 2, 10, 2, 4, 'twin'),
      n(10, 2, 8, 2, 1, 'drone'),
      n(11, 0, 7, 2, 1, 'drone'),
      n(11, 3, 5, 1, 1, 'twin'),
      n(12, 0, 8, 2, 1, 'heavy'),
      n(12, 2, 10, 2, 5, 'twin'),
      n(13, 2, 7, 2, 1, 'twin'),
      n(14, 0, 5, 2, 1, 'heavy'),
      n(14, 2, 3, 2, 3, 'twin'),
      n(15, 2, 7, 2, 2, 'twin'),
      // Drop Bar 2 (16..23) — VI chord lift
      n(16, 0, 12, 2, 1, 'drone'),
      n(16, 3, 10, 1, 1, 'twin'),
      n(17, 0, 15, 2, 1, 'heavy'),
      n(17, 2, 12, 2, 5, 'twin'),
      n(18, 0, 12, 2, 1, 'drone'),
      n(18, 3, 10, 1, 1, 'twin'),
      n(19, 2, 8, 2, 1, 'drone'),
      n(20, 0, 15, 2, 1, 'heavy'),
      n(20, 2, 14, 2, 4, 'twin'),
      n(21, 0, 12, 2, 1, 'drone'),
      n(21, 2, 10, 2, 1, 'twin'),
      n(22, 0, 8, 2, 1, 'drone'),
      n(22, 3, 10, 1, 1, 'twin'),
      n(23, 0, 12, 2, 1, 'heavy'),
      // Drop Bar 3a (24..27) — v chord resolve
      n(24, 0, 10, 2, 1, 'drone'),
      n(24, 2, 12, 2, 1, 'twin'),
      n(25, 0, 14, 2, 1, 'drone'),
      n(25, 2, 12, 2, 1, 'twin'),
      n(26, 0, 10, 2, 1, 'drone'),
      n(26, 3, 7, 1, 1, 'twin'),
      n(27, 0, 12, 2, 1, 'heavy'),
      n(27, 2, 14, 2, 5, 'twin'),
      // Pre-Drop Build (28..30)
      n(28, 0, 7, 2, 1, 'drone'),
      n(28, 2, 10, 2, 2, 'twin'),
      n(29, 0, 12, 2, 1, 'drone'),
      n(29, 2, 14, 2, 3, 'twin'),
      n(30, 0, 15, 2, 1, 'heavy'),
      n(30, 2, 12, 2, 2, 'heavy'),
      // Extra Tier 5 melodic embellishments (diatonic)
      n(1, 0, 8, 2, 5, 'drone'),
      n(5, 0, 5, 2, 5, 'drone'),
      n(10, 0, 10, 2, 5, 'drone'),
      n(13, 0, 8, 2, 5, 'drone'),
      n(19, 0, 10, 2, 5, 'drone')
    ]
  },

  // TRACK 5: PURPLE NOISE (Melodic Minimal Climax, i - iv - III - VII)
  {
    id: 5,
    codeTag: 'PURPLE NOISE',
    titleKo: '퍼플 노이즈 클라이맥스',
    titleEn: 'PURPLE NOISE',
    subgenre: 'goa',
    subgenreLabel: 'MELODIC MINIMAL',
    artistVibe: 'BORIS BREJCHA',
    synthStyle: 'boris_minimal',
    leadVoice: 'boris_pluck',
    drumGroove: 'minimal_tech',
    bassMode: 'boris_minimal',
    swingMs: 2,
    chordDegrees: [0, 5, 3, 10],
    bgStyle: 'samurai_ecg',
    primary: '#00f0ff',
    secondary: '#ff2a5f',
    bgBottom: '#081312',
    notes: [
      // Bar 0 (0..7)
      n(0, 0, 0, 2, 1, 'drone'),
      n(0, 2, 7, 2, 4, 'twin'),
      n(1, 0, 3, 2, 1, 'drone'),
      n(1, 2, 12, 2, 1, 'twin'),
      n(2, 0, 7, 2, 1, 'drone'),
      n(2, 2, 10, 2, 1, 'twin'),
      n(3, 0, 12, 2, 1, 'heavy'),
      n(4, 0, 8, 2, 1, 'drone'),
      n(4, 2, 7, 2, 4, 'twin'),
      n(5, 0, 7, 2, 1, 'drone'),
      n(5, 2, 5, 2, 1, 'twin'),
      n(6, 0, 3, 2, 1, 'heavy'),
      n(6, 2, 5, 2, 5, 'twin'),
      n(7, 2, 7, 2, 3, 'twin'),
      // Bar 1 (8..15) — iv chord
      n(8, 0, 5, 2, 1, 'drone'),
      n(8, 3, 8, 1, 1, 'twin'),
      n(9, 2, 12, 2, 1, 'drone'),
      n(10, 0, 8, 2, 1, 'heavy'),
      n(10, 2, 10, 2, 4, 'twin'),
      n(11, 0, 12, 2, 1, 'twin'),
      n(11, 2, 10, 2, 5, 'twin'),
      n(12, 0, 8, 2, 1, 'drone'),
      n(12, 2, 7, 2, 1, 'twin'),
      n(13, 0, 5, 2, 1, 'drone'),
      n(13, 2, 3, 2, 1, 'twin'),
      n(14, 0, 2, 2, 1, 'heavy'),
      n(14, 2, 5, 2, 5, 'twin'),
      n(15, 2, 7, 2, 3, 'twin'),
      // Drop Bar 2 (16..23) — III chord
      n(16, 0, 12, 2, 1, 'drone'),
      n(16, 2, 15, 2, 1, 'twin'),
      n(17, 0, 14, 2, 1, 'heavy'),
      n(17, 2, 12, 2, 4, 'twin'),
      n(18, 2, 10, 2, 1, 'twin'),
      n(19, 0, 7, 2, 1, 'drone'),
      n(19, 2, 12, 2, 1, 'twin'),
      n(20, 0, 14, 2, 1, 'drone'),
      n(20, 2, 12, 2, 1, 'twin'),
      n(21, 0, 10, 2, 1, 'drone'),
      n(21, 2, 7, 2, 1, 'twin'),
      n(22, 0, 15, 2, 1, 'heavy'),
      n(22, 2, 12, 2, 5, 'twin'),
      n(23, 0, 10, 2, 1, 'heavy'),
      // Drop Bar 3a (24..27) — VII chord
      n(24, 0, 10, 2, 1, 'drone'),
      n(24, 2, 14, 2, 1, 'twin'),
      n(25, 0, 12, 2, 1, 'drone'),
      n(25, 2, 14, 2, 1, 'twin'),
      n(26, 0, 15, 2, 1, 'drone'),
      n(26, 2, 12, 2, 1, 'twin'),
      n(27, 0, 19, 2, 1, 'heavy'),
      n(27, 2, 15, 2, 5, 'twin'),
      // Pre-Drop Build (28..30)
      n(28, 0, 7, 2, 1, 'drone'),
      n(28, 2, 10, 2, 2, 'twin'),
      n(29, 0, 12, 2, 1, 'drone'),
      n(29, 2, 15, 2, 3, 'twin'),
      n(30, 0, 14, 2, 1, 'heavy'),
      n(30, 2, 17, 2, 2, 'heavy')
    ]
  },

  // TRACK 6: TURN ON THE LIGHTS (Peak UK Rave Chorus, VI - VII - i - i)
  {
    id: 6,
    codeTag: 'TURN ON LIGHTS',
    titleKo: '턴 온 더 라이츠 유포리아',
    titleEn: 'TURN ON THE LIGHTS',
    subgenre: 'fullon',
    subgenreLabel: 'UK RAVE ANTHEM',
    artistVibe: 'FRED AGAIN..',
    synthStyle: 'fred_euphoria',
    leadVoice: 'fred_anthem',
    drumGroove: 'uk_garage_break',
    bassMode: 'goa_octave',
    swingMs: 4,
    chordDegrees: [8, 10, 0, 0],
    bgStyle: 'monochrome_invert',
    primary: '#f8fafc',
    secondary: '#ff2a5f',
    bgBottom: '#0b0b10',
    notes: [
      // Bar 0 (0..7) — VI chord
      n(0, 0, 8, 2, 1, 'drone'),
      n(0, 2, 12, 2, 5, 'twin'),
      n(1, 0, 7, 2, 1, 'drone'),
      n(1, 2, 10, 2, 1, 'twin'),
      n(2, 0, 12, 2, 1, 'drone'),
      n(2, 3, 10, 1, 1, 'twin'),
      n(3, 0, 8, 2, 1, 'heavy'),
      n(4, 0, 7, 2, 1, 'drone'),
      n(4, 2, 8, 2, 5, 'twin'),
      n(5, 0, 10, 2, 1, 'drone'),
      n(5, 2, 12, 2, 5, 'twin'),
      n(6, 0, 15, 2, 1, 'heavy'),
      n(6, 2, 12, 2, 5, 'twin'),
      n(7, 0, 10, 2, 1, 'twin'),
      // Bar 1 (8..15) — VII chord
      n(8, 0, 10, 2, 1, 'drone'),
      n(8, 3, 14, 1, 1, 'twin'),
      n(9, 2, 12, 2, 1, 'drone'),
      n(10, 0, 10, 2, 1, 'drone'),
      n(10, 2, 14, 2, 1, 'twin'),
      n(11, 0, 15, 2, 1, 'heavy'),
      n(11, 2, 14, 2, 5, 'twin'),
      n(12, 0, 14, 2, 1, 'drone'),
      n(12, 2, 12, 2, 5, 'twin'),
      n(13, 0, 10, 2, 1, 'drone'),
      n(13, 2, 7, 2, 1, 'twin'),
      n(14, 0, 5, 2, 1, 'heavy'),
      n(15, 0, 7, 2, 1, 'twin'),
      n(15, 2, 10, 2, 3, 'twin'),
      // Drop Bar 2 (16..23) — i chord explosion
      n(16, 0, 12, 2, 1, 'drone'),
      n(16, 2, 14, 2, 1, 'twin'),
      n(17, 0, 15, 2, 1, 'drone'),
      n(17, 2, 14, 2, 1, 'twin'),
      n(18, 0, 12, 2, 1, 'heavy'),
      n(18, 2, 10, 2, 5, 'twin'),
      n(19, 0, 10, 2, 1, 'drone'),
      n(19, 2, 12, 2, 1, 'twin'),
      n(20, 0, 15, 2, 1, 'drone'),
      n(20, 2, 14, 2, 5, 'twin'),
      n(21, 0, 12, 2, 1, 'drone'),
      n(21, 2, 10, 2, 1, 'twin'),
      n(22, 0, 19, 2, 1, 'heavy'),
      n(22, 2, 15, 2, 5, 'twin'),
      n(23, 0, 15, 2, 1, 'drone'),
      n(23, 2, 14, 2, 1, 'twin'),
      // Drop Bar 3a (24..27) — i chord chorus peak
      n(24, 0, 12, 2, 1, 'drone'),
      n(24, 2, 15, 2, 1, 'twin'),
      n(25, 0, 19, 2, 1, 'heavy'),
      n(25, 2, 15, 2, 4, 'twin'),
      n(26, 0, 15, 2, 1, 'drone'),
      n(26, 2, 14, 2, 1, 'twin'),
      n(27, 0, 12, 2, 1, 'heavy'),
      n(27, 2, 10, 2, 5, 'twin'),
      // Pre-Drop Build (28..30)
      n(28, 0, 7, 2, 1, 'drone'),
      n(28, 2, 10, 2, 1, 'twin'),
      n(29, 0, 12, 2, 1, 'drone'),
      n(29, 2, 15, 2, 1, 'twin'),
      n(30, 0, 14, 2, 1, 'heavy'),
      n(30, 2, 17, 2, 2, 'heavy')
    ]
  },

  // TRACK 7: BERLIN 303 ACID (Hypnotic 303 Minor Rave, i - i - VI - v)
  {
    id: 7,
    codeTag: 'BERLIN 303',
    titleKo: '베를린 303 애시드 케이지',
    titleEn: 'BERLIN 303 ACID',
    subgenre: 'acid',
    subgenreLabel: '303 HARDGROOVE',
    artistVibe: 'ACID WAREHOUSE',
    synthStyle: 'acid_warehouse',
    leadVoice: 'acid_psy',
    drumGroove: 'hardgroove_acid',
    bassMode: 'offbeat',
    swingMs: 0,
    chordDegrees: [0, 0, 8, 7],
    bgStyle: 'minimal_laser_cage',
    primary: '#fde047',
    secondary: '#00f0ff',
    bgBottom: '#08141c',
    notes: [
      // Bar 0 (0..7)
      n(0, 0, 0, 2, 1, 'drone'),
      n(0, 3, 3, 1, 1, 'twin'),
      n(1, 2, 5, 2, 1, 'drone'),
      n(2, 0, 7, 2, 1, 'drone'),
      n(2, 2, 5, 2, 1, 'twin'),
      n(3, 0, 3, 2, 1, 'heavy'),
      n(4, 0, 0, 2, 1, 'drone'),
      n(4, 2, 7, 2, 1, 'twin'),
      n(5, 0, 8, 2, 1, 'drone'),
      n(5, 2, 7, 2, 1, 'twin'),
      n(6, 0, 12, 2, 1, 'heavy'),
      n(6, 2, 10, 2, 4, 'twin'),
      n(7, 0, 10, 2, 1, 'twin'),
      n(7, 2, 7, 2, 5, 'twin'),
      // Bar 1 (8..15)
      n(8, 0, 0, 2, 1, 'drone'),
      n(8, 2, 3, 2, 1, 'twin'),
      n(9, 0, 7, 2, 1, 'drone'),
      n(9, 3, 8, 1, 1, 'twin'),
      n(10, 2, 10, 2, 1, 'drone'),
      n(11, 0, 12, 2, 1, 'heavy'),
      n(11, 2, 10, 2, 4, 'twin'),
      n(12, 0, 10, 2, 1, 'drone'),
      n(12, 2, 8, 2, 1, 'twin'),
      n(13, 0, 7, 2, 1, 'drone'),
      n(13, 2, 3, 2, 1, 'twin'),
      n(14, 0, 2, 2, 1, 'heavy'),
      n(14, 2, 3, 2, 5, 'twin'),
      n(15, 0, 0, 2, 1, 'drone'),
      // Drop Bar 2 (16..23) — VI chord
      n(16, 0, 12, 2, 1, 'drone'),
      n(16, 2, 15, 2, 1, 'twin'),
      n(17, 0, 14, 2, 1, 'drone'),
      n(17, 2, 12, 2, 1, 'twin'),
      n(18, 0, 12, 2, 1, 'drone'),
      n(18, 2, 15, 2, 1, 'twin'),
      n(19, 0, 19, 2, 1, 'heavy'),
      n(19, 2, 15, 2, 4, 'twin'),
      n(20, 0, 15, 2, 1, 'drone'),
      n(20, 2, 14, 2, 1, 'twin'),
      n(21, 0, 12, 2, 1, 'drone'),
      n(21, 2, 10, 2, 1, 'twin'),
      n(22, 0, 15, 2, 1, 'heavy'),
      n(22, 2, 14, 2, 5, 'twin'),
      n(23, 0, 12, 2, 1, 'drone'),
      n(23, 2, 10, 2, 1, 'twin'),
      // Drop Bar 3a (24..27) — v chord
      n(24, 0, 12, 2, 1, 'drone'),
      n(24, 2, 15, 2, 1, 'twin'),
      n(25, 0, 19, 2, 1, 'heavy'),
      n(25, 2, 15, 2, 4, 'twin'),
      n(26, 0, 15, 2, 1, 'drone'),
      n(26, 2, 14, 2, 1, 'twin'),
      n(27, 0, 12, 2, 1, 'heavy'),
      n(27, 2, 15, 2, 1, 'twin'),
      // Pre-Drop Build (28..30)
      n(28, 0, 7, 2, 1, 'drone'),
      n(28, 2, 10, 2, 1, 'twin'),
      n(29, 0, 12, 2, 1, 'drone'),
      n(29, 2, 15, 2, 1, 'twin'),
      n(30, 0, 14, 2, 1, 'heavy'),
      n(30, 2, 17, 2, 5, 'heavy')
    ]
  }
];

interface StageMetaOverride {
  bpm: number;
  codeName: string;
  titleKo: string;
  titleEn: string;
  subgenre?: PsySubgenre;
  subgenreLabel?: string;
  artistVibe?: string;
  leadVoice?: SequencedLeadVoice;
  drumGroove?: DrumGrooveStyle;
  bassMode?: BassMode;
  bgStyle?: BgStyle;
  primary?: string;
  secondary?: string;
  cutoffBase: number;
}

const CURATED_STAGE_OVERRIDES: StageMetaOverride[] = [
  { bpm: 124, codeName: '01 // MAU P BOUNCE', titleKo: '암스테르담 바운스', titleEn: 'MAU P BOUNCE', cutoffBase: 1420 },
  { bpm: 128, codeName: '02 // BORIS MINIMAL', titleKo: '하이테크 미니멀 에코', titleEn: 'BORIS MINIMAL ECHO', cutoffBase: 1580 },
  { bpm: 132, codeName: '03 // UK GARAGE', titleKo: '라이츠 유포리아', titleEn: 'FRED EUPHORIA', cutoffBase: 1640 },
  { bpm: 136, codeName: '04 // METRO HORNS', titleKo: '메트로 웨어하우스 혼', titleEn: 'METRO HORN DROP', cutoffBase: 1700 },
  { bpm: 140, codeName: '05 // SAMURAI PULSE', titleKo: '사이버 사무라이 펄스', titleEn: 'SAMURAI PULSE', cutoffBase: 1820 },
  { bpm: 144, codeName: '06 // PURPLE NOISE', titleKo: '퍼플 노이즈 클라이맥스', titleEn: 'PURPLE NOISE', cutoffBase: 1940 },
  { bpm: 148, codeName: '07 // TURN ON LIGHTS', titleKo: '턴 온 더 라이츠 유포리아', titleEn: 'TURN ON THE LIGHTS', cutoffBase: 2060 },
  { bpm: 152, codeName: '08 // BERLIN 303', titleKo: '베를린 303 애시드 케이지', titleEn: 'BERLIN 303 ACID', cutoffBase: 2180 },
  {
    bpm: 156,
    codeName: '09 // HYPER SAMURAI',
    titleKo: '사이버 카타나 156',
    titleEn: 'CYBER KATANA 156',
    subgenre: 'techno',
    subgenreLabel: 'CYBER TECH-HOUSE',
    artistVibe: 'MAU P // TAIKO',
    drumGroove: 'broken_techno',
    bassMode: 'fullon_gallop',
    bgStyle: 'saber_tunnel',
    primary: '#ff2a5f',
    secondary: '#00f0ff',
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
    leadVoice: 'euro_apple',
    drumGroove: 'hardgroove_acid',
    bassMode: 'goa_octave',
    bgStyle: 'motion_4096',
    primary: '#00f0ff',
    secondary: '#fde047',
    cutoffBase: 2360
  },
  {
    bpm: 168,
    codeName: '11 // ECLIPSE RAVE',
    titleKo: '이클립스 유포리아 168',
    titleEn: 'ECLIPSE RAVE 168',
    subgenre: 'forest',
    subgenreLabel: 'HYPER UK ANTHEM',
    artistVibe: 'FRED x PSY',
    leadVoice: 'maup_brass',
    drumGroove: 'uk_garage_break',
    bassMode: 'hitech_fm',
    bgStyle: 'minimal_laser_cage',
    primary: '#ff2a5f',
    secondary: '#f8fafc',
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
    leadVoice: 'acid_psy',
    drumGroove: 'hardgroove_acid',
    bassMode: 'hitech_fm',
    bgStyle: 'saber_tunnel',
    primary: '#fde047',
    secondary: '#ff2a5f',
    cutoffBase: 2580
  }
];

const INFINITE_SUBGENRES: Array<{ subgenre: PsySubgenre; label: string }> = [
  { subgenre: 'fullon', label: 'HYPERSPACE SABER' },
  { subgenre: 'hitech', label: 'HI-TECH VECTOR' },
  { subgenre: 'goa', label: 'MONOCHROME MINIMAL' },
  { subgenre: 'darkpsy', label: 'LASER WAREHOUSE' },
  { subgenre: 'forest', label: 'ACID ODYSSEY' }
];

const INFINITE_PALETTES: Array<{ primary: string; secondary: string; bgBottom: string }> = [
  { primary: '#ff2a5f', secondary: '#00f0ff', bgBottom: '#0c0b16' },
  { primary: '#00f0ff', secondary: '#fde047', bgBottom: '#08131a' },
  { primary: '#f8fafc', secondary: '#ff2a5f', bgBottom: '#0d0b12' },
  { primary: '#fde047', secondary: '#00f0ff', bgBottom: '#11100a' }
];

const INFINITE_BG_STYLES: BgStyle[] = [
  'samurai_ecg',
  'monochrome_invert',
  'saber_tunnel',
  'motion_4096',
  'minimal_laser_cage'
];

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

export function getBassMidiAtStep(
  stage: StageThemeSpec,
  localBeat: number,
  stepInBeat: number
): number {
  const b = ((localBeat % BEATS_PER_STAGE) + BEATS_PER_STAGE) % BEATS_PER_STAGE;
  const barIdx = Math.floor(b / 8) % 4;
  const barSubRoot = wrapSubBassMidi(stage.chordRoots[barIdx]);
  const s = ((stepInBeat % 4) + 4) % 4;

  if (
    s === 2 &&
    (stage.bassMode === 'boris_minimal' ||
      stage.bassMode === 'goa_octave' ||
      stage.bassMode === 'fred_rumble' ||
      stage.bassMode === 'hitech_fm') &&
    b % 2 === 1
  ) {
    return barSubRoot + 12;
  }
  if (s === 3 && b % 4 === 3) {
    return barSubRoot + 7;
  }
  return barSubRoot;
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

  const track = COMPOSED_TRACKS[safeIdx % COMPOSED_TRACKS.length];
  const meta =
    safeIdx < CURATED_STAGE_OVERRIDES.length
      ? CURATED_STAGE_OVERRIDES[safeIdx]
      : {
          bpm: Math.min(192, 172 + (safeIdx - (CURATED_STAGE_OVERRIDES.length - 1)) * 2),
          codeName: `${String(safeIdx + 1).padStart(2, '0')} // SECTOR ${safeIdx + 1}`,
          titleKo: `보이드 섹터 ${safeIdx + 1}`,
          titleEn: `VOID SECTOR ${safeIdx + 1}`,
          subgenre: INFINITE_SUBGENRES[safeIdx % INFINITE_SUBGENRES.length].subgenre,
          subgenreLabel: INFINITE_SUBGENRES[safeIdx % INFINITE_SUBGENRES.length].label,
          artistVibe: 'VOID ODYSSEY',
          bgStyle: INFINITE_BG_STYLES[safeIdx % INFINITE_BG_STYLES.length],
          primary: INFINITE_PALETTES[safeIdx % INFINITE_PALETTES.length].primary,
          secondary: INFINITE_PALETTES[safeIdx % INFINITE_PALETTES.length].secondary,
          cutoffBase: Math.min(2850, 2580 + (safeIdx - 11) * 30)
        };

  const difficultyTier: 1 | 2 | 3 | 4 | 5 =
    safeIdx <= 1 ? 1 : safeIdx <= 3 ? 2 : safeIdx <= 5 ? 3 : safeIdx <= 8 ? 4 : 5;
  const leadBeats = Math.max(1.9, Number((2.65 - Math.min(15, safeIdx) * 0.055).toFixed(2)));
  const greatWindowMs = Math.max(108, Math.round(134 - Math.min(13, safeIdx) * 2));

  // Camelot Wheel (V -> i cadence): root advances +5 semitones per stage (E -> A -> D -> G -> C -> F ...)
  const rootPc = (4 + safeIdx * 5) % 12;
  const rootMidi = rootPc >= 9 ? 48 + rootPc : 60 + rootPc; // 57..68 (A3..Ab4)
  const scalePitchClasses = AEOLIAN_INTERVALS.map((iv) => (rootPc + iv) % 12);

  const chordDegrees = track.chordDegrees;
  const chordIsMajor: [boolean, boolean, boolean, boolean] = [
    chordDegrees[0] === 3 || chordDegrees[0] === 8 || chordDegrees[0] === 10,
    chordDegrees[1] === 3 || chordDegrees[1] === 8 || chordDegrees[1] === 10,
    chordDegrees[2] === 3 || chordDegrees[2] === 8 || chordDegrees[2] === 10,
    chordDegrees[3] === 3 || chordDegrees[3] === 8 || chordDegrees[3] === 10
  ];
  const chordRoots: [number, number, number, number] = [
    wrapMidRoot(36 + ((rootPc + chordDegrees[0]) % 12)),
    wrapMidRoot(36 + ((rootPc + chordDegrees[1]) % 12)),
    wrapMidRoot(36 + ((rootPc + chordDegrees[2]) % 12)),
    wrapMidRoot(36 + ((rootPc + chordDegrees[3]) % 12))
  ];

  // 100% diatonic 16-step bassNotes & arpNotes locked to chordRoots
  const bassNotes: number[] = [];
  const arpNotes: number[] = [];
  for (let bar = 0; bar < 4; bar++) {
    const sub = wrapSubBassMidi(chordRoots[bar]);
    bassNotes.push(sub, sub, sub + 12, sub + 7);
    const mid = wrapMelodicMidi(chordRoots[bar] + 12);
    const third = chordIsMajor[bar] ? 4 : 3;
    arpNotes.push(mid, wrapMelodicMidi(mid + third), wrapMelodicMidi(mid + 7), wrapMelodicMidi(mid + 12));
  }

  // Compile full continuous 128-step diatonic lead arrangement (every note in track plays musically!)
  const leadNotes128 = new Array<number>(128).fill(0);
  const spawnsByBeat: EnemySpawnSpec[][] = Array.from({ length: BEATS_PER_STAGE }, () => []);

  const sortedNotes = [...track.notes].sort(
    (a, b) => a.beat * 4 + a.step - (b.beat * 4 + b.step)
  );

  for (let i = 0; i < sortedNotes.length; i++) {
    const note = sortedNotes[i];
    if (note.beat < 0 || note.beat >= 31) continue;
    if (!isDiatonicMinorInterval(note.semitone)) continue;

    const idx = note.beat * 4 + note.step;
    const midi = wrapMelodicMidi(rootMidi + note.semitone);
    leadNotes128[idx] = midi;

    for (let h = 1; h < note.holdSteps && idx + h < 124; h++) {
      if (leadNotes128[idx + h] === 0) {
        leadNotes128[idx + h] = -1;
      }
    }

    // Populate playable targets progressively by difficultyTier
    if (note.minTier <= difficultyTier) {
      // Omit isolated step=1 16th taps on hyper-BPM (>=162) while keeping 0/2/3 groove crisp
      const skipFast16th = meta.bpm >= 162 && note.step === 1 && note.minTier > 2;
      if (!skipFast16th) {
        const barIdx = Math.floor(note.beat / 8) % 4;
        const offsetInBeat = (note.step * 0.25) as BeatSubdivision;
        const list = spawnsByBeat[note.beat];
        const kind: EnemyKind =
          safeIdx >= 1 && note.beat === 0 && note.step === 0
            ? 'drop'
            : note.kind ?? 'drone';
        let lane: -1 | 0 | 1 = 0;
        if (kind !== 'heavy' && kind !== 'drop' && note.step !== 0) {
          lane = note.step === 2 ? -1 : 1;
          if (list.length > 0 && list[list.length - 1].lane === -1) lane = 1;
        }
        list.push({
          offsetInBeat,
          kind,
          lane,
          jamMidi: midi,
          chordRoot: chordRoots[barIdx]
        });
      }
    }
  }

  // Beat 31 (steps 124..127) ALWAYS Pre-Drop Vacuum
  leadNotes128[124] = 0;
  leadNotes128[125] = 0;
  leadNotes128[126] = 0;
  leadNotes128[127] = 0;
  spawnsByBeat[31] = [];

  const drumGroove = meta.drumGroove ?? track.drumGroove;
  const spec: StageThemeSpec = {
    index: safeIdx,
    bpm: meta.bpm,
    codeName: meta.codeName,
    titleKo: meta.titleKo,
    titleEn: meta.titleEn,
    subgenre: meta.subgenre ?? track.subgenre,
    subgenreLabel: meta.subgenreLabel ?? track.subgenreLabel,
    artistVibe: meta.artistVibe ?? track.artistVibe,
    synthStyle: track.synthStyle,
    leadVoice: meta.leadVoice ?? track.leadVoice,
    drumGroove,
    difficultyTier,
    leadBeats,
    greatWindowMs,
    patternId: track.id,
    buildId: safeIdx % 6,
    transitionId: safeIdx % 4,
    bassMode: meta.bassMode ?? track.bassMode,
    bassMask16: BASS_MASKS[drumGroove],
    swingMs: meta.bpm >= 156 ? 0 : track.swingMs,
    symmetryFolds: 6 + Math.min(6, Math.floor(safeIdx / 2) * 2),
    fmRatio: [1.5, 2.0, 2.5, 3.0][Math.min(3, Math.floor(safeIdx / 3))],
    primary: meta.primary ?? track.primary,
    secondary: meta.secondary ?? track.secondary,
    bgTop: '#040508',
    bgBottom: track.bgBottom,
    bgStyle: meta.bgStyle ?? track.bgStyle,
    bassNotes,
    chordRoots,
    chordDegrees,
    chordIsMajor,
    scalePitchClasses,
    leadNotes128,
    leadNotes64: leadNotes128.slice(0, 64),
    jamMelody: extractJamMelody16(leadNotes128, rootMidi),
    arpNotes,
    cutoffBase: meta.cutoffBase
  };

  const data = { spec, spawnsByBeat };
  stageCache.set(safeIdx, data);
  return data;
}

export function getStageSpec(stageIndex: number): StageThemeSpec {
  return computeStageData(stageIndex).spec;
}

/**
 * Reads the full 128-step (32-beat) arranged lead synth event at any 16th-note step.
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
