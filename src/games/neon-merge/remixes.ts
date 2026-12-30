export type OiiaVowel = 'O' | 'I' | 'A';

export interface FormantSpec {
  f1: number;
  f2: number;
  f3: number;
  gain: number;
}

export interface OiiaStep {
  vowel: OiiaVowel;
  midi: number;
  accent: boolean;
}

export interface CatHouseRemixSpec {
  id: 'cafe_bounce' | 'club_tech' | 'speed_ukg' | 'rave_fever';
  shortLabel: string;
  titleKo: string;
  titleEn: string;
  bpm: number;
  scalePitchClasses: readonly number[];
  kickMask16: readonly number[];
  clapMask16: readonly number[];
  hatClosedMask16: readonly number[];
  hatOpenMask16: readonly number[];
  snareUkMask16: readonly number[];
  bassMidi64: readonly number[];
  chordMidis4: readonly (readonly number[])[];
  oiiaPattern64: readonly (OiiaStep | null)[];
}

export const OIIA_FORMANTS: Record<OiiaVowel, FormantSpec> = {
  O: { f1: 480, f2: 860, f3: 2550, gain: 1.0 },
  I: { f1: 310, f2: 2420, f3: 3150, gain: 1.0 },
  A: { f1: 820, f2: 1320, f3: 2720, gain: 1.05 }
};

function buildPattern64(
  barSpecs: readonly (readonly (readonly [number, OiiaVowel, number, boolean])[])[]
): (OiiaStep | null)[] {
  const out: (OiiaStep | null)[] = new Array(64).fill(null);
  for (let bar = 0; bar < 4; bar++) {
    const entries = barSpecs[bar] ?? [];
    for (const [stepInBar, vowel, midi, accent] of entries) {
      const idx = bar * 16 + stepInBar;
      if (idx >= 0 && idx < 64) {
        out[idx] = { vowel, midi, accent };
      }
    }
  }
  return out;
}

// Helper: iconic "O-I-I-A-I-I-O-I-I-I-A-I" rhythmic spinning-cat chop generator
function buildOiiaPhrase(
  rootMidi: number,
  thirdMidi: number,
  fifthMidi: number,
  octaveMidi: number,
  seventhMidi: number,
  denseMode: boolean
): (OiiaStep | null)[] {
  const bar0: [number, OiiaVowel, number, boolean][] = [
    [0, 'O', rootMidi, true],
    [1, 'I', thirdMidi, false],
    [2, 'I', fifthMidi, false],
    [3, 'A', octaveMidi, true],
    [4, 'I', fifthMidi, false],
    [6, 'O', rootMidi, true],
    [7, 'I', thirdMidi, false],
    [8, 'I', fifthMidi, false],
    [9, 'I', seventhMidi, false],
    [10, 'A', octaveMidi, true],
    [11, 'I', fifthMidi, false],
    [12, 'O', thirdMidi, true],
    [13, 'I', fifthMidi, false],
    [14, 'A', octaveMidi, true]
  ];
  const bar1: [number, OiiaVowel, number, boolean][] = [
    [0, 'O', rootMidi, true],
    [1, 'I', thirdMidi, false],
    [2, 'I', fifthMidi, false],
    [3, 'A', octaveMidi, true],
    [4, 'I', thirdMidi, false],
    [5, 'I', fifthMidi, false],
    [6, 'O', rootMidi, true],
    [8, 'I', fifthMidi, true],
    [9, 'I', seventhMidi, false],
    [10, 'A', octaveMidi, true],
    [11, 'I', seventhMidi, false],
    [12, 'I', fifthMidi, true],
    [14, 'A', octaveMidi, true],
    [15, 'I', fifthMidi, false]
  ];
  const bar2: [number, OiiaVowel, number, boolean][] = [
    [0, 'O', thirdMidi, true],
    [1, 'I', fifthMidi, false],
    [2, 'I', seventhMidi, false],
    [3, 'A', octaveMidi, true],
    [4, 'I', seventhMidi, false],
    [6, 'O', fifthMidi, true],
    [7, 'I', octaveMidi, false],
    [8, 'I', octaveMidi, true],
    [9, 'I', seventhMidi, false],
    [10, 'A', octaveMidi, true],
    [11, 'I', fifthMidi, false],
    [12, 'O', rootMidi, true],
    [13, 'I', thirdMidi, false],
    [14, 'I', fifthMidi, false],
    [15, 'A', octaveMidi, true]
  ];
  const bar3: [number, OiiaVowel, number, boolean][] = denseMode
    ? [
        [0, 'O', rootMidi, true],
        [1, 'I', fifthMidi, false],
        [2, 'I', octaveMidi, true],
        [3, 'A', octaveMidi + 2, true],
        [4, 'I', octaveMidi, false],
        [5, 'I', fifthMidi, false],
        [6, 'O', thirdMidi, true],
        [7, 'I', fifthMidi, false],
        [8, 'I', octaveMidi, true],
        [9, 'I', octaveMidi, false],
        [10, 'A', octaveMidi + 2, true],
        [11, 'I', octaveMidi, false],
        [12, 'O', fifthMidi, true],
        [13, 'I', seventhMidi, false],
        [14, 'A', octaveMidi, true],
        [15, 'I', octaveMidi, false]
      ]
    : [
        [0, 'O', rootMidi, true],
        [1, 'I', thirdMidi, false],
        [2, 'I', fifthMidi, false],
        [3, 'A', octaveMidi, true],
        [4, 'I', fifthMidi, false],
        [6, 'O', thirdMidi, true],
        [7, 'I', fifthMidi, false],
        [8, 'I', seventhMidi, true],
        [9, 'I', octaveMidi, false],
        [10, 'A', octaveMidi, true],
        [12, 'I', fifthMidi, false],
        [14, 'O', rootMidi, true],
        [15, 'I', thirdMidi, false]
      ];
  return buildPattern64([bar0, bar1, bar2, bar3]);
}

export const CAT_HOUSE_REMIXES: readonly CatHouseRemixSpec[] = [
  {
    id: 'cafe_bounce',
    shortLabel: 'R1',
    titleKo: 'OIIA 캣카페 바운스',
    titleEn: 'OIIA Cat Cafe Bounce',
    bpm: 126,
    // F Major: F(5), G(7), A(9), Bb(10), C(0), D(2), E(4)
    scalePitchClasses: [5, 7, 9, 10, 0, 2, 4],
    kickMask16: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    clapMask16: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hatClosedMask16: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0],
    hatOpenMask16: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
    snareUkMask16: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
    bassMidi64: [
      // Fmaj - Dm - Bb - C bouncy offbeat house bass
      41, 0, 41, 0, 0, 41, 48, 0, 41, 0, 41, 0, 0, 48, 41, 0,
      38, 0, 38, 0, 0, 38, 45, 0, 38, 0, 38, 0, 0, 45, 38, 0,
      46, 0, 46, 0, 0, 46, 53, 0, 46, 0, 46, 0, 0, 53, 46, 0,
      48, 0, 48, 0, 0, 48, 55, 0, 48, 0, 48, 0, 48, 0, 43, 0
    ],
    chordMidis4: [
      [53, 57, 60, 64], // Fmaj7
      [50, 53, 57, 60], // Dm7
      [58, 62, 65, 69], // Bbmaj7
      [60, 64, 67, 70]  // C7
    ],
    // F4(53), A4(57), C5(60), D5(62), F5(65) — sits dead-center inside F1/F2 vowel formants
    oiiaPattern64: buildOiiaPhrase(53, 57, 60, 65, 62, false)
  },
  {
    id: 'club_tech',
    shortLabel: 'R2',
    titleKo: 'OIIAIIA 클럽 테크하우스',
    titleEn: 'OIIAIIA Club Tech-House',
    bpm: 130,
    // F Minor: F(5), G(7), Ab(8), Bb(10), C(0), Db(1), Eb(3)
    scalePitchClasses: [5, 7, 8, 10, 0, 1, 3],
    kickMask16: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    clapMask16: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hatClosedMask16: [0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1],
    hatOpenMask16: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
    snareUkMask16: [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1],
    bassMidi64: [
      41, 0, 41, 41, 0, 41, 0, 44, 41, 0, 48, 0, 41, 0, 43, 0,
      41, 0, 41, 41, 0, 41, 0, 44, 41, 0, 48, 0, 44, 0, 43, 0,
      37, 0, 37, 37, 0, 37, 0, 44, 37, 0, 44, 0, 37, 0, 41, 0,
      39, 0, 39, 39, 0, 46, 0, 43, 39, 0, 48, 0, 46, 0, 44, 0
    ],
    chordMidis4: [
      [53, 56, 60, 63], // Fm7
      [53, 56, 60, 67], // Fm9
      [49, 53, 56, 60], // Dbmaj7
      [51, 55, 58, 63]  // Eb6
    ],
    // F4(53), Ab4(56), C5(60), Eb5(63), F5(65), G5(67)
    oiiaPattern64: buildOiiaPhrase(53, 56, 60, 65, 63, true)
  },
  {
    id: 'speed_ukg',
    shortLabel: 'R3',
    titleKo: 'OIIA 스피드 UKG 하이퍼냥',
    titleEn: 'OIIA Speed UKG / Hyper-Nyan',
    bpm: 136,
    // G Minor: G(7), A(9), Bb(10), C(0), D(2), Eb(3), F(5)
    scalePitchClasses: [7, 9, 10, 0, 2, 3, 5],
    // Syncopated 2-step UK Garage kick + snare skip
    kickMask16: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
    clapMask16: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hatClosedMask16: [1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1],
    hatOpenMask16: [0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0],
    snareUkMask16: [0, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1],
    bassMidi64: [
      43, 0, 0, 43, 0, 0, 50, 0, 0, 46, 43, 0, 48, 0, 43, 0,
      43, 0, 0, 46, 0, 0, 50, 0, 0, 43, 46, 0, 50, 0, 48, 0,
      39, 0, 0, 39, 0, 0, 46, 0, 0, 43, 39, 0, 46, 0, 43, 0,
      41, 0, 0, 41, 0, 0, 48, 0, 0, 45, 41, 0, 50, 0, 46, 0
    ],
    chordMidis4: [
      [55, 58, 62, 65], // Gm7
      [55, 58, 62, 67], // Gm
      [51, 55, 58, 62], // Ebmaj7
      [53, 57, 60, 65]  // F6
    ],
    // G4(55), Bb4(58), D5(62), F5(65), G5(67), A5(69)
    oiiaPattern64: buildOiiaPhrase(55, 58, 62, 67, 65, true)
  },
  {
    id: 'rave_fever',
    shortLabel: 'R4',
    titleKo: 'OIIA 레이브 피버',
    titleEn: 'OIIA Rave Fever',
    bpm: 142,
    // A Minor: A(9), B(11), C(0), D(2), E(4), F(5), G(7)
    scalePitchClasses: [9, 11, 0, 2, 4, 5, 7],
    kickMask16: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0],
    clapMask16: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hatClosedMask16: [1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1],
    hatOpenMask16: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
    snareUkMask16: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1],
    bassMidi64: [
      45, 0, 57, 45, 45, 0, 57, 0, 45, 0, 52, 45, 45, 0, 55, 0,
      41, 0, 53, 41, 41, 0, 53, 0, 41, 0, 48, 41, 41, 0, 52, 0,
      48, 0, 60, 48, 48, 0, 60, 0, 48, 0, 55, 48, 48, 0, 57, 0,
      43, 0, 55, 43, 43, 0, 55, 0, 43, 0, 50, 43, 43, 0, 52, 0
    ],
    chordMidis4: [
      [57, 60, 64, 67], // Am7
      [53, 57, 60, 64], // Fmaj7
      [60, 64, 67, 71], // Cmaj7
      [55, 59, 62, 67]  // G6
    ],
    // A4(57), C5(60), E5(64), G5(67), A5(69), B5(71)
    oiiaPattern64: buildOiiaPhrase(57, 60, 64, 69, 67, true)
  }
];
