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

  // 5. MEOW SLING MERGE: Soft Plush Paw-Launch Pop-Whoosh
  writeWav('orb_fire.wav', 0.13, (buf, sr) => {
    let ph = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sr;
      const freq = 260 + 420 * (1 - Math.exp(-t * 28));
      ph += (TWO_PI * freq) / sr;
      const env = Math.min(1, t / 0.005) * Math.exp(-t * 24);
      const air = rand() * Math.exp(-t * 42) * 0.1;
      buf[i] = Math.tanh((Math.sin(ph) * 0.85 + Math.sin(ph * 2) * 0.2 + air) * env) * 0.82;
    }
  });

  // 6. MEOW SLING MERGE: Soft Marshmallow / Cushion Plop Bounce
  writeWav('orb_bounce.wav', 0.07, (buf, sr) => {
    let ph1 = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sr;
      const f = 195 + 165 * Math.exp(-t * 60);
      ph1 += (TWO_PI * f) / sr;
      const env = Math.min(1, t / 0.003) * Math.exp(-t * 46);
      buf[i] = Math.sin(ph1) * env * 0.72;
    }
  });

  // 7. MEOW SLING MERGE: Cute Bubbly Pop + Rising Kitten Chirp ("Mew!")
  writeWav('orb_merge.wav', 0.24, (buf, sr) => {
    let pMew = 0;
    let pBell = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sr;
      const fMew = 520 + 460 * Math.sin(Math.min(Math.PI, (t / 0.16) * Math.PI * 0.82));
      pMew += (TWO_PI * fMew) / sr;
      pBell += (TWO_PI * 1046.5) / sr; // C6 sparkle chime
      const mewEnv = Math.min(1, t / 0.014) * Math.exp(-t * 14);
      const bellEnv = t > 0.03 ? Math.min(1, (t - 0.03) / 0.006) * Math.exp(-(t - 0.03) * 15) : 0;
      const tone = Math.sin(pMew) * 0.65 * mewEnv + Math.sin(pMew * 2) * 0.18 * mewEnv + Math.sin(pBell) * 0.35 * bellEnv;
      buf[i] = Math.tanh(tone * 1.15) * 0.85;
    }
  });

  // 8. MEOW SLING MERGE: Sparkling Cat Queen Music-Box Fanfare
  writeWav('orb_supernova.wav', 0.48, (buf, sr) => {
    let pF5 = 0;
    let pA5 = 0;
    let pC6 = 0;
    let pF6 = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sr;
      pF5 += (TWO_PI * 698.46) / sr;
      pA5 += (TWO_PI * 880.0) / sr;
      pC6 += (TWO_PI * 1046.5) / sr;
      pF6 += (TWO_PI * 1396.91) / sr;
      const e1 = Math.min(1, t / 0.008) * Math.exp(-t * 7.5);
      const e2 = t > 0.06 ? Math.min(1, (t - 0.06) / 0.008) * Math.exp(-(t - 0.06) * 7.5) : 0;
      const e3 = t > 0.12 ? Math.min(1, (t - 0.12) / 0.008) * Math.exp(-(t - 0.12) * 7.0) : 0;
      const tone = Math.sin(pF5) * 0.42 * e1 + Math.sin(pA5) * 0.36 * e2 + (Math.sin(pC6) * 0.34 + Math.sin(pF6) * 0.28) * e3;
      buf[i] = Math.tanh(tone * 1.2) * 0.88;
    }
  });

  // 9. MEOW SLING MERGE: Bouncy Paw Boop Shockwave
  writeWav('orb_shockwave.wav', 0.32, (buf, sr) => {
    let ph = 0;
    for (let i = 0; i < buf.length; i++) {
      const t = i / sr;
      const sweep = 240 + 780 * Math.exp(-t * 14) + 220 * Math.sin(t * 42);
      ph += (TWO_PI * Math.max(120, sweep)) / sr;
      const env = Math.min(1, t / 0.005) * Math.exp(-t * 10.5);
      buf[i] = Math.tanh((Math.sin(ph) * 0.78 + Math.sin(ph * 1.5) * 0.25) * env * 1.2) * 0.86;
    }
  });

  // 10. OIIAIIA Cat-House Vocal Formant Syllables (G3 = 196.0 Hz, MIDI 55)
  const makeOiiaSyllable = (filename, formants) =>
    writeWav(filename, 0.135, (buf, sr) => {
      const f0Base = 196.0;
      let ph = 0;
      const makeResonator = (fc, bw, wt) => {
        const r = Math.exp((-Math.PI * bw) / sr);
        const a1 = -2 * r * Math.cos((TWO_PI * fc) / sr);
        const a2 = r * r;
        let y1 = 0;
        let y2 = 0;
        return (x) => {
          const y = (1 - r) * x - a1 * y1 - a2 * y2;
          y2 = y1;
          y1 = y;
          return y * wt;
        };
      };
      const resonators = formants.map(([fc, bw, wt]) => makeResonator(fc, bw, wt));

      let maxAbs = 0;
      for (let i = 0; i < buf.length; i++) {
        const t = i / sr;
        const vib = f0Base * (1 + 0.0055 * Math.sin(TWO_PI * 6.5 * t));
        ph = (ph + vib / sr) % 1;
        // Rich harmonic glottal pulse source (harmonics 1..20 with natural spectral rolloff)
        let glottal = 0;
        for (let h = 1; h <= 20; h++) {
          glottal += Math.sin(TWO_PI * h * ph) / (1 + 0.18 * h);
        }
        let summed = 0;
        for (let r = 0; r < resonators.length; r++) {
          summed += resonators[r](glottal);
        }
        const attack = Math.min(1, t / 0.005);
        const release = t > 0.113 ? Math.max(0, 1 - (t - 0.113) / 0.022) : 1;
        const val = summed * attack * release;
        buf[i] = val;
        const absVal = Math.abs(val);
        if (absVal > maxAbs) maxAbs = absVal;
      }

      if (maxAbs > 1e-6) {
        const norm = 0.92 / maxAbs;
        for (let i = 0; i < buf.length; i++) {
          buf[i] *= norm;
        }
      }
    });

  makeOiiaSyllable('oiia_o.wav', [
    [480, 70, 1.0],
    [860, 90, 0.85],
    [2550, 140, 0.22]
  ]);
  makeOiiaSyllable('oiia_i.wav', [
    [310, 60, 0.85],
    [2420, 110, 1.15],
    [3150, 150, 0.55]
  ]);
  makeOiiaSyllable('oiia_a.wav', [
    [820, 80, 1.0],
    [1320, 100, 0.95],
    [2720, 140, 0.35]
  ]);

  console.log(`Generated studio WAV samples in ${AUDIO_DIR}`);
}

main();
