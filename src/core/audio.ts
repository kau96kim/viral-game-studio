import { CLUB_SAMPLE_URLS } from '../assets/audio/urls';
export { VariableBpmClock } from './beatClock';

export type HitSoundQuality = 'perfect' | 'great' | 'early' | 'miss' | 'fever';
export type PsySubgenre =
  | 'techno'
  | 'acid'
  | 'prog_psy'
  | 'goa'
  | 'fullon'
  | 'forest'
  | 'darkpsy'
  | 'hitech';
export type ClubSynthStyle =
  | 'maup_stab'
  | 'boris_minimal'
  | 'fred_euphoria'
  | 'acid_warehouse'
  | 'psy_hybrid';
export type SequencedLeadVoice =
  | 'samurai_tech'
  | 'euro_apple'
  | 'maup_brass'
  | 'boris_pluck'
  | 'fred_anthem'
  | 'acid_psy';

export interface ArcadeHitSfxOptions {
  kind: 'drone' | 'twin' | 'heavy' | 'drop';
  absDeltaMs: number;
  fever: boolean;
  pan?: number;
}

export interface JamStrikeOptions {
  midiNote: number;
  chordRoot: number;
  kind: 'drone' | 'twin' | 'heavy' | 'drop';
  absDeltaMs: number;
  combo: number;
  fever: boolean;
  subgenre?: PsySubgenre;
  synthStyle?: ClubSynthStyle;
  pan?: number;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function makeSoftSaturationCurve(drive = 1.45): Float32Array {
  const samples = 1024;
  const curve = new Float32Array(samples);
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

export class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private kickBus: GainNode | null = null;
  private sidechainBus: GainNode | null = null;
  private backingFilter: BiquadFilterNode | null = null;
  private fxInput: GainNode | null = null;
  private delayL: DelayNode | null = null;
  private delayR: DelayNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private clubBuffers: Partial<Record<keyof typeof CLUB_SAMPLE_URLS, AudioBuffer>> = {};
  private samplesLoadingStarted = false;
  private lastLeadFreq = 220;
  private muted = false;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  async unlock(): Promise<void> {
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor();

      const saturator = this.ctx.createWaveShaper();
      saturator.curve = makeSoftSaturationCurve(1.45) as unknown as Float32Array<ArrayBuffer>;
      saturator.oversample = '2x';

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 14;
      comp.ratio.value = 4.5;
      comp.attack.value = 0.002;
      comp.release.value = 0.13;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(saturator);
      saturator.connect(comp);
      comp.connect(this.ctx.destination);

      // Unducked kick/impact bus -> master
      this.kickBus = this.ctx.createGain();
      this.kickBus.gain.value = 1.0;
      this.kickBus.connect(this.master);

      // Sidechain-pumped club bus -> master
      this.sidechainBus = this.ctx.createGain();
      this.sidechainBus.gain.value = 1.0;
      this.sidechainBus.connect(this.master);

      // DJ booth build-up HPF -> sidechainBus
      this.backingFilter = this.ctx.createBiquadFilter();
      this.backingFilter.type = 'highpass';
      this.backingFilter.frequency.value = 20;
      this.backingFilter.Q.value = 0.7;
      this.backingFilter.connect(this.sidechainBus);

      // Spatial FX Bus (Warehouse Convolver + Stereo Ping-Pong Delay) -> sidechainBus
      this.fxInput = this.ctx.createGain();
      this.fxInput.gain.value = 1.0;

      const sampleRate = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sampleRate, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;

      // Dark warehouse plate impulse (0.75s 2ch low-passed velvet decay)
      const irLen = Math.floor(sampleRate * 0.75);
      const irBuf = this.ctx.createBuffer(2, irLen, sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const chData = irBuf.getChannelData(ch);
        let lpState = 0;
        for (let i = 0; i < irLen; i++) {
          const env = Math.pow(1 - i / irLen, 2.3);
          const white = Math.random() * 2 - 1;
          lpState += (white - lpState) * 0.22;
          chData[i] = lpState * env;
        }
      }
      const convolver = this.ctx.createConvolver();
      convolver.buffer = irBuf;
      const reverbWet = this.ctx.createGain();
      reverbWet.gain.value = 0.16;
      this.fxInput.connect(convolver);
      convolver.connect(reverbWet);
      reverbWet.connect(this.sidechainBus);

      // Tight stereo 8th-note ping-pong delay (keeps bars harmonics crystal-clean)
      this.delayL = this.ctx.createDelay(1.0);
      this.delayR = this.ctx.createDelay(1.0);
      this.delayL.delayTime.value = 0.242;
      this.delayR.delayTime.value = 0.242;

      const fbFilter = this.ctx.createBiquadFilter();
      fbFilter.type = 'lowpass';
      fbFilter.frequency.value = 2000;
      const fbGain = this.ctx.createGain();
      fbGain.gain.value = 0.2;
      const delayWet = this.ctx.createGain();
      delayWet.gain.value = 0.16;

      this.fxInput.connect(this.delayL);
      this.delayL.connect(this.delayR);
      this.delayR.connect(fbFilter);
      fbFilter.connect(fbGain);
      fbGain.connect(this.delayL);
      this.connectPanned(this.ctx, this.delayL, delayWet, -0.72);
      this.connectPanned(this.ctx, this.delayR, delayWet, 0.72);
      delayWet.connect(this.sidechainBus);

      this.loadClubSamples();
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  private loadClubSamples(): void {
    if (this.samplesLoadingStarted || !this.ctx || typeof fetch !== 'function') return;
    this.samplesLoadingStarted = true;
    const ctx = this.ctx;
    (Object.keys(CLUB_SAMPLE_URLS) as Array<keyof typeof CLUB_SAMPLE_URLS>).forEach((key) => {
      const url = CLUB_SAMPLE_URLS[key];
      void fetch(url)
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.arrayBuffer();
        })
        .then((arr) => ctx.decodeAudioData(arr))
        .then((decoded) => {
          this.clubBuffers[key] = decoded;
        })
        .catch(() => {
          // Safe procedural WebAudio fallback remains active
        });
    });
  }

  private playSampleBuffer(
    key: keyof typeof CLUB_SAMPLE_URLS,
    time: number,
    dest: AudioNode,
    gainVal: number,
    rate = 1.0
  ): boolean {
    if (!this.ctx) return false;
    const buf = this.clubBuffers[key];
    if (!buf) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(Math.max(0.5, Math.min(2.0, rate)), time);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.01, Math.min(1.1, gainVal)), time);
    src.connect(g);
    g.connect(dest);
    src.start(time);
    return true;
  }

  get currentTime(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  get isReady(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  /**
   * Audio-output buffer delay (seconds) so visual targets & hit judgement align with what speakers emit.
   */
  getOutputLatencySec(): number {
    if (!this.ctx) return 0;
    const ext = this.ctx as AudioContext & { outputLatency?: number };
    const base = typeof this.ctx.baseLatency === 'number' ? this.ctx.baseLatency : 0;
    const out = typeof ext.outputLatency === 'number' && ext.outputLatency > 0 ? ext.outputLatency : 0.02;
    return Math.min(0.08, Math.max(0, base + out));
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.88, this.ctx.currentTime, 0.015);
    }
  }

  private getDest(): { ctx: AudioContext; out: GainNode } | null {
    if (!this.ctx || !this.master) return null;
    return { ctx: this.ctx, out: this.master };
  }

  private getClubDest(): {
    ctx: AudioContext;
    kick: GainNode;
    sidechain: GainNode;
    backing: BiquadFilterNode;
    fx: GainNode;
  } | null {
    if (!this.ctx || !this.kickBus || !this.sidechainBus || !this.backingFilter || !this.fxInput) {
      return null;
    }
    return {
      ctx: this.ctx,
      kick: this.kickBus,
      sidechain: this.sidechainBus,
      backing: this.backingFilter,
      fx: this.fxInput
    };
  }

  private getBackingDest(): { ctx: AudioContext; out: AudioNode } | null {
    if (!this.ctx || !this.master) return null;
    return { ctx: this.ctx, out: this.backingFilter ?? this.master };
  }

  triggerSidechain(time: number, beatDurSec: number): void {
    if (!this.sidechainBus || !this.ctx) return;
    const rel = Math.min(0.24, Math.max(0.08, beatDurSec * 0.52));
    this.sidechainBus.gain.setValueAtTime(1.0, time);
    this.sidechainBus.gain.linearRampToValueAtTime(0.2, time + 0.004);
    this.sidechainBus.gain.linearRampToValueAtTime(1.0, time + rel);
  }

  setBuildHighpass(freqHz: number, time?: number): void {
    if (!this.backingFilter || !this.ctx) return;
    const t0 = time ?? this.ctx.currentTime;
    this.backingFilter.frequency.setTargetAtTime(Math.max(20, freqHz), t0, 0.02);
  }

  setDelayTempo(bpm: number): void {
    if (!this.delayL || !this.delayR || !this.ctx) return;
    const dSec = Math.min(0.36, Math.max(0.12, (60 / Math.max(60, bpm)) * 0.5));
    this.delayL.delayTime.setTargetAtTime(dSec, this.ctx.currentTime, 0.05);
    this.delayR.delayTime.setTargetAtTime(dSec, this.ctx.currentTime, 0.05);
  }

  playKick(time: number, punch = 1): void {
    const dest = this.getDest();
    if (!dest) return;
    const { ctx, out } = dest;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(175 * punch, time);
    osc.frequency.exponentialRampToValueAtTime(48, time + 0.065);
    osc.frequency.exponentialRampToValueAtTime(36, time + 0.22);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.9 * punch, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.25);

    osc.connect(gain);
    gain.connect(out);
    osc.start(time);
    osc.stop(time + 0.26);

    // Sub click transient for clear speaker/laptop punch
    const click = ctx.createOscillator();
    const clickGain = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(1250, time);
    click.frequency.exponentialRampToValueAtTime(140, time + 0.018);
    clickGain.gain.setValueAtTime(0.32 * punch, time);
    clickGain.gain.exponentialRampToValueAtTime(0.001, time + 0.02);
    click.connect(clickGain);
    clickGain.connect(out);
    click.start(time);
    click.stop(time + 0.022);
  }

  playHat(time: number, open = false, level = 0.24): void {
    const dest = this.getBackingDest();
    if (!dest) return;
    const { ctx, out } = dest;

    if (
      this.playSampleBuffer(
        open ? 'hatOpen' : 'hatClosed',
        time,
        out,
        Math.min(0.45, level * 1.15),
        1.0
      )
    ) {
      return;
    }
    if (!this.noiseBuffer) return;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(open ? 6800 : 8600, time);

    const gain = ctx.createGain();
    const dur = open ? 0.16 : 0.042;
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(out);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  playClap(time: number, level = 0.34): void {
    const dest = this.getBackingDest();
    if (!dest) return;
    const { ctx, out } = dest;

    if (this.playSampleBuffer('clap909', time, out, Math.min(0.62, level * 1.12), 1.0)) {
      return;
    }
    if (!this.noiseBuffer) return;

    const delays = [0, 0.011, 0.021];
    for (let i = 0; i < delays.length; i++) {
      const t0 = time + delays[i];
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450, t0);
      bp.Q.value = 1.6;
      const g = ctx.createGain();
      const tail = i === delays.length - 1 ? 0.14 : 0.028;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(level * (i === delays.length - 1 ? 1 : 0.7), t0 + 0.002);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + tail);
      src.connect(bp);
      bp.connect(g);
      g.connect(out);
      src.start(t0);
      src.stop(t0 + tail + 0.01);
    }
  }

  playCrash(time: number, level = 0.28): void {
    const dest = this.getDest();
    if (!dest || !this.noiseBuffer) return;
    const { ctx, out } = dest;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(4200, time);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(level, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.55);

    src.connect(hp);
    hp.connect(g);
    g.connect(out);
    src.start(time);
    src.stop(time + 0.57);
  }

  playSnareRollHit(time: number, intensity = 0.6): void {
    const dest = this.getDest();
    if (!dest || !this.noiseBuffer) return;
    const { ctx, out } = dest;

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210 + intensity * 120, time);
    osc.frequency.exponentialRampToValueAtTime(115, time + 0.07);
    oscGain.gain.setValueAtTime(0.24 * intensity, time);
    oscGain.gain.exponentialRampToValueAtTime(0.001, time + 0.075);
    osc.connect(oscGain);
    oscGain.connect(out);
    osc.start(time);
    osc.stop(time + 0.08);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2200 + intensity * 1600, time);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.28 * intensity, time);
    ng.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(out);
    src.start(time);
    src.stop(time + 0.1);
  }

  playAcidNote(
    time: number,
    midiNote: number,
    cutoffHz = 950,
    accent = false,
    durSec = 0.14
  ): void {
    const dest = this.getBackingDest();
    if (!dest) return;
    const { ctx, out } = dest;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(midiToFreq(midiNote), time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(accent ? 12 : 7.5, time);
    filter.frequency.setValueAtTime(cutoffHz * (accent ? 2.4 : 1.45), time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(180, cutoffHz * 0.35), time + durSec);

    const gain = ctx.createGain();
    const peak = accent ? 0.25 : 0.17;
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, time + durSec);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(time);
    osc.stop(time + durSec + 0.015);
  }

  /**
   * 3-voice detuned festival supersaw rave lead.
   */
  playRaveLead(
    time: number,
    midiNote: number,
    durSec = 0.16,
    cutoffHz = 2400,
    accent = false
  ): void {
    const dest = this.getBackingDest();
    if (!dest) return;
    const { ctx, out } = dest;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(5.0, time);
    filter.frequency.setValueAtTime(cutoffHz * 1.8, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(380, cutoffHz * 0.45), time + durSec);

    const gain = ctx.createGain();
    const peak = accent ? 0.16 : 0.11;
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, time + durSec);

    filter.connect(gain);
    gain.connect(out);

    const baseFreq = midiToFreq(midiNote);
    const detunes = [-11, 0, 11];
    for (let i = 0; i < detunes.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(baseFreq, time);
      osc.detune.setValueAtTime(detunes[i], time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + durSec + 0.015);
    }
  }

  /**
   * Punchy minor-7th off-beat rave chord stab.
   */
  playRaveStab(time: number, rootMidi: number, durSec = 0.13, level = 0.12): void {
    const dest = this.getDest();
    if (!dest) return;
    const { ctx, out } = dest;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(3.2, time);
    filter.frequency.setValueAtTime(3400, time);
    filter.frequency.exponentialRampToValueAtTime(720, time + durSec);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(level, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, time + durSec);

    filter.connect(g);
    g.connect(out);

    const intervals = [0, 3, 7, 10];
    for (let i = 0; i < intervals.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(rootMidi + intervals[i]), time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + durSec + 0.015);
    }
  }

  playRiserSweep(time: number, durSec: number): void {
    const dest = this.getDest();
    if (!dest || !this.noiseBuffer) return;
    const { ctx, out } = dest;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 3.5;
    bp.frequency.setValueAtTime(320, time);
    bp.frequency.exponentialRampToValueAtTime(5200, time + durSec);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.005, time);
    gain.gain.exponentialRampToValueAtTime(0.32, time + durSec * 0.94);
    gain.gain.linearRampToValueAtTime(0.001, time + durSec);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(out);
    src.start(time);
    src.stop(time + durSec + 0.02);
  }

  playSlashHit(quality: HitSoundQuality, when?: number): void {
    const dest = this.getDest();
    if (!dest) return;
    const { ctx, out } = dest;
    const time = when ?? ctx.currentTime;

    if (quality === 'perfect' || quality === 'fever') {
      const notes = quality === 'fever' ? [69, 76, 81, 88] : [64, 71, 76];
      for (let i = 0; i < notes.length; i++) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = i === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(midiToFreq(notes[i]), time + i * 0.011);
        g.gain.setValueAtTime(0.001, time + i * 0.011);
        g.gain.linearRampToValueAtTime(quality === 'fever' ? 0.16 : 0.13, time + i * 0.011 + 0.004);
        g.gain.exponentialRampToValueAtTime(0.001, time + 0.17);
        osc.connect(g);
        g.connect(out);
        osc.start(time + i * 0.011);
        osc.stop(time + 0.18);
      }
      this.playHat(time, false, 0.22);
      return;
    }

    if (quality === 'great') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(660, time);
      osc.frequency.exponentialRampToValueAtTime(990, time + 0.06);
      g.gain.setValueAtTime(0.16, time);
      g.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
      osc.connect(g);
      g.connect(out);
      osc.start(time);
      osc.stop(time + 0.12);
      return;
    }

    // Early or Miss crunch
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(quality === 'early' ? 210 : 140, time);
    osc.frequency.exponentialRampToValueAtTime(68, time + 0.15);
    g.gain.setValueAtTime(0.24, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
    osc.connect(g);
    g.connect(out);
    osc.start(time);
    osc.stop(time + 0.17);
  }

  private connectPanned(
    ctx: AudioContext,
    node: AudioNode,
    out: AudioNode,
    pan = 0
  ): void {
    const clamped = Math.max(-0.9, Math.min(0.9, pan));
    if (typeof ctx.createStereoPanner === 'function' && Math.abs(clamped) > 0.01) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clamped;
      node.connect(panner);
      panner.connect(out);
    } else {
      node.connect(out);
    }
  }

  /**
   * Tight, chest-hitting modern tech-house / club kick triggering sidechain pump.
   */
  playClubKick(time: number, beatDurSec: number, punch = 1): void {
    const club = this.getClubDest();
    if (!club) return;
    const { ctx, kick } = club;

    this.triggerSidechain(time, beatDurSec);

    if (
      this.playSampleBuffer(
        'kick909',
        time,
        kick,
        Math.min(1.04, 0.92 * punch),
        Math.max(0.92, Math.min(1.08, 0.96 + punch * 0.04))
      )
    ) {
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190 * punch, time);
    osc.frequency.exponentialRampToValueAtTime(47, time + 0.048);
    osc.frequency.exponentialRampToValueAtTime(36, time + 0.19);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.94 * punch, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.21);

    osc.connect(gain);
    gain.connect(kick);
    osc.start(time);
    osc.stop(time + 0.22);

    const click = ctx.createOscillator();
    const clickG = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(1450, time);
    click.frequency.exponentialRampToValueAtTime(160, time + 0.015);
    clickG.gain.setValueAtTime(0.36 * punch, time);
    clickG.gain.exponentialRampToValueAtTime(0.001, time + 0.018);
    click.connect(clickG);
    clickG.connect(kick);
    click.start(time);
    click.stop(time + 0.02);
  }

  /**
   * Crisp Boris Brejcha / Mau P sci-fi woodblock & rimshot ghost percussion.
   */
  playRimPerc(time: number, freqHz = 580, pan = 0, level = 0.14): void {
    const club = this.getClubDest();
    if (!club) return;
    const { ctx, backing } = club;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freqHz * 1.45, time);
    osc.frequency.exponentialRampToValueAtTime(freqHz, time + 0.012);

    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(level, time + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.036);

    osc.connect(g);
    this.connectPanned(ctx, g, backing, pan);
    osc.start(time);
    osc.stop(time + 0.042);
  }

  /**
   * Mau P gritty mono-legato pitch-gliding saw + FM-sub bassline.
   */
  playMauPBass(
    time: number,
    midiNote: number,
    prevMidi: number,
    durSec: number,
    cutoffHz = 1350,
    accent = false
  ): void {
    const club = this.getClubDest();
    if (!club) return;
    const { ctx, backing } = club;
    const safeDur = Math.max(0.06, Math.min(0.24, durSec));
    const targetHz = midiToFreq(midiNote);
    const startHz = midiToFreq(prevMidi);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(accent ? 7.5 : 4.5, time);
    filter.frequency.setValueAtTime(cutoffHz * (accent ? 1.8 : 1.3), time);
    filter.frequency.exponentialRampToValueAtTime(160, time + safeDur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(accent ? 0.3 : 0.23, time + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, time + safeDur);

    filter.connect(g);
    g.connect(backing);

    const saw = ctx.createOscillator();
    saw.type = 'sawtooth';
    saw.frequency.setValueAtTime(startHz, time);
    saw.frequency.exponentialRampToValueAtTime(targetHz, time + 0.026);
    saw.connect(filter);
    saw.start(time);
    saw.stop(time + safeDur + 0.015);

    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(startHz * 0.5, time);
    sub.frequency.exponentialRampToValueAtTime(targetHz * 0.5, time + 0.026);
    sub.connect(filter);
    sub.start(time);
    sub.stop(time + safeDur + 0.015);
  }

  /**
   * Boris Brejcha rubbery high-tech minimal sub + snappy FM mid-growl ("bwom").
   */
  playBorisBass(
    time: number,
    midiNote: number,
    durSec: number,
    cutoffHz = 1600,
    accent = false
  ): void {
    const club = this.getClubDest();
    if (!club) return;
    const { ctx, backing } = club;
    const safeDur = Math.max(0.055, Math.min(0.2, durSec));
    const freq = midiToFreq(midiNote);

    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq, time);
    subG.gain.setValueAtTime(0.001, time);
    subG.gain.linearRampToValueAtTime(0.28, time + 0.004);
    subG.gain.exponentialRampToValueAtTime(0.001, time + safeDur);
    sub.connect(subG);
    subG.connect(backing);
    sub.start(time);
    sub.stop(time + safeDur + 0.01);

    const carrier = ctx.createOscillator();
    carrier.type = 'sawtooth';
    carrier.frequency.setValueAtTime(freq * 2, time);
    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * 4, time);
    const modG = ctx.createGain();
    modG.gain.setValueAtTime(accent ? 360 : 210, time);
    modG.gain.exponentialRampToValueAtTime(20, time + safeDur);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(accent ? 8 : 5, time);
    lp.frequency.setValueAtTime(cutoffHz, time);
    lp.frequency.exponentialRampToValueAtTime(125, time + Math.min(0.06, safeDur * 0.9));

    const mg = ctx.createGain();
    mg.gain.setValueAtTime(0.001, time);
    mg.gain.linearRampToValueAtTime(accent ? 0.22 : 0.16, time + 0.003);
    mg.gain.exponentialRampToValueAtTime(0.001, time + safeDur);

    mod.connect(modG);
    modG.connect(carrier.frequency);
    carrier.connect(lp);
    lp.connect(mg);
    mg.connect(backing);
    mod.start(time);
    carrier.start(time);
    mod.stop(time + safeDur + 0.01);
    carrier.stop(time + safeDur + 0.01);
  }

  /**
   * Fred again.. heavy UK sub-knock + gritty lo-fi band-passed rumble layer.
   */
  playFredRumbleBass(time: number, midiNote: number, durSec: number, cutoffHz = 1200): void {
    const club = this.getClubDest();
    if (!club) return;
    const { ctx, backing } = club;
    const safeDur = Math.max(0.07, Math.min(0.28, durSec));
    const freq = midiToFreq(midiNote);

    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(145, time);
    sub.frequency.exponentialRampToValueAtTime(freq, time + 0.045);
    subG.gain.setValueAtTime(0.001, time);
    subG.gain.linearRampToValueAtTime(0.32, time + 0.004);
    subG.gain.exponentialRampToValueAtTime(0.001, time + safeDur);
    sub.connect(subG);
    subG.connect(backing);
    sub.start(time);
    sub.stop(time + safeDur + 0.015);

    const grit = ctx.createOscillator();
    grit.type = 'sawtooth';
    grit.frequency.setValueAtTime(freq * 2, time);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(cutoffHz * 0.55, time);
    bp.Q.value = 2.4;
    const gg = ctx.createGain();
    gg.gain.setValueAtTime(0.001, time);
    gg.gain.linearRampToValueAtTime(0.14, time + 0.006);
    gg.gain.exponentialRampToValueAtTime(0.001, time + safeDur);
    grit.connect(bp);
    bp.connect(gg);
    gg.connect(backing);
    grit.start(time);
    grit.stop(time + safeDur + 0.015);
  }

  /**
   * Reverse-suck filtered vacuum riser during Pre-Drop Beat 31 right before Beat 0 Drop.
   */
  playPreDropVacuumCue(time: number, beatDurSec: number): void {
    const club = this.getClubDest();
    if (!club || !this.noiseBuffer) return;
    const { ctx, kick, sidechain, fx } = club;
    const dur = Math.max(0.18, beatDurSec * 0.72);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 4.2;
    bp.frequency.setValueAtTime(240, time);
    bp.frequency.exponentialRampToValueAtTime(3600, time + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.01, time);
    g.gain.exponentialRampToValueAtTime(0.28, time + dur * 0.92);
    g.gain.linearRampToValueAtTime(0.001, time + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(sidechain);
    g.connect(fx);
    src.start(time);
    src.stop(time + dur + 0.01);

    const thud = ctx.createOscillator();
    const tg = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(95, time);
    thud.frequency.exponentialRampToValueAtTime(36, time + 0.14);
    tg.gain.setValueAtTime(0.32, time);
    tg.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
    thud.connect(tg);
    tg.connect(kick);
    thud.start(time);
    thud.stop(time + 0.17);
  }

  /**
   * Tight laser-focused Psytrance kick (stays razor clean at 150-208 BPM).
   */
  playPsyKick(time: number, punch = 1, beatDurSec = 0.4): void {
    const dest = this.getClubDest();
    if (!dest) return;
    const { ctx, kick } = dest;

    this.triggerSidechain(time, beatDurSec);

    if (
      this.playSampleBuffer(
        'kick909',
        time,
        kick,
        Math.min(1.0, 0.88 * punch),
        Math.max(1.06, Math.min(1.22, 1.08 + punch * 0.05))
      )
    ) {
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(250 * punch, time);
    osc.frequency.exponentialRampToValueAtTime(46, time + 0.042);
    osc.frequency.exponentialRampToValueAtTime(35, time + 0.165);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.92 * punch, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.175);

    osc.connect(gain);
    gain.connect(kick);
    osc.start(time);
    osc.stop(time + 0.185);

    const click = ctx.createOscillator();
    const clickG = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(1500, time);
    click.frequency.exponentialRampToValueAtTime(180, time + 0.014);
    clickG.gain.setValueAtTime(0.35 * punch, time);
    clickG.gain.exponentialRampToValueAtTime(0.001, time + 0.016);
    click.connect(clickG);
    clickG.connect(kick);
    click.start(time);
    click.stop(time + 0.02);
  }

  /**
   * Crispy rubbery 16th-note rolling Psytrance bass (K-B-B-B gallop).
   */
  playPsyBass(
    time: number,
    midiNote: number,
    durSec: number,
    cutoffHz = 1700,
    accent = false
  ): void {
    const dest = this.getBackingDest();
    if (!dest) return;
    const { ctx, out } = dest;
    const safeDur = Math.max(0.045, Math.min(0.16, durSec));

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(midiToFreq(midiNote), time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(accent ? 6.5 : 4.5, time);
    filter.frequency.setValueAtTime(cutoffHz * (accent ? 1.25 : 1.0), time);
    filter.frequency.exponentialRampToValueAtTime(135, time + Math.min(0.065, safeDur * 0.9));

    const gain = ctx.createGain();
    const peak = accent ? 0.28 : 0.22;
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.001, time + safeDur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(time);
    osc.stop(time + safeDur + 0.01);
  }

  /**
   * 2-Operator FM Psytrance squelch / Goa lead with stereo panning.
   */
  playPsyFMLead(
    time: number,
    midiNote: number,
    durSec = 0.12,
    cutoffHz = 2800,
    modRatio = 2.0,
    modDepth = 420,
    pan = 0,
    level = 0.115
  ): void {
    const dest = this.getDest();
    if (!dest) return;
    const { ctx, out } = dest;
    const safeDur = Math.max(0.05, durSec);
    const baseFreq = midiToFreq(midiNote);

    const carrier = ctx.createOscillator();
    carrier.type = 'sawtooth';
    carrier.frequency.setValueAtTime(baseFreq, time);

    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(baseFreq * modRatio, time);

    const modGain = ctx.createGain();
    modGain.gain.setValueAtTime(modDepth, time);
    modGain.gain.exponentialRampToValueAtTime(40, time + safeDur);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(3.6, time);
    filter.frequency.setValueAtTime(cutoffHz, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, cutoffHz * 0.42), time + safeDur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, time + safeDur);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(filter);
    filter.connect(gain);
    this.connectPanned(ctx, gain, out, pan);

    mod.start(time);
    carrier.start(time);
    mod.stop(time + safeDur + 0.015);
    carrier.stop(time + safeDur + 0.015);
  }

  /**
   * Trippy alien laser droplet / psy sweep for phrase turns and drops.
   */
  playPsyZap(time: number, upward = false, pan = 0, level = 0.16): void {
    const dest = this.getDest();
    if (!dest) return;
    const { ctx, out } = dest;
    const dur = 0.13;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(upward ? 190 : 1950, time);
    osc.frequency.exponentialRampToValueAtTime(upward ? 2400 : 145, time + dur);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(10, time);
    filter.frequency.setValueAtTime(upward ? 320 : 2600, time);
    filter.frequency.exponentialRampToValueAtTime(upward ? 3400 : 190, time + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(level, time + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(filter);
    filter.connect(gain);
    this.connectPanned(ctx, gain, out, pan);
    osc.start(time);
    osc.stop(time + dur + 0.015);
  }

  /**
   * Club-grade sequenced lead voice routed through DJ filter + sidechain pump + stereo FX.
   */
  playSequencedLead(
    time: number,
    midiNote: number,
    durSec: number,
    voice: SequencedLeadVoice,
    cutoffHz: number,
    accent: boolean,
    pan = 0,
    level = 0.16
  ): void {
    const club = this.getClubDest();
    if (!club) return;
    const { ctx, backing, fx } = club;
    const safeDur = Math.max(0.045, Math.min(1.4, durSec));
    const baseFreq = Math.max(40, midiToFreq(midiNote));

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(170, time);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';

    const env = ctx.createGain();
    const peak = Math.max(0.02, Math.min(0.4, level * (accent ? 1.15 : 0.94)));
    env.gain.setValueAtTime(0.001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.005);
    const sustainLevel = Math.max(0.001, safeDur > 0.16 ? peak * 0.52 : peak * 0.28);
    env.gain.exponentialRampToValueAtTime(sustainLevel, time + Math.min(0.08, safeDur * 0.5));
    env.gain.exponentialRampToValueAtTime(0.001, time + safeDur);

    hp.connect(lp);
    lp.connect(env);

    const routeFX = (fxSend: number) => {
      this.connectPanned(ctx, env, backing, pan);
      if (fxSend > 0.01) {
        const sendG = ctx.createGain();
        sendG.gain.setValueAtTime(fxSend, time);
        this.connectPanned(ctx, env, sendG, pan * 0.72);
        sendG.connect(fx);
      }
    };

    const clampedCutoff = Math.max(240, Math.min(9000, cutoffHz));

    if (voice === 'samurai_tech') {
      lp.Q.setValueAtTime(accent ? 3.4 : 2.2, time);
      lp.frequency.setValueAtTime(Math.min(12000, clampedCutoff * (accent ? 2.1 : 1.6)), time);
      lp.frequency.exponentialRampToValueAtTime(Math.max(200, 560), time + Math.min(safeDur, 0.24));
      routeFX(0.28);

      const mod = ctx.createOscillator();
      mod.type = 'sine';
      mod.frequency.setValueAtTime(baseFreq * 3.0, time);
      const modG = ctx.createGain();
      modG.gain.setValueAtTime(accent ? 420 : 300, time);
      modG.gain.exponentialRampToValueAtTime(12, time + Math.min(safeDur, 0.032));
      mod.connect(modG);

      for (const det of [-7, 7]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(baseFreq, time);
        osc.detune.setValueAtTime(det, time);
        modG.connect(osc.frequency);
        osc.connect(hp);
        osc.start(time);
        osc.stop(time + safeDur + 0.02);
      }
      mod.start(time);
      mod.stop(time + Math.min(safeDur, 0.04) + 0.01);
      return;
    }

    if (voice === 'euro_apple') {
      lp.Q.setValueAtTime(2.5, time);
      lp.frequency.setValueAtTime(Math.min(12000, clampedCutoff * 2.2), time);
      lp.frequency.exponentialRampToValueAtTime(Math.max(240, 780), time + safeDur);
      routeFX(0.32);

      for (const det of [-10, 0, 10]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(baseFreq, time);
        osc.detune.setValueAtTime(det, time);
        osc.connect(hp);
        osc.start(time);
        osc.stop(time + safeDur + 0.02);
      }

      const subBody = ctx.createOscillator();
      const subBodyG = ctx.createGain();
      subBody.type = 'triangle';
      subBody.frequency.setValueAtTime(Math.max(40, baseFreq * 0.5), time);
      subBodyG.gain.setValueAtTime(0.28, time);
      subBody.connect(subBodyG);
      subBodyG.connect(hp);
      subBody.start(time);
      subBody.stop(time + safeDur + 0.02);
      return;
    }

    if (voice === 'maup_brass') {
      lp.Q.setValueAtTime(accent ? 3.8 : 2.6, time);
      lp.frequency.setValueAtTime(Math.min(11000, clampedCutoff * 1.9), time);
      lp.frequency.exponentialRampToValueAtTime(Math.max(200, 440), time + Math.min(safeDur, 0.25));
      routeFX(0.24);

      for (const det of [-8, 0, 8]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(baseFreq, time);
        osc.detune.setValueAtTime(det, time);
        osc.connect(hp);
        osc.start(time);
        osc.stop(time + safeDur + 0.02);
      }
      if (accent) {
        const subOct = ctx.createOscillator();
        const subOctG = ctx.createGain();
        subOct.type = 'sawtooth';
        subOct.frequency.setValueAtTime(Math.max(40, baseFreq * 0.5), time);
        subOctG.gain.setValueAtTime(0.24, time);
        subOct.connect(subOctG);
        subOctG.connect(hp);
        subOct.start(time);
        subOct.stop(time + safeDur + 0.02);
      }
      return;
    }

    if (voice === 'boris_pluck') {
      lp.Q.setValueAtTime(accent ? 4.4 : 3.2, time);
      lp.frequency.setValueAtTime(Math.min(11000, clampedCutoff * 2.0), time);
      lp.frequency.exponentialRampToValueAtTime(Math.max(200, 420), time + Math.min(safeDur, 0.18));
      routeFX(0.42);

      const carrier = ctx.createOscillator();
      carrier.type = 'sawtooth';
      carrier.frequency.setValueAtTime(baseFreq, time);
      const mod = ctx.createOscillator();
      mod.type = 'sine';
      mod.frequency.setValueAtTime(baseFreq * 2.0, time);
      const modG = ctx.createGain();
      modG.gain.setValueAtTime(accent ? 280 : 190, time);
      modG.gain.exponentialRampToValueAtTime(10, time + Math.min(safeDur, 0.025));
      mod.connect(modG);
      modG.connect(carrier.frequency);
      carrier.connect(hp);
      carrier.start(time);
      mod.start(time);
      carrier.stop(time + safeDur + 0.02);
      mod.stop(time + Math.min(safeDur, 0.035) + 0.01);

      const octPluck = ctx.createOscillator();
      const octG = ctx.createGain();
      octPluck.type = 'triangle';
      octPluck.frequency.setValueAtTime(baseFreq * 2, time);
      octG.gain.setValueAtTime(0.4, time);
      octG.gain.exponentialRampToValueAtTime(0.01, time + Math.min(safeDur, 0.07));
      octPluck.connect(octG);
      octG.connect(hp);
      octPluck.start(time);
      octPluck.stop(time + Math.min(safeDur, 0.085));
      return;
    }

    if (voice === 'fred_anthem') {
      lp.Q.setValueAtTime(2.2, time);
      lp.frequency.setValueAtTime(Math.min(12000, clampedCutoff * 2.1), time);
      lp.frequency.exponentialRampToValueAtTime(Math.max(240, 860), time + safeDur);
      routeFX(0.38);

      for (const det of [-12, 0, 12]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(baseFreq, time);
        osc.detune.setValueAtTime(det, time);
        osc.connect(hp);
        osc.start(time);
        osc.stop(time + safeDur + 0.02);
      }

      const shimmer = ctx.createOscillator();
      const shimmerG = ctx.createGain();
      shimmer.type = 'triangle';
      shimmer.frequency.setValueAtTime(baseFreq * 2, time);
      shimmerG.gain.setValueAtTime(0.22, time);
      shimmer.connect(shimmerG);
      shimmerG.connect(hp);
      shimmer.start(time);
      shimmer.stop(time + safeDur + 0.02);
      return;
    }

    // 'acid_psy': razor-sharp resonant acid/psy lead
    lp.Q.setValueAtTime(7.5, time);
    lp.frequency.setValueAtTime(Math.min(12000, clampedCutoff * 2.4), time);
    lp.frequency.exponentialRampToValueAtTime(Math.max(220, 520), time + safeDur);
    routeFX(0.3);

    const acidOsc = ctx.createOscillator();
    acidOsc.type = 'sawtooth';
    acidOsc.frequency.setValueAtTime(baseFreq, time);
    acidOsc.connect(hp);
    acidOsc.start(time);
    acidOsc.stop(time + safeDur + 0.02);
  }

  /**
   * Diatonic club backing chord stab routed through DJ highpass filter + sidechain pump + spatial FX.
   */
  playClubChordStab(
    time: number,
    rootMidi: number,
    durSec = 0.16,
    level = 0.085,
    isMajor = false
  ): void {
    const club = this.getClubDest();
    if (!club) return;
    const { ctx, backing, fx } = club;
    const safeDur = Math.max(0.05, Math.min(0.45, durSec));

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(2.8, time);
    filter.frequency.setValueAtTime(3200, time);
    filter.frequency.exponentialRampToValueAtTime(640, time + safeDur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(level, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, time + safeDur);

    filter.connect(g);
    g.connect(backing);
    const sendG = ctx.createGain();
    sendG.gain.setValueAtTime(0.2, time);
    g.connect(sendG);
    sendG.connect(fx);

    const intervals = isMajor ? [0, 4, 7, 12] : [0, 3, 7, 12];
    for (let i = 0; i < intervals.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(rootMidi + intervals[i]), time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + safeDur + 0.015);
    }
  }

  /**
   * Zero-melody AAA percussive & saber-slice transients (Beat Saber x Taiko DON/KA x Rhythm Doctor).
   * Routed unducked at 0ms input latency without any melodic pitches.
   */
  playArcadeHitSfx(opts: ArcadeHitSfxOptions): void {
    const club = this.getClubDest();
    if (!club) return;
    const { ctx, kick } = club;
    const t0 = ctx.currentTime;
    const precision01 = Math.max(0, Math.min(1, 1 - opts.absDeltaMs / 130));
    const feverScale = opts.fever ? 1.08 : 1.0;
    const microPan = Math.max(-0.25, Math.min(0.25, opts.pan ?? 0));

    if (opts.kind === 'drop') {
      const sub = ctx.createOscillator();
      const subG = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(140, t0);
      sub.frequency.exponentialRampToValueAtTime(33, t0 + 0.3);
      subG.gain.setValueAtTime(0.001, t0);
      subG.gain.linearRampToValueAtTime(0.58 * feverScale, t0 + 0.004);
      subG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.31);
      sub.connect(subG);
      subG.connect(kick);
      sub.start(t0);
      sub.stop(t0 + 0.32);

      const mid = ctx.createOscillator();
      const midG = ctx.createGain();
      mid.type = 'triangle';
      mid.frequency.setValueAtTime(260, t0);
      mid.frequency.exponentialRampToValueAtTime(64, t0 + 0.075);
      midG.gain.setValueAtTime(0.001, t0);
      midG.gain.linearRampToValueAtTime(0.38 * feverScale, t0 + 0.003);
      midG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.08);
      mid.connect(midG);
      midG.connect(kick);
      mid.start(t0);
      mid.stop(t0 + 0.09);

      if (this.noiseBuffer) {
        const dropClaps = [
          { delay: 0, freq: 1750, pan: 0, gain: 0.34 },
          { delay: 0.009, freq: 2600, pan: -0.55, gain: 0.25 },
          { delay: 0.014, freq: 3100, pan: 0.55, gain: 0.25 }
        ];
        for (const dc of dropClaps) {
          const td = t0 + dc.delay;
          const src = ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(dc.freq, td);
          bp.Q.value = 1.4;
          const ng = ctx.createGain();
          ng.gain.setValueAtTime(0.001, td);
          ng.gain.linearRampToValueAtTime(dc.gain * feverScale, td + 0.003);
          ng.gain.exponentialRampToValueAtTime(0.001, td + 0.15);
          src.connect(bp);
          bp.connect(ng);
          this.connectPanned(ctx, ng, kick, dc.pan);
          src.start(td);
          src.stop(td + 0.165);
        }
      }
      this.playCrash(t0, 0.32);
      return;
    }

    if (opts.kind === 'heavy') {
      const punch = ctx.createOscillator();
      const punchG = ctx.createGain();
      punch.type = 'sine';
      punch.frequency.setValueAtTime(195, t0);
      punch.frequency.exponentialRampToValueAtTime(42, t0 + 0.105);
      punchG.gain.setValueAtTime(0.001, t0);
      punchG.gain.linearRampToValueAtTime(0.54 * feverScale, t0 + 0.003);
      punchG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.112);
      punch.connect(punchG);
      punchG.connect(kick);
      punch.start(t0);
      punch.stop(t0 + 0.12);

      const snap = ctx.createOscillator();
      const snapG = ctx.createGain();
      snap.type = 'triangle';
      snap.frequency.setValueAtTime(1650, t0);
      snap.frequency.exponentialRampToValueAtTime(210, t0 + 0.015);
      snapG.gain.setValueAtTime(0.001, t0);
      snapG.gain.linearRampToValueAtTime(0.34 * feverScale, t0 + 0.002);
      snapG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.019);
      snap.connect(snapG);
      snapG.connect(kick);
      snap.start(t0);
      snap.stop(t0 + 0.024);

      if (this.noiseBuffer) {
        const whips = [
          { delay: 0, freq: 1900, pan: 0, gain: 0.28 },
          { delay: 0.01, freq: 3200, pan: -0.65, gain: 0.25 },
          { delay: 0.01, freq: 4100, pan: 0.65, gain: 0.25 }
        ];
        for (const w of whips) {
          const tw = t0 + w.delay;
          const src = ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(w.freq, tw);
          bp.Q.value = 1.9;
          const ng = ctx.createGain();
          ng.gain.setValueAtTime(0.001, tw);
          ng.gain.linearRampToValueAtTime(w.gain * feverScale, tw + 0.002);
          ng.gain.exponentialRampToValueAtTime(0.001, tw + 0.08);
          src.connect(bp);
          bp.connect(ng);
          this.connectPanned(ctx, ng, kick, w.pan);
          src.start(tw);
          src.stop(tw + 0.09);
        }
      }
      return;
    }

    if (opts.kind === 'twin') {
      // KA: Razor-sharp katana/saber rim-slice stereo-panned subtly on 16th/8th bursts
      const rim = ctx.createOscillator();
      const rimG = ctx.createGain();
      rim.type = 'triangle';
      rim.frequency.setValueAtTime(1280, t0);
      rim.frequency.exponentialRampToValueAtTime(720, t0 + 0.015);
      rimG.gain.setValueAtTime(0.001, t0);
      rimG.gain.linearRampToValueAtTime(0.3 * feverScale, t0 + 0.002);
      rimG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.019);
      rim.connect(rimG);
      this.connectPanned(ctx, rimG, kick, microPan);
      rim.start(t0);
      rim.stop(t0 + 0.024);

      if (this.noiseBuffer) {
        const crackSrc = ctx.createBufferSource();
        crackSrc.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(3200, t0);
        bp.Q.value = 3.6;
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(0.001, t0);
        cg.gain.linearRampToValueAtTime(0.35 * feverScale, t0 + 0.002);
        cg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.022);
        crackSrc.connect(bp);
        bp.connect(cg);
        this.connectPanned(ctx, cg, kick, microPan);
        crackSrc.start(t0);
        crackSrc.stop(t0 + 0.028);

        const sliceSrc = ctx.createBufferSource();
        sliceSrc.buffer = this.noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(8400, t0);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.001, t0);
        sg.gain.linearRampToValueAtTime(0.2 * feverScale, t0 + 0.002);
        sg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.018);
        sliceSrc.connect(hp);
        hp.connect(sg);
        this.connectPanned(ctx, sg, kick, microPan);
        sliceSrc.start(t0);
        sliceSrc.stop(t0 + 0.024);
      }
      return;
    }

    // DON ('drone'): Tight chest punch + plasma air-cut + glassy crystal snap on CRITICAL/ZERO SYNC
    const body = ctx.createOscillator();
    const bodyG = ctx.createGain();
    body.type = 'sine';
    body.frequency.setValueAtTime(185, t0);
    body.frequency.exponentialRampToValueAtTime(49, t0 + 0.055);
    bodyG.gain.setValueAtTime(0.001, t0);
    bodyG.gain.linearRampToValueAtTime((0.46 + precision01 * 0.08) * feverScale, t0 + 0.003);
    bodyG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.06);
    body.connect(bodyG);
    this.connectPanned(ctx, bodyG, kick, microPan * 0.5);
    body.start(t0);
    body.stop(t0 + 0.068);

    const click = ctx.createOscillator();
    const clickG = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(1500, t0);
    click.frequency.exponentialRampToValueAtTime(190, t0 + 0.011);
    clickG.gain.setValueAtTime(0.001, t0);
    clickG.gain.linearRampToValueAtTime(0.28 * feverScale, t0 + 0.002);
    clickG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.015);
    click.connect(clickG);
    this.connectPanned(ctx, clickG, kick, microPan * 0.5);
    click.start(t0);
    click.stop(t0 + 0.02);

    if (this.noiseBuffer) {
      // Plasma saber air-cut sweep
      const cutSrc = ctx.createBufferSource();
      cutSrc.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(3600, t0);
      bp.frequency.exponentialRampToValueAtTime(920, t0 + 0.038);
      bp.Q.value = 2.0;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.001, t0);
      cg.gain.linearRampToValueAtTime(0.3 * feverScale, t0 + 0.002);
      cg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.038);
      cutSrc.connect(bp);
      bp.connect(cg);
      this.connectPanned(ctx, cg, kick, microPan);
      cutSrc.start(t0);
      cutSrc.stop(t0 + 0.045);

      if (opts.absDeltaMs <= 35) {
        const sparkSrc = ctx.createBufferSource();
        sparkSrc.buffer = this.noiseBuffer;
        const shp = ctx.createBiquadFilter();
        shp.type = 'highpass';
        shp.frequency.setValueAtTime(6800, t0);
        const spg = ctx.createGain();
        spg.gain.setValueAtTime(0.001, t0);
        spg.gain.linearRampToValueAtTime(0.24 * feverScale, t0 + 0.002);
        spg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.016);
        sparkSrc.connect(shp);
        shp.connect(spg);
        this.connectPanned(ctx, spg, kick, microPan);
        sparkSrc.start(t0);
        sparkSrc.stop(t0 + 0.022);
      }
    }
  }

  /**
   * Studio metronome woodblock/stick cue for 3 - 2 - 1 - GO! count-in.
   */
  playCountInTick(time: number, accentGo = false): void {
    const dest = this.getDest();
    if (!dest) return;
    const { ctx, out } = dest;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accentGo ? 1320 : 880, time);
    osc.frequency.exponentialRampToValueAtTime(accentGo ? 990 : 660, time + 0.032);
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(accentGo ? 0.24 : 0.17, time + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.036);
    osc.connect(g);
    g.connect(out);
    osc.start(time);
    osc.stop(time + 0.042);

    this.playHat(time, false, accentGo ? 0.16 : 0.1);
  }

  /**
   * Ultra-quiet unpitched closed stick tick when pressing input between notes.
   */
  playGhostStickTap(): void {
    const club = this.getClubDest();
    if (!club || !this.noiseBuffer) return;
    const { ctx, kick } = club;
    const t0 = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7500, t0);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(0.065, t0 + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.014);
    src.connect(hp);
    hp.connect(g);
    g.connect(kick);
    src.start(t0);
    src.stop(t0 + 0.02);
  }

  /**
   * Unpitched muted thud / breaker drop for Early or Miss feedback.
   */
  playRhythmMissSfx(kind: 'early' | 'miss'): void {
    const dest = this.getDest();
    if (!dest) return;
    const { ctx, out } = dest;
    const t0 = ctx.currentTime;

    if (kind === 'early') {
      const thud = ctx.createOscillator();
      const g = ctx.createGain();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(175, t0);
      thud.frequency.exponentialRampToValueAtTime(88, t0 + 0.055);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.18, t0 + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.06);
      thud.connect(g);
      g.connect(out);
      thud.start(t0);
      thud.stop(t0 + 0.065);
      return;
    }

    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, t0);
    sub.frequency.exponentialRampToValueAtTime(46, t0 + 0.11);
    sg.gain.setValueAtTime(0.001, t0);
    sg.gain.linearRampToValueAtTime(0.28, t0 + 0.004);
    sg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.12);
    sub.connect(sg);
    sg.connect(out);
    sub.start(t0);
    sub.stop(t0 + 0.13);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(650, t0);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, t0);
      ng.gain.linearRampToValueAtTime(0.18, t0 + 0.004);
      ng.gain.exponentialRampToValueAtTime(0.001, t0 + 0.095);
      src.connect(lp);
      lp.connect(ng);
      ng.connect(out);
      src.start(t0);
      src.stop(t0 + 0.11);
    }
  }

  /**
   * Snappy Fred again.. UK garage / breakbeat snare with optional short ghost note.
   */
  playUkBreakSnare(time: number, level = 0.34, ghost = false): void {
    const club = this.getClubDest();
    if (!club) return;
    const { ctx, backing, fx } = club;
    if (!ghost && this.playSampleBuffer('snareUk', time, backing, Math.min(0.58, level * 1.12), 1.0)) {
      this.playSampleBuffer('snareUk', time, fx, Math.min(0.14, level * 0.25), 1.0);
      return;
    }
    const dur = ghost ? 0.048 : 0.115;
    const peak = ghost ? level * 0.48 : level;

    const body = ctx.createOscillator();
    const bg = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(ghost ? 250 : 220, time);
    body.frequency.exponentialRampToValueAtTime(135, time + dur * 0.72);
    bg.gain.setValueAtTime(0.001, time);
    bg.gain.linearRampToValueAtTime(peak * 0.75, time + 0.003);
    bg.gain.exponentialRampToValueAtTime(0.001, time + dur);
    body.connect(bg);
    bg.connect(backing);
    body.start(time);
    body.stop(time + dur + 0.01);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(ghost ? 2800 : 2400, time);
      bp.Q.value = ghost ? 2.6 : 1.7;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, time);
      ng.gain.linearRampToValueAtTime(peak, time + 0.002);
      ng.gain.exponentialRampToValueAtTime(0.001, time + dur);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(backing);
      if (!ghost) {
        const sendG = ctx.createGain();
        sendG.gain.setValueAtTime(0.18, time);
        ng.connect(sendG);
        sendG.connect(fx);
      }
      src.start(time);
      src.stop(time + dur + 0.012);
    }
  }

  /**
   * Warm Mau P / Berlin warehouse tom bounce for bar-end kick-dropout fills.
   */
  playClubTomFill(time: number, freqHz = 115, pan = 0, level = 0.32): void {
    const club = this.getClubDest();
    if (!club) return;
    const { ctx, backing } = club;
    const base = Math.max(55, freqHz);

    const osc = ctx.createOscillator();
    const tri = ctx.createOscillator();
    const g = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(base * 1.48, time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, base * 0.68), time + 0.14);

    tri.type = 'triangle';
    tri.frequency.setValueAtTime(base * 1.55, time);
    tri.frequency.exponentialRampToValueAtTime(Math.max(45, base * 0.72), time + 0.08);

    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(level, time + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.155);

    osc.connect(g);
    tri.connect(g);
    this.connectPanned(ctx, g, backing, pan);
    osc.start(time);
    tri.start(time);
    osc.stop(time + 0.165);
    tri.stop(time + 0.165);
  }

  /**
   * Deep detuned dual-saw + sine UK Reese sub-bass swell (Fred again.. / UK Dub).
   */
  playReeseSubBass(time: number, midiNote: number, durSec: number, cutoffHz = 900): void {
    const club = this.getClubDest();
    if (!club) return;
    const { ctx, backing } = club;
    const safeDur = Math.max(0.14, Math.min(1.6, durSec));
    const freq = Math.max(28, midiToFreq(midiNote));

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(3.0, time);
    lp.frequency.setValueAtTime(Math.max(160, cutoffHz * 0.45), time);
    lp.frequency.linearRampToValueAtTime(Math.max(220, Math.min(2600, cutoffHz)), time + safeDur * 0.35);
    lp.frequency.exponentialRampToValueAtTime(Math.max(120, cutoffHz * 0.32), time + safeDur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(0.24, time + 0.018);
    g.gain.exponentialRampToValueAtTime(0.16, time + safeDur * 0.72);
    g.gain.exponentialRampToValueAtTime(0.001, time + safeDur);

    lp.connect(g);
    g.connect(backing);

    for (const det of [-14, 14]) {
      const saw = ctx.createOscillator();
      saw.type = 'sawtooth';
      saw.frequency.setValueAtTime(freq, time);
      saw.detune.setValueAtTime(det, time);
      saw.connect(lp);
      saw.start(time);
      saw.stop(time + safeDur + 0.02);
    }

    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq, time);
    sg.gain.setValueAtTime(0.001, time);
    sg.gain.linearRampToValueAtTime(0.28, time + 0.012);
    sg.gain.exponentialRampToValueAtTime(0.001, time + safeDur);
    sub.connect(sg);
    sg.connect(backing);
    sub.start(time);
    sub.stop(time + safeDur + 0.02);
  }

  /**
   * Warm sidechained diatonic pad swell for Drops (minor or major triad + octave).
   */
  playMinimalPadSwell(
    time: number,
    rootMidi: number,
    durSec: number,
    level = 0.075,
    isMajor = false
  ): void {
    const club = this.getClubDest();
    if (!club) return;
    const { ctx, backing, fx } = club;
    const safeDur = Math.max(0.4, Math.min(3.2, durSec));
    let baseMidi = rootMidi;
    while (baseMidi < 48) baseMidi += 12;
    while (baseMidi > 64) baseMidi -= 12;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(1.6, time);
    filter.frequency.setValueAtTime(420, time);
    filter.frequency.linearRampToValueAtTime(2200, time + safeDur * 0.6);
    filter.frequency.exponentialRampToValueAtTime(520, time + safeDur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, time);
    env.gain.linearRampToValueAtTime(level, time + safeDur * 0.25);
    env.gain.exponentialRampToValueAtTime(0.001, time + safeDur);

    filter.connect(env);
    env.connect(backing);
    const sendG = ctx.createGain();
    sendG.gain.setValueAtTime(0.32, time);
    env.connect(sendG);
    sendG.connect(fx);

    const intervals = isMajor ? [0, 4, 7, 12] : [0, 3, 7, 12];
    for (const iv of intervals) {
      const osc = ctx.createOscillator();
      osc.type = iv === 0 ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(baseMidi + iv), time);
      osc.detune.setValueAtTime((iv - 5) * 2.5, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + safeDur + 0.03);
    }
  }

  /**
   * Club-grade artist drop strike: Mau P stabs, Boris minimal plucks, Fred again.. formant chords,
   * routed through kick-pumped sidechain + warehouse reverb & stereo ping-pong delay.
   */
  playClubDropStrike(opts: JamStrikeOptions): void {
    const club = this.getClubDest();
    if (!club) return;
    const { ctx, kick, sidechain, fx } = club;
    const t0 = ctx.currentTime;
    const pan = opts.pan ?? 0;
    const style = opts.synthStyle ?? 'maup_stab';

    const precision01 = Math.max(0, Math.min(1, 1 - opts.absDeltaMs / 130));
    const flowBoost = Math.min(1, opts.combo / 24) * 520 + (opts.fever ? 620 : 0);

    // 1) Physical 0ms soundsystem sub-knock + crisp rim/clap snap (unducked into kickBus)
    const knock = ctx.createOscillator();
    const knockG = ctx.createGain();
    knock.type = 'sine';
    knock.frequency.setValueAtTime(128 + precision01 * 28, t0);
    knock.frequency.exponentialRampToValueAtTime(42, t0 + 0.052);
    knockG.gain.setValueAtTime(0.001, t0);
    knockG.gain.linearRampToValueAtTime(0.38 + precision01 * 0.1, t0 + 0.003);
    knockG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.075);
    knock.connect(knockG);
    knockG.connect(kick);
    knock.start(t0);
    knock.stop(t0 + 0.082);
    this.playRimPerc(t0, 620 + precision01 * 180, pan * 0.4, 0.13);

    const leadMidi = opts.midiNote + (opts.fever ? 12 : 0);
    const leadFreq = midiToFreq(leadMidi);
    const prevFreq = Math.max(80, Math.min(1600, this.lastLeadFreq));
    this.lastLeadFreq = leadFreq;

    const routeVoice = (node: AudioNode, fxSendAmount: number): void => {
      this.connectPanned(ctx, node, sidechain, pan);
      if (fxSendAmount > 0.01) {
        const sendG = ctx.createGain();
        sendG.gain.value = fxSendAmount;
        this.connectPanned(ctx, node, sendG, pan * 0.8);
        sendG.connect(fx);
      }
    };

    // 2) Massive Beat-1 Club Drop or Heavy Zero-Sync Explosion
    if (opts.kind === 'drop' || (opts.kind === 'heavy' && opts.absDeltaMs <= 18)) {
      const subBoom = ctx.createOscillator();
      const sbG = ctx.createGain();
      subBoom.type = 'sine';
      subBoom.frequency.setValueAtTime(110, t0);
      subBoom.frequency.exponentialRampToValueAtTime(38, t0 + 0.14);
      sbG.gain.setValueAtTime(0.001, t0);
      sbG.gain.linearRampToValueAtTime(0.45, t0 + 0.004);
      sbG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.32);
      subBoom.connect(sbG);
      sbG.connect(kick);
      subBoom.start(t0);
      subBoom.stop(t0 + 0.34);

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 180;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.setValueAtTime(3.2, t0);
      lp.frequency.setValueAtTime(4200 + flowBoost, t0);
      lp.frequency.exponentialRampToValueAtTime(750, t0 + 0.3);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.24, t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.32);
      hp.connect(lp);
      lp.connect(g);
      routeVoice(g, 0.55);

      for (const iv of [0, 3, 7, 10, 12]) {
        const osc = ctx.createOscillator();
        osc.type = iv === 12 ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(midiToFreq(opts.chordRoot + 12 + iv), t0);
        osc.detune.setValueAtTime((iv - 5) * 3, t0);
        osc.connect(hp);
        osc.start(t0);
        osc.stop(t0 + 0.34);
      }
      this.playCrash(t0, 0.3);
      return;
    }

    if (style === 'maup_stab') {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 190;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.setValueAtTime(3.8, t0);
      lp.frequency.setValueAtTime(2900 + flowBoost + precision01 * 700, t0);
      lp.frequency.exponentialRampToValueAtTime(640, t0 + 0.19);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.19 + precision01 * 0.05, t0 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.2);
      hp.connect(lp);
      lp.connect(g);
      routeVoice(g, 0.36);

      const intervals = opts.kind === 'heavy' ? [0, 3, 7, 12] : [0, 3, 7];
      for (let i = 0; i < intervals.length; i++) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        const f = midiToFreq(leadMidi + intervals[i]);
        osc.frequency.setValueAtTime(i === 0 ? prevFreq : f, t0);
        osc.frequency.exponentialRampToValueAtTime(f, t0 + 0.022);
        osc.detune.setValueAtTime((i - 1) * 11, t0);
        osc.connect(hp);
        osc.start(t0);
        osc.stop(t0 + 0.22);
      }
      this.playMauPBass(t0, leadMidi - 12, leadMidi - 14, 0.16, 950, true);
    } else if (style === 'boris_minimal') {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.setValueAtTime(5.5, t0);
      lp.frequency.setValueAtTime(3400 + flowBoost, t0);
      lp.frequency.exponentialRampToValueAtTime(520, t0 + 0.22);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.18 + precision01 * 0.04, t0 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.23);
      lp.connect(g);
      routeVoice(g, 0.48);

      for (const det of [-9, 9]) {
        const osc = ctx.createOscillator();
        osc.type = det < 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(prevFreq, t0);
        osc.frequency.exponentialRampToValueAtTime(leadFreq, t0 + 0.024);
        osc.detune.setValueAtTime(det, t0);
        osc.connect(lp);
        osc.start(t0);
        osc.stop(t0 + 0.25);
      }
      this.playBorisBass(t0, leadMidi - 12, 0.17, 1500, opts.kind === 'heavy');
    } else if (style === 'fred_euphoria') {
      const f1 = ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.Q.value = 2.6;
      f1.frequency.setValueAtTime(560, t0);
      f1.frequency.exponentialRampToValueAtTime(840, t0 + 0.18);

      const f2 = ctx.createBiquadFilter();
      f2.type = 'bandpass';
      f2.Q.value = 3.2;
      f2.frequency.setValueAtTime(1180, t0);
      f2.frequency.exponentialRampToValueAtTime(1650, t0 + 0.18);

      const mixG = ctx.createGain();
      mixG.gain.setValueAtTime(0.001, t0);
      mixG.gain.linearRampToValueAtTime(0.22 + precision01 * 0.05, t0 + 0.008);
      mixG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28);
      f1.connect(mixG);
      f2.connect(mixG);
      routeVoice(mixG, 0.44);

      const chordIntervals = opts.kind === 'heavy' ? [0, 3, 7, 10, 14] : [0, 3, 7, 10];
      for (let i = 0; i < chordIntervals.length; i++) {
        const osc = ctx.createOscillator();
        osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(midiToFreq(leadMidi + chordIntervals[i]), t0);
        osc.detune.setValueAtTime((i - 2) * 8, t0);
        osc.connect(f1);
        osc.connect(f2);
        osc.start(t0);
        osc.stop(t0 + 0.3);
      }
      this.playFredRumbleBass(t0, opts.chordRoot - 12, 0.19, 1100);
    } else if (style === 'acid_warehouse') {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.setValueAtTime(13.5, t0);
      lp.frequency.setValueAtTime(3800 + flowBoost, t0);
      lp.frequency.exponentialRampToValueAtTime(480, t0 + 0.21);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.2 + precision01 * 0.04, t0 + 0.004);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
      lp.connect(g);
      routeVoice(g, 0.38);

      for (const iv of [0, 7]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        const f = midiToFreq(leadMidi + iv);
        osc.frequency.setValueAtTime(iv === 0 ? prevFreq : f, t0);
        osc.frequency.exponentialRampToValueAtTime(f, t0 + 0.025);
        osc.connect(lp);
        osc.start(t0);
        osc.stop(t0 + 0.24);
      }
    } else {
      this.playPsyFMLead(t0, leadMidi, 0.18, 3000 + flowBoost, 2.5, 480, pan, 0.16);
      this.playRaveStab(t0, leadMidi, 0.14, 0.11);
    }

    // 3) Near-0ms Crystalline Harmonic Shimmer (<= 18ms)
    if (opts.absDeltaMs <= 18) {
      const shimmer = ctx.createOscillator();
      const sg = ctx.createGain();
      shimmer.type = 'triangle';
      shimmer.frequency.setValueAtTime(midiToFreq(leadMidi + 12), t0);
      sg.gain.setValueAtTime(0.001, t0);
      sg.gain.linearRampToValueAtTime(0.085, t0 + 0.006);
      sg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
      shimmer.connect(sg);
      routeVoice(sg, 0.5);
      shimmer.start(t0);
      shimmer.stop(t0 + 0.25);
    }
  }

  playJamStrike(opts: JamStrikeOptions): void {
    this.playClubDropStrike(opts);
  }

  /**
   * Subtle in-key muted synth pluck when player jams freely in empty air between notes.
   */
  playJamGhostTap(chordRoot: number): void {
    const dest = this.getDest();
    if (!dest) return;
    const { ctx, out } = dest;
    const t0 = ctx.currentTime;

    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(midiToFreq(chordRoot + 12), t0);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(950, t0);
    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(0.08, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.065);

    osc.connect(lp);
    lp.connect(g);
    g.connect(out);
    osc.start(t0);
    osc.stop(t0 + 0.075);
    this.playHat(t0, false, 0.09);
  }

  playChipPulse(
    time: number,
    midiNote: number,
    durSec = 0.14,
    level = 0.11,
    wave: 'square' | 'triangle' = 'square'
  ): void {
    const dest = this.getDest();
    if (!dest) return;
    const { ctx, out } = dest;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(midiToFreq(midiNote), time);
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(level, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, time + durSec);
    osc.connect(g);
    g.connect(out);
    osc.start(time);
    osc.stop(time + durSec + 0.01);
  }

  playChipBass(time: number, midiNote: number, durSec = 0.18, level = 0.16): void {
    this.playChipPulse(time, midiNote, durSec, level, 'triangle');
  }

  private playBombBoom(time: number): void {
    const dest = this.getDest();
    if (!dest || !this.noiseBuffer) return;
    const { ctx, out } = dest;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1800, time);
    lp.frequency.exponentialRampToValueAtTime(130, time + 0.34);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.36, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.36);
    src.connect(lp);
    lp.connect(g);
    g.connect(out);
    src.start(time);
    src.stop(time + 0.37);
  }

  playChipPopArp(combo: number, onBeat: boolean, isBomb = false): void {
    if (onBeat) {
      this.playOnBeatSuperPop(combo, isBomb);
      return;
    }
    const dest = this.getDest();
    if (!dest) return;
    const { ctx, out } = dest;
    const t0 = ctx.currentTime;

    // Crisp 8-bit pop thump (140Hz -> 60Hz triangle kicklet)
    const thump = ctx.createOscillator();
    const thumpG = ctx.createGain();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(140, t0);
    thump.frequency.exponentialRampToValueAtTime(60, t0 + 0.07);
    thumpG.gain.setValueAtTime(0.24, t0);
    thumpG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.08);
    thump.connect(thumpG);
    thumpG.connect(out);
    thump.start(t0);
    thump.stop(t0 + 0.09);

    const transpose = Math.min(12, Math.floor(combo / 2));
    const base = 60 + transpose;
    const steps = [0, 4, 7, 12];
    for (let i = 0; i < steps.length; i++) {
      this.playChipPulse(t0 + i * 0.032, base + steps[i], 0.11, 0.11, 'square');
    }

    if (isBomb) {
      this.playBombBoom(t0);
    }
  }

  /**
   * Signature celebratory jackpot sound exclusively for ON-BEAT 10 clears.
   */
  playOnBeatSuperPop(combo: number, isBomb = false): void {
    const dest = this.getDest();
    if (!dest) return;
    const { ctx } = dest;
    const t0 = ctx.currentTime;

    // Punchy rhythm kick + clap
    this.playKick(t0, 0.92);
    this.playClap(t0 + 0.006, 0.28);

    const transpose = Math.min(12, Math.floor(combo / 2));
    const base = 64 + transpose;

    // Dual-voice harmony chord stab
    this.playRaveStab(t0, base, 0.18, 0.14);

    // Sparkling 6-note high-speed octave cascade
    const cascade = [0, 4, 7, 11, 12, 16];
    for (let i = 0; i < cascade.length; i++) {
      this.playChipPulse(t0 + i * 0.025, base + 12 + cascade[i], 0.12, 0.13, 'square');
    }

    if (isBomb) {
      this.playBombBoom(t0);
    }
  }

  playChipError(): void {
    const dest = this.getDest();
    if (!dest) return;
    const { ctx } = dest;
    const t0 = ctx.currentTime;
    this.playChipPulse(t0, 45, 0.07, 0.13, 'square');
    this.playChipPulse(t0 + 0.06, 40, 0.11, 0.13, 'square');
  }

  playLevelUpFanfare(): void {
    const dest = this.getDest();
    if (!dest) return;
    const { ctx } = dest;
    const t0 = ctx.currentTime;
    const notes = [60, 64, 67, 72, 76];
    for (let i = 0; i < notes.length; i++) {
      this.playChipPulse(t0 + i * 0.055, notes[i], i === notes.length - 1 ? 0.26 : 0.08, 0.14, 'square');
    }
  }

  /**
   * Friendly 3-note chime alerting player that no valid rectangle moves remain before board refill.
   */
  playNoMovesAlert(): void {
    const dest = this.getDest();
    if (!dest) return;
    const { ctx } = dest;
    const t0 = ctx.currentTime;
    // E5 -> C5 -> G5
    this.playChipPulse(t0, 76, 0.085, 0.13, 'square');
    this.playChipPulse(t0 + 0.075, 72, 0.085, 0.13, 'triangle');
    this.playChipPulse(t0 + 0.15, 79, 0.16, 0.15, 'square');
  }
}
