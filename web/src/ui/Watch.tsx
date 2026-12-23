import { useEffect, useRef, useState } from "preact/hooks";
import type { Planet, SnapshotInfo } from "../planets";
import type { Fate, Stage } from "../scene/stage";
import { Choice, percent, pickOne, randomDeal, Words } from "./parts";
import { SEEN } from "../game";
import type { Message } from "../net";

const measured = (s: SnapshotInfo, fate: Fate) => (fate === "open" ? s.success : fate === "cut" ? s.silent : s.shuffled);
const W = 1000;
const H = 100;

export function Watch({ stage, planet }: { stage: Stage; planet: Planet }) {
  const shots = planet.info.snapshots;
  const [at, setAt] = useState(0);
  const [growing, setGrowing] = useState(!stage.still);
  const [fate, setFate] = useState<Fate>("open");
  const [speech, setSpeech] = useState<Message | null>(null);
  const [tally, setTally] = useState({ won: 0, played: 0 });
  const live = useRef({ at, growing, fate });
  live.current = { at, growing, fate };

  useEffect(() => {
    let on = true;
    setTally({ won: 0, played: 0 });
    void (async () => {
      while (on) {
        const { at, growing, fate } = live.current;
        stage.clock.speed = growing ? 1.9 : 1.15;
        const { scout, explorer } = planet.at(at);
        const { scene, target } = randomDeal();
        setSpeech(null);
        await stage.deal(scene);
        stage.show(scene[target]!);
        const said = scout.say(scene[target]!);
        const arrives = fate === "cut" ? [0, 0, 0] : fate === "shuffled" ? scout.say(pickOne(SEEN)) : said;
        setSpeech(said);
        await stage.send(said, fate, arrives);
        await stage.think(0.35);
        const picked = explorer.pick(arrives, scene);
        await stage.walk(picked);
        const won = picked === target;
        setTally((t) => ({ won: t.won + Number(won), played: t.played + 1 }));
        await stage.react(won, picked, target);
        await stage.clock.wait(0.35);
        if (live.current.growing) {
          const next = Math.min(planet.last, live.current.at + (live.current.at < 9 ? 3 : 1));
          setAt(next);
          live.current.at = next;
          if (next === planet.last) setGrowing(false);
        }
      }
    })();
    return () => {
      on = false;
      stage.clock.speed = 1;
      stage.reset();
    };
    // Restart the game in progress when the visitor changes the moment or the signal by hand.
  }, [planet, fate, growing ? -1 : at]);

  const now = shots[at]!;
  const x = (i: number) => (i / planet.last) * W;
  const y = (v: number) => H - v * H;
  const line = shots.map((s, i) => `${x(i)},${y(measured(s, fate))}`).join(" ");

  return (
    <div class="watch">
      <div class="bar">
        <div class="big" aria-live="off">
          <b>{percent(measured(now, fate))}</b>
          <span>
            of games won {now.games ? `after ${now.games.toLocaleString("en")} practice games` : "before any practice"}
          </span>
        </div>
        <span class="score">
          {speech ? <>Scout says <Words message={speech} small /></> : null}
        </span>
      </div>
      <div class="timeline">
        <button type="button" class="round" aria-label={growing ? "Pause training" : "Play training"}
          onClick={() => {
            if (!growing && at === planet.last) setAt(0);
            setGrowing(!growing);
          }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={growing ? "M7 5h4v14H7zM13 5h4v14h-4z" : "M8 5l12 7-12 7z"} /></svg>
        </button>
        <div class="track">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            <line class="chance" x1="0" x2={W} y1={y(0.2)} y2={y(0.2)} />
            <polygon class="area" points={`0,${H} ${line} ${W},${H}`} />
            <polyline class={fate} points={line} />
            <line class="now" x1={x(at)} x2={x(at)} y1="0" y2={H} />
          </svg>
          <span class="chance-label">blind guess 20%</span>
          <input type="range" min="0" max={planet.last} value={at} aria-label="Moment in training"
            aria-valuetext={`${now.games.toLocaleString("en")} practice games, ${percent(measured(now, fate))} won`}
            onInput={(e) => {
              setGrowing(false);
              setAt(Number(e.currentTarget.value));
            }} />
        </div>
      </div>
      <div class="bar">
        <Choice label="Signal" value={fate} onChange={setFate}
          options={[
            { value: "open", label: "Signal on" },
            { value: "cut", label: "Cut it" },
            { value: "shuffled", label: "Scramble it" },
          ]} />
        <span class="aside">
          {fate === "open"
            ? tally.played ? `You saw ${tally.won} of ${tally.played} won` : "Drag the line to travel in time"
            : "Without the right words they are back to guessing"}
        </span>
      </div>
    </div>
  );
}
