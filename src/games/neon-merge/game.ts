import gsap from 'gsap';
import Phaser from 'phaser';
import { CAT_PORTRAIT_URLS } from '../../assets/cats/urls';
import catCafeBgUrl from '../../assets/sprites/cat-cafe-bg.png';
import { buildChallengeUrl, decodeChallengePayload, type ChallengePayload } from '../../core/challenge';
import { getLang, onLangChange, t, toggleLang } from '../../core/i18n';
import { initMobileGameViewport } from '../../core/mobileApp';
import { MonetizationManager } from '../../core/monetization';
import { StudioSampleBank } from '../../core/sampleBank';
import { copyChallengeLink, shareOrDownloadCard } from '../../core/share';
import { getGameStats, getStudioPrefs, recordGameResult, updateStudioPrefs } from '../../core/storage';
import { CatHouseBgmEngine, type AudioDebugStatus } from './catHouseBgm';
import { createOrbMatterBody } from './colliderFactory';
import {
  computeMergeOutcome,
  computeNeonMergeRank,
  getOrbSpec,
  MAX_ORB_TIER,
  ORB_TIERS,
  pickNextSpawnTier,
  updateDangerTimer,
  type OrbShapeKind
} from './rules';

export interface MeowDebugEntity {
  tier: number;
  shape: OrbShapeKind;
  x: number;
  y: number;
  angle: number;
  maxExtent: number;
  displaySize: number;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  partPolys: Array<Array<{ x: number; y: number }>>;
}

declare global {
  interface Window {
    __MEOW_DEBUG__?: () => MeowDebugEntity[];
    __MEOW_TEST_SPAWN__?: (tier: number, x: number, y: number) => void;
    __MEOW_AUDIO_DEBUG__?: () => AudioDebugStatus;
  }
}

type GamePhase = 'title' | 'playing' | 'revive_offer' | 'result';

interface OrbEntity {
  bodyId: number;
  body: MatterJS.BodyType;
  sprite: Phaser.GameObjects.Image;
  tier: number;
  shape: OrbShapeKind;
  maxExtent: number;
  displaySize: number;
  bornAtMs: number;
}

interface PendingMerge {
  idA: number;
  idB: number;
  tier: number;
}

interface TierShapeMetrics {
  displaySize: number;
  maxExtent: number;
}

const GAME_ID = 'neon-merge';
const DEX_STORAGE_KEY = 'vgs_meow_dex_v2';
const ARENA_W = 420;
const ARENA_H = 680;
const WALL_LEFT = 20;
const WALL_RIGHT = ARENA_W - 20; // 400
const FLOOR_Y = ARENA_H - 22; // 658
const LAUNCHER_Y = 82;
const DANGER_Y = 148;

const sampleBank = new StudioSampleBank(getStudioPrefs().muted);
const catBgm = new CatHouseBgmEngine(getStudioPrefs().muted);
const monetization = new MonetizationManager();

// DOM Refs
const hostEl = document.getElementById('phaser-host')!;
const stageWrapEl = document.querySelector('.stage-wrap') as HTMLElement;
const scoreEl = document.getElementById('hud-score')!;
const tierBadgeEl = document.getElementById('hud-tier-badge')!;
const nextOrbDotEl = document.getElementById('next-orb-dot')!;
const nextOrbLabelEl = document.getElementById('next-orb-label')!;
const chainBannerEl = document.getElementById('chain-banner')!;
const evoStripEl = document.getElementById('evo-strip')!;
const odFillEl = document.getElementById('od-fill')!;
const odPctEl = document.getElementById('od-pct')!;
const shockwaveBtn = document.getElementById('btn-shockwave') as HTMLButtonElement;

const unlockPopEl = document.getElementById('unlock-pop')!;
const unlockAvatarEl = document.getElementById('unlock-avatar')!;
const unlockKickerEl = document.getElementById('unlock-kicker')!;
const unlockTitleEl = document.getElementById('unlock-title')!;
const unlockSubEl = document.getElementById('unlock-sub')!;

const rivalBoxEl = document.getElementById('rival-box')!;
const rivalLabelEl = document.getElementById('rival-label')!;
const rivalFillEl = document.getElementById('rival-fill')!;
const toastEl = document.getElementById('toast')!;

const titleOverlay = document.getElementById('title-overlay')!;
const dexOverlay = document.getElementById('dex-overlay')!;
const reviveOverlay = document.getElementById('revive-overlay')!;
const resultOverlay = document.getElementById('result-overlay')!;

const startBtn = document.getElementById('btn-start') as HTMLButtonElement;
const retryBtn = document.getElementById('btn-retry') as HTMLButtonElement;
const restartTopBtn = document.getElementById('btn-restart-top') as HTMLButtonElement;
const langBtn = document.getElementById('btn-lang') as HTMLButtonElement;
const muteBtn = document.getElementById('btn-mute') as HTMLButtonElement;
const bgmBtn = document.getElementById('btn-bgm') as HTMLButtonElement;
const dexBtn = document.getElementById('btn-dex') as HTMLButtonElement;
const closeDexBtn = document.getElementById('btn-close-dex') as HTMLButtonElement;
const dexGridEl = document.getElementById('dex-grid')!;
const dexCountEl = document.getElementById('dex-count')!;

const reviveBtn = document.getElementById('btn-revive') as HTMLButtonElement;
const skipReviveBtn = document.getElementById('btn-skip-revive') as HTMLButtonElement;
const shareCardBtn = document.getElementById('btn-share-card') as HTMLButtonElement;
const copyLinkBtn = document.getElementById('btn-copy-link') as HTMLButtonElement;

const titleBestEl = document.getElementById('title-best')!;
const titleRivalBanner = document.getElementById('title-rival')!;
const titleAdSlot = document.getElementById('title-ad-slot')!;
const resultAdSlot = document.getElementById('result-ad-slot')!;

let phase: GamePhase = 'title';
let activeScene: MeowMergeScene | null = null;
let dexOpen = false;

let score = 0;
let maxTierReached = 1;
let mergeCount = 0;
let bestChain = 1;
let overdriveCharge = 0;
let justUnlockedTier: number | null = null;
let beatPulseTimer = 0;

function loadDiscoveredTiers(): Set<number> {
  try {
    const raw = localStorage.getItem(DEX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const set = new Set<number>(
          parsed.filter((n) => typeof n === 'number' && n >= 1 && n <= MAX_ORB_TIER)
        );
        set.add(1);
        set.add(2);
        return set;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return new Set([1, 2]);
}

function saveDiscoveredTiers(set: Set<number>): void {
  if (isShowcasePreview) return;
  try {
    localStorage.setItem(DEX_STORAGE_KEY, JSON.stringify(Array.from(set).sort((a, b) => a - b)));
  } catch {
    // Ignore storage write errors
  }
}

const discoveredTiers = loadDiscoveredTiers();
const isLocalHost =
  window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost';
const isShowcasePreview =
  isLocalHost && new URLSearchParams(window.location.search).get('preview') === 'showcase';
if (isShowcasePreview) {
  for (let tier = 1; tier <= MAX_ORB_TIER; tier++) {
    discoveredTiers.add(tier);
  }
}

const rivalChallenge: ChallengePayload | null = (() => {
  const decoded = decodeChallengePayload(window.location.search);
  return decoded && decoded.g === GAME_ID ? decoded : null;
})();

function showToast(msg: string): void {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  window.setTimeout(() => toastEl.classList.remove('show'), 2400);
}

function refreshBgmButton(): void {
  if (!bgmBtn) return;
  const active = catBgm.getActiveRemix();
  const fever = catBgm.isFeverOverride();
  const lang = getLang();
  if (sampleBank.isMuted()) {
    bgmBtn.textContent = '🔇 BGM OFF';
    bgmBtn.classList.remove('fever');
    return;
  }
  if (!catBgm.isAudioUnlocked()) {
    bgmBtn.textContent =
      lang === 'ko' ? `🎵 ${active.shortLabel} · 터치시 ON` : `🎵 ${active.shortLabel} · TAP ON`;
    bgmBtn.classList.remove('fever');
    return;
  }
  bgmBtn.textContent = `${fever ? '🔥' : '🎶'} ${active.shortLabel} · ${active.bpm}`;
  bgmBtn.classList.toggle('fever', fever || active.id === 'rave_fever');
}

function unlockTier(tier: number, showCelebration: boolean): boolean {
  const safeTier = Math.max(1, Math.min(MAX_ORB_TIER, Math.floor(tier)));
  if (discoveredTiers.has(safeTier)) return false;

  discoveredTiers.add(safeTier);
  saveDiscoveredTiers(discoveredTiers);
  justUnlockedTier = safeTier;

  if (showCelebration) {
    const spec = getOrbSpec(safeTier);
    const lang = getLang();
    unlockAvatarEl.style.backgroundImage = `url('${CAT_PORTRAIT_URLS[safeTier - 1]}')`;
    unlockAvatarEl.style.borderColor = spec.colorCss;
    unlockKickerEl.textContent =
      lang === 'ko' ? '✨ NEW 시크릿 도감 오픈!' : '✨ NEW SECRET DEX UNLOCKED!';
    unlockTitleEl.textContent = `LV.${spec.tier} ${lang === 'ko' ? spec.nameKo : spec.name}`;
    unlockSubEl.textContent = `${lang === 'ko' ? spec.shapeLabelKo : spec.shapeLabelEn} · +${spec.points}P`;

    gsap.killTweensOf(unlockPopEl);
    gsap.fromTo(
      unlockPopEl,
      { opacity: 0, y: 22, scale: 0.78 },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: 0.34,
        ease: 'back.out(2)',
        onComplete: () => {
          gsap.to(unlockPopEl, {
            opacity: 0,
            y: 12,
            scale: 0.94,
            delay: 2.35,
            duration: 0.32
          });
        }
      }
    );
  }
  return true;
}

function setOverlayVisibility(): void {
  titleOverlay.hidden = phase !== 'title';
  reviveOverlay.hidden = phase !== 'revive_offer';
  resultOverlay.hidden = phase !== 'result';
  dexOverlay.hidden = !dexOpen;
}

function renderEvolutionStrip(): void {
  if (!evoStripEl) return;
  const lang = getLang();
  let html = '';
  for (let i = 0; i < ORB_TIERS.length; i++) {
    const spec = ORB_TIERS[i];
    const unlocked = discoveredTiers.has(spec.tier);
    if (unlocked) {
      const popCls = justUnlockedTier === spec.tier ? ' just-unlocked' : '';
      const name = lang === 'ko' ? spec.nameKo : spec.name;
      html += `<span class="evo-dot unlocked${popCls}" title="LV.${spec.tier} ${name}" style="border-color:${spec.colorCss};background-image:url('${CAT_PORTRAIT_URLS[i]}')"><i>${spec.tier}</i></span>`;
    } else {
      const hint = lang === 'ko' ? spec.secretHintKo : spec.secretHintEn;
      html += `<span class="evo-dot locked" title="LV.${spec.tier} ??? - ${hint}"><span class="q-glyph">?</span><i>?</i></span>`;
    }
  }
  evoStripEl.innerHTML = html;
  justUnlockedTier = null;
}

function renderDexModal(): void {
  if (!dexGridEl || !dexCountEl) return;
  const lang = getLang();
  dexCountEl.textContent = `${discoveredTiers.size} / ${MAX_ORB_TIER}`;

  let html = '';
  for (let i = 0; i < ORB_TIERS.length; i++) {
    const spec = ORB_TIERS[i];
    const unlocked = discoveredTiers.has(spec.tier);
    const shapeLabel = lang === 'ko' ? spec.shapeLabelKo : spec.shapeLabelEn;

    if (unlocked) {
      const name = lang === 'ko' ? spec.nameKo : spec.name;
      const bio = lang === 'ko' ? spec.bioKo : spec.bioEn;
      html += `
        <div class="dex-item">
          <div class="dex-thumb" style="border-color:${spec.colorCss};background-image:url('${CAT_PORTRAIT_URLS[i]}')"></div>
          <div class="dex-lv">LV.${spec.tier}</div>
          <div class="dex-name">${name}</div>
          <div class="dex-shape">${shapeLabel}</div>
          <div class="dex-bio">${bio}</div>
        </div>
      `;
    } else {
      const hint = lang === 'ko' ? spec.secretHintKo : spec.secretHintEn;
      const lockedText = lang === 'ko' ? '미발견 시크릿' : 'MYSTERY LOCKED';
      html += `
        <div class="dex-item locked">
          <div class="dex-thumb mystery">
            <span>?</span>
            <small>LV.${spec.tier}</small>
          </div>
          <div class="dex-lv">LV.${spec.tier} · ???</div>
          <div class="dex-name">${lockedText}</div>
          <div class="dex-shape">${shapeLabel}</div>
          <div class="dex-bio">${hint}</div>
        </div>
      `;
    }
  }
  dexGridEl.innerHTML = html;
}

function openDexModal(): void {
  dexOpen = true;
  renderDexModal();
  if (phase === 'playing') {
    activeScene?.pauseWorldPhysics(true);
  }
  setOverlayVisibility();
}

function closeDexModal(): void {
  dexOpen = false;
  setOverlayVisibility();
  if (phase === 'playing') {
    activeScene?.pauseWorldPhysics(false);
  }
}

function updateScoreDisplay(): void {
  scoreEl.textContent = Math.floor(score).toLocaleString('en-US');
  gsap.fromTo(scoreEl, { scale: 1.18 }, { scale: 1, duration: 0.22, ease: 'back.out(2)' });
}

function updateHud(currentTier: number, nextTier: number): void {
  scoreEl.textContent = Math.floor(score).toLocaleString('en-US');
  const peakSpec = getOrbSpec(maxTierReached);
  const lang = getLang();
  tierBadgeEl.textContent = `LV.${peakSpec.tier} ${lang === 'ko' ? peakSpec.nameKo : peakSpec.name}`;
  tierBadgeEl.style.borderColor = peakSpec.colorCss;

  const nextSpec = getOrbSpec(nextTier);
  nextOrbDotEl.style.backgroundImage = `url('${CAT_PORTRAIT_URLS[nextSpec.tier - 1]}')`;
  nextOrbDotEl.style.borderColor = nextSpec.colorCss;
  nextOrbDotEl.style.boxShadow = `0 2px 10px ${nextSpec.colorCss}88`;
  nextOrbLabelEl.textContent = lang === 'ko' ? nextSpec.nameKo : nextSpec.name;

  const pct = Math.max(0, Math.min(100, Math.round(overdriveCharge)));
  odFillEl.style.width = `${pct}%`;
  odPctEl.textContent = `${pct}%`;
  const ready = pct >= 100 && phase === 'playing';
  shockwaveBtn.disabled = !ready;
  shockwaveBtn.classList.toggle('ready', ready);

  if (rivalChallenge) {
    rivalBoxEl.hidden = false;
    const prog = Math.min(100, (score / Math.max(1, rivalChallenge.s)) * 100);
    rivalFillEl.style.width = `${prog.toFixed(1)}%`;
    rivalLabelEl.textContent =
      score >= rivalChallenge.s
        ? t('라이벌 기록 역전 성공!', 'RIVAL OVERTAKEN!')
        : t(
            `목표: ${rivalChallenge.s.toLocaleString('en-US')} (${rivalChallenge.r})`,
            `TARGET ${rivalChallenge.s.toLocaleString('en-US')} (${rivalChallenge.r})`
          );
  }

  renderEvolutionStrip();
  refreshBgmButton();
  void currentTier;
}

function triggerChainBanner(chain: number, tier: number): void {
  const spec = getOrbSpec(tier);
  const label = getLang() === 'ko' ? spec.nameKo : spec.name;
  if (chain < 2 && tier < 5) return;
  chainBannerEl.textContent =
    tier >= MAX_ORB_TIER
      ? `💖 ${label} 완성!! OIIA!! ✨`
      : chain >= 2
        ? `🎶 오이이아이! ${chain}연쇄 ${label}`
        : `🎀 ${label} 등장!`;
  gsap.killTweensOf(chainBannerEl);
  gsap.fromTo(
    chainBannerEl,
    { opacity: 1, scale: 0.72, y: 8 },
    {
      opacity: 1,
      scale: 1.06,
      y: 0,
      duration: 0.2,
      ease: 'back.out(2.2)',
      onComplete: () => {
        gsap.to(chainBannerEl, { opacity: 0, scale: 0.92, delay: 0.85, duration: 0.28 });
      }
    }
  );
}

function updateLanguageTexts(): void {
  const lang = getLang();
  langBtn.textContent = lang === 'ko' ? 'EN' : 'KO';
  muteBtn.textContent = sampleBank.isMuted() ? '🔇' : '🔊';

  document.querySelectorAll<HTMLElement>('[data-ko]').forEach((el) => {
    const val = lang === 'ko' ? el.dataset.ko : el.dataset.en;
    if (val !== undefined) el.textContent = val;
  });

  const stats = getGameStats(GAME_ID);
  titleBestEl.textContent =
    stats.bestScore > 0
      ? t(
          `내 최고 기록: ${stats.bestScore.toLocaleString('en-US')}점 (${stats.lastRank}) · 도감 ${discoveredTiers.size}/10`,
          `BEST SCORE: ${stats.bestScore.toLocaleString('en-US')} (${stats.lastRank}) · DEX ${discoveredTiers.size}/10`
        )
      : t(
          '치치·후추·종하·소영 ? 시크릿 도감을 모아보세요!',
          'Merge shapes to unlock secret ? family portraits!'
        );

  if (rivalChallenge) {
    titleRivalBanner.hidden = false;
    titleRivalBanner.textContent = t(
      `🏆 친구 도전장 · 목표 ${rivalChallenge.s.toLocaleString('en-US')}점 (${rivalChallenge.r})`,
      `🏆 RIVAL CHALLENGE · BEAT ${rivalChallenge.s.toLocaleString('en-US')} (${rivalChallenge.r})`
    );
  }

  monetization.renderMenuBannerSlot(titleAdSlot, lang);
  monetization.renderMenuBannerSlot(resultAdSlot, lang);
  renderEvolutionStrip();
  if (dexOpen) renderDexModal();
  refreshBgmButton();
}

function finalizeRunResult(): void {
  phase = 'result';
  dexOpen = false;
  catBgm.setFeverActive(false);
  setOverlayVisibility();
  monetization.signalGameplayStop();
  void monetization.maybeShowInterstitial();

  const rank = computeNeonMergeRank(score, maxTierReached, bestChain);
  const { isNewBest } = recordGameResult(GAME_ID, {
    score: Math.floor(score),
    combo: bestChain,
    stage: maxTierReached,
    rank
  });

  const lang = getLang();
  document.getElementById('res-new-best')!.hidden = !isNewBest;
  document.getElementById('res-rank')!.textContent = rank;
  document.getElementById('res-score')!.textContent = Math.floor(score).toLocaleString('en-US');

  const peakSpec = getOrbSpec(maxTierReached);
  const peakName = lang === 'ko' ? peakSpec.nameKo : peakSpec.name;
  const resStatsEl = document.getElementById('res-stats')!;
  resStatsEl.innerHTML = `
    <div class="stat-pill"><span>${lang === 'ko' ? '최고 등급' : 'PEAK TIER'}</span><strong>LV.${peakSpec.tier} ${peakName}</strong></div>
    <div class="stat-pill"><span>${lang === 'ko' ? '최대 연쇄' : 'BEST CHAIN'}</span><strong>x${bestChain}</strong></div>
    <div class="stat-pill"><span>${lang === 'ko' ? '도감 발견' : 'DEX FOUND'}</span><strong>${discoveredTiers.size} / ${MAX_ORB_TIER}</strong></div>
    <div class="stat-pill"><span>${lang === 'ko' ? '총 합체' : 'MERGES'}</span><strong>${mergeCount}</strong></div>
  `;
  updateLanguageTexts();
}

function triggerChamberOverflow(): void {
  if (phase !== 'playing') return;
  activeScene?.pauseWorldPhysics(true);
  if (monetization.canUseRewardedBoost()) {
    phase = 'revive_offer';
    setOverlayVisibility();
  } else {
    finalizeRunResult();
  }
}

function makeOffscreenCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function tracePartPolygon(
  ctx: CanvasRenderingContext2D,
  vertices: ReadonlyArray<{ x: number; y: number }>,
  cx: number,
  cy: number,
  comX: number,
  comY: number
): void {
  if (vertices.length === 0) return;
  ctx.beginPath();
  for (let i = 0; i < vertices.length; i++) {
    const px = cx + (vertices[i].x - comX) * 2;
    const py = cy + (vertices[i].y - comY) * 2;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function tintMaskCanvas(
  maskCanvas: HTMLCanvasElement,
  fillStyle: string | CanvasGradient
): HTMLCanvasElement {
  const [out, ctx] = makeOffscreenCanvas(maskCanvas.width, maskCanvas.height);
  ctx.drawImage(maskCanvas, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = fillStyle;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.globalCompositeOperation = 'source-over';
  return out;
}

function erodeUnionMask(
  unionCanvas: HTMLCanvasElement,
  invCanvas: HTMLCanvasElement,
  radiusPx: number
): HTMLCanvasElement {
  const w = unionCanvas.width;
  const h = unionCanvas.height;
  const [out, ctx] = makeOffscreenCanvas(w, h);
  ctx.drawImage(unionCanvas, 0, 0);
  ctx.globalCompositeOperation = 'destination-out';

  const rings = radiusPx > 4.5 ? [radiusPx, radiusPx * 0.52] : [radiusPx];
  for (const r of rings) {
    for (let k = 0; k < 16; k++) {
      const ang = (k * Math.PI * 2) / 16;
      ctx.drawImage(invCanvas, Math.cos(ang) * r, Math.sin(ang) * r);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  return out;
}

class MeowMergeScene extends Phaser.Scene {
  private orbsByBodyId = new Map<number, OrbEntity>();
  private tierMetrics = new Map<number, TierShapeMetrics>();
  private queuedMergeBodyIds = new Set<number>();
  private pendingMerges: PendingMerge[] = [];
  private aimGraphics!: Phaser.GameObjects.Graphics;
  private dangerLineGraphics!: Phaser.GameObjects.Graphics;
  private previewOrb!: Phaser.GameObjects.Image;
  private mergeEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;

  private launcherX = ARENA_W * 0.5;
  private aimX = ARENA_W * 0.5;
  private aimY = 340;
  private isAiming = false;
  private reloadCooldownMs = 0;
  private currentTier = 1;
  private nextTier = 2;

  private chainCount = 0;
  private chainWindowMs = 0;
  private dangerTimerSec = 0;
  private lastBounceAtMs = 0;

  constructor() {
    super({ key: 'MeowMergeScene' });
  }

  preload(): void {
    this.load.image('cafe-bg', catCafeBgUrl);
    for (let i = 0; i < CAT_PORTRAIT_URLS.length; i++) {
      this.load.image(`cat_raw_${i + 1}`, CAT_PORTRAIT_URLS[i]);
    }
  }

  create(): void {
    if (this.textures.exists('cafe-bg')) {
      const bg = this.add.image(ARENA_W * 0.5, ARENA_H * 0.5, 'cafe-bg');
      bg.setDisplaySize(ARENA_W, ARENA_H);
      bg.setDepth(0);
    }

    window.__MEOW_DEBUG__ = () =>
      Array.from(this.orbsByBodyId.values()).map((o) => {
        const subParts = o.body.parts.length > 1 ? o.body.parts.slice(1) : [o.body];
        return {
          tier: o.tier,
          shape: o.shape,
          x: o.body.position.x,
          y: o.body.position.y,
          angle: o.body.angle,
          maxExtent: o.maxExtent,
          displaySize: o.displaySize,
          bounds: {
            minX: o.body.bounds.min.x,
            maxX: o.body.bounds.max.x,
            minY: o.body.bounds.min.y,
            maxY: o.body.bounds.max.y
          },
          partPolys: subParts.map((p) => (p.vertices ?? []).map((v) => ({ x: v.x, y: v.y })))
        };
      });

    window.__MEOW_TEST_SPAWN__ = (tier: number, x: number, y: number) => {
      if (phase !== 'playing') return;
      this.spawnOrbAt(x, y, Math.max(1, Math.min(MAX_ORB_TIER, Math.floor(tier))), false);
    };

    window.__MEOW_AUDIO_DEBUG__ = () => catBgm.getAudioStatus();

    this.buildOrbTextures();
    this.buildChamberVisuals();
    this.setupMatterBoundsAndCollisions();

    this.aimGraphics = this.add.graphics().setDepth(5);
    this.dangerLineGraphics = this.add.graphics().setDepth(5);

    this.mergeEmitter = this.add.particles(0, 0, 'spark_dot', {
      speed: { min: 65, max: 260 },
      scale: { start: 0.95, end: 0 },
      alpha: { start: 1, end: 0 },
      lifespan: 450,
      emitting: false
    });
    this.mergeEmitter.setDepth(9);

    this.previewOrb = this.add.image(this.launcherX, LAUNCHER_Y, 'cat_orb_1').setDepth(7);
    if (isShowcasePreview) {
      phase = 'playing';
      maxTierReached = 10;
      score = 22450;
      setOverlayVisibility();
      this.resetMatchState(false);
      this.spawnShowcaseAssortment();
    } else {
      this.resetMatchState(false);
    }

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      void sampleBank.unlock();
      catBgm.unlockAndStart();
      refreshBgmButton();
      if (phase !== 'playing' || dexOpen || this.reloadCooldownMs > 0) return;
      this.isAiming = true;
      this.updateAimTarget(pointer.x, pointer.y);
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!this.isAiming || phase !== 'playing' || dexOpen) return;
      this.updateAimTarget(pointer.x, pointer.y);
    });

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (!this.isAiming || phase !== 'playing' || dexOpen) return;
      this.isAiming = false;
      this.updateAimTarget(pointer.x, pointer.y);
      this.fireCurrentOrb();
    });
  }

  private getTierMetrics(tier: number): TierShapeMetrics {
    return (
      this.tierMetrics.get(tier) ?? {
        displaySize: getOrbSpec(tier).radius * 2,
        maxExtent: getOrbSpec(tier).radius
      }
    );
  }

  private buildOrbTextures(): void {
    if (!this.textures.exists('spark_dot')) {
      const pTex = this.textures.createCanvas('spark_dot', 26, 26);
      if (pTex) {
        const pCtx = pTex.getContext();
        const g = pCtx.createRadialGradient(13, 13, 1, 13, 13, 13);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.55, 'rgba(255, 138, 184, 0.85)');
        g.addColorStop(1, 'rgba(255, 138, 184, 0)');
        pCtx.fillStyle = g;
        pCtx.fillRect(0, 0, 26, 26);
        pTex.refresh();
      }
    }

    for (const spec of ORB_TIERS) {
      const proto = createOrbMatterBody(this.matter, spec, 0, 0);
      const com = proto.position;
      const subParts = proto.parts.length > 1 ? proto.parts.slice(1) : [proto];

      let maxExtent = spec.radius;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const part of subParts) {
        for (const v of part.vertices ?? []) {
          const dx = v.x - com.x;
          const dy = v.y - com.y;
          maxExtent = Math.max(maxExtent, Math.hypot(dx, dy));
          if (dx < minX) minX = dx;
          if (dx > maxX) maxX = dx;
          if (dy < minY) minY = dy;
          if (dy > maxY) maxY = dy;
        }
      }

      const halfWorldSize = Math.ceil(maxExtent + 2);
      const displaySize = halfWorldSize * 2;
      const canvasSize = displaySize * 2;
      this.tierMetrics.set(spec.tier, { displaySize, maxExtent });

      const key = `cat_orb_${spec.tier}`;
      if (this.textures.exists(key)) continue;

      const tex = this.textures.createCanvas(key, canvasSize, canvasSize);
      if (!tex) continue;
      const c = tex.getContext();
      const cx = canvasSize * 0.5;
      const cy = canvasSize * 0.5;

      // 1) Rasterize exact Matter.js subParts union mask U centered at COM
      const [uCanvas, uCtx] = makeOffscreenCanvas(canvasSize, canvasSize);
      uCtx.fillStyle = '#ffffff';
      for (const part of subParts) {
        tracePartPolygon(uCtx, part.vertices ?? [], cx, cy, com.x, com.y);
        uCtx.fill();
      }

      // 2) Exterior inverse mask inv = 1 - U (zero internal seam lines)
      const [invCanvas, invCtx] = makeOffscreenCanvas(canvasSize, canvasSize);
      invCtx.fillStyle = '#ffffff';
      invCtx.fillRect(0, 0, canvasSize, canvasSize);
      invCtx.globalCompositeOperation = 'destination-out';
      invCtx.drawImage(uCanvas, 0, 0);
      invCtx.globalCompositeOperation = 'source-over';

      const outerStrokePx = 3.2;
      const bandPx = Math.max(4.6, Math.min(11.5, spec.radius * 0.145));
      const innerWhitePx = 2.4;

      const e1 = erodeUnionMask(uCanvas, invCanvas, outerStrokePx);
      const e2 = erodeUnionMask(uCanvas, invCanvas, outerStrokePx + bandPx);
      const e3 = erodeUnionMask(uCanvas, invCanvas, outerStrokePx + bandPx + innerWhitePx);

      // 3) Composite exact-perimeter multi-ring frame (zero overhang outside Matter hull)
      c.drawImage(tintMaskCanvas(uCanvas, '#6c3b52'), 0, 0);
      c.drawImage(tintMaskCanvas(e1, spec.colorCss), 0, 0);
      c.drawImage(tintMaskCanvas(e2, 'rgba(255, 255, 255, 0.92)'), 0, 0);

      // 4) Mask portrait tightly inside E3 + soft gacha capsule gloss
      const [pCanvas, pCtx] = makeOffscreenCanvas(canvasSize, canvasSize);
      pCtx.drawImage(e3, 0, 0);
      pCtx.globalCompositeOperation = 'source-in';

      const rawKey = `cat_raw_${spec.tier}`;
      const shapeSpan = Math.max(maxX - minX, maxY - minY) * 2;
      const drawW = Math.max(canvasSize * 0.72, shapeSpan * 1.04);
      if (this.textures.exists(rawKey)) {
        const srcImg = this.textures.get(rawKey).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
        const optShiftX = -((minX + maxX) * 0.5) * 0.4;
        const optShiftY = -((minY + maxY) * 0.5) * 0.35;
        pCtx.drawImage(
          srcImg,
          cx + optShiftX - drawW * 0.5,
          cy + optShiftY - drawW * 0.5,
          drawW,
          drawW
        );
      } else {
        pCtx.fillStyle = spec.colorCss;
        pCtx.fillRect(0, 0, canvasSize, canvasSize);
      }

      pCtx.globalCompositeOperation = 'source-atop';
      const gloss = pCtx.createRadialGradient(
        cx - spec.radius * 0.65,
        cy - spec.radius * 0.7,
        spec.radius * 0.08,
        cx,
        cy,
        maxExtent * 2
      );
      gloss.addColorStop(0, 'rgba(255, 255, 255, 0.32)');
      gloss.addColorStop(0.45, 'rgba(255, 255, 255, 0.04)');
      gloss.addColorStop(1, 'rgba(91, 50, 70, 0.14)');
      pCtx.fillStyle = gloss;
      pCtx.fillRect(0, 0, canvasSize, canvasSize);
      pCtx.globalCompositeOperation = 'source-over';

      c.drawImage(pCanvas, 0, 0);

      // 5) Scan E2 bottom alpha at x=cx so the tier pill stays strictly inside any shape
      const e2Ctx = e2.getContext('2d')!;
      const colData = e2Ctx.getImageData(Math.round(cx), 0, 1, canvasSize).data;
      let bottomInnerY = cy + spec.radius * 1.45;
      for (let py = canvasSize - 1; py >= Math.floor(cy); py--) {
        if (colData[py * 4 + 3] > 200) {
          bottomInnerY = py;
          break;
        }
      }

      const badgeR = Math.max(10.5, Math.min(23, spec.radius * 0.3));
      const badgeY = Math.min(bottomInnerY - badgeR - 5, cy + spec.radius * 1.45);
      c.beginPath();
      c.arc(cx, badgeY, badgeR, 0, Math.PI * 2);
      c.fillStyle = 'rgba(255, 248, 252, 0.94)';
      c.fill();
      c.lineWidth = 2.4;
      c.strokeStyle = spec.colorCss;
      c.stroke();

      c.fillStyle = '#5b2b42';
      c.font = `900 ${Math.round(badgeR * 1.12)}px Inter, system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(spec.tier), cx, badgeY + 0.5);

      tex.refresh();
    }
  }

  private buildChamberVisuals(): void {
    const g = this.add.graphics().setDepth(3);

    g.fillStyle(0xfff7fa, 0.34);
    g.fillRoundedRect(WALL_LEFT, LAUNCHER_Y + 24, WALL_RIGHT - WALL_LEFT, FLOOR_Y - (LAUNCHER_Y + 24), {
      tl: 0,
      tr: 0,
      bl: 16,
      br: 16
    });

    g.lineStyle(6, 0xff8ab8, 0.92);
    g.beginPath();
    g.moveTo(WALL_LEFT - 3, LAUNCHER_Y + 24);
    g.lineTo(WALL_LEFT - 3, FLOOR_Y + 3);
    g.lineTo(WALL_RIGHT + 3, FLOOR_Y + 3);
    g.lineTo(WALL_RIGHT + 3, LAUNCHER_Y + 24);
    g.strokePath();

    g.lineStyle(2, 0xffffff, 0.8);
    g.beginPath();
    g.moveTo(WALL_LEFT, LAUNCHER_Y + 24);
    g.lineTo(WALL_LEFT, FLOOR_Y);
    g.lineTo(WALL_RIGHT, FLOOR_Y);
    g.lineTo(WALL_RIGHT, LAUNCHER_Y + 24);
    g.strokePath();
  }

  private setupMatterBoundsAndCollisions(): void {
    const wallOpts: Phaser.Types.Physics.Matter.MatterBodyConfig = {
      isStatic: true,
      friction: 0.06,
      restitution: 0.25,
      slop: 0.005
    };
    const wallThick = 60;
    this.matter.add.rectangle(WALL_LEFT - wallThick * 0.5, ARENA_H * 0.5, wallThick, ARENA_H + 140, wallOpts);
    this.matter.add.rectangle(WALL_RIGHT + wallThick * 0.5, ARENA_H * 0.5, wallThick, ARENA_H + 140, wallOpts);
    this.matter.add.rectangle(ARENA_W * 0.5, FLOOR_Y + wallThick * 0.5, ARENA_W + 140, wallThick, wallOpts);

    this.matter.world.on('collisionstart', (ev: Phaser.Physics.Matter.Events.CollisionStartEvent) => {
      if (phase !== 'playing') return;
      const now = this.time.now;

      for (let i = 0; i < ev.pairs.length; i++) {
        const pair = ev.pairs[i];
        const rawA = pair.bodyA as MatterJS.BodyType;
        const rawB = pair.bodyB as MatterJS.BodyType;
        const rootA = rawA.parent ?? rawA;
        const rootB = rawB.parent ?? rawB;
        if (rootA.id === rootB.id) continue;

        const orbA = this.orbsByBodyId.get(rootA.id);
        const orbB = this.orbsByBodyId.get(rootB.id);

        if (orbA && orbB) {
          if (
            orbA.tier === orbB.tier &&
            orbA.tier < MAX_ORB_TIER &&
            !this.queuedMergeBodyIds.has(orbA.bodyId) &&
            !this.queuedMergeBodyIds.has(orbB.bodyId)
          ) {
            this.queuedMergeBodyIds.add(orbA.bodyId);
            this.queuedMergeBodyIds.add(orbB.bodyId);
            this.pendingMerges.push({ idA: orbA.bodyId, idB: orbB.bodyId, tier: orbA.tier });
          } else if (now - this.lastBounceAtMs > 65) {
            const vx = orbA.body.velocity.x - orbB.body.velocity.x;
            const vy = orbA.body.velocity.y - orbB.body.velocity.y;
            const relSpeed = Math.hypot(vx, vy);
            if (relSpeed > 2.4) {
              this.lastBounceAtMs = now;
              const pan = (orbA.body.position.x / ARENA_W - 0.5) * 1.4;
              sampleBank.playSample('bounce', {
                volume: Math.min(0.4, 0.14 + relSpeed * 0.025),
                rate: Math.max(0.84, 1.3 - orbA.tier * 0.045),
                pan
              });
            }
          }
        } else if ((orbA || orbB) && now - this.lastBounceAtMs > 85) {
          const hitOrb = orbA ?? orbB;
          if (hitOrb) {
            const spd = Math.hypot(hitOrb.body.velocity.x, hitOrb.body.velocity.y);
            if (spd > 3.6) {
              this.lastBounceAtMs = now;
              sampleBank.playSample('bounce', {
                volume: Math.min(0.3, spd * 0.02),
                rate: 1.05,
                pan: (hitOrb.body.position.x / ARENA_W - 0.5) * 1.4
              });
            }
          }
        }
      }
    });
  }

  private updateAimTarget(rawX: number, rawY: number): void {
    const metrics = this.getTierMetrics(this.currentTier);
    const minX = WALL_LEFT + metrics.maxExtent + 4;
    const maxX = WALL_RIGHT - metrics.maxExtent - 4;

    this.launcherX = Phaser.Math.Clamp(
      ARENA_W * 0.5 + (rawX - ARENA_W * 0.5) * 0.36,
      minX,
      maxX
    );

    const dx = rawX - this.launcherX;
    const dy = Math.max(76, rawY - LAUNCHER_Y);
    const maxTan = Math.tan((56 * Math.PI) / 180);
    const clampedDx = Phaser.Math.Clamp(dx, -dy * maxTan, dy * maxTan);

    this.aimX = this.launcherX + clampedDx;
    this.aimY = LAUNCHER_Y + dy;
    this.previewOrb.setPosition(this.launcherX, LAUNCHER_Y);
  }

  private getAimUnitVector(): { nx: number; ny: number } {
    const dx = this.aimX - this.launcherX;
    const dy = Math.max(60, this.aimY - LAUNCHER_Y);
    const len = Math.max(1, Math.hypot(dx, dy));
    return { nx: dx / len, ny: dy / len };
  }

  private fireCurrentOrb(): void {
    if (this.reloadCooldownMs > 0) return;

    const { nx, ny } = this.getAimUnitVector();
    const fired = this.spawnOrbAt(this.launcherX, LAUNCHER_Y + 4, this.currentTier);

    const launchSpeed = 12.2;
    this.matter.body.setVelocity(fired.body, {
      x: nx * launchSpeed,
      y: ny * launchSpeed
    });

    sampleBank.playSample('fire', {
      volume: 0.72,
      rate: Math.max(0.88, 1.18 - this.currentTier * 0.04),
      pan: (this.launcherX / ARENA_W - 0.5) * 1.2
    });

    this.reloadCooldownMs = 340;
    this.currentTier = this.nextTier;
    this.nextTier = pickNextSpawnTier(maxTierReached, Math.random);
    this.refreshPreviewOrb();
    updateHud(this.currentTier, this.nextTier);
  }

  public fireQuickFromCenter(): void {
    if (phase !== 'playing' || dexOpen || this.reloadCooldownMs > 0) return;
    this.aimX = this.launcherX;
    this.aimY = LAUNCHER_Y + 260;
    this.fireCurrentOrb();
  }

  public nudgeLauncherX(delta: number): void {
    if (phase !== 'playing' || dexOpen) return;
    const metrics = this.getTierMetrics(this.currentTier);
    this.launcherX = Phaser.Math.Clamp(
      this.launcherX + delta,
      WALL_LEFT + metrics.maxExtent + 4,
      WALL_RIGHT - metrics.maxExtent - 4
    );
    this.aimX = this.launcherX;
    this.previewOrb.setX(this.launcherX);
  }

  private refreshPreviewOrb(): void {
    const spec = getOrbSpec(this.currentTier);
    const metrics = this.getTierMetrics(spec.tier);
    this.previewOrb.setTexture(`cat_orb_${spec.tier}`);
    this.previewOrb.setDisplaySize(metrics.displaySize, metrics.displaySize);
    this.previewOrb.setPosition(this.launcherX, LAUNCHER_Y);
    this.previewOrb.setVisible(false);
  }

  private spawnOrbAt(x: number, y: number, tier: number, popAnim = false): OrbEntity {
    const spec = getOrbSpec(tier);
    const metrics = this.getTierMetrics(spec.tier);
    const safeMargin = metrics.maxExtent + 2;
    const clampedX = Phaser.Math.Clamp(x, WALL_LEFT + safeMargin, WALL_RIGHT - safeMargin);
    const clampedY = Phaser.Math.Clamp(y, LAUNCHER_Y, FLOOR_Y - safeMargin);

    const body = createOrbMatterBody(this.matter, spec, clampedX, clampedY);
    this.matter.world.add(body);

    const sprite = this.add.image(clampedX, clampedY, `cat_orb_${spec.tier}`);
    sprite.setDepth(6);
    if (popAnim) {
      sprite.setDisplaySize(metrics.displaySize * 0.58, metrics.displaySize * 0.58);
      this.tweens.add({
        targets: sprite,
        displayWidth: metrics.displaySize,
        displayHeight: metrics.displaySize,
        duration: 170,
        ease: 'Back.easeOut'
      });
    } else {
      sprite.setDisplaySize(metrics.displaySize, metrics.displaySize);
    }

    const orb: OrbEntity = {
      bodyId: body.id,
      body,
      sprite,
      tier: spec.tier,
      shape: spec.shape,
      maxExtent: metrics.maxExtent,
      displaySize: metrics.displaySize,
      bornAtMs: this.time.now
    };
    this.orbsByBodyId.set(body.id, orb);
    return orb;
  }

  private removeOrbEntity(orb: OrbEntity): void {
    this.orbsByBodyId.delete(orb.bodyId);
    this.matter.world.remove(orb.body);
    if (orb.sprite && orb.sprite.scene) {
      orb.sprite.destroy();
    }
  }

  private spawnShowcaseAssortment(): void {
    const layout: Array<[number, number, number]> = [
      [10, 132, 548],
      [9, 298, 558],
      [8, 220, 418],
      [7, 98, 402],
      [6, 322, 412],
      [5, 195, 298],
      [4, 292, 302],
      [3, 108, 292]
    ];
    for (const [tier, sx, sy] of layout) {
      this.spawnOrbAt(sx, sy, tier, false);
    }
    const mCur = this.getTierMetrics(this.currentTier);
    this.previewOrb.setVisible(true);
    this.previewOrb.setDisplaySize(mCur.displaySize, mCur.displaySize);
    this.matter.world.resume();
    updateHud(this.currentTier, this.nextTier);
  }

  public resetMatchState(startPlaying: boolean): void {
    for (const orb of Array.from(this.orbsByBodyId.values())) {
      this.removeOrbEntity(orb);
    }
    this.queuedMergeBodyIds.clear();
    this.pendingMerges = [];

    this.launcherX = ARENA_W * 0.5;
    this.aimX = ARENA_W * 0.5;
    this.aimY = 340;
    this.isAiming = false;
    this.reloadCooldownMs = 0;
    this.chainCount = 0;
    this.chainWindowMs = 0;
    this.dangerTimerSec = 0;

    this.currentTier = pickNextSpawnTier(1, Math.random);
    this.nextTier = pickNextSpawnTier(1, Math.random);
    this.refreshPreviewOrb();

    if (startPlaying) {
      const m1 = this.getTierMetrics(1);
      this.spawnOrbAt(ARENA_W * 0.36, FLOOR_Y - m1.maxExtent - 2, 1);
      this.spawnOrbAt(ARENA_W * 0.64, FLOOR_Y - m1.maxExtent - 2, 1);
      const mCur = this.getTierMetrics(this.currentTier);
      this.previewOrb.setVisible(true);
      this.previewOrb.setDisplaySize(mCur.displaySize * 0.35, mCur.displaySize * 0.35);
      this.tweens.add({
        targets: this.previewOrb,
        displayWidth: mCur.displaySize,
        displayHeight: mCur.displaySize,
        duration: 180,
        ease: 'Back.easeOut'
      });
      this.matter.world.resume();
    } else {
      this.previewOrb.setVisible(false);
    }
    updateHud(this.currentTier, this.nextTier);
  }

  public pauseWorldPhysics(paused: boolean): void {
    if (paused) {
      this.matter.world.pause();
    } else {
      this.matter.world.resume();
    }
  }

  public triggerShockwave(isEmergencyRevive = false): void {
    if (!isEmergencyRevive && (overdriveCharge < 100 || phase !== 'playing')) return;
    if (!isEmergencyRevive) {
      overdriveCharge = 0;
    }

    const candidates = Array.from(this.orbsByBodyId.values()).sort((a, b) =>
      isEmergencyRevive ? a.body.position.y - b.body.position.y : a.tier - b.tier || a.body.position.y - b.body.position.y
    );
    const removeMax = isEmergencyRevive ? 5 : 3;
    let cleared = 0;
    for (const orb of candidates) {
      if (cleared >= removeMax) break;
      if (orb.tier <= 4 || isEmergencyRevive) {
        const spec = getOrbSpec(orb.tier);
        score += spec.points * 2;
        this.mergeEmitter.setParticleTint(spec.colorHex);
        this.mergeEmitter.explode(14, orb.body.position.x, orb.body.position.y);
        this.removeOrbEntity(orb);
        cleared += 1;
      }
    }

    for (const orb of this.orbsByBodyId.values()) {
      const sideKick = ((orb.body.position.x - ARENA_W * 0.5) / ARENA_W) * 4.2;
      this.matter.body.setVelocity(orb.body, { x: sideKick, y: -7.8 });
    }

    this.dangerTimerSec = 0;
    catBgm.setFeverActive(false);
    catBgm.triggerOiiaComboChop(2, 5);
    sampleBank.playSample('shockwave', { volume: 0.85, rate: 1.0 });
    this.cameras.main.shake(200, 0.01);
    this.cameras.main.flash(180, 255, 180, 215, false);
    updateScoreDisplay();
    updateHud(this.currentTier, this.nextTier);
  }

  update(time: number, delta: number): void {
    for (const orb of this.orbsByBodyId.values()) {
      orb.sprite.setPosition(orb.body.position.x, orb.body.position.y);
      orb.sprite.setRotation(orb.body.angle);
    }

    if (phase !== 'playing' || dexOpen) {
      this.aimGraphics.clear();
      return;
    }

    if (this.pendingMerges.length > 0) {
      const batch = this.pendingMerges.splice(0, this.pendingMerges.length);
      for (const req of batch) {
        this.queuedMergeBodyIds.delete(req.idA);
        this.queuedMergeBodyIds.delete(req.idB);
        const orbA = this.orbsByBodyId.get(req.idA);
        const orbB = this.orbsByBodyId.get(req.idB);
        if (!orbA || !orbB) continue;

        const mx = (orbA.body.position.x + orbB.body.position.x) * 0.5;
        const my = (orbA.body.position.y + orbB.body.position.y) * 0.5;
        this.removeOrbEntity(orbA);
        this.removeOrbEntity(orbB);

        this.chainCount = this.chainWindowMs > 0 ? this.chainCount + 1 : 1;
        this.chainWindowMs = 1550;
        bestChain = Math.max(bestChain, this.chainCount);
        mergeCount += 1;

        const outcome = computeMergeOutcome(req.tier, this.chainCount, overdriveCharge >= 100);
        const nextSpec = getOrbSpec(outcome.nextTier);
        score += outcome.points;
        maxTierReached = Math.max(maxTierReached, outcome.nextTier);
        overdriveCharge = Math.min(100, overdriveCharge + outcome.overdriveGain);

        const newlyUnlocked = unlockTier(outcome.nextTier, true);

        const mergedOrb = this.spawnOrbAt(mx, my, outcome.nextTier, true);
        this.matter.body.setVelocity(mergedOrb.body, { x: 0, y: -2.2 });

        for (const other of this.orbsByBodyId.values()) {
          if (other.bodyId === mergedOrb.bodyId) continue;
          const dx = other.body.position.x - mx;
          const dy = other.body.position.y - my;
          const dist = Math.hypot(dx, dy);
          if (dist > 1 && dist < outcome.shockwaveRadius) {
            const push = (1 - dist / outcome.shockwaveRadius) * (2.1 + nextSpec.tier * 0.35);
            this.matter.body.setVelocity(other.body, {
              x: other.body.velocity.x + (dx / dist) * push,
              y: other.body.velocity.y + (dy / dist) * push - 0.65
            });
          }
        }

        this.mergeEmitter.setParticleTint(nextSpec.colorHex);
        this.mergeEmitter.explode(10 + nextSpec.tier * 3, mx, my);
        this.cameras.main.shake(80 + nextSpec.tier * 12, 0.003 + nextSpec.tier * 0.0007);

        sampleBank.playSample(nextSpec.tier >= 7 || newlyUnlocked ? 'supernova' : 'merge', {
          volume: Math.min(0.95, 0.58 + nextSpec.tier * 0.04),
          rate: Math.max(0.8, 1.15 - nextSpec.tier * 0.028),
          pan: (mx / ARENA_W - 0.5) * 1.4
        });
        sampleBank.playChainMergeChord(this.chainCount, nextSpec.tier);

        if (this.chainCount >= 2 || newlyUnlocked || nextSpec.tier >= 6) {
          catBgm.triggerOiiaComboChop(this.chainCount, nextSpec.tier);
        }
        const feverNow = overdriveCharge >= 100 || this.chainCount >= 3;
        catBgm.setFeverActive(feverNow);

        triggerChainBanner(this.chainCount, nextSpec.tier);
        updateScoreDisplay();
        updateHud(this.currentTier, this.nextTier);
      }
    }

    if (this.chainWindowMs > 0) {
      this.chainWindowMs = Math.max(0, this.chainWindowMs - delta);
      if (this.chainWindowMs === 0) {
        this.chainCount = 0;
        if (overdriveCharge < 100) {
          catBgm.setFeverActive(false);
          refreshBgmButton();
        }
      }
    }

    if (this.reloadCooldownMs > 0) {
      this.reloadCooldownMs = Math.max(0, this.reloadCooldownMs - delta);
      if (this.reloadCooldownMs === 0) {
        const metrics = this.getTierMetrics(this.currentTier);
        this.previewOrb.setVisible(true);
        this.previewOrb.setDisplaySize(metrics.displaySize * 0.35, metrics.displaySize * 0.35);
        this.tweens.add({
          targets: this.previewOrb,
          displayWidth: metrics.displaySize,
          displayHeight: metrics.displaySize,
          duration: 160,
          ease: 'Back.easeOut'
        });
      }
    }

    let anyAbove = false;
    for (const orb of this.orbsByBodyId.values()) {
      if (time - orb.bornAtMs > 1200 && orb.body.bounds.min.y < DANGER_Y) {
        anyAbove = true;
        break;
      }
    }
    const dangerRes = updateDangerTimer(this.dangerTimerSec, delta / 1000, anyAbove);
    this.dangerTimerSec = dangerRes.timerSec;
    if (dangerRes.triggered) {
      triggerChamberOverflow();
      return;
    }

    this.drawDangerLaser(time, dangerRes.ratio);
    this.drawAimPreview();
  }

  private drawDangerLaser(time: number, dangerRatio: number): void {
    this.dangerLineGraphics.clear();
    const blink = dangerRatio > 0.05 ? 0.5 + 0.5 * Math.sin(time * 0.018) : 0;
    const alpha = dangerRatio > 0.05 ? 0.5 + blink * 0.45 : 0.32;
    const color = dangerRatio > 0.05 ? 0xf43f5e : 0xf472b6;
    this.dangerLineGraphics.lineStyle(dangerRatio > 0.05 ? 3 : 2, color, alpha);

    for (let x = WALL_LEFT + 6; x < WALL_RIGHT - 6; x += 18) {
      this.dangerLineGraphics.beginPath();
      this.dangerLineGraphics.moveTo(x, DANGER_Y);
      this.dangerLineGraphics.lineTo(Math.min(WALL_RIGHT - 6, x + 10), DANGER_Y);
      this.dangerLineGraphics.strokePath();
    }
  }

  private drawAimPreview(): void {
    this.aimGraphics.clear();
    if (this.reloadCooldownMs > 0) return;

    const spec = getOrbSpec(this.currentTier);
    const metrics = this.getTierMetrics(spec.tier);
    if (!this.isAiming) {
      this.aimGraphics.lineStyle(2.5, spec.colorHex, 0.55);
      this.aimGraphics.strokeCircle(this.launcherX, LAUNCHER_Y, metrics.maxExtent + 4);
      return;
    }

    const { nx, ny } = this.getAimUnitVector();
    let cx = this.launcherX;
    let cy = LAUNCHER_Y;
    let vx = nx;
    let vy = ny;
    let remDist = 470;
    const leftBound = WALL_LEFT + metrics.maxExtent;
    const rightBound = WALL_RIGHT - metrics.maxExtent;
    const stepLen = 16;

    while (remDist > 0 && cy < FLOOR_Y - metrics.maxExtent) {
      cx += vx * stepLen;
      cy += vy * stepLen;
      remDist -= stepLen;

      if (cx <= leftBound) {
        cx = leftBound + (leftBound - cx);
        vx = Math.abs(vx);
      } else if (cx >= rightBound) {
        cx = rightBound - (cx - rightBound);
        vx = -Math.abs(vx);
      }

      const alpha = Math.max(0.2, (remDist / 470) * 0.92);
      this.aimGraphics.fillStyle(spec.colorHex, alpha);
      this.aimGraphics.fillCircle(cx, cy, 4);
    }
  }
}

catBgm.setStateChangeListener(() => refreshBgmButton());

catBgm.setBeatListener((ev) => {
  if (!stageWrapEl) return;
  if (ev.isKick) {
    stageWrapEl.classList.add('beat-kick');
    bgmBtn.classList.add('pulse');
  }
  stageWrapEl.classList.toggle('beat-fever', ev.isFever);

  if (beatPulseTimer) window.clearTimeout(beatPulseTimer);
  beatPulseTimer = window.setTimeout(() => {
    stageWrapEl.classList.remove('beat-kick');
    bgmBtn.classList.remove('pulse');
  }, 88);
});

function unlockStudioAudioOnGesture(): void {
  void sampleBank.unlock();
  catBgm.unlockAndStart();
  refreshBgmButton();
}

window.addEventListener('pointerdown', unlockStudioAudioOnGesture, { passive: true });
window.addEventListener('touchend', unlockStudioAudioOnGesture, { passive: true });
window.addEventListener('click', unlockStudioAudioOnGesture, { passive: true });
window.addEventListener('keydown', unlockStudioAudioOnGesture, { passive: true });

function startNewRun(): void {
  unlockStudioAudioOnGesture();
  monetization.resetRun();
  monetization.signalGameplayStart();

  score = 0;
  maxTierReached = 1;
  mergeCount = 0;
  bestChain = 1;
  overdriveCharge = 0;
  dexOpen = false;
  catBgm.setFeverActive(false);

  phase = 'playing';
  setOverlayVisibility();
  activeScene?.resetMatchState(true);
}

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'phaser-host',
  width: ARENA_W,
  height: ARENA_H,
  backgroundColor: '#fff0f5',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.NO_CENTER
  },
  physics: {
    default: 'matter',
    matter: {
      gravity: { x: 0, y: 1.05 },
      enableSleeping: false,
      positionIterations: 10,
      velocityIterations: 8
    }
  },
  scene: [
    (() => {
      activeScene = new MeowMergeScene();
      return activeScene;
    })()
  ]
};

const phaserGame = new Phaser.Game(config);
window.addEventListener('resize', () => {
  phaserGame.scale.refresh();
});

startBtn.addEventListener('click', () => startNewRun());
retryBtn.addEventListener('click', () => startNewRun());
restartTopBtn.addEventListener('click', () => startNewRun());
shockwaveBtn.addEventListener('click', () => {
  unlockStudioAudioOnGesture();
  activeScene?.triggerShockwave(false);
});

langBtn.addEventListener('click', () => toggleLang());

muteBtn.addEventListener('click', () => {
  const next = !sampleBank.isMuted();
  sampleBank.setMuted(next);
  catBgm.setMuted(next);
  updateStudioPrefs({ muted: next });
  muteBtn.textContent = next ? '🔇' : '🔊';
  refreshBgmButton();
});

bgmBtn.addEventListener('click', () => {
  const wasMuted = sampleBank.isMuted();
  const wasUnlocked = catBgm.isAudioUnlocked();
  if (wasMuted) {
    sampleBank.setMuted(false);
    catBgm.setMuted(false);
    updateStudioPrefs({ muted: false });
    muteBtn.textContent = '🔊';
  }
  void sampleBank.unlock();
  const active = wasUnlocked && !wasMuted ? catBgm.cycleRemix() : catBgm.getActiveRemix();
  catBgm.unlockAndStart();
  refreshBgmButton();
  const lang = getLang();
  showToast(`🎧 ${active.shortLabel} · ${lang === 'ko' ? active.titleKo : active.titleEn} (${active.bpm} BPM)`);
});

dexBtn.addEventListener('click', () => openDexModal());
evoStripEl.addEventListener('click', () => openDexModal());
closeDexBtn.addEventListener('click', () => closeDexModal());
dexOverlay.addEventListener('click', (ev) => {
  if (ev.target === dexOverlay) closeDexModal();
});

reviveBtn.addEventListener('click', async () => {
  const ok = await monetization.showRewardedBoost(
    '광고 보고 냥발 젤리 팡 충격파로 부활!',
    'Watch Ad for Emergency Paw Boop!'
  );
  if (ok) {
    phase = 'playing';
    setOverlayVisibility();
    monetization.signalGameplayStart();
    activeScene?.pauseWorldPhysics(false);
    activeScene?.triggerShockwave(true);
  }
});

skipReviveBtn.addEventListener('click', () => finalizeRunResult());

window.addEventListener('keydown', (ev) => {
  if (dexOpen && ev.code === 'Escape') {
    closeDexModal();
    return;
  }
  if (phase !== 'playing' || dexOpen) {
    if (ev.code === 'Space' && !dexOpen && (phase === 'title' || phase === 'result')) {
      ev.preventDefault();
      startNewRun();
    }
    return;
  }
  if (ev.code === 'ArrowLeft' || ev.code === 'KeyA') {
    activeScene?.nudgeLauncherX(-20);
  } else if (ev.code === 'ArrowRight' || ev.code === 'KeyD') {
    activeScene?.nudgeLauncherX(20);
  } else if (ev.code === 'Space') {
    ev.preventDefault();
    activeScene?.fireQuickFromCenter();
  }
});

function getCurrentChallengeUrl(): string {
  const rank = computeNeonMergeRank(score, maxTierReached, bestChain);
  const cleanBase = `${window.location.origin}${window.location.pathname}`;
  return buildChallengeUrl(cleanBase, {
    g: GAME_ID,
    s: Math.floor(score),
    c: bestChain,
    r: rank
  });
}

copyLinkBtn.addEventListener('click', () => {
  void copyChallengeLink(getCurrentChallengeUrl(), getLang(), showToast);
});

shareCardBtn.addEventListener('click', () => {
  const lang = getLang();
  const rank = computeNeonMergeRank(score, maxTierReached, bestChain);
  const peakSpec = getOrbSpec(maxTierReached);
  const peakName = lang === 'ko' ? peakSpec.nameKo : peakSpec.name;
  void shareOrDownloadCard(
    {
      gameId: GAME_ID,
      title: lang === 'ko' ? '냥이 슬링 머지' : 'MEOW SLING MERGE',
      subtitle: lang === 'ko' ? '말랑 도형 물리 슬링샷 & OIIA 하우스' : 'SQUISHY SHAPE PHYSICS & OIIA HOUSE',
      theme: 'pixel',
      accentColor: '#ff6b9d',
      secondaryColor: '#ffb74d',
      score: Math.floor(score),
      rank,
      stats: [
        { label: lang === 'ko' ? '최고 등급' : 'PEAK TIER', value: `LV.${peakSpec.tier} ${peakName}` },
        { label: lang === 'ko' ? '최대 연쇄' : 'BEST CHAIN', value: `x${bestChain}` },
        { label: lang === 'ko' ? '도감 발견' : 'DEX FOUND', value: `${discoveredTiers.size}/${MAX_ORB_TIER}` },
        { label: lang === 'ko' ? '총 합체' : 'MERGES', value: `${mergeCount}` }
      ],
      challengeUrl: getCurrentChallengeUrl(),
      lang
    },
    showToast
  );
});

onLangChange(() => updateLanguageTexts());
initMobileGameViewport({
  canvas: hostEl,
  onFirstUnlock: () => {
    unlockStudioAudioOnGesture();
  }
});
setOverlayVisibility();
updateLanguageTexts();
