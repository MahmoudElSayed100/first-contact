import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { PLAN, SHAPE } from "../learn";
import type { Report } from "../grow.worker";
import { Explorer, Scout, type Message } from "../net";
import type { Pair } from "../planets";
import type { Stage } from "../scene/stage";
import { winning } from "../score";
import { percent, randomDeal, Words } from "./parts";
import { Talk } from "./Talk";

const SOUNDS = ["ka", "vo", "ri", "zem", "lu", "tha", "nor", "ix", "sa", "mu", "el", "qua"];
const nameFor = (seed: number) => {
  const name = SOUNDS[seed % 12]! + SOUNDS[(seed >> 5) % 12]!;
  return name[0]!.toUpperCase() + name.slice(1);
};

/**
 * The young pair playing in the scene. A component of its own, so that it has left the stage
 * before Talk takes it over.
 */
function Practice({ stage, pair, onSpeech }: { stage: Stage; pair: RefObject<Pair | null>; onSpeech: (said: Message | null) => void }) {
  useEffect(() => {
    let on = true;
    void (async () => {
      while (on) {
        const { scene, target } = randomDeal();
        onSpeech(null);
        stage.clock.speed = 1.6;
        await stage.deal(scene);
        while (!pair.current) await stage.clock.wait(0.2);
        const { scout, explorer } = pair.current;
        stage.show(scene[target]!);
        const said = scout.say(scene[target]!);
        onSpeech(said);
        await stage.send(said);
        await stage.think(0.3);
        const picked = explorer.pick(said, scene);
        await stage.walk(picked);
        await stage.react(picked === target, picked, target);
        await stage.clock.wait(0.3);
      }
    })();
    return () => {
      on = false;
      stage.clock.speed = 1;
      stage.reset();
    };
  }, []);
  return null;
}

/** A pair nobody has met before, trained from random weights while you watch. */
export function Grow({ stage }: { stage: Stage }) {
  const [seed, setSeed] = useState<number | null>(null);
  const [curve, setCurve] = useState<{ step: number; won: number }[]>([]);
  const [speech, setSpeech] = useState<Message | null>(null);
  const [talking, setTalking] = useState(false);
  const [failed, setFailed] = useState(false);
  const pair = useRef<Pair | null>(null);
  const now = curve.at(-1);
  const done = now?.step === PLAN.steps;

  useEffect(() => stage.setPlanets("new", "new"), []);

  useEffect(() => {
    if (seed === null) return undefined;
    const worker = new Worker(new URL("../grow.worker.ts", import.meta.url), { type: "module" });
    pair.current = null;
    setCurve([]);
    setFailed(false);
    worker.onmessage = ({ data }: MessageEvent<Report>) => {
      const next = { scout: new Scout(data.nets.scout, SHAPE.length), explorer: new Explorer(data.nets.explorer) };
      pair.current = next;
      const won = winning(next.scout, next.explorer, 1500);
      setCurve((c) => [...c, { step: data.step, won }]);
    };
    worker.onerror = () => setFailed(true);
    worker.postMessage(seed);
    return () => worker.terminate();
  }, [seed]);

  if (talking && pair.current)
    return (
      <>
        <Talk stage={stage} pair={pair.current} />
        <button type="button" class="quiet" onClick={() => setTalking(false)}>Back to {nameFor(seed!)}</button>
      </>
    );

  // The interesting part is early, so the axis stretches the beginning.
  const x = (step: number) => Math.sqrt(step / PLAN.steps) * 1000;
  return (
    <div class="grow">
      <Practice key={seed} stage={stage} pair={pair} onSpeech={setSpeech} />
      {seed === null ? (
        <div class="bar">
          <p class="line">Raise two new AIs <b>right here, in this tab</b>. It takes about a minute, longer on a phone. Their language will be one nobody has ever seen.</p>
          <button type="button" class="k-btn primary" onClick={() => setSeed(Math.floor(Math.random() * 1e9))}>Start a new planet</button>
        </div>
      ) : (
        <>
          <div class="bar">
            <div class="big">
              <b>{percent(now?.won ?? 0.2)}</b>
              <span>of games won on {nameFor(seed)} after {((now?.step ?? 0) * PLAN.batch).toLocaleString("en")} practice games</span>
            </div>
            <span class="score">{speech && <>Scout says <Words message={speech} small /></>}</span>
          </div>
          <div class="curve">
            <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
              <line x1="0" x2="1000" y1="80" y2="80" />
              <polyline points={curve.map((c) => `${x(c.step)},${100 - c.won * 100}`).join(" ")} />
            </svg>
          </div>
          <div class="bar">
            <span class="aside" aria-live="polite">
              {failed ? "This browser would not start the training." : done ? now.won < 0.85 ? "Time is up. This pair ended with a shaky language, which happens. Try another." : "Fully grown. This exact language exists only here." : `Learning in this tab, ${percent((now?.step ?? 0) / PLAN.steps)} done.`}
            </span>
            <span class="send">
              {done && <button type="button" class="k-btn primary" onClick={() => setTalking(true)}>Talk to them</button>}
              <button type="button" class="k-btn ghost" onClick={() => setSeed(Math.floor(Math.random() * 1e9))}>Start another</button>
            </span>
          </div>
        </>
      )}
    </div>
  );
}
