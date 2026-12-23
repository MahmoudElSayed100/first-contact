// The same world as firstcontact/game.py: 75 crystals, scenes of five.

export const COLOURS = ["ember", "gold", "moss", "azure", "violet"] as const;
export const SHAPES = ["spire", "orb", "cube", "star", "ring"] as const;
export const SIZES = ["small", "medium", "large"] as const;
export const FEATURES: readonly (readonly string[])[] = [COLOURS, SHAPES, SIZES];
export const FEATURE_NAMES = ["colour", "shape", "size"] as const;
export const OFFSETS = [0, 5, 10] as const;
export const N_CRYSTALS = 75;
export const N_FEATURES = 13;
export const SCENE = 5;

export type Attributes = readonly [colour: number, shape: number, size: number];

export const attributes = (id: number): Attributes => [
  Math.floor(id / 15),
  Math.floor(id / 3) % 5,
  id % 3,
];
export const crystalId = (colour: number, shape: number, size: number) =>
  (colour * 5 + shape) * 3 + size;
export const crystalName = (id: number) => {
  const [c, s, z] = attributes(id);
  return `${SIZES[z]} ${COLOURS[c]} ${SHAPES[s]}`;
};

/** The 15 combinations no agent met in training (see held_out in game.py). */
export const HELD_OUT: ReadonlySet<number> = new Set(
  COLOURS.flatMap((_, c) => [0, 1, 2].map((k) => crystalId(c, (c + k) % 5, (c + k) % 3))),
);
export const ALL = Array.from({ length: N_CRYSTALS }, (_, i) => i);
export const SEEN = ALL.filter((i) => !HELD_OUT.has(i));

const shared = (a: number, b: number) => {
  const x = attributes(a);
  const y = attributes(b);
  return Number(x[0] === y[0]) + Number(x[1] === y[1]) + Number(x[2] === y[2]);
};

export type Random = () => number;

/** mulberry32: small, seedable, good enough to deal crystals. */
export function seeded(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Deal {
  scene: number[];
  target: number; // position in the scene, not a crystal id
}

/** Draw five different crystals around a random anchor, then choose the target among them.
 *  The target is chosen last and at random, so nothing about the scene gives it away. */
export function deal(random: Random, pool: readonly number[] = SEEN, similarity = 1): Deal {
  const anchor = pool[Math.floor(random() * pool.length)]!;
  const scene = pool
    .map((id) => ({
      id,
      key: similarity * shared(anchor, id) - Math.log(-Math.log(random() * 0.999998 + 1e-6)),
    }))
    .sort((a, b) => b.key - a.key)
    .slice(0, SCENE)
    .map((x) => ({ id: x.id, key: random() }))
    .sort((a, b) => a.key - b.key)
    .map((x) => x.id);
  return { scene, target: Math.floor(random() * SCENE) };
}
