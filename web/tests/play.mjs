// Plays every mode of the built site in a real Chrome, with the mouse and the keyboard, on a
// desktop and a phone. Needs `npm run build` first, and CHROME_PATH.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const server = await preview({ preview: { port: 4177 } });
const url = `http://localhost:${server.httpServer.address().port}/first-contact/#film`; // #film exposes the stage
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const errors = [];

async function visit(options, { play = true, route } = {}) {
  const page = await (await browser.newContext(options)).newPage();
  if (route) await page.route(...route);
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(url);
  await page.waitForSelector(".k-cta .primary:not(:disabled)");
  if (!play) return page;
  // The scene runs eightfold and undrawn. Only what the game does is under test here.
  await page.evaluate(() => {
    const { stage } = window;
    stage.manual = true;
    stage.render = () => {};
    setInterval(() => { for (let i = 0; i < 4; i++) stage.tick(0.02); }, 10);
  });
  await page.locator(".k-cta .primary").click();
  return page;
}
const tab = (page, name) => page.locator(".tabs button", { hasText: name }).click();
const crystal = async (page, i) => {
  await page.waitForTimeout(200); // the new crystals, not the ones from before
  await page.waitForFunction(() => window.stage.onPick);
  await page.locator(".crystal-labels button").nth(i).press("Enter");
};
const focused = (page, text) => page.waitForFunction((t) => document.activeElement.textContent.startsWith(t), text);
const text = (page, selector) => page.locator(selector).innerText();

/** Say what the Scout would say. A trained pair should mostly understand. */
async function speak(page, rounds) {
  for (let i = 0; i < rounds; i++) {
    await page.locator("text=Stuck?").click();
    await focused(page, "Send"); // three glyphs: Enter sends
    await page.keyboard.press("Enter");
    await focused(page, "Next crystal");
    if (i < rounds - 1) await page.keyboard.press("Enter");
  }
  return Number((await text(page, ".talk .score")).match(/Understood (\d+)/)[1]);
}

async function modes(options) {
  const page = await visit(options);
  await page.waitForFunction(() => document.activeElement.classList.contains("panel")); // not lost with the button

  await page.locator("text=Cut it").click();
  await page.locator(".watch input").focus();
  await page.keyboard.press("End");
  assert.match(await text(page, ".big b"), /^(19|20|21)%$/, "a cut wire means guessing");
  await page.locator("text=Signal on").click();
  assert.equal(await text(page, ".big b"), "99%");

  await tab(page, "Talk");
  const first = page.locator(".key").first();
  await first.click();
  assert.equal(await page.locator(".slots .word:not(.empty)").count(), 1);
  await page.keyboard.press("Enter"); // after a mouse click Enter sends the message
  await focused(page, "Next crystal");
  await page.keyboard.press("Enter");
  assert((await speak(page, 4)) >= 3, "the Explorer understands the Scout's words");
  await page.locator("text=I listen").click();
  await page.locator("text=Tap it.").waitFor();
  await crystal(page, 3);
  await focused(page, "Next message");

  await tab(page, "Decode");
  await crystal(page, 0);
  await page.locator(".heard li").waitFor();
  const hint = page.locator("text=Give me a hint");
  while (await hint.isEnabled()) await hint.click();
  const cramped = await page.locator(".notes select").evaluateAll((all) => all.filter((s) => {
    const pen = document.createElement("canvas").getContext("2d");
    pen.font = getComputedStyle(s).font;
    return pen.measureText(s.selectedOptions[0].text).width > s.clientWidth - 2;
  }).map((s) => s.selectedOptions[0].text));
  assert.deepEqual(cramped, [], "every note can be read in full");
  // The crystals of the test used to vanish as soon as it began.
  await page.locator("text=Test me").click();
  for (let i = 0; i < 5; i++) {
    await page.locator("text=Which one does the Scout mean?").waitFor();
    await crystal(page, 2);
    await page.locator(".exam .primary").click();
  }
  await page.locator("text=Test me").waitFor();

  await tab(page, "Collide");
  const rates = (await page.locator(".meet td button").allInnerTexts()).map(parseFloat);
  assert(rates[0] > 95 && rates[3] > 95 && rates[1] < 35 && rates[2] < 35, `home pairs fluent, strangers lost: ${rates}`);
  await page.close();
}

async function grow() {
  const page = await visit({ viewport: { width: 1280, height: 760 } });
  await tab(page, "Grow");
  await page.locator("text=Start a new planet").click();
  // Talking to a pair you grew used to hang: the practice game cleared the stage behind it.
  await page.locator(".grow >> text=Talk to them").click({ timeout: 240_000 });
  assert((await speak(page, 6)) >= 2, "the new pair understands its own words");
  await page.close();
}

/** A Scout whose word for everything is silence. Real pairs often have one crystal like that. */
async function silence() {
  const mute = async (route) => {
    const [info] = JSON.parse(readFileSync(new URL("../dist/planets/index.json", import.meta.url)));
    const body = readFileSync(new URL("../dist/planets/a.bin", import.meta.url));
    let at = info.floats * (info.snapshots.length - 1);
    for (const [net, name, shape] of info.shapes) {
      if (net === "scout" && name === "say.bias") body.writeUInt16LE(0x7000, at * 2); // glyph 0 is "stop"
      at += shape.reduce((a, b) => a * b, 1);
    }
    await route.fulfill({ body, contentType: "application/octet-stream" });
  };
  const page = await visit({ viewport: { width: 1280, height: 760 } }, { route: ["**/planets/a.bin", mute] });
  await tab(page, "Talk");
  await page.locator("text=Stuck?").click();
  await focused(page, "Send silence");
  await page.keyboard.press("Enter");
  await focused(page, "Next crystal");
  await page.close();
}

/** Scrolling the planet out of sight stops the drawing. */
async function rest() {
  const page = await visit({ viewport: { width: 700, height: 500 } }, { play: false });
  await page.evaluate(() => {
    window.ticks = 0;
    window.stage.tick = () => { window.ticks++; };
  });
  await page.waitForFunction(() => window.ticks > 0);
  await page.evaluate(() => document.querySelector("#limits").scrollIntoView({ behavior: "instant" }));
  await page.waitForTimeout(1500);
  const before = await page.evaluate(() => window.ticks);
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => window.ticks), before);
  await page.close();
}

const phone = { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" };
await rest(); // on its own: it counts frames, and the others keep the machine busy
await Promise.all([modes({ viewport: { width: 1280, height: 760 } }), modes(phone), grow(), silence()]);
assert.deepEqual(errors, []);
console.log("every mode plays, no script errors");
await browser.close();
process.exit(0);
