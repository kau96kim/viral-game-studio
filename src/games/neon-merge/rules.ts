export interface OrbTierSpec {
  tier: number;
  name: string;
  nameKo: string;
  radius: number;
  mass: number;
  restitution: number;
  points: number;
  colorHex: number;
  colorCss: string;
  coreCss: string;
}

export interface MergeOutcome {
  nextTier: number;
  points: number;
  chainMultiplier: number;
  overdriveGain: number;
  shockwaveRadius: number;
  shockwaveImpulse: number;
}

export interface DangerTimerResult {
  timerSec: number;
  triggered: boolean;
  ratio: number;
}

export const DANGER_LIMIT_SEC = 2.5;
export const MAX_ORB_TIER = 10;

export const ORB_TIERS: readonly OrbTierSpec[] = [
  {
    tier: 1,
    name: 'BABY CHEESE',
    nameKo: '아기 치즈냥',
    radius: 19,
    mass: 1.0,
    restitution: 0.28,
    points: 10,
    colorHex: 0xffb74d,
    colorCss: '#ffb74d',
    coreCss: '#fff3e0'
  },
  {
    tier: 2,
    name: 'MOCHI WHITE',
    nameKo: '찹쌀떡냥',
    radius: 24,
    mass: 1.5,
    restitution: 0.26,
    points: 30,
    colorHex: 0xf48fb1,
    colorCss: '#f48fb1',
    coreCss: '#fce4ec'
  },
  {
    tier: 3,
    name: 'TUXEDO JELLY',
    nameKo: '턱시도 젤리냥',
    radius: 30,
    mass: 2.2,
    restitution: 0.25,
    points: 75,
    colorHex: 0x7dd3fc,
    colorCss: '#7dd3fc',
    coreCss: '#e0f2fe'
  },
  {
    tier: 4,
    name: 'CALICO BERRY',
    nameKo: '삼색 뚱냥',
    radius: 37,
    mass: 3.1,
    restitution: 0.24,
    points: 160,
    colorHex: 0xfb923c,
    colorCss: '#fb923c',
    coreCss: '#ffedd5'
  },
  {
    tier: 5,
    name: 'VELVET BLUE',
    nameKo: '벨벳 블루냥',
    radius: 44,
    mass: 4.4,
    restitution: 0.22,
    points: 320,
    colorHex: 0xa78bfa,
    colorCss: '#a78bfa',
    coreCss: '#ede9fe'
  },
  {
    tier: 6,
    name: 'LATTE RAGDOLL',
    nameKo: '라떼 랙돌냥',
    radius: 52,
    mass: 6.1,
    restitution: 0.21,
    points: 650,
    colorHex: 0xf9a8d4,
    colorCss: '#f9a8d4',
    coreCss: '#fdf2f8'
  },
  {
    tier: 7,
    name: 'HIPSTER SHADES',
    nameKo: '하트선글 힙냥',
    radius: 61,
    mass: 8.4,
    restitution: 0.19,
    points: 1300,
    colorHex: 0xff6b9d,
    colorCss: '#ff6b9d',
    coreCss: '#ffe4ef'
  },
  {
    tier: 8,
    name: 'BERRY BONNET',
    nameKo: '딸기모자냥',
    radius: 70,
    mass: 11.4,
    restitution: 0.18,
    points: 2600,
    colorHex: 0xfb7185,
    colorCss: '#fb7185',
    coreCss: '#fff1f2'
  },
  {
    tier: 9,
    name: 'ROYAL CHONK',
    nameKo: '왕관 황금뚱냥',
    radius: 80,
    mass: 15.0,
    restitution: 0.17,
    points: 5200,
    colorHex: 0xfacc15,
    colorCss: '#facc15',
    coreCss: '#fefce8'
  },
  {
    tier: 10,
    name: 'GALAXY QUEEN',
    nameKo: '우주 퀸냥',
    radius: 91,
    mass: 20.0,
    restitution: 0.16,
    points: 12000,
    colorHex: 0xe879f9,
    colorCss: '#e879f9',
    coreCss: '#fdf4ff'
  }
];

export function getOrbSpec(tier: number): OrbTierSpec {
  const idx = Math.max(0, Math.min(ORB_TIERS.length - 1, Math.floor(tier) - 1));
  return ORB_TIERS[idx];
}

export function pickNextSpawnTier(maxUnlockedTier: number, rng: () => number): number {
  const r = Math.max(0, Math.min(0.999999, rng()));
  if (maxUnlockedTier >= 5) {
    if (r < 0.36) return 1;
    if (r < 0.68) return 2;
    if (r < 0.89) return 3;
    return 4;
  }
  if (r < 0.44) return 1;
  if (r < 0.78) return 2;
  return 3;
}

export function computeMergeOutcome(
  mergedTier: number,
  chainCount: number,
  overdriveActive: boolean
): MergeOutcome {
  const nextTier = Math.min(MAX_ORB_TIER, Math.max(2, Math.floor(mergedTier) + 1));
  const spec = getOrbSpec(nextTier);
  const safeChain = Math.max(1, Math.floor(chainCount));
  const chainMultiplier = Number((1 + Math.min(4.0, (safeChain - 1) * 0.45)).toFixed(2));
  const boost = overdriveActive ? 1.5 : 1.0;
  const points = Math.round(spec.points * chainMultiplier * boost);
  const overdriveGain = Math.min(32, Math.max(14, 12 + nextTier * 2 + (safeChain - 1) * 3));
  const shockwaveRadius = Math.round(88 + nextTier * 16);
  const shockwaveImpulse = Number((0.022 + nextTier * 0.005).toFixed(4));

  return {
    nextTier,
    points,
    chainMultiplier,
    overdriveGain,
    shockwaveRadius,
    shockwaveImpulse
  };
}

export function updateDangerTimer(
  currentTimerSec: number,
  dtSec: number,
  anyOrbAboveLine: boolean
): DangerTimerResult {
  const safeDt = Math.max(0, dtSec);
  const next = anyOrbAboveLine
    ? Math.min(DANGER_LIMIT_SEC, currentTimerSec + safeDt)
    : Math.max(0, currentTimerSec - safeDt * 1.8);
  return {
    timerSec: next,
    triggered: next >= DANGER_LIMIT_SEC - 1e-6,
    ratio: Math.min(1, next / DANGER_LIMIT_SEC)
  };
}

export function computeNeonMergeRank(
  score: number,
  maxTierReached: number,
  bestChain: number
): string {
  if (score >= 45000 || maxTierReached >= 10 || (maxTierReached >= 9 && bestChain >= 5)) {
    return 'S+ SUPERNOVA';
  }
  if (score >= 20000 || maxTierReached >= 8) return 'S';
  if (score >= 9000 || maxTierReached >= 6) return 'A';
  if (score >= 3000 || maxTierReached >= 4) return 'B';
  return 'C';
}
