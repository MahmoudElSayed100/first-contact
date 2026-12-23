// Plain-TypeScript forward passes of the PyTorch networks in firstcontact/agents.py.
// tests/parity.test.ts checks them against PyTorch, message by message.

import { attributes, N_CRYSTALS, OFFSETS } from "./game";

export const STOP = 0;
/** A message always has `length` tokens. 0 means silence, 1..8 are glyphs. */
export type Message = number[];

export type Weights = Record<string, Float32Array>;

/** y = W x + b, with W stored row by row as PyTorch does. */
function linear(w: Float32Array, b: Float32Array | null, x: Float32Array): Float32Array {
  const rows = w.length / x.length;
  const y = new Float32Array(rows);
  for (let i = 0, k = 0; i < rows; i++) {
    let sum = b ? b[i]! : 0;
    for (let j = 0; j < x.length; j++) sum += w[k++]! * x[j]!;
    y[i] = sum;
  }
  return y;
}

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/** torch.nn.GRUCell: gates are stacked as reset, update, candidate. */
function gru(w: Weights, x: Float32Array, h: Float32Array): Float32Array {
  const n = h.length;
  const a = linear(w["cell.weight_ih"]!, w["cell.bias_ih"]!, x);
  const b = linear(w["cell.weight_hh"]!, w["cell.bias_hh"]!, h);
  const next = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const reset = sigmoid(a[i]! + b[i]!);
    const update = sigmoid(a[n + i]! + b[n + i]!);
    const candidate = Math.tanh(a[2 * n + i]! + reset * b[2 * n + i]!);
    next[i] = (1 - update) * candidate + update * h[i]!;
  }
  return next;
}

/** Column `token` of a (hidden, tokens) matrix: a linear layer applied to a one-hot input. */
function embed(w: Float32Array, hidden: number, token: number): Float32Array {
  const tokens = w.length / hidden;
  return Float32Array.from({ length: hidden }, (_, i) => w[i * tokens + token]!);
}

function crystalVector(id: number): Float32Array {
  const v = new Float32Array(13);
  attributes(id).forEach((value, d) => (v[OFFSETS[d]! + value] = 1));
  return v;
}

export function argmax(values: ArrayLike<number>): number {
  let best = 0;
  for (let i = 1; i < values.length; i++) if (values[i]! > values[best]!) best = i;
  return best;
}

export class Scout {
  constructor(readonly w: Weights, readonly length: number) {}

  /** Describe a crystal. Fully discrete: the likeliest token at each step, nothing hidden. */
  say(crystal: number): Message {
    let h: Float32Array = linear(this.w["see.weight"]!, this.w["see.bias"]!, crystalVector(crystal)).map(Math.tanh);
    let x: Float32Array = this.w["start"]!;
    const message: Message = [];
    while (message.length < this.length) {
      h = gru(this.w, x, h);
      const token = argmax(linear(this.w["say.weight"]!, this.w["say.bias"]!, h));
      if (token === STOP) break;
      message.push(token);
      x = embed(this.w["hear.weight"]!, h.length, token);
    }
    while (message.length < this.length) message.push(STOP);
    return message;
  }
}

export class Explorer {
  private readonly keys: Float32Array[];
  readonly hidden: number;

  constructor(readonly w: Weights) {
    this.hidden = w["want.bias"]!.length;
    this.keys = Array.from({ length: N_CRYSTALS }, (_, id) => {
      const seen = linear(w["look.weight"]!, w["look.bias"]!, crystalVector(id));
      return linear(w["judge.weight"]!, w["judge.bias"]!, seen.map((v) => Math.max(0, v)));
    });
  }

  /** How much a message makes the Explorer want each of the 75 crystals. */
  scores(message: Message): Float32Array {
    let h: Float32Array = new Float32Array(this.hidden);
    for (const token of message) h = gru(this.w, embed(this.w["hear.weight"]!, this.hidden, token), h);
    const want = linear(this.w["want.weight"]!, this.w["want.bias"]!, h);
    return Float32Array.from(this.keys, (key) => key.reduce((sum, k, i) => sum + k * want[i]!, 0));
  }

  /** Position in the scene of the crystal it walks to. */
  pick(message: Message, scene: readonly number[]): number {
    const all = this.scores(message);
    return argmax(scene.map((id) => all[id]!));
  }

  /** Softmax over the scene: how sure it is about each crystal. */
  confidence(message: Message, scene: readonly number[]): number[] {
    const all = this.scores(message);
    const top = Math.max(...scene.map((id) => all[id]!));
    const e = scene.map((id) => Math.exp(all[id]! - top));
    const total = e.reduce((a, b) => a + b, 0);
    return e.map((v) => v / total);
  }
}
