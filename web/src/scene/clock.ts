// Scene time. Everything that moves asks this clock, so the scene can be paused, sped up, or
// stepped frame by frame when recording.

export const ease = {
  inOut: (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  out: (t: number) => 1 - (1 - t) ** 3,
  back: (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
  linear: (t: number) => t,
};

interface Tween {
  start: number;
  duration: number;
  step: (t: number) => void;
  done: () => void;
}

export class Clock {
  now = 0;
  speed = 1;
  private tweens: Tween[] = [];

  tween(seconds: number, step: (t: number) => void, curve = ease.inOut): Promise<void> {
    return new Promise((done) => {
      this.tweens.push({ start: this.now, duration: seconds, step: (t) => step(curve(t)), done });
    });
  }

  wait(seconds: number) {
    return this.tween(seconds, () => {}, ease.linear);
  }

  /** Forget everything in flight. Whoever was awaiting it is simply never resumed. */
  drop() {
    this.tweens = [];
  }

  advance(seconds: number) {
    this.now += seconds * this.speed;
    const finished: Tween[] = [];
    for (const tween of [...this.tweens]) {
      const t = tween.duration > 0 ? Math.min(1, (this.now - tween.start) / tween.duration) : 1;
      tween.step(t);
      if (t === 1) finished.push(tween);
    }
    if (finished.length) {
      this.tweens = this.tweens.filter((t) => !finished.includes(t));
      for (const tween of finished) tween.done();
    }
  }
}
