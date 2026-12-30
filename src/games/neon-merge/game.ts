import gsap from 'gsap';
import Phaser from 'phaser';
import neonChamberBgUrl from '../../assets/sprites/neon-chamber-bg.png';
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

type GamePhase = 'title' | 'playing' | 'revive_offer' | 'result';

interface OrbEntity {
  bodyId: number;
  sprite: Phaser.Physics.Matter.Image;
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
const WALL_LEFT = 18;
const WALL_RIGHT = ARENA_W - 18;
const FLOOR_Y = ARENA_H - 18;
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
let activeScene: NeonMergeScene | null = null;

let score = 0;
let displayedScore = 0;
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

function updateScoreDisplay(): void {
  const animObj = { val: displayedScore };
  gsap.killTweensOf(animObj);
  scoreEl.textContent = Math.floor(score).toLocaleString('en-US');
  displayedScore = score;
  gsap.fromTo(scoreEl, { scale: 1.18 }, { scale: 1, duration: 0.22, ease: 'back.out(2)' });
}

function updateHud(currentTier: number, nextTier: number): void {
  scoreEl.textContent = Math.floor(score).toLocaleString('en-US');
  const peakSpec = getOrbSpec(maxTierReached);
  tierBadgeEl.textContent = `PEAK: LV.${peakSpec.tier} ${peakSpec.name}`;
  tierBadgeEl.style.color = peakSpec.colorCss;
  tierBadgeEl.style.borderColor = `${peakSpec.colorCss}88`;

  const nextSpec = getOrbSpec(nextTier);
  nextOrbDotEl.textContent = String(nextSpec.tier);
  nextOrbDotEl.style.background = `radial-gradient(circle at 32% 30%, ${nextSpec.coreCss}, ${nextSpec.colorCss})`;
  nextOrbDotEl.style.boxShadow = `0 0 14px ${nextSpec.colorCss}`;
  nextOrbLabelEl.textContent = nextSpec.name;
  nextOrbLabelEl.style.color = nextSpec.colorCss;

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
  void currentTier;
}

function triggerChainBanner(chain: number, tierName: string): void {
  if (chain < 2 && tierName !== 'SUPERNOVA') return;
  chainBannerEl.textContent =
    tierName === 'SUPERNOVA'
      ? '✨ LV.10 SUPERNOVA! ✨'
      : `⚡ CHAIN x${chain} · ${tierName}!`;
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
        gsap.to(chainBannerEl, { opacity: 0, scale: 0.92, delay: 0.75, duration: 0.28 });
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
          `내 최고 기록: ${stats.bestScore.toLocaleString('en-US')} (${stats.lastRank})`,
          `BEST SCORE: ${stats.bestScore.toLocaleString('en-US')} (${stats.lastRank})`
        )
      : t('첫 샷을 날려 SUPERNOVA를 완성해보세요!', 'Take your first slingshot toward SUPERNOVA!');

  if (rivalChallenge) {
    titleRivalBanner.hidden = false;
    titleRivalBanner.textContent = t(
      `🏆 친구 도전장 · 목표 ${rivalChallenge.s.toLocaleString('en-US')}점 (${rivalChallenge.r})`,
      `🏆 RIVAL CHALLENGE · BEAT ${rivalChallenge.s.toLocaleString('en-US')} (${rivalChallenge.r})`
    );
  }

  monetization.renderMenuBannerSlot(titleAdSlot, lang);
  monetization.renderMenuBannerSlot(resultAdSlot, lang);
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
  const resStatsEl = document.getElementById('res-stats')!;
  resStatsEl.innerHTML = `
    <div class="stat-pill"><span>${lang === 'ko' ? '최고 코어' : 'PEAK CORE'}</span><strong>LV.${peakSpec.tier} ${peakSpec.name}</strong></div>
    <div class="stat-pill"><span>${lang === 'ko' ? '최대 연쇄' : 'BEST CHAIN'}</span><strong>x${bestChain}</strong></div>
    <div class="stat-pill"><span>${lang === 'ko' ? '총 합체' : 'MERGES'}</span><strong>${mergeCount}</strong></div>
    <div class="stat-pill"><span>${lang === 'ko' ? '오버드라이브' : 'CHARGED'}</span><strong>${Math.round(overdriveCharge)}%</strong></div>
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

class NeonMergeScene extends Phaser.Scene {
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
    super({ key: 'NeonMergeScene' });
  }

  preload(): void {
    this.load.image('chamber-bg', neonChamberBgUrl);
  }

  create(): void {
    // AI-generated cosmic reactor backdrop
    if (this.textures.exists('chamber-bg')) {
      const bg = this.add.image(ARENA_W * 0.5, ARENA_H * 0.5, 'chamber-bg');
      bg.setDisplaySize(ARENA_W, ARENA_H);
      bg.setAlpha(0.76);
      bg.setDepth(0);
    }

    // Crisp 2x Retina Neon Orb textures for all 10 tiers
    this.buildOrbTextures();
    this.buildChamberVisuals();
    this.setupMatterBoundsAndCollisions();

    this.aimGraphics = this.add.graphics().setDepth(5);
    this.dangerLineGraphics = this.add.graphics().setDepth(5);

    this.mergeEmitter = this.add.particles(0, 0, 'spark_dot', {
      speed: { min: 70, max: 280 },
      scale: { start: 0.9, end: 0 },
      alpha: { start: 1, end: 0 },
      lifespan: 440,
      blendMode: 'ADD',
      emitting: false
    });
    this.mergeEmitter.setDepth(9);

    this.previewOrb = this.add.image(this.launcherX, LAUNCHER_Y, 'orb_1').setDepth(7);
    this.resetMatchState(false);

    // One-finger touch/drag aiming & slingshot release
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
    // Soft glow particle texture
    if (!this.textures.exists('spark_dot')) {
      const pTex = this.textures.createCanvas('spark_dot', 24, 24);
      if (pTex) {
        const pCtx = pTex.getContext();
        const g = pCtx.createRadialGradient(12, 12, 1, 12, 12, 12);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.5, 'rgba(0, 240, 255, 0.7)');
        g.addColorStop(1, 'rgba(0, 240, 255, 0)');
        pCtx.fillStyle = g;
        pCtx.fillRect(0, 0, 24, 24);
        pTex.refresh();
      }
    }

    for (const spec of ORB_TIERS) {
      const key = `orb_${spec.tier}`;
      if (this.textures.exists(key)) continue;
      const size = Math.ceil(spec.radius * 4); // 2x supersampled canvas for Retina displays
      const tex = this.textures.createCanvas(key, size, size);
      if (!tex) continue;
      const c = tex.getContext();
      const cx = size * 0.5;
      const cy = size * 0.5;
      const r = spec.radius * 2 - 4;

      // Ambient outer bloom
      const glow = c.createRadialGradient(cx, cy, r * 0.45, cx, cy, r * 1.02);
      glow.addColorStop(0, `${spec.colorCss}55`);
      glow.addColorStop(0.82, `${spec.colorCss}1e`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = glow;
      c.fillRect(0, 0, size, size);

      // Core glassy orb gradient
      const fill = c.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r * 0.94);
      fill.addColorStop(0, spec.coreCss);
      fill.addColorStop(0.42, spec.colorCss);
      fill.addColorStop(1, '#090d1e');
      c.beginPath();
      c.arc(cx, cy, r * 0.92, 0, Math.PI * 2);
      c.fillStyle = fill;
      c.fill();

      // Razor outer neon rim
      c.lineWidth = 5;
      c.strokeStyle = spec.colorCss;
      c.stroke();

      // Inner specular glass highlight arc
      c.beginPath();
      c.arc(cx, cy, r * 0.72, Math.PI * 1.12, Math.PI * 1.62);
      c.lineWidth = Math.max(3, r * 0.08);
      c.lineCap = 'round';
      c.strokeStyle = 'rgba(255,255,255,0.72)';
      c.stroke();

      // High-contrast Tier Numeral
      c.fillStyle = '#04050d';
      c.font = `900 ${Math.round(r * 0.68)}px Inter, system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(spec.tier), cx + 1.5, cy + 2.5);
      c.fillStyle = '#ffffff';
      c.fillText(String(spec.tier), cx, cy + 1);

      tex.refresh();
    }
  }

  private buildChamberVisuals(): void {
    const g = this.add.graphics().setDepth(2);
    // Chamber glowing glass frame
    g.lineStyle(3, 0x00f0ff, 0.55);
    g.beginPath();
    g.moveTo(WALL_LEFT, LAUNCHER_Y + 24);
    g.lineTo(WALL_LEFT, FLOOR_Y);
    g.lineTo(WALL_RIGHT, FLOOR_Y);
    g.lineTo(WALL_RIGHT, LAUNCHER_Y + 24);
    g.strokePath();

    // Subtle floor glow pad
    g.fillStyle(0x00f0ff, 0.08);
    g.fillRect(WALL_LEFT, FLOOR_Y - 4, WALL_RIGHT - WALL_LEFT, 8);
  }

  private setupMatterBoundsAndCollisions(): void {
    const wallOpts: Phaser.Types.Physics.Matter.MatterBodyConfig = {
      isStatic: true,
      friction: 0.06,
      restitution: 0.45
    };
    const wallThick = 40;
    this.matter.add.rectangle(WALL_LEFT - wallThick * 0.5, ARENA_H * 0.5, wallThick, ARENA_H + 80, wallOpts);
    this.matter.add.rectangle(WALL_RIGHT + wallThick * 0.5, ARENA_H * 0.5, wallThick, ARENA_H + 80, wallOpts);
    this.matter.add.rectangle(ARENA_W * 0.5, FLOOR_Y + wallThick * 0.5, ARENA_W + 80, wallThick, wallOpts);

    this.matter.world.on('collisionstart', (ev: Phaser.Physics.Matter.Events.CollisionStartEvent) => {
      if (phase !== 'playing') return;
      const now = this.time.now;

      for (let i = 0; i < ev.pairs.length; i++) {
        const pair = ev.pairs[i];
        const bA = pair.bodyA as { id: number; velocity?: { x: number; y: number }; position?: { x: number } };
        const bB = pair.bodyB as { id: number; velocity?: { x: number; y: number }; position?: { x: number } };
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
          } else if (now - this.lastBounceAtMs > 55) {
            const vx = (bA.velocity?.x ?? 0) - (bB.velocity?.x ?? 0);
            const vy = (bA.velocity?.y ?? 0) - (bB.velocity?.y ?? 0);
            const relSpeed = Math.hypot(vx, vy);
            if (relSpeed > 2.2) {
              this.lastBounceAtMs = now;
              const pan = ((orbA.sprite.x / ARENA_W) - 0.5) * 1.4;
              sampleBank.playSample('bounce', {
                volume: Math.min(0.45, 0.14 + relSpeed * 0.028),
                rate: Math.max(0.8, 1.32 - orbA.tier * 0.05),
                pan
              });
            }
          }
        } else if ((orbA || orbB) && now - this.lastBounceAtMs > 75) {
          const hitOrb = orbA ?? orbB;
          if (hitOrb) {
            const spd = Math.hypot(
              hitOrb.sprite.body ? (hitOrb.sprite.body as { velocity: { x: number; y: number } }).velocity.x : 0,
              hitOrb.sprite.body ? (hitOrb.sprite.body as { velocity: { x: number; y: number } }).velocity.y : 0
            );
            if (spd > 3.6) {
              this.lastBounceAtMs = now;
              sampleBank.playSample('bounce', {
                volume: Math.min(0.32, spd * 0.022),
                rate: 1.05,
                pan: ((hitOrb.sprite.x / ARENA_W) - 0.5) * 1.4
              });
            }
          }
        }
      }
    });
  }

  private updateAimTarget(rawX: number, rawY: number): void {
    const spec = getOrbSpec(this.currentTier);
    const minX = WALL_LEFT + spec.radius + 6;
    const maxX = WALL_RIGHT - spec.radius - 6;

    // Gentle launcher tracking toward finger X while preserving crisp bank-shot angle control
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

    const spec = getOrbSpec(this.currentTier);
    const { nx, ny } = this.getAimUnitVector();
    const fired = this.spawnOrbAt(this.launcherX, LAUNCHER_Y + 4, this.currentTier);

    const launchSpeed = 12.6;
    fired.sprite.setVelocity(nx * launchSpeed, ny * launchSpeed);

    sampleBank.playSample('fire', {
      volume: 0.72,
      rate: Math.max(0.85, 1.18 - this.currentTier * 0.04),
      pan: ((this.launcherX / ARENA_W) - 0.5) * 1.2
    });

    this.reloadCooldownMs = 340;
    this.currentTier = this.nextTier;
    this.nextTier = pickNextSpawnTier(maxTierReached, Math.random);
    this.refreshPreviewOrb();
    updateHud(this.currentTier, this.nextTier);

    void spec;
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
      WALL_LEFT + spec.radius + 6,
      WALL_RIGHT - spec.radius - 6
    );
    this.aimX = this.launcherX;
    this.previewOrb.setX(this.launcherX);
  }

  private refreshPreviewOrb(): void {
    const spec = getOrbSpec(this.currentTier);
    this.previewOrb.setTexture(`orb_${spec.tier}`);
    this.previewOrb.setDisplaySize(spec.radius * 2, spec.radius * 2);
    this.previewOrb.setPosition(this.launcherX, LAUNCHER_Y);
    this.previewOrb.setScale(0.25);
    this.previewOrb.setVisible(false);
  }

  private spawnOrbAt(x: number, y: number, tier: number): OrbEntity {
    const spec = getOrbSpec(tier);
    const clampedX = Phaser.Math.Clamp(x, WALL_LEFT + spec.radius + 2, WALL_RIGHT - spec.radius - 2);
    const clampedY = Phaser.Math.Clamp(y, LAUNCHER_Y, FLOOR_Y - spec.radius - 2);

    const sprite = this.matter.add.image(clampedX, clampedY, `orb_${spec.tier}`, undefined, {
      shape: { type: 'circle', radius: spec.radius },
      restitution: spec.restitution,
      friction: 0.08,
      frictionAir: 0.012,
      density: 0.002 * spec.mass
    });
    sprite.setDisplaySize(spec.radius * 2, spec.radius * 2);
    sprite.setDepth(6);

    const bodyId = (sprite.body as { id: number }).id;
    const orb: OrbEntity = {
      bodyId,
      sprite,
      tier: spec.tier,
      radius: spec.radius,
      bornAtMs: this.time.now
    };
    this.orbsByBodyId.set(bodyId, orb);
    return orb;
  }

  private removeOrbEntity(orb: OrbEntity): void {
    this.orbsByBodyId.delete(orb.bodyId);
    if (orb.sprite && orb.sprite.scene) {
      orb.sprite.destroy();
    }
  }

  public resetMatchState(startPlaying: boolean): void {
    for (const orb of this.orbsByBodyId.values()) {
      if (orb.sprite && orb.sprite.scene) orb.sprite.destroy();
    }
    this.orbsByBodyId.clear();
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
      // Seed 2 starter orbs cleanly at chamber bottom so action begins immediately!
      this.spawnOrbAt(ARENA_W * 0.38, FLOOR_Y - 34, 1);
      this.spawnOrbAt(ARENA_W * 0.62, FLOOR_Y - 34, 1);
      this.previewOrb.setVisible(true);
      this.tweens.add({
        targets: this.previewOrb,
        displayWidth: getOrbSpec(this.currentTier).radius * 2,
        displayHeight: getOrbSpec(this.currentTier).radius * 2,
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
      isEmergencyRevive ? a.sprite.y - b.sprite.y : a.tier - b.tier || a.sprite.y - b.sprite.y
    );
    const removeMax = isEmergencyRevive ? 5 : 3;
    let cleared = 0;
    for (const orb of candidates) {
      if (cleared >= removeMax) break;
      if (orb.tier <= 4 || isEmergencyRevive) {
        const spec = getOrbSpec(orb.tier);
        score += spec.points * 2;
        this.mergeEmitter.explode(14, orb.sprite.x, orb.sprite.y);
        this.removeOrbEntity(orb);
        cleared += 1;
      }
    }

    // Pop remaining orbs upward gently for re-sorting chains!
    for (const orb of this.orbsByBodyId.values()) {
      const sideKick = ((orb.sprite.x - ARENA_W * 0.5) / ARENA_W) * 4.5;
      orb.sprite.setVelocity(sideKick, -8.5);
    }

    this.dangerTimerSec = 0;
    sampleBank.playSample('shockwave', { volume: 0.85, rate: 1.0 });
    this.cameras.main.shake(220, 0.011);
    this.cameras.main.flash(180, 0, 240, 255, false);
    updateScoreDisplay();
    updateHud(this.currentTier, this.nextTier);
  }

  update(time: number, delta: number): void {
    if (phase !== 'playing') {
      this.aimGraphics.clear();
      return;
    }

    // 1) Safely process queued identical-tier merges outside Matter callback
    if (this.pendingMerges.length > 0) {
      const batch = this.pendingMerges.splice(0, this.pendingMerges.length);
      for (const req of batch) {
        this.queuedMergeBodyIds.delete(req.idA);
        this.queuedMergeBodyIds.delete(req.idB);
        const orbA = this.orbsByBodyId.get(req.idA);
        const orbB = this.orbsByBodyId.get(req.idB);
        if (!orbA || !orbB) continue;

        const mx = (orbA.sprite.x + orbB.sprite.x) * 0.5;
        const my = (orbA.sprite.y + orbB.sprite.y) * 0.5;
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

        const mergedOrb = this.spawnOrbAt(mx, my, outcome.nextTier);
        mergedOrb.sprite.setVelocity(0, -2.6);
        mergedOrb.sprite.setScale(0.3);
        const finalPx = nextSpec.radius * 2;
        this.tweens.add({
          targets: mergedOrb.sprite,
          displayWidth: finalPx,
          displayHeight: finalPx,
          duration: 190,
          ease: 'Back.easeOut'
        });

        // Radial Matter velocity impulse on nearby orbs
        for (const other of this.orbsByBodyId.values()) {
          if (other.bodyId === mergedOrb.bodyId) continue;
          const dx = other.sprite.x - mx;
          const dy = other.sprite.y - my;
          const dist = Math.hypot(dx, dy);
          if (dist > 1 && dist < outcome.shockwaveRadius) {
            const push = (1 - dist / outcome.shockwaveRadius) * (2.6 + nextSpec.tier * 0.45);
            const cur = (other.sprite.body as { velocity: { x: number; y: number } }).velocity;
            other.sprite.setVelocity(cur.x + (dx / dist) * push, cur.y + (dy / dist) * push - 0.8);
          }
        }

        // Visual & audio celebration
        this.mergeEmitter.setParticleTint(nextSpec.colorHex);
        this.mergeEmitter.explode(10 + nextSpec.tier * 3, mx, my);
        this.cameras.main.shake(90 + nextSpec.tier * 14, 0.004 + nextSpec.tier * 0.0009);

        sampleBank.playSample(nextSpec.tier >= 7 ? 'supernova' : 'merge', {
          volume: Math.min(0.95, 0.58 + nextSpec.tier * 0.04),
          rate: Math.max(0.75, 1.15 - nextSpec.tier * 0.03),
          pan: ((mx / ARENA_W) - 0.5) * 1.4
        });
        sampleBank.playChainMergeChord(this.chainCount, nextSpec.tier);
        triggerChainBanner(this.chainCount, nextSpec.name);
        updateScoreDisplay();
        updateHud(this.currentTier, this.nextTier);
      }
    }

    // 2) Reload cooldown & chain decay
    if (this.chainWindowMs > 0) {
      this.chainWindowMs = Math.max(0, this.chainWindowMs - delta);
      if (this.chainWindowMs === 0) this.chainCount = 0;
    }

    if (this.reloadCooldownMs > 0) {
      this.reloadCooldownMs = Math.max(0, this.reloadCooldownMs - delta);
      if (this.reloadCooldownMs === 0) {
        const spec = getOrbSpec(this.currentTier);
        this.previewOrb.setVisible(true);
        this.tweens.add({
          targets: this.previewOrb,
          displayWidth: spec.radius * 2,
          displayHeight: spec.radius * 2,
          duration: 160,
          ease: 'Back.easeOut'
        });
      }
    }

    // 3) Check Danger Laser Threshold
    let anyAbove = false;
    for (const orb of this.orbsByBodyId.values()) {
      if (time - orb.bornAtMs > 1150 && orb.sprite.y - orb.radius < DANGER_Y) {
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
    const alpha = dangerRatio > 0.05 ? 0.45 + blink * 0.5 : 0.24;
    const color = dangerRatio > 0.05 ? 0xff2a5f : 0xf97316;
    this.dangerLineGraphics.lineStyle(dangerRatio > 0.05 ? 2.5 : 1.5, color, alpha);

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
      // Subtle ready ring around launcher orb
      this.aimGraphics.lineStyle(2, spec.colorHex, 0.45);
      this.aimGraphics.strokeCircle(this.launcherX, LAUNCHER_Y, spec.radius + 7);
      return;
    }

    // Wall-reflected laser trajectory dots!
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

      const alpha = Math.max(0.15, (remDist / 470) * 0.9);
      this.aimGraphics.fillStyle(spec.colorHex, alpha);
      this.aimGraphics.fillCircle(cx, cy, 3.2);
    }
  }
}

function startNewRun(): void {
  void sampleBank.unlock();
  monetization.resetRun();
  monetization.signalGameplayStart();

  score = 0;
  displayedScore = 0;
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
  backgroundColor: '#04050d',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.NO_CENTER
  },
  physics: {
    default: 'matter',
    matter: {
      gravity: { x: 0, y: 1.1 },
      enableSleeping: false
    }
  },
  scene: [
    (() => {
      activeScene = new NeonMergeScene();
      return activeScene;
    })()
  ]
};

const phaserGame = new Phaser.Game(config);
window.addEventListener('resize', () => {
  phaserGame.scale.refresh();
});

// Event Listeners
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
    '광고 보고 비상 충격파 발사!',
    'Watch Ad for Emergency Blast!'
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
  void shareOrDownloadCard(
    {
      gameId: GAME_ID,
      title: 'NEON SLING MERGE',
      subtitle: lang === 'ko' ? '물리 슬링샷 연쇄 합체 아케이드' : 'PHASER SLINGSHOT PHYSICS MERGE',
      theme: 'cyber',
      accentColor: '#00f0ff',
      secondaryColor: '#ff2a5f',
      score: Math.floor(score),
      rank,
      stats: [
        { label: lang === 'ko' ? '최고 코어' : 'PEAK CORE', value: `LV.${peakSpec.tier} ${peakSpec.name}` },
        { label: lang === 'ko' ? '최대 연쇄' : 'BEST CHAIN', value: `x${bestChain}` },
        { label: lang === 'ko' ? '총 합체' : 'MERGES', value: `${mergeCount}` },
        { label: lang === 'ko' ? '오버드라이브' : 'OVERDRIVE', value: `${Math.round(overdriveCharge)}%` }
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
