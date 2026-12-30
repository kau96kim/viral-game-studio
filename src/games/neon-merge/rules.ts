export interface OrbTierSpec {
  tier: number;
  name: string;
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
    name: 'SPARK',
    radius: 17,
    mass: 1.0,
    restitution: 0.44,
    points: 10,
    colorHex: 0x00f0ff,
    colorCss: '#00f0ff',
    coreCss: '#ccfbff'
  },
  {
    tier: 2,
    name: 'PULSE',
    radius: 22,
    mass: 1.5,
    restitution: 0.41,
    points: 30,
    colorHex: 0x34d399,
    colorCss: '#34d399',
    coreCss: '#d1fae5'
  },
  {
    tier: 3,
    name: 'PRISM',
    radius: 28,
    mass: 2.2,
    restitution: 0.38,
    points: 75,
    colorHex: 0xfde047,
    colorCss: '#fde047',
    coreCss: '#fef9c3'
  },
  {
    tier: 4,
    name: 'VORTEX',
    radius: 34,
    mass: 3.1,
    restitution: 0.36,
    points: 160,
    colorHex: 0xf97316,
    colorCss: '#f97316',
    coreCss: '#ffedd5'
  },
  {
    tier: 5,
    name: 'SOLAR',
    radius: 41,
    mass: 4.4,
    restitution: 0.34,
    points: 320,
    colorHex: 0xff2a5f,
    colorCss: '#ff2a5f',
    coreCss: '#ffe4e6'
  },
  {
    tier: 6,
    name: 'HYPER',
    radius: 49,
    mass: 6.1,
    restitution: 0.31,
    points: 650,
    colorHex: 0xc084fc,
    colorCss: '#c084fc',
    coreCss: '#f3e8ff'
  },
  {
    tier: 7,
    name: 'NOVA',
    radius: 58,
    mass: 8.4,
    restitution: 0.29,
    points: 1300,
    colorHex: 0x38bdf8,
    colorCss: '#38bdf8',
    coreCss: '#e0f2fe'
  },
  {
    tier: 8,
    name: 'ECLIPSE',
    radius: 68,
    mass: 11.4,
    restitution: 0.27,
    points: 2600,
    colorHex: 0xf43f5e,
    colorCss: '#f43f5e',
    coreCss: '#fff1f2'
  },
  {
    tier: 9,
    name: 'GALAXY',
    radius: 78,
    mass: 15.0,
    restitution: 0.25,
    points: 5200,
    colorHex: 0xfacc15,
    colorCss: '#facc15',
    coreCss: '#fefce8'
  },
  {
    tier: 10,
    name: 'SUPERNOVA',
    radius: 90,
    mass: 20.0,
    restitution: 0.23,
    points: 12000,
    colorHex: 0xf8fafc,
    colorCss: '#f8fafc',
    coreCss: '#00f0ff'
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
  const shockwaveRadius = Math.round(86 + nextTier * 16);
  const shockwaveImpulse = Number((0.024 + nextTier * 0.0055).toFixed(4));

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
