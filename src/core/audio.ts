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

export interface JamStrikeOptions {
  midiNote: number;
  chordRoot: number;
  kind: 'drone' | 'twin' | 'heavy';
  absDeltaMs: number;
  combo: number;
  fever: boolean;
  subgenre?: PsySubgenre;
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
  private noiseBuffer: AudioBuffer | null = null;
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
      comp.threshold.value = -13;
      comp.knee.value = 16;
      comp.ratio.value = 4.5;
      comp.attack.value = 0.002;
      comp.release.value = 0.14;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.88;
      this.master.connect(saturator);
      saturator.connect(comp);
      comp.connect(this.ctx.destination);

      const sampleRate = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sampleRate, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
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
    const dest = this.getDest();
    if (!dest || !this.noiseBuffer) return;
    const { ctx, out } = dest;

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
    const dest = this.getDest();
    if (!dest || !this.noiseBuffer) return;
    const { ctx, out } = dest;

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
    const dest = this.getDest();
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
    const dest = this.getDest();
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
    out: GainNode,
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
   * Tight laser-focused Psytrance kick (stays razor clean at 150-208 BPM).
   */
  playPsyKick(time: number, punch = 1): void {
    const dest = this.getDest();
    if (!dest) return;
    const { ctx, out } = dest;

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
    gain.connect(out);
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
    clickG.connect(out);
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
    const dest = this.getDest();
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
   * Musician's keysounded rave/psy jam hit: plays immediately in-key with club weight,
   * stereo panning, subgenre-morphed lead voice, and crystalline 0ms harmonic bloom.
   */
  playJamStrike(opts: JamStrikeOptions): void {
    const dest = this.getDest();
    if (!dest) return;
    const { ctx, out } = dest;
    const t0 = ctx.currentTime;
    const pan = opts.pan ?? 0;
    const subgenre = opts.subgenre ?? 'techno';

    const precision01 = Math.max(0, Math.min(1, 1 - opts.absDeltaMs / 130));
    const flowBoost = Math.min(1, opts.combo / 24) * 550 + (opts.fever ? 650 : 0);

    // 1) Tactile club punch transient (135Hz -> 48Hz) + crisp snap
    const punchOsc = ctx.createOscillator();
    const punchG = ctx.createGain();
    punchOsc.type = 'triangle';
    punchOsc.frequency.setValueAtTime(135 + precision01 * 35, t0);
    punchOsc.frequency.exponentialRampToValueAtTime(48, t0 + 0.055);
    punchG.gain.setValueAtTime(0.001, t0);
    punchG.gain.linearRampToValueAtTime(0.32 + precision01 * 0.1, t0 + 0.003);
    punchG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.075);
    punchOsc.connect(punchG);
    punchG.connect(out);
    punchOsc.start(t0);
    punchOsc.stop(t0 + 0.08);
    this.playHat(t0, false, 0.16 + precision01 * 0.08);

    // 2) Subgenre-morphed in-key instrument voice with stereo panning
    const leadMidi = opts.midiNote + (opts.fever ? 12 : 0);
    if (opts.kind === 'heavy') {
      this.playRaveStab(t0, opts.chordRoot, 0.28, 0.19);
      this.playRaveLead(t0, leadMidi, 0.28, 3400 + flowBoost * 0.5, true);
      if (subgenre === 'forest' || subgenre === 'darkpsy' || subgenre === 'hitech') {
        this.playPsyFMLead(t0, leadMidi, 0.22, 3200, 2.5, 580, pan, 0.16);
        this.playPsyZap(t0, true, pan, 0.14);
      }
      this.playChipBass(t0, opts.chordRoot - 12, 0.24, 0.22);
      this.playCrash(t0, 0.22);
    } else if (opts.kind === 'twin' || subgenre === 'acid') {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(subgenre === 'acid' ? 13 : 11, t0);
      filter.frequency.setValueAtTime(3600 + flowBoost, t0);
      filter.frequency.exponentialRampToValueAtTime(620, t0 + 0.18);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.18 + precision01 * 0.04, t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.19);
      filter.connect(g);
      this.connectPanned(ctx, g, out, pan);

      for (const offset of [0, 7]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(midiToFreq(leadMidi + offset), t0);
        osc.connect(filter);
        osc.start(t0);
        osc.stop(t0 + 0.2);
      }
    } else if (subgenre === 'forest' || subgenre === 'darkpsy' || subgenre === 'hitech') {
      // Aggressive FM Cyber-Lead + sub punch for late-stage psy intensity
      this.playPsyFMLead(t0, leadMidi, 0.19, 3200 + flowBoost, 2.5, 520, pan, 0.17);
      this.playPsyFMLead(t0, leadMidi + 7, 0.15, 2600 + flowBoost, 1.5, 340, pan * 0.5, 0.09);
    } else {
      // Goa / Full-On bright supersaw or Techno supersaw
      const cutoff =
        (subgenre === 'goa' || subgenre === 'fullon' ? 2900 : 2300) + flowBoost + precision01 * 900;
      const dur = 0.24;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(subgenre === 'goa' || subgenre === 'fullon' ? 7.2 : 5.2, t0);
      filter.frequency.setValueAtTime(cutoff * 1.75, t0);
      filter.frequency.exponentialRampToValueAtTime(Math.max(480, cutoff * 0.42), t0 + dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.15 + precision01 * 0.05, t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      filter.connect(g);
      this.connectPanned(ctx, g, out, pan);

      const leadFreq = midiToFreq(leadMidi);
      for (const detune of [-13, 0, 13]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(leadFreq, t0);
        osc.detune.setValueAtTime(detune, t0);
        osc.connect(filter);
        osc.start(t0);
        osc.stop(t0 + dur + 0.015);
      }

      const subOsc = ctx.createOscillator();
      subOsc.type = 'triangle';
      subOsc.frequency.setValueAtTime(midiToFreq(leadMidi - 12), t0);
      subOsc.connect(filter);
      subOsc.start(t0);
      subOsc.stop(t0 + dur + 0.015);

      if (subgenre === 'goa' || subgenre === 'fullon') {
        this.playChipPulse(t0, leadMidi + 12, 0.14, 0.075, 'triangle');
      }
    }

    // 3) Near-0ms crystalline octave + fifth shimmer bloom (<= 18ms)
    if (opts.absDeltaMs <= 18) {
      for (const shimmerOffset of [12, 19]) {
        const osc = ctx.createOscillator();
        const sg = ctx.createGain();
        osc.type = shimmerOffset === 12 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(midiToFreq(leadMidi + shimmerOffset), t0);
        sg.gain.setValueAtTime(0.001, t0);
        sg.gain.linearRampToValueAtTime(0.095, t0 + 0.008);
        sg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.26);
        osc.connect(sg);
        this.connectPanned(ctx, sg, out, pan);
        osc.start(t0);
        osc.stop(t0 + 0.27);
      }
    }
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
