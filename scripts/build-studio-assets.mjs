import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const AUDIO_DIR = path.join(ROOT, 'src', 'assets', 'audio');

const SAMPLE_RATE = 44100;

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
}

function encodeWavMono16(samples, sampleRate = SAMPLE_RATE) {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // Byte rate
  buf.writeUInt16LE(2, 32); // Block align
  buf.writeUInt16LE(16, 34); // Bits per sample
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataBytes, 40);

  let peak = 0;
  for (let i = 0; i < numSamples; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  const scale = peak > 0.96 ? 0.96 / peak : 1.0;

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] * scale));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buf;
}

function writeWav(filename, durationSec, synthFn) {
  const len = Math.max(256, Math.floor(SAMPLE_RATE * durationSec));
  const samples = new Float32Array(len);
  synthFn(samples, SAMPLE_RATE);
  // 2ms fade-out tail guard for click-free playback
  const tail = Math.min(len, Math.floor(SAMPLE_RATE * 0.004));
  for (let i = 0; i < tail; i++) {
    samples[len - 1 - i] *= i / tail;
  }
  const outPath = path.join(AUDIO_DIR, filename);
  fs.writeFileSync(outPath, encodeWavMono16(samples, SAMPLE_RATE));
  return outPath;
}

function main() {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  const rand = makeRng(9092026);
  const TWO_PI = Math.PI * 2;

  // 1. 909 Analog Club Kick: punchy chest knock + clean sub decay
  writeWav('club_kick_909.wav', 0.24, (buf, sr) => {
    let phase = 0;
    let clickPhase = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sr;
      const fBody = 37 + 168 * Math.exp(-t * 38) + 28 * Math.exp(-t * 14);
      phase += (TWO_PI * fBody) / sr;
      const bodyEnv = Math.min(1, t / 0.002) * Math.exp(-t * 13.5);

      const fClick = 170 + 1350 * Math.exp(-t * 165);
      clickPhase += (TWO_PI * fClick) / sr;
      const clickEnv = Math.exp(-t * 130) * 0.42;

      const raw = Math.sin(phase) * bodyEnv * 1.15 + Math.sin(clickPhase) * clickEnv;
      buf[i] = Math.tanh(raw * 1.38) * 0.92;
    }
  });

  // 2. 909 Club Clap: 3 micro-flammed slaps + bandpass air tail
  writeWav('club_clap_909.wav', 0.21, (buf, sr) => {
    let lp1 = 0;
    let lp2 = 0;
    const offsets = [0, 0.011, 0.022, 0.032];
    for (let i = 0; i < buf.length; i++) {
      const t = i / sr;
      const white = rand();
      // Simple bandpass approximation centered around ~1.4kHz
      lp1 += (white - lp1) * 0.36;
      lp2 += (lp1 - lp2) * 0.14;
      const bp = (lp1 - lp2) * 2.2;

      let env = 0;
      for (let k = 0; k < offsets.length; k++) {
        const dt = t - offsets[k];
        if (dt >= 0) {
          const decay = k === offsets.length - 1 ? 19 : 95;
          const wt = k === offsets.length - 1 ? 0.95 : 0.72;
          env += wt * Math.exp(-dt * decay);
        }
      }
      buf[i] = Math.tanh(bp * env * 1.4) * 0.85;
    }
  });

  // 3. 909 Open & Closed Hi-Hats (6 metallic partials + HF shimmer)
  const hatRatios = [263, 400, 421, 474, 587, 845];
  const makeHat = (filename, dur, decayRate) =>
    writeWav(filename, dur, (buf, sr) => {
      let prev = 0;
      const phases = new Float64Array(hatRatios.length);
      for (let i = 0; i < buf.length; i++) {
        const t = i / sr;
        let metal = 0;
        for (let r = 0; r < hatRatios.length; r++) {
          phases[r] += (TWO_PI * hatRatios[r] * 1.62) / sr;
          metal += Math.sin(phases[r]) >= 0 ? 1 : -1;
        }
        metal /= hatRatios.length;
        const mix = metal * 0.55 + rand() * 0.45;
        // Highpass filter
        const hp = mix - prev * 0.86;
        prev = mix;
        const env = Math.min(1, t / 0.0015) * Math.exp(-t * decayRate);
        buf[i] = Math.tanh(hp * env * 1.5) * 0.82;
      }
    });

  makeHat('club_hat_closed.wav', 0.06, 72);
  makeHat('club_hat_open.wav', 0.22, 17);

  // 4. UK Garage / Breakbeat Snare
  writeWav('club_snare_uk.wav', 0.16, (buf, sr) => {
    let phase = 0;
    let prev = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sr;
      const fBody = 142 + 125 * Math.exp(-t * 48);
      phase += (TWO_PI * fBody) / sr;
      const toneEnv = Math.exp(-t * 32) * 0.72;
      const n = rand();
      const hp = n - prev * 0.65;
      prev = n;
      const wireEnv = Math.exp(-t * 21) * 0.65;
      buf[i] = Math.tanh((Math.sin(phase) * toneEnv + hp * wireEnv) * 1.45) * 0.88;
    }
  });

  // 5. NEON SLING MERGE: Orb Slingshot Fire
  writeWav('orb_fire.wav', 0.13, (buf, sr) => {
    let ph = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sr;
      const freq = 180 + 460 * (1 - Math.exp(-t * 24));
      ph += (TWO_PI * freq) / sr;
      const env = Math.min(1, t / 0.005) * Math.exp(-t * 22);
      const air = rand() * Math.exp(-t * 38) * 0.16;
      buf[i] = Math.tanh((Math.sin(ph) * 0.85 + Math.sin(ph * 2) * 0.25 + air) * env) * 0.85;
    }
  });

  // 6. NEON SLING MERGE: Tactile Glass/Neon Orb Collision Bounce
  writeWav('orb_bounce.wav', 0.075, (buf, sr) => {
    let ph1 = 0;
    let ph2 = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sr;
      const f = 220 + 340 * Math.exp(-t * 55);
      ph1 += (TWO_PI * f) / sr;
      ph2 += (TWO_PI * f * 2.41) / sr;
      const env = Math.min(1, t / 0.002) * Math.exp(-t * 48);
      buf[i] = (Math.sin(ph1) * 0.72 + Math.sin(ph2) * 0.28) * env * 0.8;
    }
  });

  // 7. NEON SLING MERGE: Crystalline Merge Pop + Harmonic Sparkle
  writeWav('orb_merge.wav', 0.25, (buf, sr) => {
    let ph1 = 0;
    let ph2 = 0;
    let ph3 = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sr;
      const f = 293.66 + 440 * (1 - Math.exp(-t * 16)); // D4 ascending shimmer
      ph1 += (TWO_PI * f) / sr;
      ph2 += (TWO_PI * f * 1.5) / sr;
      ph3 += (TWO_PI * f * 2.0) / sr;
      const env = Math.min(1, t / 0.004) * Math.exp(-t * 13);
      const pop = Math.sin(ph1) * 0.55 + Math.sin(ph2) * 0.3 + Math.sin(ph3) * 0.25;
      buf[i] = Math.tanh(pop * env * 1.25) * 0.86;
    }
  });

  // 8. NEON SLING MERGE: Supernova / High-Tier Merge Explosion
  writeWav('orb_supernova.wav', 0.45, (buf, sr) => {
    let pSub = 0;
    let p5 = 0;
    let pOct = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sr;
      const fSub = 44 + 130 * Math.exp(-t * 28);
      pSub += (TWO_PI * fSub) / sr;
      p5 += (TWO_PI * 440) / sr;
      pOct += (TWO_PI * 587.33) / sr; // D5
      const subEnv = Math.min(1, t / 0.004) * Math.exp(-t * 6.5);
      const chordEnv = Math.min(1, t / 0.012) * Math.exp(-t * 7.2);
      const burst = Math.sin(pSub) * subEnv * 0.85 + (Math.sin(p5) + Math.sin(pOct)) * 0.32 * chordEnv + rand() * Math.exp(-t * 18) * 0.14;
      buf[i] = Math.tanh(burst * 1.2) * 0.9;
    }
  });

  // 9. NEON SLING MERGE: Overdrive Pulse Shockwave Skill
  writeWav('orb_shockwave.wav', 0.34, (buf, sr) => {
    let ph = 0;
    let prev = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sr;
      const sweep = t < 0.08 ? 95 + t * 11000 : 975 * Math.exp(-(t - 0.08) * 8.5);
      ph += (TWO_PI * Math.max(45, sweep)) / sr;
      const n = rand();
      const hp = n - prev * 0.7;
      prev = n;
      const env = Math.min(1, t / 0.005) * Math.exp(-t * 8.8);
      buf[i] = Math.tanh((Math.sin(ph) * 0.75 + hp * 0.32) * env * 1.35) * 0.88;
    }
  });

  console.log(`Generated 10 studio WAV samples in ${AUDIO_DIR}`);
}

main();
