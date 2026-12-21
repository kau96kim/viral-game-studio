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
  jamMidi: number;
  chordRoot: number;
  resolved: boolean;
}

interface PrecisionHitTrace {
  signedMs: number;
  color: string;
  age: number;
}

type GamePhase = 'title' | 'playing' | 'paused' | 'revive_offer' | 'result';

const GAME_ID = 'pulse-hero';
const LEAD_BEATS = 4;
const ZERO_SYNC_MS = 15;
const CRITICAL_MS = 35;
const PERFECT_MS = 68;
const GREAT_MS = 132;
const EARLY_PENALTY_MS = 235;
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
let prevBassMidi = 30;

let score = 0;
let combo = 0;
let maxCombo = 0;
let shields = MAX_SHIELDS;
let perfectCount = 0;
let zeroSyncCount = 0;
let greatCount = 0;
let missCount = 0;
let currentStageIndex = 0;
let maxBpmReached = getStageSpec(0).bpm;
let feverCharge = 0;
let feverBeatsLeft = 0;
let dropEnergy = 0.85;
let heroSlashAnim = 0;
let heroSlashDir = 1;
let heroSlashX = 0;
let kickPulse = 0;
let dropBannerTimer = 0;
let starSeed = 0;

let laneFlash: Record<-1 | 0 | 1, number> = { '-1': 0, '0': 0, '1': 0 };
let recentTimings: PrecisionHitTrace[] = [];
let lastPrecisionHit: {
  msText: string;
  tierText: string;
  color: string;
  glow: string;
  popAnim: number;
} | null = null;

let lastFrameMs = performance.now();
let pauseStartedAudioTime = 0;

const rivalChallenge: ChallengePayload | null = (() => {
  const decoded = decodeChallengePayload(window.location.search);
  return decoded && decoded.g === GAME_ID ? decoded : null;
})();

function getHeardAudioTime(): number {
  return Math.max(0, audio.currentTime - audio.getOutputLatencySec());
}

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
      : t('첫 클럽 드랍 기록을 세워보세요!', 'SET YOUR FIRST CLUB DROP RECORD!');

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

  stageBadgeEl.textContent = `${stageSpec.codeName} · ${stageSpec.subgenreLabel}`;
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
  dropSubEl.textContent = `${stage.codeName} · ${stage.bpm} BPM · ${stage.subgenreLabel}`;
  dropTitleEl.textContent = getLang() === 'ko' ? stage.titleKo : stage.titleEn;
  dropBannerEl.style.borderColor = stage.primary;
  dropBannerEl.classList.add('active');
  dropBannerTimer = 2.3;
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
  audio.setBuildHighpass(20, audio.currentTime);
  audio.setDelayTempo(stage0.bpm);

  nextStep16th = 0;
  lastScheduledBeatDrop = -1;
  enemies = [];
  enemyIdCounter = 1;
  prevBassMidi = stage0.bassNotes[0];

  score = 0;
  combo = 0;
  maxCombo = 0;
  shields = MAX_SHIELDS;
  perfectCount = 0;
  zeroSyncCount = 0;
  greatCount = 0;
  missCount = 0;
  currentStageIndex = 0;
  maxBpmReached = stage0.bpm;
  feverCharge = 0;
  feverBeatsLeft = 0;
  dropEnergy = 0.85;
  heroSlashAnim = 0;
  heroSlashX = viewW * 0.5;
  kickPulse = 1;
  laneFlash = { '-1': 0, '0': 0, '1': 0 };
  recentTimings = [];
  lastPrecisionHit = null;

  phase = 'playing';
  setOverlayVisibility();
  triggerStageBanner(stage0);
  updateHud();
}

function scheduleAudioAndEnemies(): void {
  if (phase !== 'playing' || !audio.isReady) return;
  const lookAheadSec = 0.15;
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
    const barChordRoot = stage.chordRoots[Math.floor(localBeat / 8) % 4];
    const beatDurSec = 60 / clock.getBpm();
    const stepDurSec = beatDurSec * 0.25;

    // Stage transition at exact beat boundary (beats 32, 64, 96...)
    if (stepInBeat === 0 && wholeBeat > 0 && localBeat === 0 && wholeBeat !== lastScheduledBeatDrop) {
      lastScheduledBeatDrop = wholeBeat;
      if (stage.bpm !== clock.getBpm()) {
        clock.setBpmAtBeat(stage.bpm, wholeBeat);
        audio.setDelayTempo(stage.bpm);
        for (let i = 0; i < enemies.length; i++) {
          if (enemies[i].targetBeat > wholeBeat) {
            enemies[i].targetTimeSec = clock.getTimeForBeat(enemies[i].targetBeat);
          }
        }
      }
    }

    // Spawn enemies 4 beats ahead of their target beat (always runs even during Beat 31 vacuum)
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
          jamMidi: sp.jamMidi,
          chordRoot: sp.chordRoot,
          resolved: false
        });
      }
    }

    // PRE-DROP VACUUM ON BEAT 31: cut drums/bass/hats dramatically before Beat 0 Drop!
    if (localBeat === 31) {
      if (stepInBeat === 0) {
        audio.playPreDropVacuumCue(stepAudioSec, beatDurSec);
      }
      nextStep16th += 1;
      continue;
    }

    // DJ Booth Highpass Filter Sweep during Build-up Bar 3 (beats 24..30) -> SLAM open on Beat 0!
    if (stepInBeat === 0) {
      if (localBeat === 0) {
        audio.setBuildHighpass(20, stepAudioSec);
      } else if (localBeat >= 24 && localBeat <= 30) {
        audio.setBuildHighpass(90 + (localBeat - 24) * 140, stepAudioSec);
      }
    }

    const isFever = feverBeatsLeft > 0;
    const isPsyKickMode =
      stage.bassMode === 'fullon_gallop' ||
      stage.bassMode === 'goa_octave' ||
      stage.bassMode === 'hitech_fm';

    // Swung 16th-note groove timing for house/club hi-hats & rimshots
    const swingSec = stepInBeat === 1 || stepInBeat === 3 ? stage.swingMs / 1000 : 0;
    const grooveAudioSec = stepAudioSec + swingSec;

    // 1) Club Drums, Claps, Crash & Ghost Rim Percussion
    if (stepInBeat === 0) {
      const dropPunch = localBeat === 0 ? 1.2 : isFever ? 1.12 : 1.02;
      if (localBeat === 0) {
        audio.playCrash(stepAudioSec, 0.3);
        audio.playRaveStab(stepAudioSec, barChordRoot + 12, 0.24, 0.16);
      }
      if (isPsyKickMode) {
        audio.playPsyKick(stepAudioSec, dropPunch, beatDurSec);
      } else {
        audio.playClubKick(stepAudioSec, beatDurSec, dropPunch);
      }
      if (localBeat % 2 === 1) {
        audio.playClap(stepAudioSec, 0.32);
      }
      if (localBeat === 28) {
        audio.playRiserSweep(stepAudioSec, beatDurSec * 2.85);
      }
    } else if (stepInBeat === 2) {
      audio.playHat(grooveAudioSec, true, 0.22);
      if (stageIdx >= 3 && localBeat % 8 === 7) {
        audio.playPsyZap(grooveAudioSec, localBeat % 16 === 15, (localBeat % 3 - 1) * 0.55, 0.13);
      }
    } else {
      audio.playHat(grooveAudioSec, false, 0.1);
      // Boris / Mau P sci-fi ghost rimshot ear candy in off-beat pockets
      if (stepInBeat === 3 && localBeat % 2 === 0) {
        audio.playRimPerc(
          grooveAudioSec,
          560 + (localBeat % 4) * 75,
          localBeat % 4 === 0 ? -0.45 : 0.45,
          0.11
        );
      }
    }

    // Snare roll during build (beats 26..30)
    if (localBeat >= 26 && localBeat <= 30 && (localBeat < 29 ? stepInBeat % 2 === 0 : true)) {
      const intensity = 0.42 + ((localBeat - 26) * 4 + stepInBeat) / 28;
      audio.playSnareRollHit(stepAudioSec, intensity);
    }

    // 2) Artist-Referenced Bassline Engine (leaves Beat 0 space for kick + sidechain pump!)
    const bassMidi = stage.bassNotes[nextStep16th % stage.bassNotes.length];
    const cutoff = (stage.cutoffBase + (isFever ? 480 : 0)) * (0.65 + dropEnergy * 0.35);

    if (stage.bassMode === 'maup_glide') {
      if (stepInBeat === 2 || stepInBeat === 3 || (stepInBeat === 1 && localBeat % 4 === 2)) {
        audio.playMauPBass(
          grooveAudioSec,
          bassMidi,
          prevBassMidi,
          stepDurSec * 1.15,
          cutoff,
          stepInBeat === 2
        );
        prevBassMidi = bassMidi;
      }
    } else if (stage.bassMode === 'boris_minimal') {
      if (stepInBeat === 1 || stepInBeat === 2 || stepInBeat === 3) {
        audio.playBorisBass(
          stepAudioSec,
          bassMidi,
          stepDurSec * 0.85,
          cutoff,
          stepInBeat === 2
        );
      }
    } else if (stage.bassMode === 'fred_rumble') {
      if (stepInBeat === 2 || (stepInBeat === 3 && localBeat % 2 === 1)) {
        audio.playFredRumbleBass(grooveAudioSec, bassMidi, stepDurSec * 1.3, cutoff);
      }
    } else if (stage.bassMode === 'offbeat') {
      if (stepInBeat === 2 || (stepInBeat === 3 && localBeat % 4 === 3)) {
        audio.playAcidNote(stepAudioSec, bassMidi, cutoff, stepInBeat === 2, 0.11);
      }
    } else if (stage.bassMode === 'fullon_gallop') {
      if (stepInBeat !== 0) {
        audio.playPsyBass(stepAudioSec, bassMidi, stepDurSec * 0.82, cutoff, stepInBeat === 2);
      }
    } else if (stage.bassMode === 'goa_octave') {
      if (stepInBeat !== 0) {
        const octUp = stepInBeat === 2 ? 12 : 0;
        audio.playPsyBass(stepAudioSec, bassMidi + octUp, stepDurSec * 0.82, cutoff + 180, stepInBeat === 2);
      }
    } else {
      if (stepInBeat !== 0) {
        const jump = stepInBeat === 2 ? 12 : stepInBeat === 3 && localBeat % 2 === 1 ? 7 : 0;
        audio.playPsyBass(stepAudioSec, bassMidi + jump, stepDurSec * 0.78, cutoff + 340, stepInBeat === 2);
      }
    }

    // 3) Subtle Club Atmosphere / Arp Texture (keeps lead space open for player's Spacebar drop hits!)
    const arpMidi = stage.arpNotes[nextStep16th % stage.arpNotes.length];
    const stereoPan = Math.sin(nextStep16th * 0.85) * 0.6;
    const arpLevel = 0.045 + dropEnergy * 0.04;
    if (stageIdx >= 4 && nextStep16th % 2 === 0) {
      audio.playPsyFMLead(
        stepAudioSec,
        arpMidi + (isFever ? 12 : 0),
        stepDurSec * 0.8,
        cutoff + 480,
        stage.fmRatio,
        240 + stageIdx * 20,
        stereoPan,
        arpLevel
      );
    } else if (stepInBeat === 2 && localBeat % 2 === 0) {
      // Soft atmospheric stab shimmer keeping harmonic mood alive
      audio.playRaveStab(grooveAudioSec, barChordRoot + 12, 0.11, 0.055 + dropEnergy * 0.035);
    }

    nextStep16th += 1;
  }

  // Sync visual stage theme with live heard beat
  const liveBeat = Math.max(0, clock.getBeat(getHeardAudioTime()));
  const liveStageIdx = Math.floor(liveBeat / BEATS_PER_STAGE);
  if (liveStageIdx !== currentStageIndex) {
    currentStageIndex = liveStageIdx;
    const spec = getStageSpec(currentStageIndex);
    maxBpmReached = Math.max(maxBpmReached, spec.bpm);
    triggerStageBanner(spec);
    juice.addFlash(spec.primary, 0.36, 2.1);
    juice.addShake(14, 280, 0, 1);
    juice.spawnPsyBurst(
      viewW * 0.5,
      viewH * 0.25,
      6,
      Math.max(viewW, viewH) * 0.65,
      spec.primary,
      spec.secondary,
      liveStageIdx * 0.4
    );
    juice.spawnRing(viewW * 0.5, viewH * 0.72, Math.max(viewW, viewH) * 0.55, spec.primary, 6, 0.55);
    updateHud();
  }
}

function getTargetScreenPos(lane: -1 | 0 | 1, progress: number): { x: number; y: number; scale: number } {
  const horizonX = viewW * 0.5;
  const horizonY = viewH * 0.25;
  const strikeY = viewH * 0.72;
  const spreadBottom = Math.min(185, viewW * 0.24);

  const eased = Math.pow(Math.max(0, progress), 1.12);
  const scale = 0.24 + 0.82 * eased;
  const y = horizonY + (strikeY - horizonY) * eased;
  const x = horizonX + lane * spreadBottom * eased;
  return { x, y, scale };
}

function formatMsText(signedMs: number): string {
  const r = Math.round(signedMs);
  if (r === 0) return '±0ms';
  return r > 0 ? `+${r}ms` : `${r}ms`;
}

function handleSlashInput(): void {
  if (phase !== 'playing' || !audio.isReady) return;

  heroSlashAnim = 1;
  heroSlashDir *= -1;

  const offsetSec = getStudioPrefs().audioOffsetMs / 1000;
  const inputAudioTime = getHeardAudioTime() - offsetSec;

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
  const strikeY = viewH * 0.72;
  const strikeX = bestEnemy ? getTargetScreenPos(bestEnemy.lane, 1).x : viewW * 0.5;
  heroSlashX = strikeX;

  if (bestEnemy && bestAbsMs <= GREAT_MS) {
    bestEnemy.resolved = true;
    const isDrop = bestEnemy.kind === 'drop';
    const isHeavy = bestEnemy.kind === 'heavy';
    const isZeroSync = bestAbsMs <= ZERO_SYNC_MS;
    const isCritical = !isZeroSync && bestAbsMs <= CRITICAL_MS;
    const isPerfect = !isZeroSync && !isCritical && bestAbsMs <= PERFECT_MS;

    combo += 1;
    maxCombo = Math.max(maxCombo, combo);
    dropEnergy = 1.0;
    laneFlash[bestEnemy.lane] = 1.0;

    if (isZeroSync) {
      zeroSyncCount += 1;
      perfectCount += 1;
    } else if (isCritical || isPerfect) {
      perfectCount += 1;
    } else {
      greatCount += 1;
    }

    // Play artist-referenced club drop sound (Mau P / Boris Brejcha / Fred again..)
    audio.playClubDropStrike({
      midiNote: bestEnemy.jamMidi,
      chordRoot: bestEnemy.chordRoot,
      kind: bestEnemy.kind,
      absDeltaMs: bestAbsMs,
      combo,
      fever: feverBeatsLeft > 0,
      subgenre: stage.subgenre,
      synthStyle: stage.synthStyle,
      pan: bestEnemy.lane * 0.55
    });

    if (combo > 0 && combo % 25 === 0 && shields < MAX_SHIELDS) {
      shields += 1;
      juice.spawnPopup(strikeX, strikeY - 68, '+1 SHIELD!', '#00f5d4', 0.95);
    }

    if (feverBeatsLeft <= 0) {
      feverCharge = Math.min(
        100,
        feverCharge + (isDrop ? 25 : isZeroSync ? 13 : isCritical ? 10 : isPerfect ? 8 : 5)
      );
      if (feverCharge >= 100) {
        feverCharge = 0;
        feverBeatsLeft = 16;
        audio.playCrash(audio.currentTime, 0.34);
        juice.addFlash('#facc15', 0.42, 2.4);
        juice.spawnPsyBurst(
          viewW * 0.5,
          viewH * 0.5,
          6,
          Math.max(viewW, viewH) * 0.85,
          '#facc15',
          '#ff2e93',
          0.35
        );
        juice.spawnPopup(viewW * 0.5, viewH * 0.44, 'FEVER OVERDRIVE!', '#facc15', 1.35, '2X SCORE', '#facc15');
      }
    }

    const mult = getMultiplier();
    const basePts = isDrop
      ? 1000
      : (isZeroSync ? 450 : isCritical ? 375 : isPerfect ? 300 : 160) * (isHeavy ? 1.5 : 1);
    score += Math.round(basePts * mult);

    const receptorPos = getTargetScreenPos(bestEnemy.lane, 1);
    const msText = formatMsText(bestSignedMs);
    const dirLabel = bestSignedMs < 0 ? 'EARLY' : 'LATE';

    if (isDrop) {
      // Monumental Beat-1 CLUB DROP!
      const tierColor = '#fde047';
      recentTimings.push({ signedMs: bestSignedMs, color: tierColor, age: 0 });
      lastPrecisionHit = {
        msText,
        tierText: '💥 CLUB DROP!!',
        color: tierColor,
        glow: stage.primary,
        popAnim: 1
      };

      juice.addHitstop(48);
      juice.addShake(20, 280, 0, 1);
      juice.addChromatic(1.6);
      juice.addFlash('#ffffff', 0.42, 3.8);
      juice.spawnPsyBurst(
        receptorPos.x,
        receptorPos.y,
        8,
        Math.max(viewW, viewH) * 0.72,
        '#fde047',
        stage.primary,
        clock.getBeat(getHeardAudioTime())
      );
      juice.spawnRing(receptorPos.x, receptorPos.y, 240, '#fde047', 7, 0.46);
      juice.spawnRing(receptorPos.x, receptorPos.y, 170, stage.primary, 5, 0.36);
      juice.spawnBurst(receptorPos.x, receptorPos.y, 24, ['#fde047', stage.primary, '#ff2e93', '#ffffff'], {
        speed: 540,
        size: 8,
        shape: 'star',
        gravity: 160,
        life: 0.56
      });
      juice.spawnPopup(
        receptorPos.x,
        receptorPos.y - 38,
        '💥 CLUB DROP!!',
        '#fde047',
        1.45,
        `${msText} · +${Math.round(basePts * mult)}!`,
        stage.primary
      );
      juice.vibrate([28, 16, 36]);
    } else if (isZeroSync) {
      const tierColor = '#fde047';
      recentTimings.push({ signedMs: bestSignedMs, color: tierColor, age: 0 });
      lastPrecisionHit = {
        msText,
        tierText: Math.round(bestSignedMs) === 0 ? '⚡ PERFECT 0ms!!' : '⚡ ZERO SYNC!',
        color: tierColor,
        glow: tierColor,
        popAnim: 1
      };

      juice.addHitstop(isHeavy ? 46 : 36);
      juice.addShake(isHeavy ? 17 : 13, 210, bestEnemy.lane, 1);
      juice.addChromatic(1.35);
      juice.addFlash('#fde047', 0.28, 5.0);
      juice.spawnPsyBurst(
        receptorPos.x,
        receptorPos.y,
        isHeavy ? 6 : 4,
        isHeavy ? 320 : 250,
        '#fde047',
        stage.primary,
        clock.getBeat(getHeardAudioTime())
      );
      juice.spawnRing(receptorPos.x, receptorPos.y, 175, '#fde047', 6, 0.38);
      juice.spawnRing(receptorPos.x, receptorPos.y, 130, '#ffffff', 4, 0.32);
      juice.spawnRing(receptorPos.x, receptorPos.y, 90, stage.primary, 4, 0.26);
      juice.spawnBurst(receptorPos.x, receptorPos.y, 16, ['#fde047', '#ffffff', stage.primary], {
        speed: 480,
        size: 7.5,
        shape: 'star',
        gravity: 160,
        life: 0.48
      });
      juice.spawnBurst(receptorPos.x, receptorPos.y, 12, [stage.primary, stage.secondary, '#ffffff'], {
        speed: 520,
        size: 5,
        shape: 'spark',
        gravity: 220
      });
      juice.spawnPopup(
        receptorPos.x,
        receptorPos.y - 32,
        Math.round(bestSignedMs) === 0 ? '⚡ PERFECT 0ms!!' : '⚡ ZERO SYNC!',
        '#fde047',
        1.34,
        `${msText} · BULLSEYE!`,
        '#fde047'
      );
      juice.vibrate([20, 18, 28]);
    } else if (isCritical) {
      const tierColor = '#00f5d4';
      recentTimings.push({ signedMs: bestSignedMs, color: tierColor, age: 0 });
      lastPrecisionHit = {
        msText,
        tierText: '🔥 CRITICAL!',
        color: tierColor,
        glow: stage.primary,
        popAnim: 1
      };

      juice.addHitstop(isHeavy ? 38 : 26);
      juice.addShake(isHeavy ? 13 : 9.5, 175, bestEnemy.lane, 1);
      juice.addChromatic(0.9);
      juice.addFlash(stage.primary, 0.16, 5.4);
      if (isHeavy) {
        juice.spawnPsyBurst(receptorPos.x, receptorPos.y, 4, 240, stage.primary, stage.secondary, 0.3);
      } else {
        juice.spawnBeam(receptorPos.x, receptorPos.y, -0.35 * heroSlashDir, 220, 12, stage.primary, 0.25);
      }
      juice.spawnRing(receptorPos.x, receptorPos.y, 145, stage.primary, 5, 0.34);
      juice.spawnRing(receptorPos.x, receptorPos.y, 100, '#ffffff', 3, 0.28);
      juice.spawnBurst(receptorPos.x, receptorPos.y, 10, [stage.primary, '#ffffff'], {
        speed: 390,
        size: 6,
        shape: 'star',
        gravity: 190
      });
      juice.spawnBurst(receptorPos.x, receptorPos.y, 10, [stage.secondary, '#ffffff'], {
        speed: 360,
        size: 5,
        shape: 'spark',
        gravity: 220
      });
      juice.spawnPopup(
        receptorPos.x,
        receptorPos.y - 28,
        '🔥 CRITICAL!',
        '#00f5d4',
        1.16,
        msText,
        stage.primary
      );
      juice.vibrate(20);
    } else if (isPerfect) {
      const tierColor = '#ffffff';
      recentTimings.push({ signedMs: bestSignedMs, color: tierColor, age: 0 });
      lastPrecisionHit = {
        msText,
        tierText: 'PERFECT!',
        color: tierColor,
        glow: stage.secondary,
        popAnim: 1
      };

      juice.addHitstop(isHeavy ? 28 : 16);
      juice.addShake(7.5, 140, bestEnemy.lane, 0.8);
      if (isHeavy) {
        juice.spawnPsyBurst(receptorPos.x, receptorPos.y, 4, 210, stage.primary, '#fde047', 0.2);
      }
      juice.spawnRing(receptorPos.x, receptorPos.y, 105, stage.primary, 4, 0.3);
      juice.spawnBurst(receptorPos.x, receptorPos.y, 14, [stage.primary, stage.secondary, '#ffffff'], {
        speed: 320,
        size: 5,
        gravity: 230
      });
      juice.spawnPopup(
        receptorPos.x,
        receptorPos.y - 22,
        isHeavy ? 'HEAVY PERFECT!' : 'PERFECT!',
        '#ffffff',
        1.02,
        `${msText} ${dirLabel}`
      );
      juice.vibrate(14);
    } else {
      const tierColor = stage.secondary;
      recentTimings.push({ signedMs: bestSignedMs, color: tierColor, age: 0 });
      lastPrecisionHit = {
        msText,
        tierText: 'GREAT',
        color: tierColor,
        glow: stage.secondary,
        popAnim: 1
      };

      juice.addShake(4.5, 100, bestEnemy.lane, 0.5);
      juice.spawnRing(receptorPos.x, receptorPos.y, 82, stage.secondary, 3, 0.25);
      juice.spawnBurst(receptorPos.x, receptorPos.y, 9, [stage.secondary, '#ffffff'], {
        speed: 230,
        size: 4
      });
      juice.spawnPopup(
        receptorPos.x,
        receptorPos.y - 18,
        'GREAT',
        stage.secondary,
        0.92,
        `${msText} ${dirLabel}`
      );
      juice.vibrate(9);
    }

    if (recentTimings.length > 6) {
      recentTimings.shift();
    }

    updateHud();
    return;
  }

  if (bestEnemy && bestSignedMs < -GREAT_MS && bestSignedMs >= -EARLY_PENALTY_MS) {
    combo = 0;
    missCount += 1;
    dropEnergy = Math.max(0.35, dropEnergy - 0.18);
    audio.playSlashHit('early');
    juice.addShake(7, 130, 0, 1);
    juice.spawnPopup(strikeX, strikeY - 26, 'EARLY!', '#fb923c', 0.92, formatMsText(bestSignedMs));
    lastPrecisionHit = {
      msText: formatMsText(bestSignedMs),
      tierText: 'EARLY!',
      color: '#fb923c',
      glow: '#fb923c',
      popAnim: 1
    };
    updateHud();
    return;
  }

  const liveBeat = Math.max(0, clock.getBeat(getHeardAudioTime()));
  const localBeat = Math.floor(liveBeat) % BEATS_PER_STAGE;
  const barChordRoot = stage.chordRoots[Math.floor(localBeat / 8) % 4];
  audio.playJamGhostTap(barChordRoot);
}

function handleMissedEnemy(enemy: ActiveEnemy): void {
  enemy.resolved = true;
  combo = 0;
  missCount += 1;
  dropEnergy = Math.max(0.35, dropEnergy - 0.28);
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
    <div class="stat-pill"><span>${t('0ms 싱크', 'ZERO SYNC')}</span><strong>${zeroSyncCount}</strong></div>
    <div class="stat-pill"><span>${t('스테이지 / BPM', 'STAGE / BPM')}</span><strong>S${stageReached} · ${maxBpmReached}</strong></div>
    <div class="stat-pill"><span>${t('정확도', 'ACCURACY')}</span><strong>${acc}%</strong></div>
  `;

  setOverlayVisibility();
  updateLanguageTexts();
  void monetization.maybeShowInterstitial();
}

let prevWholeBeatForVisuals = -1;

function drawWorld(simDt: number): void {
  const stage = getStageSpec(currentStageIndex);
  const liveAudioTime = phase === 'playing' ? getHeardAudioTime() : pauseStartedAudioTime;
  const liveBeat =
    phase === 'title'
      ? (performance.now() / 1000) * (stage.bpm / 60)
      : Math.max(0, clock.getBeat(liveAudioTime));
  const beatPhase = liveBeat - Math.floor(liveBeat);
  const wholeBeat = Math.floor(liveBeat);
  const localBeatNow = wholeBeat % BEATS_PER_STAGE;
  const isPreDropVacuum = phase === 'playing' && localBeatNow === 31;

  if (phase === 'playing' && wholeBeat !== prevWholeBeatForVisuals) {
    prevWholeBeatForVisuals = wholeBeat;
    kickPulse = isPreDropVacuum ? 0.25 : 1;
    if (feverBeatsLeft > 0) {
      feverBeatsLeft = Math.max(0, feverBeatsLeft - 1);
      updateHud();
    }
  }
  kickPulse = Math.max(0, kickPulse - simDt * 4.5);
  heroSlashAnim = Math.max(0, heroSlashAnim - simDt * 5.2);
  starSeed += simDt * (clock.getBpm() / 120);

  for (const laneKey of [-1, 0, 1] as const) {
    laneFlash[laneKey] = Math.max(0, laneFlash[laneKey] - simDt * 5.2);
  }
  for (let i = 0; i < recentTimings.length; i++) {
    recentTimings[i].age += simDt;
  }
  if (lastPrecisionHit && lastPrecisionHit.popAnim > 0) {
    lastPrecisionHit.popAnim = Math.max(0, lastPrecisionHit.popAnim - simDt * 4.5);
  }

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
  const cx = viewW * 0.5;
  const hy = viewH * 0.25;
  const strikeY = viewH * 0.72;

  const camZoom = 1 + kickPulse * (0.015 + Math.min(0.025, combo * 0.0005));

  ctx.save();
  ctx.translate(shake.x + cx, shake.y + hy);
  ctx.scale(camZoom, camZoom);
  ctx.translate(-cx, -hy);

  drawStageBackdrop(stage, cx, hy, beatPhase);

  if (isPreDropVacuum) {
    ctx.save();
    ctx.fillStyle = 'rgba(4, 6, 16, 0.45)';
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.restore();
  }

  // Beat-reactive Halo at horizon
  const haloR = Math.min(viewW, viewH) * 0.14 * (1 + kickPulse * 0.24);
  const haloGrad = ctx.createRadialGradient(cx, hy, haloR * 0.1, cx, hy, haloR * 1.65);
  haloGrad.addColorStop(0, stage.primary);
  haloGrad.addColorStop(0.55, `${stage.secondary}88`);
  haloGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(cx, hy, haloR * 1.65, 0, Math.PI * 2);
  ctx.fill();

  // Perspective 3D Highway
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
  ctx.strokeStyle = isPreDropVacuum ? '#fde047' : feverBeatsLeft > 0 ? '#facc15' : stage.primary;
  ctx.stroke();

  if ((combo >= 10 || feverBeatsLeft > 0) && !isPreDropVacuum) {
    drawHighwayEqualizerWings(cx, hy, strikeY, topHalfW, bottomHalfW, stage, beatPhase);
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1.5;
  for (const lane of [-1, 0, 1] as const) {
    const endPos = getTargetScreenPos(lane, 1);
    ctx.beginPath();
    ctx.moveTo(cx + lane * topHalfW * 0.36, hy);
    ctx.lineTo(endPos.x, strikeY);
    ctx.stroke();
  }

  const startBeatBar = Math.floor(liveBeat);
  for (let b = startBeatBar; b <= startBeatBar + LEAD_BEATS + 1; b++) {
    const progress = 1 - (b - liveBeat) / LEAD_BEATS;
    if (progress < 0 || progress > 1.25) continue;
    const eased = Math.pow(progress, 1.12);
    const y = hy + (strikeY - hy) * eased;
    const halfW = topHalfW + (bottomHalfW * ((strikeY - hy) / (viewH - hy)) - topHalfW) * eased;
    ctx.strokeStyle = b % 4 === 0 ? `${stage.primary}99` : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = b % 4 === 0 ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - halfW, y);
    ctx.lineTo(cx + halfW, y);
    ctx.stroke();
  }
  ctx.restore();

  // Pre-Drop Vacuum cue!
  if (isPreDropVacuum) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 22px system-ui, -apple-system, sans-serif';
    ctx.shadowColor = '#fde047';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#fde047';
    ctx.fillText(
      t('⚡ DROP 대기! BEAT 1에 맞춰 치세요!', '⚡ WAIT FOR THE CLUB DROP!'),
      cx,
      viewH * 0.44
    );
    ctx.restore();
  }

  // 3 Dedicated Circular Lane Receptors at strikeY
  const receptorColor = feverBeatsLeft > 0 ? '#facc15' : stage.primary;
  for (const lane of [-1, 0, 1] as const) {
    const rPos = getTargetScreenPos(lane, 1);
    const flash = laneFlash[lane];
    const baseR = 30 + kickPulse * 4 + flash * 8;

    ctx.save();
    ctx.fillStyle = flash > 0.05 ? `${receptorColor}44` : 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.arc(rPos.x, rPos.y, baseR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = flash > 0.1 ? '#ffffff' : receptorColor;
    ctx.lineWidth = flash > 0.1 ? 4.5 : 2.8;
    ctx.beginPath();
    ctx.arc(rPos.x, rPos.y, baseR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(rPos.x, rPos.y, baseR * 0.45, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Glowing Additive Plasma Stream Ribbons connecting consecutive notes (<= 0.55 beats apart)
  const visible = enemies
    .filter((e) => !e.resolved)
    .sort((a, b) => a.targetBeat - b.targetBeat);

  if (visible.length >= 2) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < visible.length - 1; i++) {
      const a = visible[i];
      const b = visible[i + 1];
      const beatGap = b.targetBeat - a.targetBeat;
      if (beatGap <= 0 || beatGap > 0.55) continue;
      const progA = 1 - (a.targetBeat - liveBeat) / a.leadBeats;
      const progB = 1 - (b.targetBeat - liveBeat) / b.leadBeats;
      if (progA < -0.02 || progB > 1.3) continue;
      const posA = getTargetScreenPos(a.lane, Math.max(0.02, progA));
      const posB = getTargetScreenPos(b.lane, Math.max(0.02, progB));

      ctx.strokeStyle = stage.secondary;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(posA.x, posA.y);
      ctx.lineTo(posB.x, posB.y);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(posA.x, posA.y);
      ctx.lineTo(posB.x, posB.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw approaching targets (back-to-front)
  for (let i = visible.length - 1; i >= 0; i--) {
    const e = visible[i];
    const progress = 1 - (e.targetBeat - liveBeat) / e.leadBeats;
    if (progress < -0.05 || progress > 1.35) continue;

    const pos = getTargetScreenPos(e.lane, Math.max(0.02, progress));
    const isDrop = e.kind === 'drop';
    const baseSize = isDrop ? 44 : e.kind === 'heavy' ? 36 : e.kind === 'twin' ? 25 : 29;
    const r = baseSize * pos.scale;
    const color = isDrop
      ? '#fde047'
      : e.kind === 'heavy'
        ? '#facc15'
        : e.kind === 'twin'
          ? stage.secondary
          : stage.primary;

    const beatsAway = Math.max(0, e.targetBeat - liveBeat);
    if (beatsAway <= 2.2) {
      const approachScale = 1 + beatsAway * 0.85;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = Math.max(0.28, 1 - beatsAway * 0.36);
      ctx.lineWidth = isDrop ? 4.5 : 3;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r * approachScale, 0, Math.PI * 2);
      ctx.stroke();
      if (isDrop) {
        ctx.strokeStyle = '#ff2e93';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r * (approachScale * 0.85), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate((liveBeat + e.id) * 0.85);
    ctx.fillStyle = color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = isDrop ? 3.5 : 2.5;
    ctx.beginPath();
    if (isDrop) {
      // 8-point Prismatic Rave Drop Star
      for (let k = 0; k < 16; k++) {
        const ang = (Math.PI * 2 * k) / 16;
        const rad = k % 2 === 0 ? r * 1.15 : r * 0.56;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    } else if (e.kind === 'heavy') {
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

    ctx.fillStyle = '#070914';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawHeroAndSlash(cx, strikeY + 46, stage, kickPulse);

  if (phase === 'playing') {
    drawPrecisionMeter(cx, Math.min(viewH - 30, strikeY + 98));
  }

  juice.drawWorldEffects(ctx);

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

function drawHighwayEqualizerWings(
  cx: number,
  hy: number,
  strikeY: number,
  topHalfW: number,
  bottomHalfW: number,
  stage: StageThemeSpec,
  beatPhase: number
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const count = 9;
  for (let i = 0; i < count; i++) {
    const frac = (i + 0.5) / count;
    const eased = Math.pow(frac, 1.12);
    const y = hy + (strikeY - hy) * eased;
    const edgeHalf = topHalfW + (bottomHalfW * ((strikeY - hy) / (viewH - hy)) - topHalfW) * eased;
    const energy = 0.35 + 0.65 * Math.abs(Math.sin(starSeed * 3.5 + i * 0.9 - beatPhase * Math.PI));
    const len = (14 + 34 * energy) * (0.45 + 0.55 * eased);
    ctx.fillStyle = i % 2 === 0 ? stage.primary : stage.secondary;
    ctx.globalAlpha = 0.45 + 0.35 * kickPulse;
    ctx.fillRect(cx - edgeHalf - len - 6, y - 3, len, 6);
    ctx.fillRect(cx + edgeHalf + 6, y - 3, len, 6);
  }
  ctx.restore();
}

function drawPrecisionMeter(cx: number, barY: number): void {
  const barW = Math.min(260, viewW * 0.72);
  const halfW = barW / 2;

  ctx.save();

  if (lastPrecisionHit) {
    const scale = 1 + lastPrecisionHit.popAnim * 0.48;
    ctx.save();
    ctx.translate(cx, barY - 22);
    ctx.scale(scale, scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 18px "Courier New", monospace';
    ctx.shadowColor = lastPrecisionHit.glow;
    ctx.shadowBlur = 12;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(5, 8, 22, 0.9)';
    const label = `${lastPrecisionHit.tierText}  ${lastPrecisionHit.msText}`;
    ctx.strokeText(label, 0, 0);
    ctx.fillStyle = lastPrecisionHit.color;
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }

  ctx.fillStyle = 'rgba(8, 12, 28, 0.8)';
  ctx.fillRect(cx - halfW, barY - 4, barW, 8);

  const critHalf = (CRITICAL_MS / GREAT_MS) * halfW;
  ctx.fillStyle = 'rgba(0, 245, 212, 0.28)';
  ctx.fillRect(cx - critHalf, barY - 4, critHalf * 2, 8);

  const zeroHalf = (ZERO_SYNC_MS / GREAT_MS) * halfW;
  ctx.fillStyle = 'rgba(253, 224, 71, 0.65)';
  ctx.fillRect(cx - zeroHalf, barY - 5, zeroHalf * 2, 10);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx - 1, barY - 8, 2, 16);

  for (let i = 0; i < recentTimings.length; i++) {
    const tr = recentTimings[i];
    const alpha = Math.max(0.25, 1 - tr.age * 0.22);
    const norm = Math.max(-1, Math.min(1, tr.signedMs / GREAT_MS));
    const px = cx + norm * halfW;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = tr.color;
    ctx.beginPath();
    ctx.arc(px, barY, i === recentTimings.length - 1 ? 5 : 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 0.65;
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('EARLY', cx - halfW, barY + 13);
  ctx.textAlign = 'center';
  ctx.fillText('0ms', cx, barY + 13);
  ctx.textAlign = 'right';
  ctx.fillText('LATE', cx + halfW, barY + 13);

  ctx.restore();
}

function drawStageBackdrop(
  stage: StageThemeSpec,
  cx: number,
  hy: number,
  beatPhase: number
): void {
  ctx.save();
  const folds = stage.symmetryFolds;
  const maxSpan = Math.max(viewW, viewH);

  if (stage.bgStyle === 'grid') {
    ctx.strokeStyle = `${stage.secondary}3a`;
    ctx.lineWidth = 1.5;
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * 24, hy);
      ctx.lineTo(cx + i * 190, viewH);
      ctx.stroke();
    }
  } else if (stage.bgStyle === 'rain') {
    ctx.strokeStyle = `${stage.primary}55`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 40; i++) {
      const rx = (i * 97 + starSeed * 40) % viewW;
      const ry = (i * 151 + starSeed * 450) % viewH;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 8, ry + 36);
      ctx.stroke();
    }
  } else if (stage.bgStyle === 'mandala') {
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(cx, hy);
    for (let ring = 0; ring < 3; ring++) {
      const dir = ring % 2 === 0 ? 1 : -1;
      const r = (95 + ring * 105) * (1 + kickPulse * 0.08);
      ctx.save();
      ctx.rotate(dir * starSeed * (0.28 + ring * 0.12));
      ctx.strokeStyle = ring % 2 === 0 ? `${stage.primary}66` : `${stage.secondary}66`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < folds; i++) {
        const a0 = (Math.PI * 2 * i) / folds;
        const a1 = a0 + Math.PI / folds;
        ctx.moveTo(Math.cos(a0) * r * 0.45, Math.sin(a0) * r * 0.45);
        ctx.quadraticCurveTo(
          Math.cos(a1) * r * 1.15,
          Math.sin(a1) * r * 1.15,
          Math.cos(a0 + (Math.PI * 2) / folds) * r * 0.45,
          Math.sin(a0 + (Math.PI * 2) / folds) * r * 0.45
        );
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  } else if (stage.bgStyle === 'vortex') {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 8; i++) {
      const tNorm = (i / 8 + (1 - beatPhase) * 0.125) % 1;
      const rad = 36 + tNorm * maxSpan * 0.72;
      ctx.save();
      ctx.translate(cx, hy);
      ctx.rotate(starSeed * 0.42 + i * 0.28);
      ctx.strokeStyle = i % 2 === 0 ? `${stage.primary}66` : `${stage.secondary}55`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let k = 0; k < folds; k++) {
        const ang = (Math.PI * 2 * k) / folds;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
  } else if (stage.bgStyle === 'spores') {
    ctx.globalCompositeOperation = 'lighter';
    const pts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 20; i++) {
      const ang = i * 2.399 + starSeed * (i % 2 === 0 ? 0.18 : -0.14);
      const dist = 55 + ((i * 53) % (maxSpan * 0.55));
      const x = cx + Math.cos(ang) * dist;
      const y = hy + Math.sin(ang) * dist;
      pts.push({ x, y });
      ctx.fillStyle = i % 2 === 0 ? `${stage.primary}88` : `${stage.secondary}88`;
      ctx.beginPath();
      ctx.arc(x, y, 4 + kickPulse * 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = `${stage.primary}38`;
    ctx.lineWidth = 1.5;
    for (let i = 0; i < pts.length - 1; i++) {
      if (i % 3 !== 0) continue;
      ctx.beginPath();
      ctx.moveTo(pts[i].x, pts[i].y);
      ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
      ctx.stroke();
    }
  } else if (stage.bgStyle === 'kaleidoscope') {
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(cx, hy);
    ctx.rotate(starSeed * 0.35);
    for (let i = 0; i < folds; i++) {
      const ang = (Math.PI * 2 * i) / folds;
      const rad = 140 + 180 * Math.abs(Math.sin(starSeed * 1.4 + i));
      ctx.save();
      ctx.rotate(ang);
      ctx.strokeStyle = i % 2 === 0 ? `${stage.primary}77` : `${stage.secondary}77`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.lineTo(rad, 38 * Math.sin(starSeed * 2.2));
      ctx.lineTo(rad * 0.65, -34);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
  } else if (stage.bgStyle === 'glitch') {
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = kickPulse > 0.5 ? `${stage.primary}88` : `${stage.secondary}44`;
    ctx.lineWidth = 3;
    for (let i = 0; i < 7; i++) {
      const offset = (i * 90 + starSeed * 320) % viewH;
      ctx.beginPath();
      ctx.moveTo(0, offset);
      ctx.lineTo(cx, offset - 50);
      ctx.lineTo(viewW, offset);
      ctx.stroke();
    }
  } else {
    ctx.globalCompositeOperation = 'lighter';
    const baseHue = Math.floor(starSeed * 95) % 360;
    for (let r = 0; r < 5; r++) {
      const tNorm = (r / 5 + (1 - beatPhase) * 0.2) % 1;
      const rad = 42 + tNorm * maxSpan * 0.7;
      ctx.strokeStyle = `hsla(${(baseHue + r * 55) % 360}, 95%, 62%, 0.45)`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, hy, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let i = 0; i < 36; i++) {
      const ang = (Math.PI * 2 * i) / 36 + starSeed * 0.25;
      const dist = (i * 41 + starSeed * 380) % (maxSpan * 0.72);
      const len = 18 + (dist / maxSpan) * 48;
      ctx.strokeStyle = `hsla(${(baseHue + i * 18) % 360}, 95%, 68%, 0.7)`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * dist, hy + Math.sin(ang) * dist);
      ctx.lineTo(cx + Math.cos(ang) * (dist + len), hy + Math.sin(ang) * (dist + len));
      ctx.stroke();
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

  if (heroSlashAnim > 0.02) {
    const slashCenterX = heroSlashX || cx;
    ctx.save();
    ctx.globalAlpha = heroSlashAnim;
    ctx.strokeStyle = bladeColor;
    ctx.lineWidth = 14 * heroSlashAnim;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const startA = heroSlashDir > 0 ? Math.PI * 1.12 : Math.PI * 1.88;
    const endA = heroSlashDir > 0 ? Math.PI * 1.88 : Math.PI * 1.12;
    ctx.arc(slashCenterX, heroY - 30, 92, Math.min(startA, endA), Math.max(startA, endA));
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5 * heroSlashAnim;
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(cx, heroY - pulse * 5);
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = bladeColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.lineTo(22, 16);
  ctx.lineTo(0, 7);
  ctx.lineTo(-22, 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = stage.secondary;
  ctx.fillRect(-9, -9, 18, 5);
  ctx.restore();
}

function stepGame(): void {
  const now = performance.now();
  const rawDt = Math.min(0.05, (now - lastFrameMs) / 1000);
  lastFrameMs = now;

  const { simDt } = juice.step(rawDt);

  if (phase === 'playing' && audio.isReady) {
    scheduleAudioAndEnemies();

    const offsetSec = getStudioPrefs().audioOffsetMs / 1000;
    const currentAdjustedAudioTime = getHeardAudioTime() - offsetSec;

    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (!e.resolved && (currentAdjustedAudioTime - e.targetTimeSec) * 1000 > GREAT_MS + 12) {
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
  if (
    ev.code === 'Space' ||
    ev.code === 'KeyF' ||
    ev.code === 'KeyJ' ||
    ev.code === 'KeyZ' ||
    ev.code === 'KeyX'
  ) {
    if (phase === 'playing') {
      ev.preventDefault();
      handleSlashInput();
    } else if (phase === 'title' || phase === 'result') {
      ev.preventDefault();
      void startNewRun();
    }
  } else if (ev.code === 'Escape' && (phase === 'playing' || phase === 'paused')) {
    togglePause();
  }
});

function togglePause(): void {
  if (phase === 'playing') {
    pauseStartedAudioTime = getHeardAudioTime();
    phase = 'paused';
    monetization.signalGameplayStop();
  } else if (phase === 'paused') {
    const currentBeatAtPause = clock.getBeat(pauseStartedAudioTime);
    const curBpm = clock.getBpm();
    clock.reset(curBpm, getHeardAudioTime() - currentBeatAtPause * (60 / curBpm));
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
    const liveBeatNow = clock.getBeat(pauseStartedAudioTime);
    const curBpm = clock.getBpm();
    clock.reset(curBpm, getHeardAudioTime() - liveBeatNow * (60 / curBpm));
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
      subtitle: lang === 'ko' ? '클럽 드랍 리듬 액션 슬래셔' : 'CLUB DROP RHYTHM SLASHER',
      theme: 'cyber',
      accentColor: stageSpec.primary,
      secondaryColor: stageSpec.secondary,
      score: Math.floor(score),
      rank,
      stats: [
        { label: lang === 'ko' ? '최대 콤보' : 'MAX COMBO', value: `${maxCombo}` },
        { label: lang === 'ko' ? '0ms 싱크' : 'ZERO SYNC', value: `${zeroSyncCount}` },
        { label: lang === 'ko' ? '최고 BPM' : 'PEAK BPM', value: `${maxBpmReached}` },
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
