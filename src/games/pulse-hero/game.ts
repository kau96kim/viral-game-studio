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
  getLeadNoteAtStep,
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
const RUN_START_COUNTIN_BEATS = 4;
const LEAD_BEATS = 2.5;
const ZERO_SYNC_MS = 15;
const CRITICAL_MS = 35;
const PERFECT_MS = 68;
const GREAT_MS = 132;
const EARLY_PENALTY_MS = 235;
const MAX_SHIELDS = 5;
const MICRO_STAGGER_PX = 18;
const UI_FONT = "'Inter', 'Pretendard', system-ui, -apple-system, sans-serif";
const MONO_FONT = "'JetBrains Mono', ui-monospace, 'SFMono-Regular', monospace";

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
let nextSpawnWholeBeat = RUN_START_COUNTIN_BEATS;
let lastScheduledMusicDrop = -1;
let enemyIdCounter = 1;
let enemies: ActiveEnemy[] = [];
let prevBassMidi = 33;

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
let heroSlashDual = false;
let kickPulse = 0;
let railFlash = 0;
let dropBannerTimer = 0;
let starSeed = 0;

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
let prevWholeBeatForVisuals = -1;

const rivalChallenge: ChallengePayload | null = (() => {
  const decoded = decodeChallengePayload(window.location.search);
  return decoded && decoded.g === GAME_ID ? decoded : null;
})();

function getHeardAudioTime(): number {
  return Math.max(0, audio.currentTime - audio.getOutputLatencySec());
}

function getSyncedAudioTime(): number {
  const offsetSec = getStudioPrefs().audioOffsetMs / 1000;
  return Math.max(0, getHeardAudioTime() - offsetSec);
}

function getRailGeometry(): {
  cx: number;
  trackTopY: number;
  strikeY: number;
  railHalfW: number;
} {
  return {
    cx: viewW * 0.5,
    trackTopY: Math.max(84, viewH * 0.13),
    strikeY: Math.round(viewH * 0.74),
    railHalfW: Math.min(118, viewW * 0.28)
  };
}

/**
 * 100% linear constant-speed vertical note mapping along the centered arcade rail.
 */
function getNoteScreenY(progress: number): number {
  const { trackTopY, strikeY } = getRailGeometry();
  return trackTopY + (strikeY - trackTopY) * progress;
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
  muteBtn.textContent = audio.isMuted() ? 'AUDIO: OFF' : 'AUDIO: ON';

  document.querySelectorAll<HTMLElement>('[data-ko]').forEach((el) => {
    const val = lang === 'ko' ? el.dataset.ko : el.dataset.en;
    if (val !== undefined) el.textContent = val;
  });

  const stats = getGameStats(GAME_ID);
  titleBestEl.textContent =
    stats.bestScore > 0
      ? t(
          `BEST SCORE // ${stats.bestScore.toLocaleString('en-US')} (${stats.lastRank})`,
          `BEST SCORE // ${stats.bestScore.toLocaleString('en-US')} (${stats.lastRank})`
        )
      : t('NO RECORD YET // SET THE FIRST DROP', 'NO RECORD YET // SET THE FIRST DROP');

  if (rivalChallenge) {
    titleRivalBanner.hidden = false;
    titleRivalBanner.textContent = t(
      `CHALLENGE // TARGET SCORE ${rivalChallenge.s.toLocaleString('en-US')} (${rivalChallenge.r})`,
      `CHALLENGE // TARGET ${rivalChallenge.s.toLocaleString('en-US')} (${rivalChallenge.r})`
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
  multEl.style.color = feverBeatsLeft > 0 ? '#fde047' : stageSpec.primary;

  stageBadgeEl.textContent = `${stageSpec.codeName} · ${stageSpec.subgenreLabel}`;
  bpmBadgeEl.textContent = `${clock.getBpm()} BPM`;
  bpmBadgeEl.style.borderColor = stageSpec.primary;

  let shieldHtml = '';
  for (let i = 0; i < MAX_SHIELDS; i++) {
    shieldHtml += `<span class="shield-seg${i < shields ? ' active' : ''}"></span>`;
  }
  shieldsEl.innerHTML = shieldHtml;
  shieldsEl.classList.toggle('low', shields <= 1);

  const feverPct = feverBeatsLeft > 0 ? (feverBeatsLeft / 16) * 100 : feverCharge;
  feverFillEl.style.width = `${Math.max(0, Math.min(100, feverPct)).toFixed(0)}%`;
  feverFillEl.style.background =
    feverBeatsLeft > 0
      ? 'linear-gradient(90deg, #fde047, #ff2a5f, #00f0ff)'
      : `linear-gradient(90deg, ${stageSpec.secondary}, ${stageSpec.primary})`;

  if (rivalChallenge) {
    rivalBoxEl.hidden = false;
    const pct = Math.min(100, (score / Math.max(1, rivalChallenge.s)) * 100);
    rivalFillEl.style.width = `${pct.toFixed(1)}%`;
    const beaten = score >= rivalChallenge.s;
    rivalLabelEl.textContent = beaten
      ? 'RIVAL OVERTAKEN'
      : `TARGET ${rivalChallenge.s.toLocaleString('en-US')}`;
  }
}

function triggerStageBanner(stage: StageThemeSpec): void {
  dropSubEl.textContent = `${stage.codeName} · ${stage.bpm} BPM · ${stage.subgenreLabel}`;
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
  audio.setBuildHighpass(20, audio.currentTime);
  audio.setDelayTempo(stage0.bpm);

  nextStep16th = 0;
  nextSpawnWholeBeat = RUN_START_COUNTIN_BEATS;
  lastScheduledMusicDrop = -1;
  prevWholeBeatForVisuals = -1;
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
  heroSlashDual = false;
  kickPulse = 1;
  railFlash = 0;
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
    const beatDurSec = 60 / clock.getBpm();
    const stepDurSec = beatDurSec * 0.25;

    // 1) Spawn approaching targets including 16th-note subdivisions (0, 0.25, 0.5, 0.75)
    while (nextSpawnWholeBeat <= wholeBeat + Math.ceil(LEAD_BEATS) + 1) {
      const spawnMusicBeat = nextSpawnWholeBeat - RUN_START_COUNTIN_BEATS;
      if (spawnMusicBeat >= 0) {
        const spawnStageIdx = Math.floor(spawnMusicBeat / BEATS_PER_STAGE);
        const spawnLocalBeat = spawnMusicBeat % BEATS_PER_STAGE;
        const spawns = getEnemyEventsForBeat(spawnStageIdx, spawnLocalBeat);
        for (let i = 0; i < spawns.length; i++) {
          const sp = spawns[i];
          const targetBeat = nextSpawnWholeBeat + sp.offsetInBeat;
          enemies.push({
            id: enemyIdCounter++,
            targetBeat,
            spawnBeat: targetBeat - LEAD_BEATS,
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
      nextSpawnWholeBeat += 1;
    }

    // 2) Run-Start 4-Beat Count-In (Beats 0..3 -> First Stage Hit on Beat 4)
    const musicBeat = wholeBeat - RUN_START_COUNTIN_BEATS;
    if (musicBeat < 0) {
      if (stepInBeat === 0) {
        audio.playCountInTick(stepAudioSec, wholeBeat === RUN_START_COUNTIN_BEATS - 1);
        audio.playClubKick(stepAudioSec, beatDurSec, 0.72);
      } else if (stepInBeat === 2) {
        audio.playHat(stepAudioSec, false, 0.14);
      }
      nextStep16th += 1;
      continue;
    }

    const stageIdx = Math.floor(musicBeat / BEATS_PER_STAGE);
    const stage = getStageSpec(stageIdx);
    const localBeat = musicBeat % BEATS_PER_STAGE;
    const barChordRoot = stage.chordRoots[Math.floor(localBeat / 8) % 4];

    // Stage transition & BPM shift at exact beat boundary (musicBeat 32, 64, 96...)
    if (stepInBeat === 0 && musicBeat > 0 && localBeat === 0 && musicBeat !== lastScheduledMusicDrop) {
      lastScheduledMusicDrop = musicBeat;
      if (stage.bpm !== clock.getBpm()) {
        clock.setBpmAtBeat(stage.bpm, wholeBeat);
        audio.setDelayTempo(stage.bpm);
        for (let i = 0; i < enemies.length; i++) {
          if (!enemies[i].resolved && enemies[i].targetBeat >= wholeBeat) {
            enemies[i].targetTimeSec = clock.getTimeForBeat(enemies[i].targetBeat);
          }
        }
      }
    }

    // PRE-DROP VACUUM ON BEAT 31
    if (localBeat === 31) {
      if (stepInBeat === 0) {
        audio.playPreDropVacuumCue(stepAudioSec, beatDurSec);
      }
      nextStep16th += 1;
      continue;
    }

    // DJ Booth Highpass Sweep during Bar 3 Build-up (beats 24..30) -> SLAM open on Beat 0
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

    const swingSec = stepInBeat === 1 || stepInBeat === 3 ? stage.swingMs / 1000 : 0;
    const grooveAudioSec = stepAudioSec + swingSec;

    // A) Drums, Claps, Crash & Ghost Rim Percussion
    if (stepInBeat === 0) {
      const dropPunch = localBeat === 0 ? 1.18 : isFever ? 1.12 : 1.0;
      if (localBeat === 0) {
        audio.playCrash(stepAudioSec, 0.28);
        audio.playClubChordStab(stepAudioSec, barChordRoot + 12, 0.18, 0.11);
      }
      if (isPsyKickMode) {
        audio.playPsyKick(stepAudioSec, dropPunch, beatDurSec);
      } else {
        audio.playClubKick(stepAudioSec, beatDurSec, dropPunch);
      }
      if (localBeat % 2 === 1) {
        audio.playClap(stepAudioSec, 0.3);
      }
      if (localBeat === 28) {
        audio.playRiserSweep(stepAudioSec, beatDurSec * 2.85);
      }
    } else if (stepInBeat === 2) {
      audio.playHat(grooveAudioSec, true, 0.2);
      if (stageIdx >= 3 && localBeat % 8 === 7) {
        audio.playPsyZap(grooveAudioSec, localBeat % 16 === 15, (localBeat % 3 - 1) * 0.5, 0.11);
      }
    } else {
      audio.playHat(grooveAudioSec, false, 0.09);
      if (stepInBeat === 3 && localBeat % 2 === 0 && localBeat < 24) {
        audio.playRimPerc(
          grooveAudioSec,
          560 + (localBeat % 4) * 75,
          localBeat % 4 === 0 ? -0.45 : 0.45,
          0.09
        );
      }
    }

    // Snare roll during build (beats 26..30)
    if (localBeat >= 26 && localBeat <= 30 && (localBeat < 29 ? stepInBeat % 2 === 0 : true)) {
      const intensity = 0.42 + ((localBeat - 26) * 4 + stepInBeat) / 28;
      audio.playSnareRollHit(stepAudioSec, intensity);
    }

    // B) Sidechain-Pumped Club Bassline
    const bassMidi = stage.bassNotes[nextStep16th % stage.bassNotes.length];
    const cutoff = (stage.cutoffBase + (isFever ? 480 : 0)) * (0.72 + dropEnergy * 0.28);

    if (stage.bassMode === 'maup_glide') {
      if (stepInBeat === 2 || stepInBeat === 3 || (stepInBeat === 1 && localBeat % 4 === 2)) {
        audio.playMauPBass(grooveAudioSec, bassMidi, prevBassMidi, stepDurSec * 1.15, cutoff, stepInBeat === 2);
        prevBassMidi = bassMidi;
      }
    } else if (stage.bassMode === 'boris_minimal') {
      if (stepInBeat === 1 || stepInBeat === 2 || stepInBeat === 3) {
        audio.playBorisBass(stepAudioSec, bassMidi, stepDurSec * 0.85, cutoff, stepInBeat === 2);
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

    // C) 100% Clock-Locked Catchy Sequenced Lead Hook (1:1 matched to chart notes)
    const leadNote = getLeadNoteAtStep(stage, localBeat, stepInBeat);
    const stereoPan = Math.sin(nextStep16th * 0.55) * 0.25;
    if (leadNote) {
      const pitch = leadNote.midi + (isFever && leadNote.midi <= 69 ? 12 : 0);
      audio.playSequencedLead(
        stepAudioSec,
        pitch,
        stepDurSec * leadNote.holdSteps * 0.92,
        stage.leadVoice,
        cutoff,
        leadNote.accent,
        stereoPan,
        0.18
      );
    } else if (stageIdx >= 4 && nextStep16th % 4 === 2 && localBeat < 24) {
      const arpMidi = stage.arpNotes[nextStep16th % stage.arpNotes.length];
      audio.playPsyFMLead(
        stepAudioSec,
        arpMidi + (isFever ? 12 : 0),
        stepDurSec * 0.8,
        cutoff + 420,
        stage.fmRatio,
        210 + stageIdx * 16,
        stereoPan * 1.8,
        0.045
      );
    }

    // D) Sidechained offbeat chord stabs gluing harmony to bass
    if (stepInBeat === 2 && localBeat % 2 === 0 && localBeat < 24) {
      audio.playClubChordStab(grooveAudioSec, barChordRoot + 12, 0.14, 0.068);
    }

    nextStep16th += 1;
  }

  // Sync visual stage theme with live synced music beat
  const liveBeat = Math.max(0, clock.getBeat(getSyncedAudioTime()));
  const musicBeatNow = Math.max(0, liveBeat - RUN_START_COUNTIN_BEATS);
  const liveStageIdx = Math.floor(musicBeatNow / BEATS_PER_STAGE);
  if (liveStageIdx !== currentStageIndex) {
    currentStageIndex = liveStageIdx;
    const spec = getStageSpec(currentStageIndex);
    maxBpmReached = Math.max(maxBpmReached, spec.bpm);
    triggerStageBanner(spec);
    const { cx, strikeY } = getRailGeometry();
    juice.addFlash(spec.primary, 0.3, 2.2);
    juice.addShake(14, 260, 0, 1);
    juice.spawnPsyBurst(
      cx,
      strikeY,
      6,
      Math.max(viewW, viewH) * 0.65,
      spec.primary,
      spec.secondary,
      liveStageIdx * 0.4
    );
    juice.spawnRing(cx, strikeY, Math.max(viewW, viewH) * 0.5, spec.primary, 5, 0.5);
    updateHud();
  }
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
  heroSlashDual = false;

  const inputAudioTime = getSyncedAudioTime();
  const pending = enemies
    .filter((e) => !e.resolved)
    .sort((a, b) => a.targetBeat - b.targetBeat);

  let bestEnemy: ActiveEnemy | null = null;
  let bestSignedMs = 0;
  let bestAbsMs = Infinity;

  for (let i = 0; i < pending.length; i++) {
    const e = pending[i];
    const signedMs = (inputAudioTime - e.targetTimeSec) * 1000;
    const absMs = Math.abs(signedMs);
    if (absMs <= GREAT_MS) {
      bestEnemy = e;
      bestSignedMs = signedMs;
      bestAbsMs = absMs;
      break;
    }
  }

  const stage = getStageSpec(currentStageIndex);
  const { cx, strikeY } = getRailGeometry();

  if (bestEnemy) {
    bestEnemy.resolved = true;
    const isDrop = bestEnemy.kind === 'drop';
    const isHeavy = bestEnemy.kind === 'heavy';
    const isZeroSync = bestAbsMs <= ZERO_SYNC_MS;
    const isCritical = !isZeroSync && bestAbsMs <= CRITICAL_MS;
    const isPerfect = !isZeroSync && !isCritical && bestAbsMs <= PERFECT_MS;

    heroSlashDual = isHeavy || isDrop;
    combo += 1;
    maxCombo = Math.max(maxCombo, combo);
    dropEnergy = 1.0;
    railFlash = 1.0;

    if (isZeroSync) {
      zeroSyncCount += 1;
      perfectCount += 1;
    } else if (isCritical || isPerfect) {
      perfectCount += 1;
    } else {
      greatCount += 1;
    }

    // Tactile zero-melody percussive & saber-slice transient SFX!
    audio.playArcadeHitSfx({
      kind: bestEnemy.kind,
      absDeltaMs: bestAbsMs,
      fever: feverBeatsLeft > 0,
      pan: bestEnemy.lane * 0.25
    });

    const hitX = cx + bestEnemy.lane * MICRO_STAGGER_PX;

    if (combo > 0 && combo % 25 === 0 && shields < MAX_SHIELDS) {
      shields += 1;
      juice.spawnPopup(cx, strikeY - 72, '+1 SHIELD', '#00f0ff', 0.95);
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
        juice.addFlash('#fde047', 0.35, 2.5);
        juice.spawnPsyBurst(
          cx,
          viewH * 0.5,
          6,
          Math.max(viewW, viewH) * 0.85,
          '#fde047',
          '#ff2a5f',
          0.35
        );
        juice.spawnPopup(cx, viewH * 0.44, 'FEVER OVERDRIVE', '#fde047', 1.35, '2X SCORE', '#fde047');
      }
    }

    const mult = getMultiplier();
    const basePts = isDrop
      ? 1000
      : (isZeroSync ? 450 : isCritical ? 375 : isPerfect ? 300 : 160) * (isHeavy ? 1.5 : 1);
    score += Math.round(basePts * mult);

    const msText = formatMsText(bestSignedMs);
    const dirLabel = bestSignedMs < 0 ? 'EARLY' : 'LATE';
    const noteAccent =
      bestEnemy.kind === 'twin' ? '#00f0ff' : bestEnemy.kind === 'drone' ? '#ff2a5f' : '#fde047';

    if (isDrop) {
      const tierColor = '#fde047';
      recentTimings.push({ signedMs: bestSignedMs, color: tierColor, age: 0 });
      lastPrecisionHit = {
        msText,
        tierText: 'CLUB DROP',
        color: tierColor,
        glow: stage.primary,
        popAnim: 1
      };

      juice.addHitstop(46);
      juice.addShake(20, 260, 0, 1);
      juice.addChromatic(1.5);
      juice.addFlash('#ffffff', 0.38, 3.8);
      juice.spawnPsyBurst(
        hitX,
        strikeY,
        8,
        Math.max(viewW, viewH) * 0.72,
        '#fde047',
        stage.primary,
        clock.getBeat(getSyncedAudioTime())
      );
      juice.spawnRing(hitX, strikeY, 240, '#fde047', 6, 0.46);
      juice.spawnRing(hitX, strikeY, 170, stage.primary, 4, 0.36);
      juice.spawnBurst(hitX, strikeY, 24, ['#fde047', stage.primary, '#00f0ff', '#ffffff'], {
        speed: 540,
        size: 7.5,
        shape: 'shard',
        gravity: 150,
        life: 0.54
      });
      juice.spawnPopup(
        cx,
        strikeY - 38,
        'CLUB DROP',
        '#fde047',
        1.42,
        `${msText} · +${Math.round(basePts * mult)}`,
        stage.primary
      );
      juice.vibrate([28, 16, 36]);
    } else if (isZeroSync) {
      const tierColor = '#fde047';
      recentTimings.push({ signedMs: bestSignedMs, color: tierColor, age: 0 });
      lastPrecisionHit = {
        msText,
        tierText: Math.round(bestSignedMs) === 0 ? 'ZERO 0ms' : 'ZERO SYNC',
        color: tierColor,
        glow: tierColor,
        popAnim: 1
      };

      juice.addHitstop(isHeavy ? 42 : 30);
      juice.addShake(isHeavy ? 16 : 12, 200, 0, 1);
      juice.addChromatic(1.25);
      juice.addFlash('#fde047', 0.24, 5.0);
      juice.spawnPsyBurst(
        hitX,
        strikeY,
        isHeavy ? 6 : 4,
        isHeavy ? 310 : 240,
        '#fde047',
        noteAccent,
        clock.getBeat(getSyncedAudioTime())
      );
      juice.spawnRing(hitX, strikeY, 170, '#fde047', 5, 0.36);
      juice.spawnRing(hitX, strikeY, 120, '#ffffff', 3, 0.3);
      juice.spawnBurst(hitX, strikeY, 16, ['#fde047', '#ffffff', noteAccent], {
        speed: 480,
        size: 6.5,
        shape: 'shard',
        gravity: 160,
        life: 0.44
      });
      juice.spawnBurst(hitX, strikeY, 12, [noteAccent, stage.secondary, '#ffffff'], {
        speed: 520,
        size: 4.5,
        shape: 'spark',
        gravity: 220
      });
      juice.spawnPopup(
        cx,
        strikeY - 34,
        Math.round(bestSignedMs) === 0 ? 'ZERO 0ms' : 'ZERO SYNC',
        '#fde047',
        1.32,
        msText,
        '#fde047'
      );
      juice.vibrate([20, 18, 28]);
    } else if (isCritical) {
      const tierColor = '#00f0ff';
      recentTimings.push({ signedMs: bestSignedMs, color: tierColor, age: 0 });
      lastPrecisionHit = {
        msText,
        tierText: 'CRITICAL',
        color: tierColor,
        glow: noteAccent,
        popAnim: 1
      };

      juice.addHitstop(isHeavy ? 34 : 22);
      juice.addShake(isHeavy ? 12 : 9, 165, 0, 1);
      juice.addChromatic(0.85);
      juice.addFlash(noteAccent, 0.14, 5.4);
      if (isHeavy) {
        juice.spawnPsyBurst(hitX, strikeY, 4, 230, noteAccent, stage.secondary, 0.3);
      } else {
        juice.spawnBeam(hitX, strikeY, -0.35 * heroSlashDir, 220, 10, noteAccent, 0.24);
      }
      juice.spawnRing(hitX, strikeY, 140, noteAccent, 4, 0.32);
      juice.spawnBurst(hitX, strikeY, 12, [noteAccent, '#ffffff'], {
        speed: 390,
        size: 5.5,
        shape: 'shard',
        gravity: 190
      });
      juice.spawnPopup(cx, strikeY - 28, 'CRITICAL', '#00f0ff', 1.15, msText, noteAccent);
      juice.vibrate(20);
    } else if (isPerfect) {
      const tierColor = '#f8fafc';
      recentTimings.push({ signedMs: bestSignedMs, color: tierColor, age: 0 });
      lastPrecisionHit = {
        msText,
        tierText: isHeavy ? 'HEAVY PERFECT' : 'PERFECT',
        color: tierColor,
        glow: noteAccent,
        popAnim: 1
      };

      juice.addHitstop(isHeavy ? 24 : 14);
      juice.addShake(7.5, 140, 0, 0.8);
      if (isHeavy) {
        juice.spawnPsyBurst(hitX, strikeY, 4, 200, '#fde047', noteAccent, 0.2);
      }
      juice.spawnRing(hitX, strikeY, 102, noteAccent, 3.5, 0.28);
      juice.spawnBurst(hitX, strikeY, 12, [noteAccent, stage.secondary, '#ffffff'], {
        speed: 320,
        size: 4.5,
        gravity: 230
      });
      juice.spawnPopup(
        cx,
        strikeY - 24,
        isHeavy ? 'HEAVY PERFECT' : 'PERFECT',
        '#f8fafc',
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

      juice.addShake(4.5, 100, 0, 0.5);
      juice.spawnRing(hitX, strikeY, 80, stage.secondary, 2.5, 0.24);
      juice.spawnBurst(hitX, strikeY, 8, [stage.secondary, '#ffffff'], {
        speed: 220,
        size: 3.5
      });
      juice.spawnPopup(cx, strikeY - 20, 'GREAT', stage.secondary, 0.92, `${msText} ${dirLabel}`);
      juice.vibrate(9);
    }

    if (recentTimings.length > 6) {
      recentTimings.shift();
    }

    updateHud();
    return;
  }

  const earliest = pending[0];
  if (earliest) {
    const signedMs = (inputAudioTime - earliest.targetTimeSec) * 1000;
    if (signedMs < -GREAT_MS && signedMs >= -EARLY_PENALTY_MS) {
      combo = 0;
      missCount += 1;
      dropEnergy = Math.max(0.35, dropEnergy - 0.18);
      audio.playRhythmMissSfx('early');
      juice.addShake(7, 130, 0, 1);
      juice.spawnPopup(cx, strikeY - 28, 'EARLY', '#fb923c', 0.92, formatMsText(signedMs));
      lastPrecisionHit = {
        msText: formatMsText(signedMs),
        tierText: 'EARLY',
        color: '#fb923c',
        glow: '#fb923c',
        popAnim: 1
      };
      updateHud();
      return;
    }
  }

  audio.playGhostStickTap();
}

function handleMissedEnemy(enemy: ActiveEnemy): void {
  enemy.resolved = true;
  combo = 0;
  missCount += 1;
  dropEnergy = Math.max(0.35, dropEnergy - 0.28);
  shields = Math.max(0, shields - 1);
  audio.playRhythmMissSfx('miss');
  juice.addShake(15, 240, 0, 1);
  juice.addFlash('#ff2a5f', 0.3, 3.2);
  juice.addChromatic(1.1);
  const { cx, strikeY } = getRailGeometry();
  juice.spawnPopup(cx, strikeY - 22, 'MISS', '#fb7185', 1.05);
  juice.vibrate([35, 30, 35]);
  updateHud();

  if (shields <= 0) {
    triggerRunDown();
  }
}

function triggerRunDown(): void {
  pauseStartedAudioTime = getSyncedAudioTime();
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
    <div class="stat-pill"><span>${t('MAX COMBO', 'MAX COMBO')}</span><strong>${maxCombo}</strong></div>
    <div class="stat-pill"><span>${t('ZERO SYNC', 'ZERO SYNC')}</span><strong>${zeroSyncCount}</strong></div>
    <div class="stat-pill"><span>${t('STAGE / BPM', 'STAGE / BPM')}</span><strong>S${stageReached} · ${maxBpmReached}</strong></div>
    <div class="stat-pill"><span>${t('ACCURACY', 'ACCURACY')}</span><strong>${acc}%</strong></div>
  `;

  setOverlayVisibility();
  updateLanguageTexts();
  void monetization.maybeShowInterstitial();
}

function drawWorld(simDt: number): void {
  const stage = getStageSpec(currentStageIndex);
  const liveSyncedTime = phase === 'playing' ? getSyncedAudioTime() : pauseStartedAudioTime;
  const liveBeat =
    phase === 'title'
      ? (performance.now() / 1000) * (stage.bpm / 60)
      : Math.max(0, clock.getBeat(liveSyncedTime));
  const beatPhase = liveBeat - Math.floor(liveBeat);
  const wholeBeat = Math.floor(liveBeat);
  const musicBeatNow = liveBeat - RUN_START_COUNTIN_BEATS;
  const wholeMusicBeat = Math.floor(musicBeatNow);
  const localBeatNow = wholeMusicBeat >= 0 ? wholeMusicBeat % BEATS_PER_STAGE : -1;
  const isPreDropVacuum = phase === 'playing' && localBeatNow === 31;

  if (phase === 'playing' && wholeBeat !== prevWholeBeatForVisuals) {
    prevWholeBeatForVisuals = wholeBeat;
    kickPulse = isPreDropVacuum ? 0.18 : 1;
    if (feverBeatsLeft > 0) {
      feverBeatsLeft = Math.max(0, feverBeatsLeft - 1);
      updateHud();
    }
  }
  kickPulse = Math.max(0, kickPulse - simDt * 4.5);
  railFlash = Math.max(0, railFlash - simDt * 5.8);
  heroSlashAnim = Math.max(0, heroSlashAnim - simDt * 6.2);
  starSeed += simDt * (clock.getBpm() / 120);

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

  // Pitch-black minimalist architectural void background
  const bg = ctx.createLinearGradient(0, 0, 0, viewH);
  bg.addColorStop(0, stage.bgTop);
  bg.addColorStop(1, stage.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, viewW, viewH);

  const shake = juice.getShakeOffset();
  const { cx, trackTopY, strikeY, railHalfW } = getRailGeometry();
  const hy = viewH * 0.25;
  const camZoom = 1 + kickPulse * (0.012 + Math.min(0.018, combo * 0.0003));

  // 1) Minimalist architectural environment inside gentle backdrop zoom
  ctx.save();
  ctx.translate(shake.x + cx, shake.y + hy);
  ctx.scale(camZoom, camZoom);
  ctx.translate(-cx, -hy);
  drawStageBackdrop(stage, cx, hy, beatPhase, wholeBeat, isPreDropVacuum);
  ctx.restore();

  // 2) Obsidian Constant-Velocity Rhythm Rail & Twin-Saber Reticle (100% locked!)
  ctx.save();
  ctx.translate(shake.x, shake.y);

  if (isPreDropVacuum) {
    ctx.save();
    ctx.fillStyle = 'rgba(4, 5, 8, 0.56)';
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.restore();
  }

  const railColor = isPreDropVacuum ? '#fde047' : feverBeatsLeft > 0 ? '#fde047' : stage.primary;

  // Obsidian rail lane + subtle center guide + razor-thin 1.5px glowing side rails
  ctx.save();
  const railGrad = ctx.createLinearGradient(0, trackTopY, 0, viewH);
  railGrad.addColorStop(0, 'rgba(4, 5, 10, 0.55)');
  railGrad.addColorStop(0.14, 'rgba(4, 5, 10, 0.94)');
  railGrad.addColorStop(1, 'rgba(4, 5, 10, 0.98)');
  ctx.fillStyle = railGrad;
  ctx.fillRect(cx - railHalfW, trackTopY, railHalfW * 2, viewH - trackTopY);

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, trackTopY);
  ctx.lineTo(cx, strikeY);
  ctx.stroke();

  ctx.shadowColor = railColor;
  ctx.shadowBlur = 10;
  ctx.strokeStyle = railColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - railHalfW, trackTopY);
  ctx.lineTo(cx - railHalfW, viewH);
  ctx.moveTo(cx + railHalfW, trackTopY);
  ctx.lineTo(cx + railHalfW, viewH);
  ctx.stroke();
  ctx.restore();

  // Beat, 8th, and 16th Subdivision Grid Markers
  const startBeatBar = Math.floor(liveBeat);
  const endBeatBar = Math.ceil(liveBeat + LEAD_BEATS);
  for (let b = startBeatBar; b <= endBeatBar; b++) {
    const progress = 1 - (b - liveBeat) / LEAD_BEATS;
    if (progress >= 0.02 && progress <= 1.15) {
      const y = getNoteScreenY(progress);
      const isMeasureStart =
        b >= RUN_START_COUNTIN_BEATS && (b - RUN_START_COUNTIN_BEATS) % 4 === 0;
      ctx.strokeStyle = isMeasureStart ? `${stage.primary}aa` : 'rgba(248, 250, 252, 0.14)';
      ctx.lineWidth = isMeasureStart ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(cx - railHalfW + 3, y);
      ctx.lineTo(cx + railHalfW - 3, y);
      ctx.stroke();
    }

    // 0.5 beat 8px inner ticks
    const pHalf = 1 - (b + 0.5 - liveBeat) / LEAD_BEATS;
    if (pHalf >= 0.04 && pHalf <= 1.1) {
      const yHalf = getNoteScreenY(pHalf);
      ctx.strokeStyle = `${stage.secondary}88`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - railHalfW + 2, yHalf);
      ctx.lineTo(cx - railHalfW + 10, yHalf);
      ctx.moveTo(cx + railHalfW - 10, yHalf);
      ctx.lineTo(cx + railHalfW - 2, yHalf);
      ctx.stroke();
    }

    // 0.25 & 0.75 micro-ticks (4px) for reading 16th & Tresillo bursts cleanly
    for (const q of [0.25, 0.75]) {
      const pq = 1 - (b + q - liveBeat) / LEAD_BEATS;
      if (pq >= 0.04 && pq <= 1.1) {
        const yq = getNoteScreenY(pq);
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.25)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - railHalfW + 2, yq);
        ctx.lineTo(cx - railHalfW + 6, yq);
        ctx.moveTo(cx + railHalfW - 6, yq);
        ctx.lineTo(cx + railHalfW - 2, yq);
        ctx.stroke();
      }
    }
  }

  // Rock-Solid 4096 / Beat Saber Geometric Judge Reticle at (cx, strikeY)
  const receptorColor = feverBeatsLeft > 0 ? '#fde047' : stage.primary;
  ctx.save();
  ctx.strokeStyle = railFlash > 0.12 ? '#ffffff' : `${receptorColor}dd`;
  ctx.lineWidth = 2 + railFlash * 3;
  ctx.shadowColor = receptorColor;
  ctx.shadowBlur = 10 + railFlash * 10;
  ctx.beginPath();
  ctx.moveTo(cx - railHalfW, strikeY);
  ctx.lineTo(cx + railHalfW, strikeY);
  ctx.stroke();
  ctx.restore();

  // Beat-contracting outer diamond crosshair
  const diamondSize = 24 + (1 - beatPhase) * 12;
  ctx.save();
  ctx.translate(cx, strikeY);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = beatPhase < 0.14 ? '#ffffff' : `${receptorColor}55`;
  ctx.lineWidth = beatPhase < 0.14 ? 2 : 1.2;
  ctx.strokeRect(-diamondSize, -diamondSize, diamondSize * 2, diamondSize * 2);
  ctx.restore();

  // Inner circular receptor reticle
  const recR = 28 + railFlash * 5;
  ctx.save();
  ctx.fillStyle = railFlash > 0.08 ? `${receptorColor}38` : 'rgba(4, 5, 10, 0.8)';
  ctx.beginPath();
  ctx.arc(cx, strikeY, recR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = railFlash > 0.1 ? '#ffffff' : receptorColor;
  ctx.lineWidth = railFlash > 0.1 ? 3.5 : 2;
  ctx.beginPath();
  ctx.arc(cx, strikeY, recR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx, strikeY, 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Vector Motion Trails connecting rapid <= 0.55-beat note bursts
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
      if (progA < -0.02 || progB > 1.2) continue;
      const xA = cx + a.lane * MICRO_STAGGER_PX;
      const yA = getNoteScreenY(Math.max(0, progA));
      const xB = cx + b.lane * MICRO_STAGGER_PX;
      const yB = getNoteScreenY(Math.max(0, progB));

      ctx.strokeStyle = stage.secondary;
      ctx.globalAlpha = 0.52;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(xA, yA);
      ctx.lineTo(xB, yB);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(xA, yA);
      ctx.lineTo(xB, yB);
      ctx.stroke();
    }
    ctx.restore();
  }

  // High-Contrast Vector Notes (constant velocity, micro-staggered ±18px)
  for (let i = visible.length - 1; i >= 0; i--) {
    const e = visible[i];
    const progress = 1 - (e.targetBeat - liveBeat) / e.leadBeats;
    if (progress < -0.04 || progress > 1.25) continue;

    const noteX = cx + e.lane * MICRO_STAGGER_PX;
    const y = getNoteScreenY(progress);
    const enterAlpha = progress < 0.14 ? Math.max(0, (progress + 0.04) / 0.18) : 1;
    const isDrop = e.kind === 'drop';
    const isHeavy = e.kind === 'heavy';
    const isTwin = e.kind === 'twin';

    ctx.save();
    ctx.globalAlpha = enterAlpha;

    if (isDrop) {
      // Full-Rail Stark White + Accent DROP GATE BAR
      const w = railHalfW * 1.96;
      const h = 24;
      ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
      ctx.fillRect(cx - w / 2, y - h / 2, w, h);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(cx - w / 2, y - h / 2, w, h);

      // Center expanding diamond core
      ctx.translate(cx, y);
      ctx.rotate(liveBeat * 1.2);
      ctx.fillStyle = '#ff2a5f';
      ctx.strokeStyle = '#040508';
      ctx.lineWidth = 2.5;
      const d = 16;
      ctx.beginPath();
      ctx.moveTo(0, -d);
      ctx.lineTo(d, 0);
      ctx.lineTo(0, d);
      ctx.lineTo(-d, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      continue;
    }

    if (isHeavy) {
      // Architectural Gold-White X-SLASH Energy Capsule Bar
      const w = railHalfW * 1.72;
      const h = 18;
      ctx.fillStyle = 'rgba(253, 224, 71, 0.28)';
      ctx.fillRect(cx - w / 2, y - h / 2, w, h);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(cx - w / 2, y - h / 2, w, h);

      // Inner chevrons
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.34, y - 5);
      ctx.lineTo(cx - w * 0.26, y);
      ctx.lineTo(cx - w * 0.34, y + 5);
      ctx.moveTo(cx + w * 0.34, y - 5);
      ctx.lineTo(cx + w * 0.26, y);
      ctx.lineTo(cx + w * 0.34, y + 5);
      ctx.stroke();

      // Central gold diamond core
      ctx.translate(cx, y);
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(14, 0);
      ctx.lineTo(0, 14);
      ctx.lineTo(-14, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      continue;
    }

    const r = isTwin ? 20 : 24;
    const color = isTwin ? '#00f0ff' : '#ff2a5f';

    // Subtle geometric approach frame when within 1.4 beats
    const beatsAway = Math.max(0, e.targetBeat - liveBeat);
    if (beatsAway <= 1.4) {
      const approachScale = 1 + beatsAway * 0.65;
      ctx.strokeStyle = color;
      ctx.globalAlpha = enterAlpha * Math.max(0.24, 1 - beatsAway * 0.45);
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (isTwin) {
        const ad = r * approachScale;
        ctx.moveTo(noteX, y - ad);
        ctx.lineTo(noteX + ad, y);
        ctx.lineTo(noteX, y + ad);
        ctx.lineTo(noteX - ad, y);
        ctx.closePath();
      } else {
        ctx.arc(noteX, y, r * approachScale, 0, Math.PI * 2);
      }
      ctx.stroke();
    }

    ctx.globalAlpha = enterAlpha;
    ctx.translate(noteX, y);
    ctx.fillStyle = color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;

    if (isTwin) {
      // Ice-Cyan KA Rotated Diamond + white center spark
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Crimson DON Ring-Disc + dark center + white chevron
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#040508';
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, -2);
      ctx.lineTo(0, 3);
      ctx.lineTo(4, -2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Twin-Saber Light-Blade Slash Arc across the Receptor
  drawSaberSlash(cx, strikeY, stage);

  // Clean Typographic Count-In & Pre-Drop Countdown Callouts
  if (phase === 'playing') {
    let calloutText = '';
    let calloutColor = stage.primary;
    let calloutScale = 1 + kickPulse * 0.24;

    if (liveBeat < RUN_START_COUNTIN_BEATS) {
      calloutColor = wholeBeat === RUN_START_COUNTIN_BEATS - 1 ? '#fde047' : '#f8fafc';
      calloutText =
        wholeBeat <= 0 ? 'READY' : wholeBeat === 1 ? '3' : wholeBeat === 2 ? '2' : '1';
    } else if (liveBeat < RUN_START_COUNTIN_BEATS + 0.65) {
      calloutText = 'DROP';
      calloutColor = '#00f0ff';
      calloutScale = 1.2 + (1 - (liveBeat - RUN_START_COUNTIN_BEATS) / 0.65) * 0.3;
    } else if (localBeatNow === 28) {
      calloutText = 'DROP IN 3';
      calloutColor = '#fde047';
    } else if (localBeatNow === 29) {
      calloutText = 'DROP IN 2';
      calloutColor = '#fde047';
    } else if (localBeatNow === 30) {
      calloutText = 'DROP IN 1';
      calloutColor = '#ff2a5f';
    } else if (localBeatNow === 31) {
      calloutText = 'WAIT FOR DROP';
      calloutColor = '#fde047';
    }

    if (calloutText) {
      ctx.save();
      ctx.translate(cx, viewH * 0.42);
      ctx.scale(calloutScale, calloutScale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font =
        calloutText.length <= 2
          ? `900 56px ${UI_FONT}`
          : `900 22px ${UI_FONT}`;
      ctx.shadowColor = calloutColor;
      ctx.shadowBlur = 18;
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(4, 5, 8, 0.92)';
      ctx.strokeText(calloutText, 0, 0);
      ctx.fillStyle = calloutColor;
      ctx.fillText(calloutText, 0, 0);
      ctx.restore();
    }
  }

  if (phase === 'playing') {
    drawPrecisionMeter(cx, Math.min(viewH - 28, strikeY + 76));
  }

  juice.drawWorldEffects(ctx);
  ctx.restore();

  if (juice.chromaticPulse > 0.04) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.42, juice.chromaticPulse * 0.24);
    ctx.strokeStyle = '#ff2a5f';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, viewW - 8, viewH - 8);
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, viewW - 20, viewH - 20);
    ctx.restore();
  }

  juice.drawScreenFlash(ctx, viewW, viewH);
}

function drawPrecisionMeter(cx: number, barY: number): void {
  const barW = Math.min(240, viewW * 0.68);
  const halfW = barW / 2;

  ctx.save();

  if (lastPrecisionHit) {
    const scale = 1 + lastPrecisionHit.popAnim * 0.42;
    ctx.save();
    ctx.translate(cx, barY - 22);
    ctx.scale(scale, scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 16px ${MONO_FONT}`;
    ctx.shadowColor = lastPrecisionHit.glow;
    ctx.shadowBlur = 10;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(4, 5, 8, 0.92)';
    const label = `${lastPrecisionHit.tierText}  ${lastPrecisionHit.msText}`;
    ctx.strokeText(label, 0, 0);
    ctx.fillStyle = lastPrecisionHit.color;
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }

  ctx.fillStyle = 'rgba(248, 250, 252, 0.1)';
  ctx.fillRect(cx - halfW, barY - 2, barW, 4);

  const critHalf = (CRITICAL_MS / GREAT_MS) * halfW;
  ctx.fillStyle = 'rgba(0, 240, 255, 0.32)';
  ctx.fillRect(cx - critHalf, barY - 2, critHalf * 2, 4);

  const zeroHalf = (ZERO_SYNC_MS / GREAT_MS) * halfW;
  ctx.fillStyle = 'rgba(253, 224, 71, 0.8)';
  ctx.fillRect(cx - zeroHalf, barY - 3, zeroHalf * 2, 6);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx - 1, barY - 6, 2, 12);

  for (let i = 0; i < recentTimings.length; i++) {
    const tr = recentTimings[i];
    const alpha = Math.max(0.25, 1 - tr.age * 0.22);
    const norm = Math.max(-1, Math.min(1, tr.signedMs / GREAT_MS));
    const px = cx + norm * halfW;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = tr.color;
    ctx.beginPath();
    ctx.arc(px, barY, i === recentTimings.length - 1 ? 4.5 : 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 0.55;
  ctx.fillStyle = '#cbd5e1';
  ctx.font = `700 9px ${UI_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('EARLY', cx - halfW, barY + 12);
  ctx.textAlign = 'center';
  ctx.fillText('0ms', cx, barY + 12);
  ctx.textAlign = 'right';
  ctx.fillText('LATE', cx + halfW, barY + 12);

  ctx.restore();
}

/**
 * 5 sleek high-contrast environments inspired by Beat Saber, Bad Apple!!, 4096, and Rhythm Doctor.
 */
function drawStageBackdrop(
  stage: StageThemeSpec,
  cx: number,
  hy: number,
  beatPhase: number,
  wholeBeat: number,
  isPreDropVacuum: boolean
): void {
  ctx.save();
  const maxSpan = Math.max(viewW, viewH);

  if (stage.bgStyle === 'samurai_ecg') {
    // 1) Rhythm Doctor ECG / Oscilloscope Heartbeat Void
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.04)';
    ctx.lineWidth = 1;
    const step = 64;
    for (let x = cx % step; x < viewW; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, viewH);
      ctx.stroke();
    }

    const lineY = hy + 36;
    const amp = isPreDropVacuum ? 2 : 16 + kickPulse * 48 + railFlash * 28;
    const ecgColor = isPreDropVacuum ? '#ff2a5f' : stage.primary;

    ctx.strokeStyle = `${ecgColor}aa`;
    ctx.shadowColor = ecgColor;
    ctx.shadowBlur = 12;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    const samples = 120;
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const x = u * viewW;
      const d = (u - 0.5) * 2;
      const env = Math.exp(-d * d * 18);
      const qrs =
        Math.exp(-Math.pow((u - 0.5) * 22, 2)) * -1.1 +
        Math.exp(-Math.pow((u - 0.515) * 32, 2)) * 1.45 -
        Math.exp(-Math.pow((u - 0.48) * 28, 2)) * 0.45;
      const wave = qrs * amp + Math.sin(u * 38 + starSeed * 6) * amp * 0.16 * env;
      const y = lineY - wave;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Pulsing red cursor during Pre-Drop Vacuum flatline
    if (isPreDropVacuum) {
      const curX = viewW * (0.2 + ((starSeed * 0.9) % 0.6));
      ctx.fillStyle = '#ff2a5f';
      ctx.beginPath();
      ctx.arc(curX, lineY, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (stage.bgStyle === 'monochrome_invert') {
    // 2) Bad Apple!! Pure Black Void + Stark White Receding Frames + Outer Flash
    const flashOn = (railFlash > 0.35 || kickPulse > 0.78) && !isPreDropVacuum;
    if (flashOn) {
      ctx.fillStyle = 'rgba(248, 250, 252, 0.08)';
      ctx.fillRect(0, 0, viewW, viewH);
    }

    const frameCount = 6;
    for (let i = 0; i < frameCount; i++) {
      const tNorm = (i / frameCount + (1 - beatPhase) * (1 / frameCount)) % 1;
      const scale = 0.18 + tNorm * 1.05;
      const fw = viewW * scale;
      const fh = viewH * scale;
      ctx.strokeStyle = `rgba(248, 250, 252, ${(0.08 + tNorm * 0.28).toFixed(2)})`;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(cx - fw / 2, viewH * 0.5 - fh / 2, fw, fh);
    }
  } else if (stage.bgStyle === 'saber_tunnel') {
    // 3) Beat Saber Receding 3D Portal Diamond Tunnel + Side Laser Columns
    ctx.globalCompositeOperation = 'lighter';
    const gates = 7;
    for (let i = 0; i < gates; i++) {
      const tNorm = (i / gates + (1 - beatPhase) * (1 / gates)) % 1;
      const rad = 54 + tNorm * maxSpan * 0.62;
      ctx.save();
      ctx.translate(cx, viewH * 0.44);
      ctx.rotate(Math.PI / 4 + i * 0.06);
      ctx.strokeStyle = i % 2 === 0 ? `${stage.primary}66` : `${stage.secondary}66`;
      ctx.lineWidth = 2;
      ctx.strokeRect(-rad * 0.7, -rad * 0.7, rad * 1.4, rad * 1.4);
      ctx.restore();
    }

    const beamOffset = Math.min(viewW * 0.34, 240);
    const beamAlpha = isPreDropVacuum ? 0.12 : 0.22 + kickPulse * 0.45;
    ctx.lineWidth = 4;
    ctx.globalAlpha = beamAlpha;
    ctx.strokeStyle = '#ff2a5f';
    ctx.beginPath();
    ctx.moveTo(cx - beamOffset, 0);
    ctx.lineTo(cx - beamOffset * 1.15, viewH);
    ctx.stroke();

    ctx.strokeStyle = '#00f0ff';
    ctx.beginPath();
    ctx.moveTo(cx + beamOffset, 0);
    ctx.lineTo(cx + beamOffset * 1.15, viewH);
    ctx.stroke();
  } else if (stage.bgStyle === 'motion_4096') {
    // 4) 4096 Swiss Motion-Graphic Grid + Corner Crosshairs + Subtle Beat Counter
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.055)';
    ctx.lineWidth = 1;
    const gridGap = 72;
    for (let x = cx % gridGap; x < viewW; x += gridGap) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, viewH);
      ctx.stroke();
    }
    for (let y = (viewH * 0.5) % gridGap; y < viewH; y += gridGap) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(viewW, y);
      ctx.stroke();
    }

    // Snapping corner crosshair brackets
    const pad = 42 - kickPulse * 8;
    const arm = 24;
    ctx.strokeStyle = `${stage.primary}88`;
    ctx.lineWidth = 2;
    const corners: Array<[number, number, number, number]> = [
      [pad, pad + 40, 1, 1],
      [viewW - pad, pad + 40, -1, 1],
      [pad, viewH - pad, 1, -1],
      [viewW - pad, viewH - pad, -1, -1]
    ];
    for (const [bx, by, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(bx + dx * arm, by);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx, by + dy * arm);
      ctx.stroke();
    }

    // Giant subtle low-opacity vector beat numeral (1 / 2 / 3 / 4)
    const beatNum = ((wholeBeat % 4) + 1).toString();
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.min(viewW, viewH) * 0.34}px ${UI_FONT}`;
    ctx.strokeStyle = `rgba(248, 250, 252, ${isPreDropVacuum ? 0.04 : 0.08 + kickPulse * 0.06})`;
    ctx.lineWidth = 2;
    ctx.strokeText(beatNum, cx, viewH * 0.44);
    ctx.restore();
  } else {
    // 5) Underground Minimal Laser Cage (overhead symmetric volumetric fan rays)
    ctx.globalCompositeOperation = 'lighter';
    const rays = 8;
    const sweep = Math.sin(starSeed * 1.15) * 0.14;
    for (let i = 0; i < rays; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const spread = (Math.floor(i / 2) + 1) * 0.22 + sweep * side;
      const topX = cx + side * (80 + Math.floor(i / 2) * 36);
      const botX = cx + Math.sin(spread) * viewW * 0.78;
      ctx.strokeStyle = i % 2 === 0 ? stage.primary : stage.secondary;
      ctx.globalAlpha = isPreDropVacuum ? 0.08 : 0.14 + kickPulse * 0.26;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(topX, 0);
      ctx.lineTo(botX, viewH);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawSaberSlash(cx: number, strikeY: number, stage: StageThemeSpec): void {
  if (heroSlashAnim <= 0.02) return;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const len = 112;
  const ang1 = heroSlashDir > 0 ? -0.58 : 0.58;
  const slashColor = heroSlashDir > 0 ? '#ff2a5f' : '#00f0ff';

  const renderBlade = (angle: number, color: string) => {
    const dx = Math.cos(angle) * len;
    const dy = Math.sin(angle) * len;
    ctx.save();
    ctx.translate(cx, strikeY);
    ctx.globalAlpha = heroSlashAnim;
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.strokeStyle = color;
    ctx.lineWidth = 10 * heroSlashAnim;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-dx, -dy);
    ctx.lineTo(dx, dy);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3 * heroSlashAnim;
    ctx.stroke();
    ctx.restore();
  };

  renderBlade(ang1, heroSlashDual ? '#fde047' : slashColor);
  if (heroSlashDual) {
    renderBlade(-ang1, stage.secondary);
  }
  ctx.restore();
}

function stepGame(): void {
  const now = performance.now();
  const rawDt = Math.min(0.05, (now - lastFrameMs) / 1000);
  lastFrameMs = now;

  const { simDt } = juice.step(rawDt);

  if (phase === 'playing' && audio.isReady) {
    scheduleAudioAndEnemies();

    const currentSyncedTime = getSyncedAudioTime();

    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (!e.resolved && (currentSyncedTime - e.targetTimeSec) * 1000 > GREAT_MS + 12) {
        handleMissedEnemy(e);
        if (phase !== 'playing') break;
      }
      if (e.resolved && currentSyncedTime - e.targetTimeSec > 0.6) {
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
    ev.code === 'KeyD' ||
    ev.code === 'KeyF' ||
    ev.code === 'KeyJ' ||
    ev.code === 'KeyK' ||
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
    pauseStartedAudioTime = getSyncedAudioTime();
    phase = 'paused';
    monetization.signalGameplayStop();
  } else if (phase === 'paused') {
    const currentBeatAtPause = clock.getBeat(pauseStartedAudioTime);
    const curBpm = clock.getBpm();
    clock.reset(curBpm, getSyncedAudioTime() - currentBeatAtPause * (60 / curBpm));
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
  muteBtn.textContent = nextMuted ? 'AUDIO: OFF' : 'AUDIO: ON';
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
    '광고 보고 실드 3칸 복구 + 부활',
    'Watch Ad to Restore 3 Shields'
  );
  if (ok) {
    shields = 3;
    const liveBeatNow = clock.getBeat(pauseStartedAudioTime);
    const curBpm = clock.getBpm();
    clock.reset(curBpm, getSyncedAudioTime() - liveBeatNow * (60 / curBpm));
    for (let i = 0; i < enemies.length; i++) {
      enemies[i].targetTimeSec = clock.getTimeForBeat(enemies[i].targetBeat);
      if (enemies[i].targetBeat <= liveBeatNow + 1.5) {
        enemies[i].resolved = true;
      }
    }
    phase = 'playing';
    setOverlayVisibility();
    monetization.signalGameplayStart();
    juice.addFlash('#00f0ff', 0.35, 2.5);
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
      subtitle: lang === 'ko' ? '미니멀리스트 리듬 슬래셔' : 'MINIMALIST RHYTHM SLASHER',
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
