// The visitor's field notebook: one guess for each glyph in each position.

import { ALL, attributes, deal, FEATURES, OFFSETS, seeded } from "./game";
import type { Message } from "./net";

/** Key "position-token", value 0..12: an index into the 13 colours, shapes and sizes. */
export type Notes = Record<string, number>;
export const key = (position: number, token: number) => `${position}-${token}`;

export const MEANINGS = FEATURES.flat();
export const has = (crystal: number, meaning: number) =>
  attributes(crystal).some((value, d) => OFFSETS[d]! + value === meaning);

/** +1 for every noted glyph the crystal fits, -1 for every one it does not. */
export function fit(notes: Notes, message: Message, crystal: number): number {
  let total = 0;
  message.forEach((token, position) => {
    const note = notes[key(position, token)];
    if (note !== undefined) total += has(crystal, note) ? 1 : -1;
  });
  return total;
}

/** How often someone who knew only these notes would win, sharing ties fairly. */
export function winRate(notes: Notes, lexicon: readonly Message[], games = 2000): number {
  const random = seeded(4242);
  let wins = 0;
  for (let i = 0; i < games; i++) {
    const { scene, target } = deal(random);
    const scores = scene.map((id) => fit(notes, lexicon[scene[target]!]!, id));
    const best = Math.max(...scores);
    if (scores[target] === best) wins += 1 / scores.filter((s) => s === best).length;
  }
  return wins / games;
}

export interface Hint {
  meaning: number;
  hits: number;
  uses: number;
}

/** What a glyph in this position goes with most, compared with how common that feature is. */
export function hint(lexicon: readonly Message[], position: number, token: number): Hint | null {
  const users = ALL.filter((id) => lexicon[id]![position] === token);
  if (!users.length) return null;
  let best: Hint & { weight: number } = { meaning: 0, hits: 0, uses: users.length, weight: -1 };
  for (let meaning = 0; meaning < MEANINGS.length; meaning++) {
    const hits = users.filter((id) => has(id, meaning)).length;
    const share = hits / users.length;
    const base = meaning < OFFSETS[2] ? 1 / 5 : 1 / 3;
    const weight = share ? share * Math.log(share / base) : 0;
    if (weight > best.weight) best = { meaning, hits, uses: users.length, weight };
  }
  return { meaning: best.meaning, hits: best.hits, uses: best.uses };
}

/** Every hint at once: about as good as a one-meaning-per-glyph notebook gets. */
export function fullNotebook(lexicon: readonly Message[]): Notes {
  const notes: Notes = {};
  for (let position = 0; position < 3; position++)
    for (let token = 1; token <= 8; token++) {
      const found = hint(lexicon, position, token);
      if (found) notes[key(position, token)] = found.meaning;
    }
  return notes;
}
