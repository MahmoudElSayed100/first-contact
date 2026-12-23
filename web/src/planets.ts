import { Explorer, Scout, type Weights } from "./net";

export interface SnapshotInfo {
  step: number;
  games: number;
  success: number;
  silent: number;
  shuffled: number;
  unseen: number;
  topsim: number;
  phrasebook: number;
}

export interface PlanetInfo {
  id: string;
  name: string;
  group: string;
  seed: number;
  hidden: number;
  glyphs: number;
  length: number;
  floats: number;
  shapes: [net: string, tensor: string, shape: number[]][];
  snapshots: SnapshotInfo[];
}

export interface Pair {
  scout: Scout;
  explorer: Explorer;
}

function half(bits: number): number {
  const sign = bits & 0x8000 ? -1 : 1;
  const exponent = (bits >> 10) & 0x1f;
  const fraction = bits & 0x3ff;
  if (exponent === 0) return sign * 2 ** -24 * fraction;
  if (exponent === 31) return fraction ? NaN : sign * Infinity;
  return sign * 2 ** (exponent - 15) * (1 + fraction / 1024);
}

/** A planet's whole history: one Scout and Explorer for every saved moment of training. */
export class Planet {
  private readonly cache = new Map<number, Pair>();

  constructor(readonly info: PlanetInfo, private readonly bytes: ArrayBuffer) {
    const expected = info.floats * 2 * info.snapshots.length;
    if (bytes.byteLength !== expected)
      throw new Error(`${info.id}: ${bytes.byteLength} bytes of weights, expected ${expected}`);
  }

  get last() {
    return this.info.snapshots.length - 1;
  }

  at(snapshot: number): Pair {
    const known = this.cache.get(snapshot);
    if (known) return known;
    const view = new DataView(this.bytes);
    let offset = snapshot * this.info.floats * 2;
    const nets: Record<string, Weights> = { scout: {}, explorer: {} };
    for (const [net, name, shape] of this.info.shapes) {
      const size = shape.reduce((a, b) => a * b, 1);
      nets[net]![name] = Float32Array.from({ length: size }, (_, k) =>
        half(view.getUint16(offset + 2 * k, true)),
      );
      offset += 2 * size;
    }
    const pair = { scout: new Scout(nets.scout!, this.info.length), explorer: new Explorer(nets.explorer!) };
    this.cache.set(snapshot, pair);
    return pair;
  }
}

export async function loadPlanets(base: string): Promise<Planet[]> {
  const get = async (path: string) => {
    const response = await fetch(base + path);
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return response;
  };
  const index = (await (await get("planets/index.json")).json()) as PlanetInfo[];
  return Promise.all(
    index.map(async (info) => new Planet(info, await (await get(`planets/${info.id}.bin`)).arrayBuffer())),
  );
}
