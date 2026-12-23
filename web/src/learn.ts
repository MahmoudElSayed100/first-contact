// Training from scratch, by hand, in the browser. The same networks, loss and straight-through
// Gumbel channel as firstcontact/train.py, with the gradients written out instead of autograd.
// tests/learn.test.ts checks every gradient against PyTorch.

import { ALL, attributes, deal, OFFSETS, type Deal, type Random } from "./game";
import type { Weights } from "./net";

export interface Shape {
  hidden: number;
  tokens: number;
  length: number;
}
export type Nets = { scout: Weights; explorer: Weights };

const layout = ({ hidden: h, tokens: v }: Shape): Record<keyof Nets, Record<string, number>> => ({
  scout: {
    start: h, "see.weight": h * 13, "see.bias": h, "cell.weight_ih": 3 * h * h, "cell.weight_hh": 3 * h * h,
    "cell.bias_ih": 3 * h, "cell.bias_hh": 3 * h, "say.weight": v * h, "say.bias": v, "hear.weight": h * v,
  },
  explorer: {
    "hear.weight": h * v, "cell.weight_ih": 3 * h * h, "cell.weight_hh": 3 * h * h, "cell.bias_ih": 3 * h,
    "cell.bias_hh": 3 * h, "want.weight": h * h, "want.bias": h, "look.weight": h * 13, "look.bias": h,
    "judge.weight": h * h, "judge.bias": h,
  },
});

function build(shape: Shape, fill: (name: string) => () => number): Nets {
  const nets: Nets = { scout: {}, explorer: {} };
  for (const [who, tensors] of Object.entries(layout(shape)) as [keyof Nets, Record<string, number>][])
    for (const [name, size] of Object.entries(tensors)) nets[who][name] = Float32Array.from({ length: size }, fill(name));
  return nets;
}

/** PyTorch's default starting point: uniform noise scaled by the size of the input. */
export function newborn(shape: Shape, random: Random): Nets {
  const inputs: Record<string, number> = { see: 13, look: 13, hear: shape.tokens };
  return build(shape, (name) => {
    const bound = name === "start" ? 0 : 1 / Math.sqrt(inputs[name.split(".")[0]!] ?? shape.hidden);
    return () => (random() * 2 - 1) * bound;
  });
}

/** y = W x + b */
function mul(w: Float32Array, b: Float32Array | null, x: Float32Array, y: Float32Array) {
  const n = x.length;
  for (let i = 0, k = 0; i < y.length; i++) {
    let sum = b ? b[i]! : 0;
    for (let j = 0; j < n; j++) sum += w[k++]! * x[j]!;
    y[i] = sum;
  }
}
/** dx += Wᵀ dy, dW += dy xᵀ, db += dy */
function back(w: Float32Array, dw: Float32Array, db: Float32Array | null, x: Float32Array, dy: Float32Array, dx: Float32Array | null) {
  const n = x.length;
  for (let i = 0; i < dy.length; i++) {
    const d = dy[i]!;
    if (d === 0) continue;
    if (db) db[i]! += d;
    const row = i * n;
    if (dx) for (let j = 0; j < n; j++) dx[j]! += w[row + j]! * d;
    for (let j = 0; j < n; j++) dw[row + j]! += d * x[j]!;
  }
}

/** One GRU step that remembers what its backward pass needs. */
class Gru {
  readonly out: Float32Array;
  private readonly a: Float32Array;
  private readonly b: Float32Array;
  private readonly da: Float32Array;
  private readonly db: Float32Array;
  private readonly r: Float32Array;
  private readonly z: Float32Array;
  private readonly c: Float32Array;
  private x!: Float32Array;
  private h!: Float32Array;

  constructor(private readonly n: number) {
    const f = (k: number) => new Float32Array(k);
    [this.out, this.r, this.z, this.c] = [f(n), f(n), f(n), f(n)];
    [this.a, this.b, this.da, this.db] = [f(3 * n), f(3 * n), f(3 * n), f(3 * n)];
  }

  forward(w: Weights, x: Float32Array, h: Float32Array) {
    const { n, a, b, r, z, c, out } = this;
    this.x = x;
    this.h = h;
    mul(w["cell.weight_ih"]!, w["cell.bias_ih"]!, x, a);
    mul(w["cell.weight_hh"]!, w["cell.bias_hh"]!, h, b);
    for (let i = 0; i < n; i++) {
      r[i] = 1 / (1 + Math.exp(-a[i]! - b[i]!));
      z[i] = 1 / (1 + Math.exp(-a[n + i]! - b[n + i]!));
      c[i] = Math.tanh(a[2 * n + i]! + r[i]! * b[2 * n + i]!);
      out[i] = (1 - z[i]!) * c[i]! + z[i]! * h[i]!;
    }
    return out;
  }

  backward(w: Weights, g: Weights, dOut: Float32Array, dx: Float32Array, dh: Float32Array) {
    const { n, b, r, z, c, da, db, h } = this;
    for (let i = 0; i < n; i++) {
      const d = dOut[i]!;
      dh[i]! += d * z[i]!;
      const pre = d * (1 - z[i]!) * (1 - c[i]! * c[i]!);
      const reset = pre * b[2 * n + i]! * r[i]! * (1 - r[i]!);
      const update = d * (h[i]! - c[i]!) * z[i]! * (1 - z[i]!);
      da[i] = db[i] = reset;
      da[n + i] = db[n + i] = update;
      da[2 * n + i] = pre;
      db[2 * n + i] = pre * r[i]!;
    }
    back(w["cell.weight_ih"]!, g["cell.weight_ih"]!, g["cell.bias_ih"]!, this.x, da, dx);
    back(w["cell.weight_hh"]!, g["cell.weight_hh"]!, g["cell.bias_hh"]!, h, db, dh);
  }
}

const VECTORS = ALL.map((id) => {
  const v = new Float32Array(13);
  attributes(id).forEach((value, d) => (v[OFFSETS[d]! + value] = 1));
  return v;
});

export class Trainer {
  readonly grads: Nets;
  step = 0;
  private readonly m: Nets;
  private readonly v: Nets;
  private readonly scoutSteps: Gru[];
  private readonly explorerSteps: Gru[];

  constructor(readonly nets: Nets, readonly shape: Shape, readonly tau = 2) {
    const zeros = () => build(shape, () => () => 0);
    [this.grads, this.m, this.v] = [zeros(), zeros(), zeros()];
    const steps = () => Array.from({ length: shape.length }, () => new Gru(shape.hidden));
    [this.scoutSteps, this.explorerSteps] = [steps(), steps()];
  }

  /** Mean loss and its gradients over some games. noise() supplies Gumbel(0, 1) samples. */
  learn(games: readonly Deal[], noise: () => number): number {
    const { hidden: n, tokens: v, length } = this.shape;
    const { scout: S, explorer: E } = this.nets;
    const { scout: gS, explorer: gE } = this.grads;
    for (const net of [gS, gE]) for (const tensor of Object.values(net)) tensor.fill(0);
    const f = (k: number) => new Float32Array(k);
    const zero = f(n);

    // Every crystal is looked at once per batch, however many scenes it appears in.
    const looks = VECTORS.map(() => f(n));
    const keys = VECTORS.map(() => f(n));
    const dKeys = VECTORS.map(() => f(n));
    VECTORS.forEach((x, id) => {
      mul(E["look.weight"]!, E["look.bias"]!, x, looks[id]!);
      for (let i = 0; i < n; i++) looks[id]![i] = Math.max(0, looks[id]![i]!);
      mul(E["judge.weight"]!, E["judge.bias"]!, looks[id]!, keys[id]!);
    });

    let loss = 0;
    const soft = Array.from({ length }, () => f(v));
    const raw = Array.from({ length }, () => f(v));
    const words = Array.from({ length }, () => f(v));
    const alive = f(length + 1);
    const h0 = f(n);
    const logits = f(v);
    const want = f(n);

    for (const { scene, target } of games) {
      // --- the Scout speaks
      const seen = VECTORS[scene[target]!]!;
      mul(S["see.weight"]!, S["see.bias"]!, seen, h0);
      for (let i = 0; i < n; i++) h0[i] = Math.tanh(h0[i]!);
      let h: Float32Array = h0;
      let x: Float32Array = S.start!;
      alive[0] = 1;
      for (let t = 0; t < length; t++) {
        h = this.scoutSteps[t]!.forward(S, x, h);
        mul(S["say.weight"]!, S["say.bias"]!, h, logits);
        for (let k = 0; k < v; k++) logits[k] = (logits[k]! + noise()) / this.tau;
        const top = Math.max(...logits);
        let total = 0;
        for (let k = 0; k < v; k++) total += soft[t]![k] = Math.exp(logits[k]! - top);
        for (let k = 0; k < v; k++) {
          soft[t]![k]! /= total;
          raw[t]![k] = logits[k] === top ? 1 : 0; // what is sent is one glyph, not a blend
          words[t]![k] = alive[t]! * raw[t]![k]! + (k === 0 ? 1 - alive[t]! : 0);
        }
        alive[t + 1] = alive[t]! * (1 - words[t]![0]!);
        x = f(n);
        mul(S["hear.weight"]!, null, words[t]!, x);
      }

      // --- the Explorer listens and chooses
      h = zero;
      for (let t = 0; t < length; t++) {
        const heard = f(n);
        mul(E["hear.weight"]!, null, words[t]!, heard);
        h = this.explorerSteps[t]!.forward(E, heard, h);
      }
      mul(E["want.weight"]!, E["want.bias"]!, h, want);
      const scores = scene.map((id) => keys[id]!.reduce((sum, k, i) => sum + k * want[i]!, 0));
      const best = Math.max(...scores);
      const odds = scores.map((s) => Math.exp(s - best));
      const total = odds.reduce((a, b) => a + b, 0);
      loss -= Math.log(odds[target]! / total) / games.length;

      // --- and everything runs backwards
      const dWant = f(n);
      scene.forEach((id, j) => {
        const d = (odds[j]! / total - (j === target ? 1 : 0)) / games.length;
        for (let i = 0; i < n; i++) {
          dWant[i]! += d * keys[id]![i]!;
          dKeys[id]![i]! += d * want[i]!;
        }
      });
      let dh = f(n);
      back(E["want.weight"]!, gE["want.weight"]!, gE["want.bias"]!, h, dWant, dh);
      const dWords = words.map(() => f(v));
      for (let t = length - 1; t >= 0; t--) {
        const [dx, before] = [f(n), f(n)];
        this.explorerSteps[t]!.backward(E, gE, dh, dx, before);
        back(E["hear.weight"]!, gE["hear.weight"]!, null, words[t]!, dx, dWords[t]!);
        dh = before;
      }
      dh = f(n);
      let dAlive = 0;
      for (let t = length - 1; t >= 0; t--) {
        const dWord = dWords[t]!;
        dWord[0]! -= alive[t]! * dAlive;
        dAlive *= 1 - words[t]![0]!;
        const dLogits = f(v);
        let mean = 0;
        for (let k = 0; k < v; k++) {
          dAlive += dWord[k]! * (raw[t]![k]! - (k === 0 ? 1 : 0));
          mean += soft[t]![k]! * alive[t]! * dWord[k]!;
        }
        // Straight through: pretend the soft choice was sent.
        for (let k = 0; k < v; k++) dLogits[k] = (soft[t]![k]! * (alive[t]! * dWord[k]! - mean)) / this.tau;
        const step = this.scoutSteps[t]!;
        back(S["say.weight"]!, gS["say.weight"]!, gS["say.bias"]!, step.out, dLogits, dh);
        const [dx, before] = [f(n), f(n)];
        step.backward(S, gS, dh, dx, before);
        if (t) back(S["hear.weight"]!, gS["hear.weight"]!, null, words[t - 1]!, dx, dWords[t - 1]!);
        else for (let i = 0; i < n; i++) gS.start![i]! += dx[i]!;
        dh = before;
      }
      for (let i = 0; i < n; i++) dh[i]! *= 1 - h0[i]! * h0[i]!;
      back(S["see.weight"]!, gS["see.weight"]!, gS["see.bias"]!, seen, dh, null);
    }

    VECTORS.forEach((x, id) => {
      const d = f(n);
      back(E["judge.weight"]!, gE["judge.weight"]!, gE["judge.bias"]!, looks[id]!, dKeys[id]!, d);
      for (let i = 0; i < n; i++) if (looks[id]![i] === 0) d[i] = 0;
      back(E["look.weight"]!, gE["look.weight"]!, gE["look.bias"]!, x, d, null);
    });
    return loss;
  }

  /** Adam with PyTorch's defaults. */
  update(rate: number) {
    this.step++;
    const fix1 = 1 - 0.9 ** this.step;
    const fix2 = 1 - 0.999 ** this.step;
    for (const who of ["scout", "explorer"] as const)
      for (const [name, p] of Object.entries(this.nets[who])) {
        const [g, m, v] = [this.grads[who][name]!, this.m[who][name]!, this.v[who][name]!];
        for (let i = 0; i < p.length; i++) {
          m[i] = 0.9 * m[i]! + 0.1 * g[i]!;
          v[i] = 0.999 * v[i]! + 0.001 * g[i]! * g[i]!;
          p[i]! -= (rate * (m[i]! / fix1)) / (Math.sqrt(v[i]! / fix2) + 1e-8);
        }
      }
  }
}

export interface Plan {
  steps: number;
  batch: number;
  rate: number;
}
export const PLAN: Plan = { steps: 1500, batch: 96, rate: 4e-3 };
export const SHAPE: Shape = { hidden: 40, tokens: 9, length: 3 };

/** One training step on freshly dealt games, with the learning rate falling to zero. */
export function practise(trainer: Trainer, random: Random, plan = PLAN) {
  const games = Array.from({ length: plan.batch }, () => deal(random));
  trainer.learn(games, () => -Math.log(-Math.log(random() * 0.999999 + 5e-7)));
  trainer.update(plan.rate * (1 - trainer.step / plan.steps));
}
