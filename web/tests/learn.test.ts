// The browser trains with hand-written gradients. PyTorch's autograd is the judge.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { seeded } from "../src/game";
import { newborn, practise, SHAPE, Trainer, type Nets } from "../src/learn";
import { Explorer, Scout } from "../src/net";
import { winning } from "../src/score";

type Tensors = Record<"scout" | "explorer", Record<string, number[]>>;
const reference = JSON.parse(readFileSync(new URL("./fixtures/gradients.json", import.meta.url), "utf8")) as {
  scenes: number[][]; target: number[]; noise: number[]; stops: number; loss: number; weights: Tensors; grads: Tensors;
};

describe("training in the browser", () => {
  it("computes the same loss and gradients as PyTorch", () => {
    const floats = (t: Record<string, number[]>) =>
      Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Float32Array.from(v)]));
    const nets: Nets = { scout: floats(reference.weights.scout), explorer: floats(reference.weights.explorer) };
    const trainer = new Trainer(nets, { hidden: 8, tokens: 9, length: 3 });
    const noise = reference.noise.values();
    const loss = trainer.learn(
      reference.scenes.map((scene, i) => ({ scene, target: reference.target[i]! })),
      () => noise.next().value!,
    );
    expect(loss).toBeCloseTo(reference.loss, 5);
    expect(reference.stops).toBeGreaterThan(2); // short messages are part of the test
    expect(reference.stops).toBeLessThan(12);
    for (const who of ["scout", "explorer"] as const)
      for (const [name, expected] of Object.entries(reference.grads[who])) {
        const worst = Math.max(...expected.map((g, i) => Math.abs(g - trainer.grads[who][name]![i]!)));
        expect(worst, `${who} ${name}`).toBeLessThan(2e-6);
      }
  });

  it("starts at a blind guess and gets better with practice", () => {
    const random = seeded(3);
    const trainer = new Trainer(newborn(SHAPE, random), SHAPE);
    const rate = () => winning(new Scout(trainer.nets.scout, 3), new Explorer(trainer.nets.explorer), 1000);
    expect(rate()).toBeLessThan(0.35);
    for (let i = 0; i < 250; i++) practise(trainer, random, { steps: 250, batch: 64, rate: 3e-3 });
    expect(rate()).toBeGreaterThan(0.45);
  }, 60_000);
});
