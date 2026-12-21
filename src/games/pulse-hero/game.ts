import { StudioAudioEngine, VariableBpmClock } from '../../core/audio';
import { buildChallengeUrl, decodeChallengePayload, type ChallengePayload } from '../../core/challenge';
import { getLang, onLangChange, t, toggleLang } from '../../core/i18n';
import { ScreenJuice } from '../../core/juice';
import { MonetizationManager } from '../../core/monetization';
import { copyChallengeLink, shareOrDownloadCard } from '../../core/share';
import { getGameStats, getStudioPrefs, recordGameResult, updateStudioPrefs } from '../../core/storage';
import {
  BEATS_PER_STAGE,
  computePulseHeroRank,
  getEnemyEventsForBeat,
  getStageSpec,
  type EnemyKind,
  type StageThemeSpec
} from './patterns';

interface ActiveEnemy {
  id: number;
  targetBeat: number;
  spawnBeat: number;
  leadBeats: number;
  targetTimeSec: number;
  kind: EnemyKind;
  lane: -1 | 0 | 1;
  resolved: boolean;
}

type GamePhase = 'title' | 'playing' | 'paused' | 'revive_offer' | 'result';

const GAME_ID = 'pulse-hero';
const LEAD_BEATS = 4;
const PERFECT_MS = 58;
const GREAT_MS = 115;
const EARLY_PENALTY_MS = 240;
const MAX_SHIELDS = 5;

const audio = new StudioAudioEngine(getStudioPrefs().muted);
const clock = new VariableBpmClock(getStageSpec(0).bpm, 0);
const juice = new ScreenJuice();
const monetization = new MonetizationManager();

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

// HUD Elements
const scoreEl = document.getElementById('hud-score')!;
const comboEl = document.getElementById('hud-combo')!;
const multEl = document.getElementById('hud-mult')!;
const stageBadgeEl = document.getElementById('hud-stage')!;
const bpmBadgeEl = document.getElementById('hud-bpm')!;
const shieldsEl = document.getElementById('hud-shields')!;
const feverFillEl = document.getElementById('fever-fill')!;
const rivalBoxEl = document.getElementById('rival-box')!;
const rivalLabelEl = document.getElementById('rival-label')!;
const rivalFillEl = document.getElementById('rival-fill')!;
const dropBannerEl = document.getElementById('drop-banner')!;
const dropSubEl = document.getElementById('drop-sub')!;
const dropTitleEl = document.getElementById('drop-title')!;
const toastEl = document.getElementById('toast')!;

// Overlays & Controls
const titleOverlay = document.getElementById('title-overlay')!;
const pauseOverlay = document.getElementById('pause-overlay')!;
const reviveOverlay = document.getElementById('revive-overlay')!;
const resultOverlay = document.getElementById('result-overlay')!;

const startBtn = document.getElementById('btn-start') as HTMLButtonElement;
const langBtn = document.getElementById('btn-lang') as HTMLButtonElement;
const muteBtn = document.getElementById('btn-mute') as HTMLButtonElement;
const pauseBtn = document.getElementById('btn-pause') as HTMLButtonElement;
const resumeBtn = document.getElementById('btn-resume') as HTMLButtonElement;
const restartPauseBtn = document.getElementById('btn-restart-pause') as HTMLButtonElement;
const offsetSlider = document.getElementById('offset-slider') as HTMLInputElement;
const offsetValueEl = document.getElementById('offset-value')!;
const reviveBtn = document.getElementById('btn-revive') as HTMLButtonElement;
const skipReviveBtn = document.getElementById('btn-skip-revive') as HTMLButtonElement;
const retryBtn = document.getElementById('btn-retry') as HTMLButtonElement;
const shareCardBtn = document.getElementById('btn-share-card') as HTMLButtonElement;
const copyLinkBtn = document.getElementById('btn-copy-link') as HTMLButtonElement;

const titleBestEl = document.getElementById('title-best')!;
const titleRivalBanner = document.getElementById('title-rival')!;
const titleMenuAdSlot = document.getElementById('title-ad-slot')!;
const resultAdSlot = document.getElementById('result-ad-slot')!;

let phase: GamePhase = 'title';
let viewW = 800;
let viewH = 600;
let dpr = 1;

let nextStep16th = 0;
let lastScheduledBeatDrop = -1;
let enemyIdCounter = 1;
let enemies: ActiveEnemy[] = [];

let score = 0;
let combo = 0;
let maxCombo = 0;
let shields = MAX_SHIELDS;
let perfectCount = 0;
let greatCount = 0;
let missCount = 0;
let currentStageIndex = 0;
let maxBpmReached = getStageSpec(0).bpm;
let feverCharge = 0; // 0..100
let feverBeatsLeft = 0;
let heroSlashAnim = 0;
let heroSlashDir = 1;
let kickPulse = 0;
let dropBannerTimer = 0;
let starSeed = 0;

let lastFrameMs = performance.now();
let pauseStartedAudioTime = 0;

const rivalChallenge: ChallengePayload | null = (() => {
  const decoded = decodeChallengePayload(window.location.search);
  return decoded && decoded.g === GAME_ID ? decoded : null;
})();

function showToast(msg: string): void {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  window.setTimeout(() => {
    toastEl.classList.remove('show');
  }, 2400);
}

function resizeCanvas(): void {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.floor(viewW * dpr);
  canvas.height = Math.floor(viewH * dpr);
  canvas.style.width = `${viewW}px`;
  canvas.style.height = `${viewH}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function getMultiplier(): number {
  const base = combo >= 40 ? 4 : combo >= 20 ? 3 : combo >= 8 ? 2 : 1;
  return feverBeatsLeft > 0 ? base * 2 : base;
}

function getAccuracyPct(): number {
  const total = perfectCount + greatCount + missCount;
  if (total === 0) return 100;
  return Math.round(((perfectCount + greatCount * 0.65) / total) * 100);
}

function updateLanguageTexts(): void {
  const lang = getLang();
  langBtn.textContent = lang === 'ko' ? 'EN' : 'KO';
  muteBtn.textContent = audio.isMuted() ? '🔇' : '🔊';

  document.querySelectorAll<HTMLElement>('[data-ko]').forEach((el) => {
    const val = lang === 'ko' ? el.dataset.ko : el.dataset.en;
    if (val !== undefined) el.textContent = val;
  });

  const stats = getGameStats(GAME_ID);
  titleBestEl.textContent =
    stats.bestScore > 0
      ? t(
          `내 최고 기록: ${stats.bestScore.toLocaleString('en-US')} (${stats.lastRank})`,
          `BEST: ${stats.bestScore.toLocaleString('en-US')} (${stats.lastRank})`
        )
      : t('첫 콤보 기록을 세워보세요!', 'SET YOUR FIRST RAVE RECORD!');

  if (rivalChallenge) {
    titleRivalBanner.hidden = false;
    titleRivalBanner.textContent = t(
      `🔥 도전장 도착! 목표 점수: ${rivalChallenge.s.toLocaleString('en-US')} (${rivalChallenge.r})`,
      `🔥 RIVAL CHALLENGE! TARGET: ${rivalChallenge.s.toLocaleString('en-US')} (${rivalChallenge.r})`
    );
  }

  monetization.renderMenuBannerSlot(titleMenuAdSlot, lang);
  monetization.renderMenuBannerSlot(resultAdSlot, lang);
  updateHud();
}

function updateHud(): void {
  const stageSpec = getStageSpec(currentStageIndex);
  scoreEl.textContent = Math.floor(score).toLocaleString('en-US');
  comboEl.textContent = `${combo}`;
  const mult = getMultiplier();
  multEl.textContent = `x${mult}`;
  multEl.style.color = feverBeatsLeft > 0 ? '#facc15' : stageSpec.primary;

  stageBadgeEl.textContent = `${stageSpec.codeName} · ${
    getLang() === 'ko' ? stageSpec.titleKo : stageSpec.titleEn
  }`;
  bpmBadgeEl.textContent = `${clock.getBpm()} BPM`;
  bpmBadgeEl.style.borderColor = stageSpec.primary;

  let hearts = '';
  for (let i = 0; i < MAX_SHIELDS; i++) {
    hearts += i < shields ? '◆' : '◇';
  }
  shieldsEl.textContent = hearts;
  shieldsEl.style.color = shields <= 1 ? '#fb7185' : stageSpec.primary;

  const feverPct = feverBeatsLeft > 0 ? (feverBeatsLeft / 16) * 100 : feverCharge;
  feverFillEl.style.width = `${Math.max(0, Math.min(100, feverPct)).toFixed(0)}%`;
  feverFillEl.style.background =
    feverBeatsLeft > 0
      ? 'linear-gradient(90deg, #facc15, #ff2e93, #00f5d4)'
      : `linear-gradient(90deg, ${stageSpec.secondary}, ${stageSpec.primary})`;

  if (rivalChallenge) {
    rivalBoxEl.hidden = false;
    const pct = Math.min(100, (score / Math.max(1, rivalChallenge.s)) * 100);
    rivalFillEl.style.width = `${pct.toFixed(1)}%`;
    const beaten = score >= rivalChallenge.s;
    rivalLabelEl.textContent = beaten
      ? t('🏆 라이벌 기록 추월!', '🏆 RIVAL BEATEN!')
      : t(
          `목표 ${rivalChallenge.s.toLocaleString('en-US')}`,
          `TARGET ${rivalChallenge.s.toLocaleString('en-US')}`
        );
  }
}

function triggerStageBanner(stage: StageThemeSpec): void {
  dropSubEl.textContent = `${stage.codeName} · ${stage.bpm} BPM`;
  dropTitleEl.textContent = getLang() === 'ko' ? stage.titleKo : stage.titleEn;
  dropBannerEl.style.borderColor = stage.primary;
  dropBannerEl.classList.add('active');
  dropBannerTimer = 2.1;
}

function setOverlayVisibility(): void {
  titleOverlay.hidden = phase !== 'title';
  pauseOverlay.hidden = phase !== 'paused';
  reviveOverlay.hidden = phase !== 'revive_offer';
  resultOverlay.hidden = phase !== 'result';
}

async function startNewRun(): Promise<void> {
  await audio.unlock();
  monetization.resetRun();
  monetization.signalGameplayStart();
  juice.reset();

  const stage0 = getStageSpec(0);
  const startAudioSec = audio.currentTime + 0.08;
  clock.reset(stage0.bpm, startAudioSec);

  nextStep16th = 0;
  lastScheduledBeatDrop = -1;
  enemies = [];
  enemyIdCounter = 1;

  score = 0;
  combo = 0;
  maxCombo = 0;
  shields = MAX_SHIELDS;
  perfectCount = 0;
  greatCount = 0;
  missCount = 0;
  currentStageIndex = 0;
  maxBpmReached = stage0.bpm;
  feverCharge = 0;
  feverBeatsLeft = 0;
  heroSlashAnim = 0;
  kickPulse = 1;

  phase = 'playing';
  setOverlayVisibility();
  triggerStageBanner(stage0);
  updateHud();
}

function scheduleAudioAndEnemies(): void {
  if (phase !== 'playing' || !audio.isReady) return;
  const lookAheadSec = 0.14;
  const horizonAudioSec = audio.currentTime + lookAheadSec;

  while (true) {
    const stepBeat = nextStep16th * 0.25;
    const stepAudioSec = clock.getTimeForBeat(stepBeat);
    if (stepAudioSec > horizonAudioSec) break;

    const wholeBeat = Math.floor(stepBeat + 1e-6);
    const stepInBeat = nextStep16th % 4;
    const stageIdx = Math.floor(wholeBeat / BEATS_PER_STAGE);
    const stage = getStageSpec(stageIdx);
    const localBeat = wholeBeat % BEATS_PER_STAGE;

    // Stage transition at exact beat boundary (beats 32, 64, 96...)
    if (stepInBeat === 0 && wholeBeat > 0 && localBeat === 0 && wholeBeat !== lastScheduledBeatDrop) {
      lastScheduledBeatDrop = wholeBeat;
      if (stage.bpm !== clock.getBpm()) {
        clock.setBpmAtBeat(stage.bpm, wholeBeat);
        // Re-anchor active enemies targeting beats beyond this drop
        for (let i = 0; i < enemies.length; i++) {
          if (enemies[i].targetBeat > wholeBeat) {
            enemies[i].targetTimeSec = clock.getTimeForBeat(enemies[i].targetBeat);
          }
        }
      }
    }

    // Techno Drums & Acid Synth Sequencer
    const isFever = feverBeatsLeft > 0;
    if (stepInBeat === 0) {
      audio.playKick(stepAudioSec, isFever ? 1.08 : 1.0);
      if (localBeat % 4 === 1 || localBeat % 4 === 3) {
        audio.playClap(stepAudioSec, 0.3);
      }
      if (localBeat === 28) {
        const riserDur = (60 / clock.getBpm()) * 3.85;
        audio.playRiserSweep(stepAudioSec, riserDur);
      }
    } else if (stepInBeat === 2) {
      audio.playHat(stepAudioSec, true, 0.22);
    } else {
      audio.playHat(stepAudioSec, false, 0.12);
    }

    // Snare roll during riser (beats 28..31)
    if (localBeat >= 28 && (localBeat < 30 ? stepInBeat % 2 === 0 : true)) {
      const intensity = 0.45 + ((localBeat - 28) * 4 + stepInBeat) / 28;
      audio.playSnareRollHit(stepAudioSec, intensity);
    }

    // Acid 16th bassline groove
    const riffNote = stage.bassNotes[nextStep16th % stage.bassNotes.length];
    if (nextStep16th % 2 === 0 || (stageIdx >= 2 && nextStep16th % 4 === 3)) {
      const accent = stepInBeat === 0 || stepInBeat === 2;
      const cutoff = stage.cutoffBase + (isFever ? 520 : 0);
      audio.playAcidNote(stepAudioSec, riffNote + (isFever ? 12 : 0), cutoff, accent, 0.12);
    }

    // Spawn enemies 4 beats ahead of their target beat
    if (stepInBeat === 0) {
      const futureBeat = wholeBeat + LEAD_BEATS;
      const futureStageIdx = Math.floor(futureBeat / BEATS_PER_STAGE);
      const futureLocalBeat = futureBeat % BEATS_PER_STAGE;
      const spawns = getEnemyEventsForBeat(futureStageIdx, futureLocalBeat);
      for (let i = 0; i < spawns.length; i++) {
        const sp = spawns[i];
        const targetBeat = futureBeat + sp.offsetInBeat;
        enemies.push({
          id: enemyIdCounter++,
          targetBeat,
          spawnBeat: futureBeat - LEAD_BEATS + sp.offsetInBeat,
          leadBeats: LEAD_BEATS,
          targetTimeSec: clock.getTimeForBeat(targetBeat),
          kind: sp.kind,
          lane: sp.lane,
          resolved: false
        });
      }
    }

    nextStep16th += 1;
  }

  // Sync visual stage theme with live current beat
  const liveBeat = Math.max(0, clock.getBeat(audio.currentTime));
  const liveStageIdx = Math.floor(liveBeat / BEATS_PER_STAGE);
  if (liveStageIdx !== currentStageIndex) {
    currentStageIndex = liveStageIdx;
    const spec = getStageSpec(currentStageIndex);
    maxBpmReached = Math.max(maxBpmReached, spec.bpm);
    triggerStageBanner(spec);
    juice.addFlash(spec.primary, 0.36, 2.2);
    juice.addShake(12, 260, 0, 1);
    juice.spawnRing(viewW * 0.5, viewH * 0.74, Math.max(viewW, viewH) * 0.55, spec.primary, 6, 0.55);
    updateHud();
  }
}

function getTargetScreenPos(lane: -1 | 0 | 1, progress: number): { x: number; y: number; scale: number } {
  const horizonX = viewW * 0.5;
  const horizonY = viewH * 0.28;
  const strikeY = viewH * 0.74;
  const spreadBottom = Math.min(180, viewW * 0.22);

  // Perspective ease so targets accelerate naturally as they approach
  const eased = Math.pow(Math.max(0, progress), 1.48);
  const scale = 0.22 + 0.85 * eased;
  const y = horizonY + (strikeY - horizonY) * eased;
  const x = horizonX + lane * spreadBottom * eased;
  return { x, y, scale };
}

function handleSlashInput(): void {
  if (phase !== 'playing' || !audio.isReady) return;

  heroSlashAnim = 1;
  heroSlashDir *= -1;

  const offsetSec = getStudioPrefs().audioOffsetMs / 1000;
  const inputAudioTime = audio.currentTime - offsetSec;

  // Find closest unresolved enemy
  let bestEnemy: ActiveEnemy | null = null;
  let bestAbsMs = Infinity;
  let bestSignedMs = 0;

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e.resolved) continue;
    const signedMs = (inputAudioTime - e.targetTimeSec) * 1000;
    const absMs = Math.abs(signedMs);
    if (absMs < bestAbsMs) {
      bestAbsMs = absMs;
      bestSignedMs = signedMs;
      bestEnemy = e;
    }
  }

  const stage = getStageSpec(currentStageIndex);
  const strikeY = viewH * 0.74;
  const strikeX = bestEnemy ? getTargetScreenPos(bestEnemy.lane, 1).x : viewW * 0.5;

  if (bestEnemy && bestAbsMs <= GREAT_MS) {
    bestEnemy.resolved = true;
    const isPerfect = bestAbsMs <= PERFECT_MS;
    const isHeavy = bestEnemy.kind === 'heavy';

    combo += 1;
    maxCombo = Math.max(maxCombo, combo);
    if (isPerfect) perfectCount += 1;
    else greatCount += 1;

    // Heal 1 shield every 25 combo
    if (combo > 0 && combo % 25 === 0 && shields < MAX_SHIELDS) {
      shields += 1;
      juice.spawnPopup(strikeX, strikeY - 64, '+1 SHIELD!', '#00f5d4', 0.95);
    }

    // Fever charge & Overdrive activation
    if (feverBeatsLeft <= 0) {
      feverCharge = Math.min(100, feverCharge + (isPerfect ? 9 : 5));
      if (feverCharge >= 100) {
        feverCharge = 0;
        feverBeatsLeft = 16;
        audio.playSlashHit('fever');
        juice.addFlash('#facc15', 0.4, 2.5);
        juice.spawnPopup(viewW * 0.5, viewH * 0.45, 'FEVER OVERDRIVE!', '#facc15', 1.3, '2X SCORE');
      }
    }

    const mult = getMultiplier();
    const basePts = (isPerfect ? 300 : 150) * (isHeavy ? 1.5 : 1);
    score += Math.round(basePts * mult);

    const pos = getTargetScreenPos(
      bestEnemy.lane,
      1 - (bestEnemy.targetBeat - clock.getBeat(audio.currentTime)) / bestEnemy.leadBeats
    );

    if (isPerfect) {
      audio.playSlashHit(feverBeatsLeft > 0 ? 'fever' : 'perfect');
      juice.addHitstop(isHeavy ? 42 : 28);
      juice.addShake(isHeavy ? 14 : 9, 170, bestEnemy.lane, 1);
      juice.addChromatic(isHeavy ? 1.2 : 0.75);
      juice.addFlash(stage.primary, isHeavy ? 0.24 : 0.14, 5.5);
      juice.spawnRing(pos.x, pos.y, isHeavy ? 160 : 115, stage.primary, 5, 0.34);
      juice.spawnBurst(pos.x, pos.y, isHeavy ? 26 : 16, [stage.primary, stage.secondary, '#ffffff'], {
        speed: isHeavy ? 480 : 360,
        size: 6,
        gravity: 220
      });
      juice.spawnPopup(
        pos.x,
        pos.y - 24,
        isHeavy ? 'MEGA PERFECT!' : 'PERFECT!',
        '#ffffff',
        isHeavy ? 1.15 : 1.0,
        `${Math.round(bestSignedMs)}ms`
      );
      juice.vibrate(isHeavy ? [18, 20, 26] : 18);
    } else {
      audio.playSlashHit('great');
      juice.addShake(5, 110, bestEnemy.lane, 0.5);
      juice.spawnRing(pos.x, pos.y, 85, stage.secondary, 3, 0.28);
      juice.spawnBurst(pos.x, pos.y, 10, [stage.secondary, '#ffffff'], { speed: 240, size: 4 });
      juice.spawnPopup(pos.x, pos.y - 20, 'GREAT', stage.secondary, 0.9);
      juice.vibrate(10);
    }
    updateHud();
    return;
  }

  // Spam guard: tapping early near an upcoming enemy resets combo
  if (bestEnemy && bestSignedMs < -GREAT_MS && bestSignedMs >= -EARLY_PENALTY_MS) {
    combo = 0;
    missCount += 1;
    audio.playSlashHit('early');
    juice.addShake(7, 130, 0, 1);
    juice.spawnPopup(strikeX, strikeY - 26, 'EARLY!', '#fb923c', 0.9);
    updateHud();
    return;
  }

  // Decorative off-target swing without penalty if no note is in window
  audio.playHat(audio.currentTime, false, 0.14);
}

function handleMissedEnemy(enemy: ActiveEnemy): void {
  enemy.resolved = true;
  combo = 0;
  missCount += 1;
  shields = Math.max(0, shields - 1);
  audio.playSlashHit('miss');
  juice.addShake(15, 240, 0, 1);
  juice.addFlash('#ef4444', 0.34, 3.2);
  juice.addChromatic(1.1);
  const pos = getTargetScreenPos(enemy.lane, 1);
  juice.spawnPopup(pos.x, pos.y - 20, 'MISS!', '#fb7185', 1.05);
  juice.vibrate([35, 30, 35]);
  updateHud();

  if (shields <= 0) {
    triggerRunDown();
  }
}

function triggerRunDown(): void {
  pauseStartedAudioTime = audio.currentTime;
  monetization.signalGameplayStop();
  if (monetization.canUseRewardedBoost()) {
    phase = 'revive_offer';
    setOverlayVisibility();
  } else {
    finalizeRunResult();
  }
}

function finalizeRunResult(): void {
  phase = 'result';
  const stageReached = currentStageIndex + 1;
  const rank = computePulseHeroRank(score, stageReached, maxCombo);
  const { isNewBest } = recordGameResult(GAME_ID, {
    score,
    combo: maxCombo,
    stage: stageReached,
    rank
  });

  const resRankEl = document.getElementById('res-rank')!;
  const resScoreEl = document.getElementById('res-score')!;
  const resStatsEl = document.getElementById('res-stats')!;
  const resBestBadge = document.getElementById('res-new-best')!;

  resRankEl.textContent = rank;
  resScoreEl.textContent = Math.floor(score).toLocaleString('en-US');
  resBestBadge.hidden = !isNewBest;

  const acc = getAccuracyPct();
  resStatsEl.innerHTML = `
    <div class="stat-pill"><span>${t('최대 콤보', 'MAX COMBO')}</span><strong>${maxCombo}</strong></div>
    <div class="stat-pill"><span>${t('최고 BPM', 'PEAK BPM')}</span><strong>${maxBpmReached}</strong></div>
    <div class="stat-pill"><span>${t('도달 스테이지', 'STAGE')}</span><strong>STAGE ${stageReached}</strong></div>
    <div class="stat-pill"><span>${t('정확도', 'ACCURACY')}</span><strong>${acc}%</strong></div>
  `;

  setOverlayVisibility();
  updateLanguageTexts();
  void monetization.maybeShowInterstitial();
}

let prevWholeBeatForVisuals = -1;

function drawWorld(simDt: number): void {
  const stage = getStageSpec(currentStageIndex);
  const liveAudioTime = phase === 'playing' ? audio.currentTime : pauseStartedAudioTime;
  const liveBeat = phase === 'title' ? (performance.now() / 1000) * (stage.bpm / 60) : Math.max(0, clock.getBeat(liveAudioTime));
  const beatPhase = liveBeat - Math.floor(liveBeat);
  const wholeBeat = Math.floor(liveBeat);

  if (phase === 'playing' && wholeBeat !== prevWholeBeatForVisuals) {
    prevWholeBeatForVisuals = wholeBeat;
    kickPulse = 1;
    if (feverBeatsLeft > 0) {
      feverBeatsLeft = Math.max(0, feverBeatsLeft - 1);
      updateHud();
    }
  }
  kickPulse = Math.max(0, kickPulse - simDt * 4.5);
  heroSlashAnim = Math.max(0, heroSlashAnim - simDt * 5.2);
  starSeed += simDt * (clock.getBpm() / 120);

  if (dropBannerTimer > 0) {
    dropBannerTimer = Math.max(0, dropBannerTimer - simDt);
    if (dropBannerTimer <= 0) {
      dropBannerEl.classList.remove('active');
    }
  }

  // Sky / backdrop gradient
  const bg = ctx.createLinearGradient(0, 0, 0, viewH);
  bg.addColorStop(0, stage.bgTop);
  bg.addColorStop(1, stage.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, viewW, viewH);

  const shake = juice.getShakeOffset();
  ctx.save();
  ctx.translate(shake.x, shake.y);

  const cx = viewW * 0.5;
  const hy = viewH * 0.28;
  const strikeY = viewH * 0.74;

  // Stage-specific visual backgrounds for brain stimulation!
  drawStageBackdrop(stage, cx, hy, beatPhase);

  // Beat-reactive Sun / Reactor Halo at horizon
  const haloR = (Math.min(viewW, viewH) * 0.14) * (1 + kickPulse * 0.18);
  const haloGrad = ctx.createRadialGradient(cx, hy, haloR * 0.1, cx, hy, haloR * 1.5);
  haloGrad.addColorStop(0, stage.primary);
  haloGrad.addColorStop(0.55, `${stage.secondary}88`);
  haloGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(cx, hy, haloR * 1.5, 0, Math.PI * 2);
  ctx.fill();

  // Perspective 3D Techno Highway
  const bottomHalfW = Math.min(viewW * 0.44, 340);
  const topHalfW = bottomHalfW * 0.14;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - topHalfW, hy);
  ctx.lineTo(cx + topHalfW, hy);
  ctx.lineTo(cx + bottomHalfW, viewH + 20);
  ctx.lineTo(cx - bottomHalfW, viewH + 20);
  ctx.closePath();
  ctx.fillStyle = 'rgba(6, 10, 26, 0.76)';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = feverBeatsLeft > 0 ? '#facc15' : stage.primary;
  ctx.stroke();

  // Lane guides (-1, 0, 1)
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.5;
  for (const laneFrac of [-0.36, 0, 0.36]) {
    ctx.beginPath();
    ctx.moveTo(cx + topHalfW * laneFrac, hy);
    ctx.lineTo(cx + bottomHalfW * laneFrac * 1.4, viewH + 20);
    ctx.stroke();
  }

  // Scrolling beat bars down the highway
  const startBeatBar = Math.floor(liveBeat);
  for (let b = startBeatBar; b <= startBeatBar + LEAD_BEATS + 1; b++) {
    const progress = 1 - (b - liveBeat) / LEAD_BEATS;
    if (progress < 0 || progress > 1.25) continue;
    const eased = Math.pow(progress, 1.48);
    const y = hy + (strikeY - hy) * eased;
    const halfW = topHalfW + (bottomHalfW * ((strikeY - hy) / (viewH - hy)) - topHalfW) * eased;
    ctx.strokeStyle = b % 4 === 0 ? `${stage.primary}88` : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = b % 4 === 0 ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - halfW, y);
    ctx.lineTo(cx + halfW, y);
    ctx.stroke();
  }
  ctx.restore();

  // Strike Zone Ring
  const zoneR = 40 + kickPulse * 7;
  ctx.save();
  ctx.strokeStyle = feverBeatsLeft > 0 ? '#facc15' : stage.primary;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(cx, strikeY, bottomHalfW * 0.68, 22, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, strikeY, zoneR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Draw approaching targets (back-to-front)
  const visible = enemies
    .filter((e) => !e.resolved)
    .sort((a, b) => b.targetBeat - a.targetBeat);

  for (let i = 0; i < visible.length; i++) {
    const e = visible[i];
    const progress = 1 - (e.targetBeat - liveBeat) / e.leadBeats;
    if (progress < -0.05 || progress > 1.35) continue;

    const pos = getTargetScreenPos(e.lane, Math.max(0.02, progress));
    const baseSize = e.kind === 'heavy' ? 38 : e.kind === 'twin' ? 25 : 30;
    const r = baseSize * pos.scale;
    const color =
      e.kind === 'heavy' ? '#facc15' : e.kind === 'twin' ? stage.secondary : stage.primary;

    // Timing halo closing onto target radius when progress -> 1.0
    const beatsAway = Math.max(0, e.targetBeat - liveBeat);
    if (beatsAway <= 2.2) {
      const approachScale = 1 + beatsAway * 0.9;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = Math.max(0.2, 1 - beatsAway * 0.38);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r * approachScale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Target geometric core
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate((liveBeat + e.id) * 0.9);
    ctx.fillStyle = color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    if (e.kind === 'heavy') {
      for (let k = 0; k < 6; k++) {
        const ang = (Math.PI * 2 * k) / 6;
        const px = Math.cos(ang) * r;
        const py = Math.sin(ang) * r;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    } else if (e.kind === 'twin') {
      ctx.moveTo(0, -r * 1.15);
      ctx.lineTo(r * 0.95, 0);
      ctx.lineTo(0, r * 1.15);
      ctx.lineTo(-r * 0.95, 0);
    } else {
      ctx.arc(0, 0, r, 0, Math.PI * 2);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Center eye dot
    ctx.fillStyle = '#070914';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Cyber Hero Silhouette + Plasma Blade Slash Arc
  drawHeroAndSlash(cx, strikeY + 42, stage, kickPulse);

  // Particles, rings, floating popups
  juice.drawWorldEffects(ctx);

  // Chromatic slash edge vignette pulse
  if (juice.chromaticPulse > 0.04) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.45, juice.chromaticPulse * 0.25);
    ctx.strokeStyle = '#ff2e93';
    ctx.lineWidth = 10;
    ctx.strokeRect(4, 4, viewW - 8, viewH - 8);
    ctx.strokeStyle = '#00f5d4';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, viewW - 20, viewH - 20);
    ctx.restore();
  }

  ctx.restore();

  juice.drawScreenFlash(ctx, viewW, viewH);
}

function drawStageBackdrop(
  stage: StageThemeSpec,
  cx: number,
  hy: number,
  beatPhase: number
): void {
  ctx.save();
  if (stage.bgStyle === 'grid' || stage.bgStyle === 'prism') {
    const hueShift = stage.bgStyle === 'prism' ? `hsl(${Math.floor(starSeed * 45) % 360}, 85%, 60%)` : stage.secondary;
    ctx.strokeStyle = `${hueShift}33`;
    ctx.lineWidth = 1.5;
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * 24, hy);
      ctx.lineTo(cx + i * 190, viewH);
      ctx.stroke();
    }
  }

  if (stage.bgStyle === 'rain') {
    ctx.strokeStyle = `${stage.primary}44`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 36; i++) {
      const rx = ((i * 97 + starSeed * 40) % viewW);
      const ry = ((i * 151 + starSeed * 420) % viewH);
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 8, ry + 34);
      ctx.stroke();
    }
  }

  if (stage.bgStyle === 'tunnel') {
    ctx.strokeStyle = `${stage.primary}44`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const tNorm = ((i / 6 + (1 - beatPhase) * 0.16) % 1);
      const rad = 40 + tNorm * Math.max(viewW, viewH) * 0.65;
      ctx.save();
      ctx.translate(cx, hy);
      ctx.rotate(starSeed * 0.35 + i * 0.15);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang = (Math.PI * 2 * k) / 6;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
  }

  if (stage.bgStyle === 'warp' || stage.bgStyle === 'prism') {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 42; i++) {
      const ang = i * 2.399;
      const dist = ((i * 37 + starSeed * 260) % (Math.max(viewW, viewH) * 0.75));
      const x = cx + Math.cos(ang) * dist;
      const y = hy + Math.sin(ang) * dist;
      ctx.globalAlpha = 0.25 + (dist / viewW) * 0.7;
      ctx.fillRect(x, y, 3, 3);
    }
  }
  ctx.restore();
}

function drawHeroAndSlash(
  cx: number,
  heroY: number,
  stage: StageThemeSpec,
  pulse: number
): void {
  const bladeColor = feverBeatsLeft > 0 ? '#facc15' : stage.primary;

  // Slash plasma arc
  if (heroSlashAnim > 0.02) {
    ctx.save();
    ctx.globalAlpha = heroSlashAnim;
    ctx.strokeStyle = bladeColor;
    ctx.lineWidth = 14 * heroSlashAnim;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const startA = heroSlashDir > 0 ? Math.PI * 1.12 : Math.PI * 1.88;
    const endA = heroSlashDir > 0 ? Math.PI * 1.88 : Math.PI * 1.12;
    ctx.arc(cx, heroY - 24, 118, Math.min(startA, endA), Math.max(startA, endA));
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5 * heroSlashAnim;
    ctx.stroke();
    ctx.restore();
  }

  // Cyber runner visor triangle silhouette
  ctx.save();
  ctx.translate(cx, heroY - pulse * 5);
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = bladeColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -32);
  ctx.lineTo(24, 18);
  ctx.lineTo(0, 8);
  ctx.lineTo(-24, 18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Glowing visor strip
  ctx.fillStyle = stage.secondary;
  ctx.fillRect(-10, -10, 20, 5);
  ctx.restore();
}

function stepGame(): void {
  const now = performance.now();
  const rawDt = Math.min(0.05, (now - lastFrameMs) / 1000);
  lastFrameMs = now;

  const { simDt } = juice.step(rawDt);

  if (phase === 'playing' && audio.isReady) {
    scheduleAudioAndEnemies();

    // Check missed enemies past +120ms late threshold
    const offsetSec = getStudioPrefs().audioOffsetMs / 1000;
    const currentAdjustedAudioTime = audio.currentTime - offsetSec;

    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (!e.resolved && (currentAdjustedAudioTime - e.targetTimeSec) * 1000 > GREAT_MS + 10) {
        handleMissedEnemy(e);
        if (phase !== 'playing') break;
      }
      if (e.resolved && currentAdjustedAudioTime - e.targetTimeSec > 0.6) {
        enemies.splice(i, 1);
      }
    }
  }

  drawWorld(simDt);
  requestAnimationFrame(stepGame);
}

// Event Wiring
window.addEventListener('resize', resizeCanvas);

canvas.addEventListener('pointerdown', (ev) => {
  ev.preventDefault();
  if (phase === 'playing') {
    handleSlashInput();
  }
});

window.addEventListener('keydown', (ev) => {
  if (ev.repeat) return;
  if (ev.code === 'Space' || ev.code === 'KeyF' || ev.code === 'KeyJ' || ev.code === 'KeyZ' || ev.code === 'KeyX') {
    if (phase === 'playing') {
      ev.preventDefault();
      handleSlashInput();
    } else if (phase === 'title') {
      ev.preventDefault();
      void startNewRun();
    } else if (phase === 'result') {
      ev.preventDefault();
      void startNewRun();
    }
  } else if (ev.code === 'Escape' && (phase === 'playing' || phase === 'paused')) {
    togglePause();
  }
});

function togglePause(): void {
  if (phase === 'playing') {
    pauseStartedAudioTime = audio.currentTime;
    phase = 'paused';
    monetization.signalGameplayStop();
  } else if (phase === 'paused') {
    // Re-sync clock seamlessly after pause duration
    const pauseDelta = audio.currentTime - pauseStartedAudioTime;
    const currentBeatAtPause = clock.getBeat(pauseStartedAudioTime);
    clock.reset(clock.getBpm(), audio.currentTime);
    // Preserve beat continuity manually
    void pauseDelta;
    // Actually restore exact anchorBeat:
    const curBpm = clock.getBpm();
    clock.reset(curBpm, audio.currentTime - currentBeatAtPause * (60 / curBpm));
    for (let i = 0; i < enemies.length; i++) {
      enemies[i].targetTimeSec = clock.getTimeForBeat(enemies[i].targetBeat);
    }
    phase = 'playing';
    monetization.signalGameplayStart();
  }
  setOverlayVisibility();
}

startBtn.addEventListener('click', () => void startNewRun());
retryBtn.addEventListener('click', () => void startNewRun());
pauseBtn.addEventListener('click', () => togglePause());
resumeBtn.addEventListener('click', () => togglePause());
restartPauseBtn.addEventListener('click', () => void startNewRun());

langBtn.addEventListener('click', () => {
  toggleLang();
});

muteBtn.addEventListener('click', () => {
  const nextMuted = !audio.isMuted();
  audio.setMuted(nextMuted);
  updateStudioPrefs({ muted: nextMuted });
  muteBtn.textContent = nextMuted ? '🔇' : '🔊';
});

offsetSlider.value = String(getStudioPrefs().audioOffsetMs);
offsetValueEl.textContent = `${offsetSlider.value}ms`;
offsetSlider.addEventListener('input', () => {
  const val = Number(offsetSlider.value);
  offsetValueEl.textContent = `${val}ms`;
  updateStudioPrefs({ audioOffsetMs: val });
});

reviveBtn.addEventListener('click', async () => {
  const ok = await monetization.showRewardedBoost(
    '광고 보고 실드 3개 충전 + 부활!',
    'Watch Ad to Restore 3 Shields!'
  );
  if (ok) {
    shields = 3;
    const resumeDelta = audio.currentTime - pauseStartedAudioTime;
    void resumeDelta;
    // Drop active threatening enemies within next 2 beats so revive feels fair
    const liveBeatNow = clock.getBeat(pauseStartedAudioTime);
    const curBpm = clock.getBpm();
    clock.reset(curBpm, audio.currentTime - liveBeatNow * (60 / curBpm));
    for (let i = 0; i < enemies.length; i++) {
      enemies[i].targetTimeSec = clock.getTimeForBeat(enemies[i].targetBeat);
      if (enemies[i].targetBeat <= liveBeatNow + 1.5) {
        enemies[i].resolved = true;
      }
    }
    phase = 'playing';
    setOverlayVisibility();
    monetization.signalGameplayStart();
    juice.addFlash('#00f5d4', 0.4, 2.5);
    updateHud();
  }
});

skipReviveBtn.addEventListener('click', () => {
  finalizeRunResult();
});

function getCurrentChallengeUrl(): string {
  const stageReached = currentStageIndex + 1;
  const rank = computePulseHeroRank(score, stageReached, maxCombo);
  const cleanBase = `${window.location.origin}${window.location.pathname}`;
  return buildChallengeUrl(cleanBase, {
    g: GAME_ID,
    s: Math.floor(score),
    c: maxCombo,
    r: rank
  });
}

copyLinkBtn.addEventListener('click', () => {
  void copyChallengeLink(getCurrentChallengeUrl(), getLang(), showToast);
});

shareCardBtn.addEventListener('click', () => {
  const lang = getLang();
  const stageReached = currentStageIndex + 1;
  const stageSpec = getStageSpec(currentStageIndex);
  const rank = computePulseHeroRank(score, stageReached, maxCombo);
  void shareOrDownloadCard(
    {
      gameId: GAME_ID,
      title: 'PULSE HERO',
      subtitle: lang === 'ko' ? '테크노 리듬 액션 슬래셔' : 'TECHNO RHYTHM SLASHER',
      theme: 'cyber',
      accentColor: stageSpec.primary,
      secondaryColor: stageSpec.secondary,
      score: Math.floor(score),
      rank,
      stats: [
        { label: lang === 'ko' ? '최대 콤보' : 'MAX COMBO', value: `${maxCombo}` },
        { label: lang === 'ko' ? '최고 BPM' : 'PEAK BPM', value: `${maxBpmReached}` },
        { label: lang === 'ko' ? '스테이지' : 'STAGE', value: `STAGE ${stageReached}` },
        { label: lang === 'ko' ? '정확도' : 'ACCURACY', value: `${getAccuracyPct()}%` }
      ],
      challengeUrl: getCurrentChallengeUrl(),
      lang
    },
    showToast
  );
});

onLangChange(() => updateLanguageTexts());
resizeCanvas();
setOverlayVisibility();
updateLanguageTexts();
requestAnimationFrame(stepGame);
