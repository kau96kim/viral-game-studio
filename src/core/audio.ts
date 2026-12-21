export { VariableBpmClock } from './beatClock';

export type HitSoundQuality = 'perfect' | 'great' | 'early' | 'miss' | 'fever';

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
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
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 5;
      comp.attack.value = 0.002;
      comp.release.value = 0.14;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;
      this.master.connect(comp);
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

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.015);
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
    osc.frequency.setValueAtTime(160 * punch, time);
    osc.frequency.exponentialRampToValueAtTime(46, time + 0.075);
    osc.frequency.exponentialRampToValueAtTime(34, time + 0.24);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.88 * punch, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.26);

    osc.connect(gain);
    gain.connect(out);
    osc.start(time);
    osc.stop(time + 0.27);

    // Sub click transient
    const click = ctx.createOscillator();
    const clickGain = ctx.createGain();
    click.type = 'triangle';
    click.frequency.setValueAtTime(1150, time);
    click.frequency.exponentialRampToValueAtTime(140, time + 0.018);
    clickGain.gain.setValueAtTime(0.28 * punch, time);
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
    filter.Q.setValueAtTime(accent ? 13 : 8, time);
    filter.frequency.setValueAtTime(cutoffHz * (accent ? 2.4 : 1.4), time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(180, cutoffHz * 0.35), time + durSec);

    const gain = ctx.createGain();
    const peak = accent ? 0.3 : 0.21;
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(peak, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, time + durSec);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(time);
    osc.stop(time + durSec + 0.015);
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
        osc.frequency.setValueAtTime(midiToFreq(notes[i]), time + i * 0.012);
        g.gain.setValueAtTime(0.001, time + i * 0.012);
        g.gain.linearRampToValueAtTime(quality === 'fever' ? 0.14 : 0.12, time + i * 0.012 + 0.004);
        g.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
        osc.connect(g);
        g.connect(out);
        osc.start(time + i * 0.012);
        osc.stop(time + 0.17);
      }
      this.playHat(time, false, 0.2);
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

  playChipPopArp(combo: number, onBeat: boolean, isBomb = false): void {
    const dest = this.getDest();
    if (!dest) return;
    const { ctx, out } = dest;
    const t0 = ctx.currentTime;
    const transpose = Math.min(12, Math.floor(combo / 2));
    const base = 60 + transpose;
    const steps = onBeat ? [0, 4, 7, 12] : [0, 4, 7];

    for (let i = 0; i < steps.length; i++) {
      const start = t0 + i * 0.032;
      this.playChipPulse(start, base + steps[i], 0.11, onBeat ? 0.15 : 0.1, 'square');
    }

    if (isBomb && this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1600, t0);
      lp.frequency.exponentialRampToValueAtTime(160, t0 + 0.28);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.32, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3);
      src.connect(lp);
      lp.connect(g);
      g.connect(out);
      src.start(t0);
      src.stop(t0 + 0.31);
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
}
