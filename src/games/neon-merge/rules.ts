export type OrbShapeKind =
  | 'circle'
  | 'squircle'
  | 'cat_ears'
  | 'star_cushion'
  | 'paw_jelly'
  | 'loaf_capsule'
  | 'berry_hex'
  | 'heart_cushion';

export interface OrbTierSpec {
  tier: number;
  name: string;
  nameKo: string;
  shape: OrbShapeKind;
  shapeLabelKo: string;
  shapeLabelEn: string;
  secretHintKo: string;
  secretHintEn: string;
  bioKo: string;
  bioEn: string;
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
    shape: 'circle',
    shapeLabelKo: '말랑 동그라미 방울',
    shapeLabelEn: 'Squishy Circle Orb',
    secretHintKo: '치즈 코를 찡긋하며 데굴데굴 굴러오는 기본 냥이!',
    secretHintEn: 'The playful little tabby rolling in from the start.',
    bioKo: '데굴데굴 잘 굴러가서 빈틈을 쏙쏙 채워주는 막내 치즈냥.',
    bioEn: 'A tiny round ginger tabby that rolls straight into tight gaps.',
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
    name: 'MOCHI FOLD',
    nameKo: '찹쌀떡냥',
    shape: 'squircle',
    shapeLabelKo: '쫀득 찹쌀떡 스쿼클',
    shapeLabelEn: 'Mochi Squircle Cushion',
    secretHintKo: '아기 치즈냥 둘을 합치면 말랑한 찹쌀떡 모찌가 등장!',
    secretHintEn: 'Merge two Baby Cheeses to squish up a Mochi Fold.',
    bioKo: '모서리가 둥글둥글한 찹쌀떡 모양이라 바닥에 착 달라붙어요.',
    bioEn: 'Soft rounded-square mochi corners help it settle smoothly on stacks.',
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
    name: 'HIPSTER SHADES',
    nameKo: '하트선글 힙냥',
    shape: 'cat_ears',
    shapeLabelKo: '고양이 귀 방울',
    shapeLabelEn: 'Cat-Ears Orb',
    secretHintKo: '핑크 하트 선글라스를 낀 힙한 냥이! 귀 실루엣이 톡 튀어올라요.',
    secretHintEn: 'Merge two Mochi Folds to reveal a cool kitty in heart shades.',
    bioKo: '뾰족한 양쪽 냥귀 덕분에 다른 피스들 사이에서 방향이 살짝 틀어지며 튀어요.',
    bioEn: 'Dual ear lobes catch neighbors and add playful bounce angles.',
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
    name: 'BERRY BONNET',
    nameKo: '딸기모자냥',
    shape: 'star_cushion',
    shapeLabelKo: '통통 딸기별 쿠션',
    shapeLabelEn: 'Berry Star Cushion',
    secretHintKo: '손뜨개 딸기 모자를 쓴 보송보송 아기 고양이!',
    secretHintEn: 'Merge two Hipster Shades for a cozy knitted strawberry bonnet.',
    bioKo: '다섯 모서리가 둥근 별 쿠션이라 쌓일 때 마다 아기자기하게 맞물립니다.',
    bioEn: 'A plump five-corner cushion that interlocks neatly across piles.',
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
    name: 'PEPPER HUCHU',
    nameKo: '깜찍 후추',
    shape: 'paw_jelly',
    shapeLabelKo: '냥발바닥 젤리',
    shapeLabelEn: 'Cat Paw Jelly',
    secretHintKo: '까만 털에 보석 눈이 반짝! 시크릿 가족 첫 주인공 후추를 만나보세요.',
    secretHintEn: 'Merge two Berry Bonnets to unlock the first secret family star: Huchu!',
    bioKo: '세 개의 동글동글 발가락 젤리가 맞물려 묵직하게 튕기는 깜찍한 후추!',
    bioEn: 'Three bouncy toe-bean pads give Pepper Huchu lively paw-pad physics.',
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
    name: 'SLEEPY CHICHI',
    nameKo: '꿀잠 치치',
    shape: 'loaf_capsule',
    shapeLabelKo: '길쭉 뚱냥 식빵 캡슐',
    shapeLabelEn: 'Loaf Capsule',
    secretHintKo: '초록 뱀 인형 베개 위에서 눈 감고 식빵 굽는 누군가가 잠들어 있어요...',
    secretHintEn: 'Someone adorable is loafing peacefully on a green snake plush...',
    bioKo: '길쭉한 식빵 캡슐 실루엣! 가로로 눕거나 세로로 기우는 물리 손맛이 일품.',
    bioEn: 'A cozy rounded loaf capsule that tips and rocks realistically in the jar.',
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
    name: 'BOSS CHICHI',
    nameKo: '삐죽니 치치',
    shape: 'cat_ears',
    shapeLabelKo: '대장 고양이 귀 방울',
    shapeLabelEn: 'Boss Cat-Ears Orb',
    secretHintKo: '매력 포인트 송곳니가 살짝 삐죽! 우리 집 진짜 서열 1위는 누구?',
    secretHintEn: 'Look closely for a tiny cute snaggletooth peeking out...',
    bioKo: '뾰족한 귀와 시그니처 삐죽 송곳니가 킬링 포인트인 황금 브숏 대장 치치!',
    bioEn: 'Signature snaggletooth & sage-green gaze with a larger cat-ear silhouette.',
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
    name: 'BUTLER JONGHA',
    nameKo: '집사 종하',
    shape: 'squircle',
    shapeLabelKo: '다정 스쿼클 쿠션',
    shapeLabelEn: 'Cozy Squircle Cushion',
    secretHintKo: '치치와 후추를 지극정성으로 모시는 다정한 집사님이 곧 등장해요!',
    secretHintEn: 'Who takes the very best care of Chichi & Huchu? Keep merging!',
    bioKo: '듬직한 찹쌀 스쿼클 쿠션! 치치의 1순위 전용 집사 종하 등장.',
    bioEn: 'Warm-hearted butler Jongha in a sturdy rounded cushion silhouette.',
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
    name: 'SWEET SOYOUNG',
    nameKo: '러블리 소영',
    shape: 'berry_hex',
    shapeLabelKo: '플라워 육각 쿠션',
    shapeLabelEn: 'Flower Hex Cushion',
    secretHintKo: '달콤한 젤라또와 반달 눈웃음! 빛나는 주인공이 기다리고 있어요.',
    secretHintEn: 'Bright crescent smile & sweet gelato treat - almost at the finale!',
    bioKo: '부드러운 6각 플라워 쿠션 속에서 반짝이는 러블리 소영!',
    bioEn: 'Radiant smile framed inside a soft chamfered hexagonal cushion.',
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
    name: 'JONGHA ♥ SOYOUNG',
    nameKo: '종하 ♥ 소영',
    shape: 'heart_cushion',
    shapeLabelKo: '왕하트 피날레 쿠션',
    shapeLabelEn: 'Grand Heart Cushion',
    secretHintKo: '궁극의 10단계! 두 사람이 함께 웃는 시크릿 하트 피날레를 완성해보세요.',
    secretHintEn: 'Ultimate LV.10 Secret! Merge two LV.9s for the grand heart finale.',
    bioKo: '드디어 완성한 최고 티어! 다정하게 얼굴을 맞댄 종하 ♥ 소영 왕하트 쿠션.',
    bioEn: 'The crowning LV.10 keepsake heart cushion uniting Jongha & Soyoung!',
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
