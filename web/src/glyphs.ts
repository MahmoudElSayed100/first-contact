// Eight original glyphs, drawn for this project on a 32 x 32 grid. One pen, round ends, and at
// most one dot. The names only describe the drawing: what a glyph means is up to the agents.

export interface Glyph {
  name: string;
  path: string;
  dot?: [number, number];
}

export const GLYPHS: readonly Glyph[] = [
  { name: "hook", path: "M10 5V18a7 7 0 0 0 14 0V14", dot: [24, 6.5] },
  { name: "eye", path: "M4 16Q16 3 28 16Q16 29 4 16", dot: [16, 16] },
  { name: "fork", path: "M16 28V15M6 5Q6 15 16 15Q26 15 26 5" },
  { name: "wave", path: "M4 11Q10 3 16 11T28 11M4 22Q10 14 16 22T28 22" },
  { name: "gate", path: "M7 28V13a9 9 0 0 1 18 0V28M7 20H18" },
  { name: "comet", path: "M27 5L14 18M20 4L12 12M28 12L20 20", dot: [8.5, 23.5] },
  { name: "coil", path: "M16 16a3 3 0 0 1 6 0a7 7 0 0 1-14 0a10.5 10.5 0 0 1 21 0" },
  { name: "tent", path: "M4 26L16 6L28 26M11.5 26L16 18L20.5 26" },
];

/** Token 1..8 from the networks to its drawing. */
export const glyphOf = (token: number): Glyph => GLYPHS[token - 1]!;
export const spoken = (message: readonly number[]) =>
  message.filter((t) => t > 0).map((t) => glyphOf(t).name).join(", ") || "silence";

export function drawGlyph(ctx: CanvasRenderingContext2D, token: number, size: number, colour: string) {
  const glyph = glyphOf(token);
  ctx.save();
  ctx.scale(size / 32, size / 32);
  ctx.strokeStyle = ctx.fillStyle = colour;
  ctx.lineWidth = 2.6;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.stroke(new Path2D(glyph.path));
  if (glyph.dot) {
    ctx.beginPath();
    ctx.arc(...glyph.dot, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
