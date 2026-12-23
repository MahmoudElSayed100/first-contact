// The browser must be running the same agents that were measured in PyTorch.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ALL } from "../src/game";
import { argmax } from "../src/net";
import { planets } from "./planets";

interface Answer {
  step: number;
  lexicon: number[][];
  picks: number[];
  scores: number[];
}
const answers = JSON.parse(
  readFileSync(new URL("./fixtures/pytorch.json", import.meta.url), "utf8"),
) as Record<string, Answer[]>;

describe.each(planets.map((p) => [p.info.name, p] as const))("planet %s", (_, planet) => {
  it("says the same thing about all 75 crystals at every moment of training", () => {
    answers[planet.info.id]!.forEach((answer, i) => {
      expect(answer.step).toBe(planet.info.snapshots[i]!.step);
      expect(ALL.map((id) => planet.at(i).scout.say(id))).toEqual(answer.lexicon);
    });
  });

  it("understands each message, and silence, exactly as PyTorch does", () => {
    answers[planet.info.id]!.forEach((answer, i) => {
      const { explorer } = planet.at(i);
      const table = [...answer.lexicon, [0, 0, 0]].map((m) => explorer.scores(m));
      expect(table.map((row) => argmax(row))).toEqual(answer.picks);
      const flat = table.flatMap((row) => [...row]).filter((_, k) => k % 61 === 0);
      const worst = Math.max(...flat.map((x, k) => Math.abs(x - answer.scores[k]!)));
      expect(worst).toBeLessThan(1e-3);
    });
  });
});
