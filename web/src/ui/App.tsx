import { useEffect, useRef, useState } from "preact/hooks";
import { loadPlanets, type Planet } from "../planets";
import { mount, still, theme, type Kit } from "../kit/kit.js";
import Lenis from "../kit/vendor/lenis.mjs";
import { Stage } from "../scene/stage";
import { Decode } from "./Decode";
import { Evidence } from "./Evidence";
import { Grow } from "./Grow";
import { Meet } from "./Meet";
import { randomDeal } from "./parts";
import { Talk } from "./Talk";
import { Watch } from "./Watch";

type Mode = "talk" | "watch" | "decode" | "meet" | "grow";
const MODES: readonly { id: Mode; label: string }[] = [
  { id: "watch", label: "Watch" },
  { id: "decode", label: "Decode" },
  { id: "talk", label: "Talk" },
  { id: "meet", label: "Collide" },
  { id: "grow", label: "Grow" },
];

/** Behind the title: the fluent pair playing its real games. */
function Attract({ stage, planet }: { stage: Stage; planet: Planet }) {
  useEffect(() => {
    let on = true;
    const { scout, explorer } = planet.at(planet.last);
    void (async () => {
      while (on) {
        const { scene, target } = randomDeal();
        await stage.deal(scene);
        const said = scout.say(scene[target]!);
        await stage.send(said);
        if (stage.still) return; // one quiet picture for visitors who prefer less motion
        await stage.think();
        const picked = explorer.pick(said, scene);
        await stage.walk(picked);
        await stage.react(picked === target, picked, target);
        await stage.clock.wait(0.8);
      }
    })();
    return () => {
      on = false;
      stage.reset();
    };
  }, []);
  return null;
}

const REPO = "https://github.com/MahmoudElSayed100/first-contact";

export function App() {
  const game = useRef<HTMLElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const intro = useRef<HTMLDivElement>(null);
  const kit = useRef<Kit | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [planets, setPlanets] = useState<Planet[] | null>(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<Mode | null>(null);

  const go = (next: Mode) => {
    setMode(next);
    kit.current?.glide(game.current);
  };

  useEffect(() => {
    const visit = (next: Mode, help: string) => ({
      help,
      run: (_: string, { close }: { close(): void }) => {
        close();
        go(next);
      },
    });
    const mounted = mount({
      project: "first-contact",
      repo: REPO,
      sections: [
        { id: "play", layout: "scatter" },
        { id: "proof", layout: "grid" },
        { id: "how", layout: "clusters" },
        { id: "limits", layout: "ball" },
      ],
      commands: {
        watch: visit("watch", "see the language appear"),
        decode: visit("decode", "open the field notebook"),
        talk: visit("talk", "send the robot a message"),
        planets: visit("meet", "let two languages collide"),
        grow: visit("grow", "raise a new language in this browser"),
      },
      quips: ["no humans were consulted about the vocabulary"],
      Lenis,
    });
    kit.current = mounted;
    return () => mounted.destroy();
  }, []);

  useEffect(() => {
    loadPlanets(import.meta.env.BASE_URL).then(setPlanets, (e: Error) => setError(e.message));
    let made: Stage;
    try {
      made = new Stage(host.current!, still());
    } catch {
      setError("This page draws its planet with WebGL, which this browser has turned off.");
      return undefined;
    }
    const paint = () => made.setTheme(theme.get());
    paint();
    addEventListener("k-theme", paint);
    setStage(made);
    if (location.hash === "#film") Object.assign(window, { stage: made });
    return () => {
      removeEventListener("k-theme", paint);
      made.destroy();
    };
  }, []);

  // Keep the action in the part of the scene that no text or panel covers.
  useEffect(() => {
    if (!stage) return undefined;
    const measure = () => {
      const header = document.querySelector<HTMLElement>(".k-nav")?.offsetHeight ?? 62;
      const top = header + (tabs.current?.offsetHeight ?? 0);
      const bottom = (panel.current?.offsetHeight ?? 0) + 14;
      // On a small phone the page grows rather than squeezing the planet out.
      game.current!.style.minHeight = mode ? `${top + bottom + 250}px` : "";
      if (mode) stage.setInset(top, bottom);
      else if (innerWidth > 900) stage.setInset(header, 40, innerWidth * 0.47);
      else if (intro.current) stage.setInset(intro.current.getBoundingClientRect().bottom - game.current!.getBoundingClientRect().top + 14, 20);
    };
    const watcher = new ResizeObserver(measure);
    for (const el of [game.current, tabs.current, panel.current, intro.current]) if (el) watcher.observe(el);
    measure();
    return () => watcher.disconnect();
  }, [stage, mode, planets]);

  // The button that started the game is gone, so hand its focus to the game.
  const playing = mode !== null;
  useEffect(() => {
    if (playing) panel.current?.focus({ preventScroll: true });
  }, [playing]);

  const home = planets?.[0];
  const ready = stage && planets && home;

  return (
    <>
      <section aria-label="The game" class={`game ${mode ? "playing" : "waiting"}`} id="play" ref={game}>
        <div class="scene" ref={host} />
        {!mode && (
          <header class="k-hero">
            <div ref={intro}>
              <p class="k-pre"><k-glitch>// TWO AIS, NO SHARED LANGUAGE</k-glitch></p>
              <h1><k-title>First<br /><b>Contact</b></k-title></h1>
              <div class="k-sub">
                <k-typed lines="> nobody taught them a word|> nobody told them what a glyph means|> now it is your turn to talk" />
                <p>Two small AIs had to work together to win. So they made up a language. Can you learn it?</p>
              </div>
              <div class="k-cta">
                <button type="button" class="k-btn primary" disabled={!ready} onClick={() => go("watch")}>{ready ? "Watch it begin" : error ? "Not available here" : "Loading"}</button>
                <button type="button" class="k-btn ghost" disabled={!ready} onClick={() => go("talk")}>Talk to them</button>
                <button type="button" class="k-btn ghost term" onClick={() => kit.current?.openTerminal()}>
                  <span class="k-mouse">press <kbd class="k-key">T</kbd></span> open terminal
                </button>
              </div>
            </div>
          </header>
        )}
        {error && <p class="panel error" role="alert">{error}</p>}
        {ready && !mode && <Attract stage={stage} planet={home} />}
        {ready && mode && (
          <>
            <nav class="tabs" ref={tabs} aria-label="Ways to explore">
              {MODES.map((m) => (
                <button key={m.id} type="button" aria-current={mode === m.id ? "page" : undefined}
                  onClick={() => {
                    stage.setPlanets("a", "a");
                    setMode(m.id);
                  }}>{m.label}</button>
              ))}
            </nav>
            <div class="panel" ref={panel} tabIndex={-1}>
              {mode === "talk" && <Talk stage={stage} pair={home.at(home.last)} />}
              {mode === "watch" && <Watch stage={stage} planet={home} />}
              {mode === "decode" && <Decode stage={stage} planet={home} />}
              {mode === "meet" && <Meet stage={stage} planets={planets} onPair={(s, e) => stage.setPlanets(s, e)} />}
              {mode === "grow" && <Grow stage={stage} />}
            </div>
          </>
        )}
      </section>
      <main class="k-main">
        <Evidence planets={planets} />
      </main>
    </>
  );
}
