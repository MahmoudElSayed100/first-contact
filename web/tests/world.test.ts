import { describe, expect, it } from "vitest";
import { ALL, attributes, crystalId, deal, HELD_OUT, SCENE, SEEN, seeded } from "../src/game";
import { fit, fullNotebook, key, winRate } from "../src/notebook";
import { planets } from "./planets";

describe("the world", () => {
  it("numbers crystals the way game.py does", () => {
    expect(ALL.every((id) => crystalId(...attributes(id)) === id)).toBe(true);
    // firstcontact.game.HELD_OUT
    expect([...HELD_OUT].sort((a, b) => a - b)).toEqual([0, 4, 8, 19, 23, 24, 38, 39, 43, 47, 54, 58, 62, 63, 73]);
    expect(SEEN).toHaveLength(60);
  });

  it("deals five different crystals and hides the target anywhere", () => {
    const random = seeded(1);
    const where = Array(SCENE).fill(0);
    for (let i = 0; i < 5000; i++) {
      const { scene, target } = deal(random);
      expect(new Set(scene).size).toBe(SCENE);
      where[target]++;
    }
    for (const n of where) expect(n / 5000).toBeCloseTo(0.2, 1);
  });
});

describe("the notebook", () => {
  it("is worth a blind guess when empty", () => {
    const { scout } = planets[0]!.at(planets[0]!.last);
    expect(winRate({}, ALL.map((id) => scout.say(id)))).toBeCloseTo(0.2, 5);
  });

  it("rewards guesses that fit and punishes ones that do not", () => {
    const notes = { [key(0, 3)]: 0 }; // first glyph 3 means ember
    expect(fit(notes, [3, 0, 0], crystalId(0, 0, 0))).toBe(1);
    expect(fit(notes, [3, 0, 0], crystalId(1, 0, 0))).toBe(-1);
    expect(fit(notes, [2, 0, 0], crystalId(1, 0, 0))).toBe(0);
  });

  it("can be filled in well enough to beat guessing by a wide margin", () => {
    for (const planet of planets) {
      const { scout } = planet.at(planet.last);
      const lexicon = ALL.map((id) => scout.say(id));
      expect(winRate(fullNotebook(lexicon), lexicon)).toBeGreaterThan(0.45);
    }
  });
});
