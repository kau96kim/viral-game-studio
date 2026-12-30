import { Howl, Howler } from 'howler';
import * as Tone from 'tone';
import orbBounceUrl from '../assets/audio/orb_bounce.wav?url';
import orbFireUrl from '../assets/audio/orb_fire.wav?url';
import orbMergeUrl from '../assets/audio/orb_merge.wav?url';
import orbShockwaveUrl from '../assets/audio/orb_shockwave.wav?url';
import orbSupernovaUrl from '../assets/audio/orb_supernova.wav?url';

export type StudioSfxKey = 'fire' | 'bounce' | 'merge' | 'supernova' | 'shockwave';

const SFX_URLS: Record<StudioSfxKey, string> = {
  fire: orbFireUrl,
  bounce: orbBounceUrl,
  merge: orbMergeUrl,
  supernova: orbSupernovaUrl,
  shockwave: orbShockwaveUrl
};

// D-minor pentatonic scale notes for musical chain-merge synth reinforcement
const D_MINOR_PENTA = ['D4', 'F4', 'G4', 'A4', 'C5', 'D5', 'F5', 'G5', 'A5', 'C6', 'D6'];

export class StudioSampleBank {
  private howls = new Map<StudioSfxKey, Howl>();
  private muted = false;
  private preloaded = false;
  private toneStarted = false;
  private synth: Tone.PolySynth | null = null;
  private reverb: Tone.Reverb | null = null;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
    Howler.mute(initialMuted);
  }

  preload(): void {
    if (this.preloaded) return;
    this.preloaded = true;
    (Object.keys(SFX_URLS) as StudioSfxKey[]).forEach((key) => {
      const howl = new Howl({
        src: [SFX_URLS[key]],
        preload: true,
        volume: key === 'bounce' ? 0.35 : 0.72
      });
      this.howls.set(key, howl);
    });
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    Howler.mute(muted);
    if (this.toneStarted) {
      Tone.getDestination().mute = muted;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  async unlock(): Promise<void> {
    this.preload();
    try {
      if (Howler.ctx && Howler.ctx.state === 'suspended') {
        await Howler.ctx.resume();
      }
    } catch {
      // Safe no-op on restricted browsers
    }

    try {
      if (!this.toneStarted) {
        await Tone.start();
        Tone.getDestination().mute = this.muted;
        const filter = new Tone.Filter(3400, 'lowpass').toDestination();
        this.reverb = new Tone.Reverb({ decay: 1.35, wet: 0.24 }).connect(filter);
        this.synth = new Tone.PolySynth(Tone.Synth, {
          oscillator: { type: 'triangle' },
          envelope: { attack: 0.008, decay: 0.14, sustain: 0.18, release: 0.36 }
        }).connect(this.reverb);
        this.synth.volume.value = -10;
        this.toneStarted = true;
      }
    } catch {
      // Safe fallback if Tone audio context is blocked before gesture
    }
  }

  playSample(
    key: StudioSfxKey,
    opts?: { volume?: number; rate?: number; pan?: number }
  ): void {
    if (this.muted) return;
    if (!this.preloaded) this.preload();
    const howl = this.howls.get(key);
    if (!howl) return;

    const id = howl.play();
    if (opts?.volume !== undefined) {
      howl.volume(Math.max(0.05, Math.min(1, opts.volume)), id);
    }
    if (opts?.rate !== undefined) {
      howl.rate(Math.max(0.55, Math.min(2.2, opts.rate)), id);
    }
    if (opts?.pan !== undefined) {
      howl.stereo(Math.max(-0.85, Math.min(0.85, opts.pan)), id);
    }
  }

  playChainMergeChord(chainCount: number, tier: number): void {
    if (this.muted || !this.toneStarted || !this.synth) return;
    const baseIdx = Math.min(
      D_MINOR_PENTA.length - 1,
      Math.max(0, (tier - 1) + Math.min(5, Math.max(0, chainCount - 1)))
    );
    const rootNote = D_MINOR_PENTA[baseIdx];
    const harmIdx = Math.min(D_MINOR_PENTA.length - 1, baseIdx + 2);
    const notes = chainCount >= 3 || tier >= 6 ? [rootNote, D_MINOR_PENTA[harmIdx]] : [rootNote];
    try {
      this.synth.triggerAttackRelease(notes, chainCount >= 3 ? '8n' : '16n');
    } catch {
      // Ignore rapid overlapping scheduler edges
    }
  }
}
