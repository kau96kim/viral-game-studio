/**
 * Drift-free variable-BPM beat clock.
 * Anchors (anchorBeat, anchorTimeSec) whenever BPM changes so beats never jump.
 */
export class VariableBpmClock {
  private bpm: number;
  private anchorTimeSec: number;
  private anchorBeat: number;

  constructor(initialBpm: number, startTimeSec = 0) {
    if (initialBpm <= 0) {
      throw new Error('BPM must be positive');
    }
    this.bpm = initialBpm;
    this.anchorTimeSec = startTimeSec;
    this.anchorBeat = 0;
  }

  reset(initialBpm: number, startTimeSec: number): void {
    if (initialBpm <= 0) {
      throw new Error('BPM must be positive');
    }
    this.bpm = initialBpm;
    this.anchorTimeSec = startTimeSec;
    this.anchorBeat = 0;
  }

  getBpm(): number {
    return this.bpm;
  }

  getBeat(timeSec: number): number {
    return this.anchorBeat + (timeSec - this.anchorTimeSec) * (this.bpm / 60);
  }

  getTimeForBeat(targetBeat: number): number {
    return this.anchorTimeSec + (targetBeat - this.anchorBeat) * (60 / this.bpm);
  }

  setBpm(newBpm: number, atTimeSec: number): void {
    if (newBpm <= 0) {
      throw new Error('BPM must be positive');
    }
    this.anchorBeat = this.getBeat(atTimeSec);
    this.anchorTimeSec = atTimeSec;
    this.bpm = newBpm;
  }

  setBpmAtBeat(newBpm: number, atBeat: number): void {
    if (newBpm <= 0) {
      throw new Error('BPM must be positive');
    }
    const atTimeSec = this.getTimeForBeat(atBeat);
    this.anchorBeat = atBeat;
    this.anchorTimeSec = atTimeSec;
    this.bpm = newBpm;
  }

  getBeatPhase(timeSec: number): number {
    const beat = this.getBeat(timeSec);
    return beat - Math.floor(beat);
  }

  /**
   * Returns signed delta in milliseconds relative to the nearest beat subdivision.
   * Negative means early, positive means late.
   */
  getNearestBeatDeltaMs(timeSec: number, subdivision = 1): number {
    const beatScaled = this.getBeat(timeSec) * subdivision;
    const nearest = Math.round(beatScaled);
    const beatDiff = (beatScaled - nearest) / subdivision;
    return beatDiff * (60000 / this.bpm);
  }
}
