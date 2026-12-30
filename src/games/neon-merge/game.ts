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
import {
  computeMergeOutcome,
  computeNeonMergeRank,
  getOrbSpec,
  MAX_ORB_TIER,
  ORB_TIERS,
  pickNextSpawnTier,
  updateDangerTimer
} from './rules';

declare global {
  interface Window {
    __MEOW_DEBUG__?: () => Array<{
      tier: number;
      x: number;
      y: number;
      r: number;
      displayW: number;
    }>;
  }
}

type GamePhase = 'title' | 'playing' | 'revive_offer' | 'result';

interface OrbEntity {
  bodyId: number;
  body: MatterJS.BodyType;
  sprite: Phaser.GameObjects.Image;
  tier: number;
  radius: number;
  bornAtMs: number;
}

interface PendingMerge {
  idA: number;
  idB: number;
  tier: number;
}

const GAME_ID = 'neon-merge';
const ARENA_W = 420;
const ARENA_H = 680;
const WALL_LEFT = 20;
const WALL_RIGHT = ARENA_W - 20; // 400
const FLOOR_Y = ARENA_H - 22; // 658
const LAUNCHER_Y = 82;
const DANGER_Y = 148;

const sampleBank = new StudioSampleBank(getStudioPrefs().muted);
const monetization = new MonetizationManager();

// DOM Refs
const hostEl = document.getElementById('phaser-host')!;
const scoreEl = document.getElementById('hud-score')!;
const tierBadgeEl = document.getElementById('hud-tier-badge')!;
const nextOrbDotEl = document.getElementById('next-orb-dot')!;
const nextOrbLabelEl = document.getElementById('next-orb-label')!;
const chainBannerEl = document.getElementById('chain-banner')!;
const evoStripEl = document.getElementById('evo-strip')!;
const odFillEl = document.getElementById('od-fill')!;
const odPctEl = document.getElementById('od-pct')!;
const shockwaveBtn = document.getElementById('btn-shockwave') as HTMLButtonElement;

const rivalBoxEl = document.getElementById('rival-box')!;
const rivalLabelEl = document.getElementById('rival-label')!;
const rivalFillEl = document.getElementById('rival-fill')!;
const toastEl = document.getElementById('toast')!;

const titleOverlay = document.getElementById('title-overlay')!;
const reviveOverlay = document.getElementById('revive-overlay')!;
const resultOverlay = document.getElementById('result-overlay')!;

const startBtn = document.getElementById('btn-start') as HTMLButtonElement;
const retryBtn = document.getElementById('btn-retry') as HTMLButtonElement;
const restartTopBtn = document.getElementById('btn-restart-top') as HTMLButtonElement;
const langBtn = document.getElementById('btn-lang') as HTMLButtonElement;
const muteBtn = document.getElementById('btn-mute') as HTMLButtonElement;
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

let score = 0;
let maxTierReached = 1;
let mergeCount = 0;
let bestChain = 1;
let overdriveCharge = 0;

const rivalChallenge: ChallengePayload | null = (() => {
  const decoded = decodeChallengePayload(window.location.search);
  return decoded && decoded.g === GAME_ID ? decoded : null;
})();

function showToast(msg: string): void {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  window.setTimeout(() => toastEl.classList.remove('show'), 2300);
}

function setOverlayVisibility(): void {
  titleOverlay.hidden = phase !== 'title';
  reviveOverlay.hidden = phase !== 'revive_offer';
  resultOverlay.hidden = phase !== 'result';
}

function renderEvolutionStrip(): void {
  if (!evoStripEl) return;
  let html = '';
  for (let i = 0; i < ORB_TIERS.length; i++) {
    const spec = ORB_TIERS[i];
    const unlocked = spec.tier <= maxTierReached;
    const cls = unlocked ? 'evo-dot unlocked' : 'evo-dot';
    html += `<span class="${cls}" title="LV.${spec.tier} ${spec.nameKo}" style="border-color:${spec.colorCss};background-image:url('${CAT_PORTRAIT_URLS[i]}')"><i>${spec.tier}</i></span>`;
  }
  evoStripEl.innerHTML = html;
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
  void currentTier;
}

function triggerChainBanner(chain: number, tier: number): void {
  const spec = getOrbSpec(tier);
  const label = getLang() === 'ko' ? spec.nameKo : spec.name;
  if (chain < 2 && tier < 7) return;
  chainBannerEl.textContent =
    tier >= MAX_ORB_TIER
      ? `👑 ${label} 완성!! ✨`
      : chain >= 2
        ? `🐾 ${chain}연쇄 머지! ${label}`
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
        gsap.to(chainBannerEl, { opacity: 0, scale: 0.92, delay: 0.8, duration: 0.28 });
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
          `내 최고 기록: ${stats.bestScore.toLocaleString('en-US')}점 (${stats.lastRank})`,
          `BEST SCORE: ${stats.bestScore.toLocaleString('en-US')} (${stats.lastRank})`
        )
      : t('첫 냥이를 쏘아 우주 퀸냥을 만들어보세요!', 'Launch kittens to unlock LV.10 GALAXY QUEEN!');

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
}

function finalizeRunResult(): void {
  phase = 'result';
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
    <div class="stat-pill"><span>${lang === 'ko' ? '최고 고양이' : 'PEAK CAT'}</span><strong>LV.${peakSpec.tier} ${peakName}</strong></div>
    <div class="stat-pill"><span>${lang === 'ko' ? '최대 연쇄' : 'BEST CHAIN'}</span><strong>x${bestChain}</strong></div>
    <div class="stat-pill"><span>${lang === 'ko' ? '총 합체' : 'MERGES'}</span><strong>${mergeCount}</strong></div>
    <div class="stat-pill"><span>${lang === 'ko' ? '냥파워 게이지' : 'PAW POWER'}</span><strong>${Math.round(overdriveCharge)}%</strong></div>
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

class MeowMergeScene extends Phaser.Scene {
  private orbsByBodyId = new Map<number, OrbEntity>();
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

    // Expose physics debug snapshot for automated non-overlap verification
    window.__MEOW_DEBUG__ = () =>
      Array.from(this.orbsByBodyId.values()).map((o) => ({
        tier: o.tier,
        x: o.body.position.x,
        y: o.body.position.y,
        r: o.radius,
        displayW: o.sprite.displayWidth
      }));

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
    this.resetMatchState(false);

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      void sampleBank.unlock();
      if (phase !== 'playing' || this.reloadCooldownMs > 0) return;
      this.isAiming = true;
      this.updateAimTarget(pointer.x, pointer.y);
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!this.isAiming || phase !== 'playing') return;
      this.updateAimTarget(pointer.x, pointer.y);
    });

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      if (!this.isAiming || phase !== 'playing') return;
      this.isAiming = false;
      this.updateAimTarget(pointer.x, pointer.y);
      this.fireCurrentOrb();
    });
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
      const key = `cat_orb_${spec.tier}`;
      if (this.textures.exists(key)) continue;

      // Zero outer transparent padding: full 2x canvas edge = exact spec.radius
      const size = Math.ceil(spec.radius * 4);
      const tex = this.textures.createCanvas(key, size, size);
      if (!tex) continue;
      const c = tex.getContext();
      const cx = size * 0.5;
      const cy = size * 0.5;
      const outerR = spec.radius * 2;

      // 1) Circular mask covering full radius
      c.save();
      c.beginPath();
      c.arc(cx, cy, outerR - 1.5, 0, Math.PI * 2);
      c.closePath();
      c.clip();

      const rawKey = `cat_raw_${spec.tier}`;
      if (this.textures.exists(rawKey)) {
        const srcImg = this.textures.get(rawKey).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
        const padScale = 1.05;
        const drawSize = size * padScale;
        const offset = (size - drawSize) * 0.5;
        c.drawImage(srcImg, offset, offset, drawSize, drawSize);
      } else {
        c.fillStyle = spec.colorCss;
        c.fillRect(0, 0, size, size);
      }

      // Soft gacha-capsule highlight arc on top-left
      const gloss = c.createRadialGradient(
        cx - outerR * 0.35,
        cy - outerR * 0.38,
        outerR * 0.04,
        cx,
        cy,
        outerR
      );
      gloss.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
      gloss.addColorStop(0.45, 'rgba(255, 255, 255, 0.05)');
      gloss.addColorStop(1, 'rgba(91, 50, 70, 0.14)');
      c.fillStyle = gloss;
      c.fillRect(0, 0, size, size);
      c.restore();

      // 2) Crisp Candy-Pastel Frame touching exact physical perimeter (outerR - 0.5)
      c.beginPath();
      c.arc(cx, cy, outerR - 2.2, 0, Math.PI * 2);
      c.lineWidth = 3.5;
      c.strokeStyle = '#6c3b52';
      c.stroke();

      c.beginPath();
      c.arc(cx, cy, outerR - 5.5, 0, Math.PI * 2);
      c.lineWidth = Math.max(4.5, outerR * 0.075);
      c.strokeStyle = spec.colorCss;
      c.stroke();

      c.beginPath();
      c.arc(cx, cy, outerR - 8.5, 0, Math.PI * 2);
      c.lineWidth = 2;
      c.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      c.stroke();

      // 3) Compact Tier Badge Pill at bottom edge so progression stays crystal-clear
      const badgeR = Math.max(11, outerR * 0.16);
      const badgeY = cy + outerR * 0.68;
      c.beginPath();
      c.arc(cx, badgeY, badgeR, 0, Math.PI * 2);
      c.fillStyle = 'rgba(255, 248, 252, 0.94)';
      c.fill();
      c.lineWidth = 2.5;
      c.strokeStyle = spec.colorCss;
      c.stroke();

      c.fillStyle = '#5b2b42';
      c.font = `900 ${Math.round(badgeR * 1.15)}px Inter, system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(spec.tier), cx, badgeY + 0.5);

      tex.refresh();
    }
  }

  private buildChamberVisuals(): void {
    const g = this.add.graphics().setDepth(3);

    // Translucent frosted strawberry-cream glass jar interior
    g.fillStyle(0xfff7fa, 0.34);
    g.fillRoundedRect(WALL_LEFT, LAUNCHER_Y + 24, WALL_RIGHT - WALL_LEFT, FLOOR_Y - (LAUNCHER_Y + 24), {
      tl: 0,
      tr: 0,
      bl: 16,
      br: 16
    });

    // Draw outer rim at +/- 3px so inner jar boundary aligns to exact WALL_LEFT, WALL_RIGHT, FLOOR_Y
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
      friction: 0.05,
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
        const bA = pair.bodyA as { id: number; velocity?: { x: number; y: number } };
        const bB = pair.bodyB as { id: number; velocity?: { x: number; y: number } };
        const orbA = this.orbsByBodyId.get(bA.id);
        const orbB = this.orbsByBodyId.get(bB.id);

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
    const spec = getOrbSpec(this.currentTier);
    const minX = WALL_LEFT + spec.radius + 4;
    const maxX = WALL_RIGHT - spec.radius - 4;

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
    if (phase !== 'playing' || this.reloadCooldownMs > 0) return;
    this.aimX = this.launcherX;
    this.aimY = LAUNCHER_Y + 260;
    this.fireCurrentOrb();
  }

  public nudgeLauncherX(delta: number): void {
    if (phase !== 'playing') return;
    const spec = getOrbSpec(this.currentTier);
    this.launcherX = Phaser.Math.Clamp(
      this.launcherX + delta,
      WALL_LEFT + spec.radius + 4,
      WALL_RIGHT - spec.radius - 4
    );
    this.aimX = this.launcherX;
    this.previewOrb.setX(this.launcherX);
  }

  private refreshPreviewOrb(): void {
    const spec = getOrbSpec(this.currentTier);
    this.previewOrb.setTexture(`cat_orb_${spec.tier}`);
    this.previewOrb.setDisplaySize(spec.radius * 2, spec.radius * 2);
    this.previewOrb.setPosition(this.launcherX, LAUNCHER_Y);
    this.previewOrb.setVisible(false);
  }

  /**
   * Spawns a pure Matter circle body decoupled from visual Image scaling so
   * collision geometry always remains 1:1 with the rendered circular cat badge.
   */
  private spawnOrbAt(x: number, y: number, tier: number, popAnim = false): OrbEntity {
    const spec = getOrbSpec(tier);
    const clampedX = Phaser.Math.Clamp(x, WALL_LEFT + spec.radius + 1, WALL_RIGHT - spec.radius - 1);
    const clampedY = Phaser.Math.Clamp(y, LAUNCHER_Y, FLOOR_Y - spec.radius - 1);

    const body = this.matter.add.circle(
      clampedX,
      clampedY,
      spec.radius,
      {
        restitution: spec.restitution,
        friction: 0.05,
        frictionAir: 0.008,
        density: 0.0022 * spec.mass,
        slop: 0.006
      },
      32
    );

    const sprite = this.add.image(clampedX, clampedY, `cat_orb_${spec.tier}`);
    sprite.setDepth(6);
    if (popAnim) {
      sprite.setDisplaySize(spec.radius * 1.15, spec.radius * 1.15);
      this.tweens.add({
        targets: sprite,
        displayWidth: spec.radius * 2,
        displayHeight: spec.radius * 2,
        duration: 170,
        ease: 'Back.easeOut'
      });
    } else {
      sprite.setDisplaySize(spec.radius * 2, spec.radius * 2);
    }

    const orb: OrbEntity = {
      bodyId: body.id,
      body,
      sprite,
      tier: spec.tier,
      radius: spec.radius,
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
      const r1 = getOrbSpec(1).radius;
      this.spawnOrbAt(ARENA_W * 0.36, FLOOR_Y - r1 - 2, 1);
      this.spawnOrbAt(ARENA_W * 0.64, FLOOR_Y - r1 - 2, 1);
      const rCur = getOrbSpec(this.currentTier).radius;
      this.previewOrb.setVisible(true);
      this.previewOrb.setDisplaySize(rCur * 0.6, rCur * 0.6);
      this.tweens.add({
        targets: this.previewOrb,
        displayWidth: rCur * 2,
        displayHeight: rCur * 2,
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
    sampleBank.playSample('shockwave', { volume: 0.85, rate: 1.0 });
    this.cameras.main.shake(200, 0.01);
    this.cameras.main.flash(180, 255, 180, 215, false);
    updateScoreDisplay();
    updateHud(this.currentTier, this.nextTier);
  }

  update(time: number, delta: number): void {
    // Keep visual cat sprites synced 1:1 with rigid Matter physics bodies
    for (const orb of this.orbsByBodyId.values()) {
      orb.sprite.setPosition(orb.body.position.x, orb.body.position.y);
      orb.sprite.setRotation(orb.body.angle);
    }

    if (phase !== 'playing') {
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
        this.chainWindowMs = 1400;
        bestChain = Math.max(bestChain, this.chainCount);
        mergeCount += 1;

        const outcome = computeMergeOutcome(req.tier, this.chainCount, overdriveCharge >= 100);
        const nextSpec = getOrbSpec(outcome.nextTier);
        score += outcome.points;
        maxTierReached = Math.max(maxTierReached, outcome.nextTier);
        overdriveCharge = Math.min(100, overdriveCharge + outcome.overdriveGain);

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

        sampleBank.playSample(nextSpec.tier >= 7 ? 'supernova' : 'merge', {
          volume: Math.min(0.95, 0.58 + nextSpec.tier * 0.04),
          rate: Math.max(0.8, 1.15 - nextSpec.tier * 0.028),
          pan: (mx / ARENA_W - 0.5) * 1.4
        });
        sampleBank.playChainMergeChord(this.chainCount, nextSpec.tier);
        triggerChainBanner(this.chainCount, nextSpec.tier);
        updateScoreDisplay();
        updateHud(this.currentTier, this.nextTier);
      }
    }

    if (this.chainWindowMs > 0) {
      this.chainWindowMs = Math.max(0, this.chainWindowMs - delta);
      if (this.chainWindowMs === 0) this.chainCount = 0;
    }

    if (this.reloadCooldownMs > 0) {
      this.reloadCooldownMs = Math.max(0, this.reloadCooldownMs - delta);
      if (this.reloadCooldownMs === 0) {
        const spec = getOrbSpec(this.currentTier);
        this.previewOrb.setVisible(true);
        this.previewOrb.setDisplaySize(spec.radius * 0.6, spec.radius * 0.6);
        this.tweens.add({
          targets: this.previewOrb,
          displayWidth: spec.radius * 2,
          displayHeight: spec.radius * 2,
          duration: 160,
          ease: 'Back.easeOut'
        });
      }
    }

    let anyAbove = false;
    for (const orb of this.orbsByBodyId.values()) {
      if (time - orb.bornAtMs > 1200 && orb.body.position.y - orb.radius < DANGER_Y) {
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
    if (!this.isAiming) {
      this.aimGraphics.lineStyle(2.5, spec.colorHex, 0.55);
      this.aimGraphics.strokeCircle(this.launcherX, LAUNCHER_Y, spec.radius + 6);
      return;
    }

    const { nx, ny } = this.getAimUnitVector();
    let cx = this.launcherX;
    let cy = LAUNCHER_Y;
    let vx = nx;
    let vy = ny;
    let remDist = 470;
    const leftBound = WALL_LEFT + spec.radius;
    const rightBound = WALL_RIGHT - spec.radius;
    const stepLen = 16;

    while (remDist > 0 && cy < FLOOR_Y - spec.radius) {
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

function startNewRun(): void {
  void sampleBank.unlock();
  monetization.resetRun();
  monetization.signalGameplayStart();

  score = 0;
  maxTierReached = 1;
  mergeCount = 0;
  bestChain = 1;
  overdriveCharge = 0;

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
  void sampleBank.unlock();
  activeScene?.triggerShockwave(false);
});

langBtn.addEventListener('click', () => toggleLang());

muteBtn.addEventListener('click', () => {
  const next = !sampleBank.isMuted();
  sampleBank.setMuted(next);
  updateStudioPrefs({ muted: next });
  muteBtn.textContent = next ? '🔇' : '🔊';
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
  if (phase !== 'playing') {
    if (ev.code === 'Space' && (phase === 'title' || phase === 'result')) {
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
      subtitle: lang === 'ko' ? '귀염폭발 고양이 물리 슬링샷 퍼즐' : 'CUTE CAT PHYSICS SLINGSHOT PUZZLE',
      theme: 'pixel',
      accentColor: '#ff6b9d',
      secondaryColor: '#ffb74d',
      score: Math.floor(score),
      rank,
      stats: [
        { label: lang === 'ko' ? '최고 고양이' : 'PEAK CAT', value: `LV.${peakSpec.tier} ${peakName}` },
        { label: lang === 'ko' ? '최대 연쇄' : 'BEST CHAIN', value: `x${bestChain}` },
        { label: lang === 'ko' ? '총 합체' : 'MERGES', value: `${mergeCount}` },
        { label: lang === 'ko' ? '냥파워' : 'PAW POWER', value: `${Math.round(overdriveCharge)}%` }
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
    void sampleBank.unlock();
  }
});
setOverlayVisibility();
updateLanguageTexts();
