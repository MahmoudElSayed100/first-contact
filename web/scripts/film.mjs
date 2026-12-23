// Films the real app by stepping its clock, one frame at a time.
//   npm run build && npm run film -- <video|gif|preview> <output folder>
// Needs ffmpeg, and CHROME_PATH pointing at a Chrome or Chromium.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const [shape = "gif", out = "../docs"] = process.argv.slice(2);
const SIZE = { video: [540, 675, 2], gif: [800, 640, 1], preview: [1200, 630, 1] }[shape];
const FPS = shape === "video" ? 30 : 8;

const server = await preview({ preview: { port: Number(process.env.PORT ?? 4199) } });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ viewport: { width: SIZE[0], height: SIZE[1] }, deviceScaleFactor: SIZE[2],
  reducedMotion: shape === "preview" ? "reduce" : "no-preference" }); // a link preview is one quiet picture
// Seeded, so that filming twice gives the same games. What happens in them is up to the networks.
await page.addInitScript((seed) => {
  let a = seed;
  Math.random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}, Number(process.env.SEED ?? 1));
await page.goto(`http://localhost:${server.httpServer.address().port}/first-contact/#film`);
await page.waitForSelector(".k-cta .primary:not(:disabled)");

if (shape === "preview") {
  await page.addStyleTag({ content: ".k-nav,.k-cta,.k-progress,.k-typed,k-typed{display:none!important}.k-sub p{font-size:21px!important}" });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${out}/preview.png` });
} else {
  await page.addStyleTag({
    content: `.game{min-height:0!important}.k-nav,.tabs{visibility:hidden}.k-dot,.k-ring,.k-hud,.k-progress,.watch .choice,.watch .aside,.talk .choice{display:none!important}
      .k-cursor,.k-cursor *{cursor:auto!important}
      #caption{position:fixed;z-index:90;left:0;right:0;top:0;padding:20px 22px 26px;text-align:center;font:600 ${shape === "video" ? 29 : 25}px/1.2 var(--sans);
        letter-spacing:-.02em;color:var(--text);background:linear-gradient(var(--bg) 40%,transparent);text-wrap:balance}
      #end{position:fixed;z-index:95;inset:0;display:grid;place-content:center;gap:16px;text-align:center;background:var(--bg);color:var(--text)}
      #end b{font:700 66px/1 var(--sans);letter-spacing:-.04em}#end span{font:19px var(--mono);color:var(--violet)}`,
  });
  const frames = `${out}/.frames`;
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  let n = 0;
  await page.evaluate(() => {
    window.stage.manual = true;
    document.body.insertAdjacentHTML("beforeend", '<div id="caption"></div>');
  });
  const say = (text) => page.evaluate((t) => (document.getElementById("caption").textContent = t), text);
  /** Film `seconds` of video while scene time runs `rate` times as fast. */
  const film = async (seconds, rate = 1, stop) => {
    for (let i = 0; i < seconds * FPS; i++) {
      await page.evaluate(async (dt) => {
        const draw = window.stage.render;
        window.stage.render = () => {};
        const parts = Math.ceil(dt / 0.05);
        for (let k = 0; k < parts; k++) {
          window.stage.tick(dt / parts);
          await new Promise((r) => setTimeout(r));
        }
        window.stage.render = draw;
        window.stage.tick(0);
      }, rate / FPS);
      await page.screenshot({ path: `${frames}/${String(n++).padStart(5, "0")}.jpg`, type: "jpeg", quality: 92 });
      if (stop && (await page.evaluate(stop))) return;
    }
  };
  const fluent = () => Number(document.querySelector(".watch .track input")?.value) >= 23;

  const video = shape === "video";
  await say("Two AIs. No shared language.");
  await page.locator(".k-cta button", { hasText: "Watch" }).click();
  await film(video ? 3.4 : 2.2, 1);
  await say("At first, every glyph is noise.");
  await film(video ? 2.6 : 1.8, 1.6);
  await say("They practise. Nobody says what a glyph means.");
  await film(video ? 9 : 5, video ? 4 : 7, fluent);
  await say("And a language appears.");
  await film(video ? 4.2 : 2.6, 1.7);
  await say("Now you can talk to them.");
  await page.evaluate(() => [...document.querySelectorAll(".tabs button")].find((b) => b.textContent === "Talk").click());
  await film(0.8, 1.6);
  const words = await page.evaluate(() => {
    [...document.querySelectorAll(".talk .quiet")].at(-1).click(); // the Scout's own words
    return new Promise((r) => setTimeout(() => r(document.querySelector(".slots .words").ariaLabel), 60));
  });
  await page.evaluate(() => document.querySelector(".slots").click());
  for (let i = words.split(", ").length; i > 0; i--) await page.keyboard.press("Backspace");
  for (const word of words.split(", ")) {
    await page.locator(`.key[aria-label="${word}"]`).click();
    await film(0.35);
  }
  await page.locator(".talk .k-btn.primary").click();
  await film(video ? 4.4 : 3.6, 1.35);
  if (video) {
    await page.evaluate(() => document.body.insertAdjacentHTML("beforeend", '<div id="end"><b>First Contact</b><span>elsayed.engineer/first-contact</span></div>'));
    await film(2);
  }
  const input = ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", `${frames}/%05d.jpg`];
  if (video)
    execFileSync("ffmpeg", [...input, "-c:v", "libx264", "-crf", "20", "-preset", "medium", "-pix_fmt", "yuv420p", "-movflags", "+faststart", `${out}/first-contact.mp4`]);
  else
    execFileSync("ffmpeg", [...input, "-vf", "scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=80:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle", `${out}/demo.gif`]);
  if (!process.env.KEEP) rmSync(frames, { recursive: true });
  console.log(`${n} frames, ${(n / FPS).toFixed(1)} s`);
}
await browser.close();
await new Promise((done) => server.httpServer.close(done));
process.exit(0);
