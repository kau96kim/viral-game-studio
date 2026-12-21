export type ParticleShape = 'spark' | 'square' | 'star' | 'note' | 'shard';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  shape: ParticleShape;
  gravity: number;
  rot: number;
  vRot: number;
}

export interface ShockRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  width: number;
  life: number;
  maxLife: number;
}

export interface BeamFlash {
  x: number;
  y: number;
  angleRad: number;
  length: number;
  width: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface FloatingPopup {
  x: number;
  y: number;
  vy: number;
  text: string;
  subtext?: string;
  color: string;
  glowColor?: string;
  scale: number;
  life: number;
  maxLife: number;
}

export class ScreenJuice {
  private shakePx = 0;
  private shakeTimeLeft = 0;
  private shakeDuration = 0.001;
  private dirBiasX = 0;
  private dirBiasY = 0;

  private hitstopLeft = 0;

  private flashColor = '#ffffff';
  private flashAlpha = 0;
  private flashDecay = 4;

  public chromaticPulse = 0;

  private particles: Particle[] = [];
  private rings: ShockRing[] = [];
  private beams: BeamFlash[] = [];
  private popups: FloatingPopup[] = [];

  reset(): void {
    this.shakePx = 0;
    this.shakeTimeLeft = 0;
    this.hitstopLeft = 0;
    this.flashAlpha = 0;
    this.chromaticPulse = 0;
    this.particles = [];
    this.rings = [];
    this.beams = [];
    this.popups = [];
  }

  addShake(px: number, durationMs = 180, biasX = 0, biasY = 0): void {
    if (px >= this.shakePx || this.shakeTimeLeft <= 0) {
      this.shakePx = px;
      this.shakeDuration = Math.max(0.02, durationMs / 1000);
      this.shakeTimeLeft = this.shakeDuration;
      this.dirBiasX = biasX;
      this.dirBiasY = biasY;
    }
  }

  /**
   * Visual-only hitstop freeze. Never pauses AudioContext time!
   */
  addHitstop(durationMs: number): void {
    const sec = Math.min(0.06, Math.max(0, durationMs / 1000));
    if (sec > this.hitstopLeft) {
      this.hitstopLeft = sec;
    }
  }

  addFlash(color: string, alpha = 0.35, decayPerSec = 4.2): void {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
    this.flashDecay = decayPerSec;
  }

  addChromatic(amount = 1): void {
    this.chromaticPulse = Math.max(this.chromaticPulse, amount);
  }

  spawnBurst(
    x: number,
    y: number,
    count: number,
    colors: string[],
    opts?: {
      speed?: number;
      size?: number;
      shape?: ParticleShape;
      gravity?: number;
      life?: number;
      rotSpeed?: number;
    }
  ): void {
    const speed = opts?.speed ?? 320;
    const baseSize = opts?.size ?? 5;
    const shape = opts?.shape ?? 'spark';
    const gravity = opts?.gravity ?? 420;
    const life = opts?.life ?? 0.45;
    const rotSpeed = opts?.rotSpeed ?? 8;

    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.6;
      const spd = speed * (0.4 + Math.random() * 0.85);
      const lift = shape === 'square' || shape === 'shard' ? 80 : shape === 'note' ? 140 : 0;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - lift,
        size: baseSize * (0.75 + Math.random() * 0.65),
        color: colors[i % colors.length],
        life: life * (0.75 + Math.random() * 0.45),
        maxLife: life,
        shape,
        gravity,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * rotSpeed
      });
    }
    if (this.particles.length > 220) {
      this.particles.splice(0, this.particles.length - 220);
    }
  }

  spawnRing(x: number, y: number, maxRadius: number, color: string, width = 4, life = 0.36): void {
    this.rings.push({
      x,
      y,
      radius: 10,
      maxRadius,
      color,
      width,
      life,
      maxLife: life
    });
    if (this.rings.length > 26) {
      this.rings.splice(0, this.rings.length - 26);
    }
  }

  spawnBeam(
    x: number,
    y: number,
    angleRad: number,
    length: number,
    width: number,
    color: string,
    life = 0.28
  ): void {
    this.beams.push({
      x,
      y,
      angleRad,
      length,
      width,
      color,
      life,
      maxLife: life
    });
    if (this.beams.length > 24) {
      this.beams.splice(0, this.beams.length - 24);
    }
  }

  spawnCrossBeams(
    x: number,
    y: number,
    length: number,
    colorA: string,
    colorB: string,
    angleOffsetRad = 0
  ): void {
    this.spawnBeam(x, y, angleOffsetRad, length, 14, colorA, 0.28);
    this.spawnBeam(x, y, angleOffsetRad + Math.PI / 2, length, 14, colorB, 0.28);
  }

  spawnPsyBurst(
    x: number,
    y: number,
    rayCount: number,
    length: number,
    colorA: string,
    colorB: string,
    angleOffset = 0
  ): void {
    const rays = Math.max(2, Math.min(8, Math.floor(rayCount)));
    for (let i = 0; i < rays; i++) {
      const ang = angleOffset + (Math.PI * i) / rays;
      this.spawnBeam(x, y, ang, length, 11, i % 2 === 0 ? colorA : colorB, 0.26);
    }
  }

  spawnPopup(
    x: number,
    y: number,
    text: string,
    color: string,
    scale = 1,
    subtext?: string,
    glowColor?: string
  ): void {
    this.popups.push({
      x,
      y,
      vy: -86,
      text,
      subtext,
      color,
      glowColor,
      scale,
      life: 0.8,
      maxLife: 0.8
    });
  }

  vibrate(pattern: number | number[]): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Ignore vibration permission blocks
    }
  }

  /**
   * Advances juice timers and returns visual simulation dt (0 while hitstopped).
   */
  step(rawDt: number): { simDt: number; hitstopped: boolean } {
    const dt = Math.min(0.05, Math.max(0, rawDt));

    if (this.shakeTimeLeft > 0) {
      this.shakeTimeLeft = Math.max(0, this.shakeTimeLeft - dt);
    }
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - this.flashDecay * dt);
    }
    if (this.chromaticPulse > 0) {
      this.chromaticPulse = Math.max(0, this.chromaticPulse - dt * 5.5);
    }

    if (this.hitstopLeft > 0) {
      this.hitstopLeft = Math.max(0, this.hitstopLeft - dt);
      return { simDt: 0, hitstopped: true };
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vRot * dt;
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      const prog = 1 - r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - prog, 3);
      r.radius = 10 + (r.maxRadius - 10) * eased;
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life -= dt;
      if (this.beams[i].life <= 0) {
        this.beams.splice(i, 1);
      }
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        this.popups.splice(i, 1);
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= 0.93;
    }

    return { simDt: dt, hitstopped: false };
  }

  getShakeOffset(): { x: number; y: number } {
    if (this.shakeTimeLeft <= 0 || this.shakePx <= 0) {
      return { x: 0, y: 0 };
    }
    const falloff = this.shakeTimeLeft / this.shakeDuration;
    const amp = this.shakePx * falloff;
    const x = (Math.random() * 2 - 1) * amp + this.dirBiasX * amp * 0.45;
    const y = (Math.random() * 2 - 1) * amp + this.dirBiasY * amp * 0.45;
    return { x, y };
  }

  drawWorldEffects(ctx: CanvasRenderingContext2D): void {
    // Laser Cross-Beams
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      const alpha = Math.max(0, b.life / b.maxLife);
      const halfL = b.length * (0.55 + 0.45 * (1 - alpha));
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angleRad);
      ctx.globalAlpha = alpha * 0.9;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = Math.max(2, b.width * alpha);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-halfL, 0);
      ctx.lineTo(halfL, 0);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, b.width * 0.36 * alpha);
      ctx.beginPath();
      ctx.moveTo(-halfL * 0.85, 0);
      ctx.lineTo(halfL * 0.85, 0);
      ctx.stroke();
      ctx.restore();
    }

    // Shockwave Rings
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      const alpha = Math.max(0, r.life / r.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * alpha + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles (spark, square, shard, 4-pt star, eighth note)
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.shape === 'square') {
        const s = Math.max(2, Math.round(p.size));
        ctx.fillRect(Math.round(p.x - s / 2), Math.round(p.y - s / 2), s, s);
      } else if (p.shape === 'shard') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        const s = Math.max(3, p.size);
        ctx.beginPath();
        ctx.moveTo(0, -s * 1.15);
        ctx.lineTo(s * 0.72, 0);
        ctx.lineTo(0, s * 1.15);
        ctx.lineTo(-s * 0.72, 0);
        ctx.closePath();
        ctx.fill();
      } else if (p.shape === 'star') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        const r = Math.max(4, p.size * 1.3);
        ctx.beginPath();
        for (let k = 0; k < 4; k++) {
          const a0 = (Math.PI / 2) * k;
          const aMid = a0 + Math.PI / 4;
          const px = Math.cos(a0) * r;
          const py = Math.sin(a0) * r;
          const ix = Math.cos(aMid) * (r * 0.28);
          const iy = Math.sin(aMid) * (r * 0.28);
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
          ctx.lineTo(ix, iy);
        }
        ctx.closePath();
        ctx.fill();
      } else if (p.shape === 'note') {
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.sin(p.rot) * 0.25);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 ${Math.round(Math.max(15, p.size * 2.2))}px system-ui, -apple-system, sans-serif`;
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(6, 8, 22, 0.9)';
        ctx.strokeText('♪', 0, 0);
        ctx.fillText('♪', 0, 0);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Floating Popups with elastic pop-in curve (0.5 -> 1.3 -> 1.0)
    for (let i = 0; i < this.popups.length; i++) {
      const pop = this.popups[i];
      const tNorm = 1 - pop.life / pop.maxLife;
      const alpha = pop.life < 0.2 ? pop.life / 0.2 : 1;
      const elastic =
        tNorm < 0.12
          ? 0.5 + (tNorm / 0.12) * 0.8
          : tNorm < 0.26
            ? 1.3 - ((tNorm - 0.12) / 0.14) * 0.3
            : 1.0;
      const popScale = pop.scale * elastic;

      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.translate(pop.x, pop.y);
      ctx.scale(popScale, popScale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '900 26px system-ui, -apple-system, sans-serif';
      if (pop.glowColor) {
        ctx.shadowColor = pop.glowColor;
        ctx.shadowBlur = 16;
      }
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(8, 10, 22, 0.92)';
      ctx.strokeText(pop.text, 0, 0);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, 0, 0);
      if (pop.subtext) {
        ctx.shadowBlur = 0;
        ctx.font = '800 14px system-ui, -apple-system, sans-serif';
        ctx.lineWidth = 4;
        ctx.strokeText(pop.subtext, 0, 23);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(pop.subtext, 0, 23);
      }
      ctx.restore();
    }
  }

  drawScreenFlash(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    if (this.flashAlpha <= 0.005) return;
    ctx.save();
    ctx.globalAlpha = Math.min(0.75, this.flashAlpha);
    ctx.fillStyle = this.flashColor;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}
