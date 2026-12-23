import { describe, expect, it } from "vitest";
import { spread, type Tag } from "../src/scene/tags";
import { percent } from "../src/ui/parts";

const cover = (a: Tag, b: Tag) =>
  Math.abs(a.x - b.x) < (a.width + b.width) / 2 && a.y < b.y + b.height && b.y < a.y + a.height;

describe("percent", () => {
  it("only calls a perfect record 100%", () => {
    expect([0.665, 0.9955, 0.99999, 1].map(percent)).toEqual(["67%", "99%", "99%", "100%"]);
  });
});

describe("name tags", () => {
  it("make room for each other on a phone", () => {
    const tag = (x: number, y: number, up: boolean): Tag => ({ x, y, up, width: 86, height: 38 });
    const tags = [tag(62, 300, false), tag(128, 215, true), tag(190, 208, true), tag(253, 230, true), tag(320, 305, false)];
    spread(tags, [1, 3, 0, 4, 2]);
    tags.forEach((a, i) => tags.slice(i + 1).forEach((b) => expect(cover(a, b)).toBe(false)));
  });

  it("stay where they are when there is room", () => {
    const tags: Tag[] = [0, 200, 400].map((x) => ({ x, y: 10, width: 90, height: 20, up: false }));
    spread(tags, [0, 1, 2]);
    expect(tags.map((t) => t.y)).toEqual([10, 10, 10]);
  });
});
