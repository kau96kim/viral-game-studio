import { CLUB_SAMPLE_URLS, OIIA_SAMPLE_URLS } from '../../assets/audio/urls';
import {
  CAT_HOUSE_REMIXES,
  OIIA_FORMANTS,
  type CatHouseRemixSpec,
  type OiiaVowel
} from './remixes';

export interface BeatVisualEvent {
  step: number;
  isKick: boolean;
  isAccent: boolean;
  vowel: OiiaVowel | null;
  isFever: boolean;
}

export interface AudioDebugStatus {
  contextState: string;
  isPlaying: boolean;
  muted: boolean;
  activeRemixId: string;
  bpm: number;
  buffersLoaded: number;
  rms: number;
}

type BeatListener = (ev: BeatVisualEvent) => void;
type StateListener = () => void;

type ClubSampleName = keyof typeof CLUB_SAMPLE_URLS;

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function makeSoftTanhCurve(drive = 1.6): Float32Array<ArrayBuffer> {
  const n = 512;
  const curve = new Float32Array(n) as Float32Array<ArrayBuffer>;
  const norm = Math.tanh(drive);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

export class CatHouseBgmEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private kickBus: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private shaperCurve = makeSoftTanhCurve(1.65);

  private clubBuffers: Partial<Record<ClubSampleName, AudioBuffer>> = {};
  private oiiaBuffers: Partial<Record<OiiaVowel, AudioBuffer>> = {};
  private loadingStarted = false;

  private isPlaying = false;
  private muted = false;
  private manualRemixIdx = 0;
  private feverActive = false;
  private stepIdx = 0;
  private nextStepTime = 0;
  private schedulerTimerId: number | null = null;

  private beatListener: BeatListener | null = null;
  private stateListener: StateListener | null = null;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public setBeatListener(listener: BeatListener | null): void {
    this.beatListener = listener;
  }

  public setStateChangeListener(listener: StateListener | null): void {
    this.stateListener = listener;
  }

  public getManualRemixIndex(): number {
    return this.manualRemixIdx;
  }

  public getActiveRemixIndex(): number {
    return this.feverActive ? 3 : this.manualRemixIdx;
  }

  public getActiveRemix(): CatHouseRemixSpec {
    return CAT_HOUSE_REMIXES[this.getActiveRemixIndex()] ?? CAT_HOUSE_REMIXES[0];
  }

  public isFeverOverride(): boolean {
    return this.feverActive && this.manualRemixIdx !== 3;
  }

  public isRunning(): boolean {
    return this.isPlaying;
  }

  public isAudioUnlocked(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.92, now, 0.02);
    }
    this.stateListener?.();
  }

  public cycleRemix(): CatHouseRemixSpec {
    this.manualRemixIdx = (this.manualRemixIdx + 1) % CAT_HOUSE_REMIXES.length;
    this.stateListener?.();
    return this.getActiveRemix();
  }

  public setRemix(index: number): CatHouseRemixSpec {
    const safe =
      ((Math.floor(index) % CAT_HOUSE_REMIXES.length) + CAT_HOUSE_REMIXES.length) %
      CAT_HOUSE_REMIXES.length;
    this.manualRemixIdx = safe;
    this.stateListener?.();
    return this.getActiveRemix();
  }

  public setFeverActive(active: boolean): boolean {
    if (this.feverActive === active) return false;
    this.feverActive = active;
    this.stateListener?.();
    return true;
  }

  private ensureAudioGraph(): void {
    if (this.ctx) return;
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;

    const ctx = new AudioCtor();
    this.ctx = ctx;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.002;
    comp.release.value = 0.11;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.92;

    this.kickBus = ctx.createGain();
    this.kickBus.gain.value = 1.0;

    this.duckGain = ctx.createGain();
    this.duckGain.gain.value = 1.0;

    this.kickBus.connect(this.masterGain);
    this.duckGain.connect(this.masterGain);
    this.masterGain.connect(comp);
    comp.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    ctx.onstatechange = () => {
      if (ctx.state === 'running' && this.isPlaying) {
        this.nextStepTime = Math.max(this.nextStepTime, ctx.currentTime + 0.02);
        this.ensureSchedulerLoop();
      }
      this.stateListener?.();
    };

    void this.loadAllAudioBuffers(ctx);
  }

  private async loadAllAudioBuffers(ctx: AudioContext): Promise<void> {
    if (this.loadingStarted) return;
    this.loadingStarted = true;

    const decodeInto = async (url: string, assign: (buf: AudioBuffer) => void) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        assign(decoded);
      } catch {
        // Fallback synths remain active if offline/decode fails
      }
    };

    const tasks: Promise<void>[] = [];
    (Object.keys(CLUB_SAMPLE_URLS) as ClubSampleName[]).forEach((name) => {
      tasks.push(
        decodeInto(CLUB_SAMPLE_URLS[name], (buf) => {
          this.clubBuffers[name] = buf;
        })
      );
    });
    (['O', 'I', 'A'] as OiiaVowel[]).forEach((v) => {
      tasks.push(
        decodeInto(OIIA_SAMPLE_URLS[v], (buf) => {
          this.oiiaBuffers[v] = buf;
        })
      );
    });
    await Promise.all(tasks);
  }

  private ensureSchedulerLoop(): void {
    if (this.schedulerTimerId !== null) return;
    this.schedulerTimerId = window.setInterval(() => {
      this.pumpScheduler();
    }, 25);
  }

  public unlockAndStart(): void {
    this.ensureAudioGraph();
    if (!this.ctx) return;

    if (this.ctx.state !== 'running') {
      void this.ctx.resume().then(() => {
        if (this.ctx && this.ctx.state === 'running' && this.isPlaying) {
          this.nextStepTime = Math.max(this.nextStepTime, this.ctx.currentTime + 0.02);
          this.pumpScheduler();
        }
        this.stateListener?.();
      });
    }

    if (!this.isPlaying) {
      this.isPlaying = true;
      this.stepIdx = 0;
      this.nextStepTime = this.ctx.currentTime + 0.025;
      this.ensureSchedulerLoop();
    } else if (this.ctx.state === 'running') {
      this.ensureSchedulerLoop();
    }

    if (this.ctx.state === 'running') {
      this.pumpScheduler();
    }
    this.stateListener?.();
  }

  public async start(): Promise<void> {
    this.unlockAndStart();
  }

  public stop(): void {
    this.isPlaying = false;
    if (this.schedulerTimerId !== null) {
      window.clearInterval(this.schedulerTimerId);
      this.schedulerTimerId = null;
    }
    this.stateListener?.();
  }

  private pumpScheduler(): void {
    if (!this.isPlaying || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (this.nextStepTime < now - 0.12) {
      this.nextStepTime = now + 0.02;
    }
    const lookaheadUntil = now + 0.1;

    while (this.nextStepTime < lookaheadUntil) {
      this.scheduleStep(this.nextStepTime);
      const stepSec = 60 / this.getActiveRemix().bpm / 4;
      this.nextStepTime += stepSec;
    }
  }

  private playBufferSample(
    buf: AudioBuffer,
    dest: AudioNode,
    time: number,
    gainVal: number,
    playbackRate = 1.0,
    maxDur?: number
  ): void {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(playbackRate, time);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gainVal, time + 0.004);
    if (maxDur !== undefined) {
      const end = time + maxDur;
      g.gain.setValueAtTime(gainVal, Math.max(time + 0.01, end - 0.025));
      g.gain.exponentialRampToValueAtTime(0.0001, end);
      src.connect(g);
      g.connect(dest);
      src.start(time);
      src.stop(end + 0.01);
    } else {
      src.connect(g);
      g.connect(dest);
      src.start(time);
    }
  }

  private playSynthKickFallback(time: number): void {
    if (!this.ctx || !this.kickBus) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.09);
    g.gain.setValueAtTime(0.75, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.22);
    osc.connect(g);
    g.connect(this.kickBus);
    osc.start(time);
    osc.stop(time + 0.23);
  }

  private playDrum(name: ClubSampleName, time: number, gainVal: number): void {
    if (!this.ctx) return;
    const dest = name === 'kick909' ? this.kickBus : this.duckGain;
    if (!dest) return;
    const buf = this.clubBuffers[name];
    if (buf) {
      this.playBufferSample(buf, dest, time, gainVal);
    } else if (name === 'kick909') {
      this.playSynthKickFallback(time);
    }
  }

  private playHouseBass(midi: number, time: number, isKick: boolean, stepSec: number): void {
    if (!this.ctx || !this.duckGain) return;
    const hz = midiToHz(midi);
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(hz, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3.2;
    filter.frequency.setValueAtTime(980, time);
    filter.frequency.exponentialRampToValueAtTime(210, time + stepSec * 1.15);

    const g = this.ctx.createGain();
    const peak = isKick ? 0.34 : 0.44;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0008, time + stepSec * 1.25);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.duckGain);
    osc.start(time);
    osc.stop(time + stepSec * 1.3);
  }

  private playHouseChordStab(midis: readonly number[], time: number, durSec: number): void {
    if (!this.ctx || !this.duckGain) return;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.14, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0008, time + durSec);
    env.connect(this.duckGain);

    for (let i = 0; i < midis.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToHz(midis[i]), time);
      osc.detune.setValueAtTime(i % 2 === 0 ? -5 : 5, time);
      osc.connect(env);
      osc.start(time);
      osc.stop(time + durSec + 0.02);
    }
  }

  private triggerOiiaVoice(
    vowel: OiiaVowel,
    midi: number,
    time: number,
    accent: boolean,
    durationSec = 0.095
  ): void {
    if (!this.ctx || !this.duckGain) return;

    // Layer 1: Decoded O/I/A formant WAV transient pitched smoothly relative to G3 (MIDI 55)
    const wavBuf = this.oiiaBuffers[vowel];
    if (wavBuf) {
      const rate = Math.max(0.55, Math.min(2.6, Math.pow(2, (midi - 55) / 12)));
      this.playBufferSample(
        wavBuf,
        this.duckGain,
        time,
        accent ? 0.82 : 0.64,
        rate,
        durationSec + 0.03
      );
    }

    // Layer 2: Real-time WebAudio parallel 3-formant bandpass vocal synth
    const form = OIIA_FORMANTS[vowel];
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(midiToHz(midi), time);

    const f1 = this.ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(form.f1, time);
    f1.Q.value = 5.0;

    const f2 = this.ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(form.f2, time);
    f2.Q.value = 6.0;

    const f3 = this.ctx.createBiquadFilter();
    f3.type = 'bandpass';
    f3.frequency.setValueAtTime(form.f3, time);
    f3.Q.value = 6.5;

    const env = this.ctx.createGain();
    const peak = (accent ? 2.4 : 1.75) * form.gain;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.006);
    env.gain.setValueAtTime(peak * 0.72, time + Math.max(0.015, durationSec * 0.62));
    env.gain.exponentialRampToValueAtTime(0.0008, time + durationSec + 0.025);

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.shaperCurve;

    osc.connect(f1);
    osc.connect(f2);
    osc.connect(f3);
    f1.connect(env);
    f2.connect(env);
    f3.connect(env);
    env.connect(shaper);
    shaper.connect(this.duckGain);

    osc.start(time);
    osc.stop(time + durationSec + 0.04);
  }

  private scheduleStep(time: number): void {
    if (!this.ctx) return;
    const spec = this.getActiveRemix();
    const stepSec = 60 / spec.bpm / 4;
    const s64 = this.stepIdx % 64;
    const s16 = s64 % 16;
    this.stepIdx = (this.stepIdx + 1) % 64;

    const isKick = spec.kickMask16[s16] === 1;
    if (isKick) {
      this.playDrum('kick909', time, 0.95);
      if (this.duckGain) {
        this.duckGain.gain.cancelScheduledValues(time);
        this.duckGain.gain.setValueAtTime(0.45, time);
        this.duckGain.gain.linearRampToValueAtTime(1.0, time + Math.min(0.14, stepSec * 0.95));
      }
    }
    if (spec.clapMask16[s16] === 1) this.playDrum('clap909', time, 0.74);
    if (spec.hatClosedMask16[s16] === 1) this.playDrum('hatClosed', time, 0.45);
    if (spec.hatOpenMask16[s16] === 1) this.playDrum('hatOpen', time, 0.52);
    if (spec.snareUkMask16[s16] === 1) this.playDrum('snareUk', time, 0.76);

    const bassMidi = spec.bassMidi64[s64];
    if (bassMidi > 0) {
      this.playHouseBass(bassMidi, time, isKick, stepSec);
    }

    if (s16 % 8 === 0) {
      const bar = Math.floor(s64 / 16);
      const chordMidis = spec.chordMidis4[bar] ?? spec.chordMidis4[0];
      this.playHouseChordStab(chordMidis, time, s16 === 0 ? stepSec * 2.2 : stepSec * 1.4);
    }

    const oiiaStep = spec.oiiaPattern64[s64];
    if (oiiaStep) {
      this.triggerOiiaVoice(oiiaStep.vowel, oiiaStep.midi, time, oiiaStep.accent, stepSec * 0.9);
    }

    if (this.beatListener && (isKick || (oiiaStep && oiiaStep.accent))) {
      const delayMs = Math.max(0, (time - this.ctx.currentTime) * 1000);
      const ev: BeatVisualEvent = {
        step: s64,
        isKick,
        isAccent: Boolean(oiiaStep?.accent),
        vowel: oiiaStep?.vowel ?? null,
        isFever: this.feverActive
      };
      window.setTimeout(() => {
        if (this.isPlaying) {
          this.beatListener?.(ev);
        }
      }, delayMs);
    }
  }

  /**
   * Fires an immediate rhythmic "O-I-I-A-I!" vocal chop ad-lib on chain combos or milestones.
   */
  public triggerOiiaComboChop(chainCount: number, tier: number): void {
    this.unlockAndStart();
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;

    const spec = this.getActiveRemix();
    const rootPc = spec.scalePitchClasses[0] ?? 5;
    const thirdPc = spec.scalePitchClasses[2] ?? (rootPc + 3) % 12;
    const fifthPc = spec.scalePitchClasses[4] ?? (rootPc + 7) % 12;

    const baseOct = Math.min(60, 48 + rootPc + (chainCount >= 4 || tier >= 8 ? 7 : 0));
    const rootMidi = baseOct;
    const thirdMidi = rootMidi + ((thirdPc - rootPc + 12) % 12);
    const fifthMidi = rootMidi + ((fifthPc - rootPc + 12) % 12);
    const octaveMidi = rootMidi + 12;

    const phrase: Array<[number, OiiaVowel, number, boolean]> = [
      [0.0, 'O', rootMidi, true],
      [0.072, 'I', thirdMidi, false],
      [0.144, 'I', fifthMidi, false],
      [0.216, 'A', octaveMidi, true],
      [0.296, 'I', fifthMidi, true]
    ];

    const startAt = this.ctx.currentTime + 0.012;
    for (const [offsetSec, vowel, midi, accent] of phrase) {
      this.triggerOiiaVoice(vowel, midi, startAt + offsetSec, accent, 0.08);
    }
  }

  public getAudioStatus(): AudioDebugStatus {
    const active = this.getActiveRemix();
    const clubCount = Object.keys(this.clubBuffers).length;
    const oiiaCount = Object.keys(this.oiiaBuffers).length;
    let rms = 0;

    if (this.analyser && this.ctx && this.ctx.state === 'running') {
      const samples = new Uint8Array(this.analyser.fftSize);
      this.analyser.getByteTimeDomainData(samples);
      let sumSq = 0;
      for (let i = 0; i < samples.length; i++) {
        const centered = (samples[i] - 128) / 128;
        sumSq += centered * centered;
      }
      rms = Math.sqrt(sumSq / samples.length);
    }

    return {
      contextState: this.ctx ? this.ctx.state : 'uninitialized',
      isPlaying: this.isPlaying,
      muted: this.muted,
      activeRemixId: active.id,
      bpm: active.bpm,
      buffersLoaded: clubCount + oiiaCount,
      rms
    };
  }
}
