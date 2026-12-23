import { useEffect, useMemo, useState } from "preact/hooks";
import { crystalName } from "../game";
import { argmax, type Message } from "../net";
import type { Planet } from "../planets";
import type { Stage } from "../scene/stage";
import { winning } from "../score";
import { percent, randomDeal, Words } from "./parts";

export function Meet({ stage, planets, onPair }: { stage: Stage; planets: Planet[]; onPair: (scout: string, explorer: string) => void }) {
  const [pair, setPair] = useState<[number, number]>([0, 1]);
  const [last, setLast] = useState<{ said: Message; meant: string; heard: string; won: boolean | null } | null>(null);
  const rates = useMemo(() => planets.map((from) => planets.map((to) => winning(from.at(from.last).scout, to.at(to.last).explorer))), [planets]);
  const [from, to] = [planets[pair[0]]!, planets[pair[1]]!];

  useEffect(() => {
    onPair(from.info.id, to.info.id);
    let on = true;
    const { scout } = from.at(from.last);
    const { explorer } = to.at(to.last);
    void (async () => {
      while (on) {
        const { scene, target } = randomDeal();
        const goal = scene[target]!;
        const said = scout.say(goal);
        setLast(null);
        await stage.deal(scene);
        stage.show(goal);
        const heard = crystalName(argmax(explorer.scores(said)));
        setLast({ said, meant: crystalName(goal), heard, won: null });
        await stage.send(said);
        await stage.think(0.6);
        const picked = explorer.pick(said, scene);
        await stage.walk(picked);
        setLast({ said, meant: crystalName(goal), heard, won: picked === target });
        await stage.react(picked === target, picked, target);
        await stage.clock.wait(1);
      }
    })();
    return () => {
      on = false;
      stage.reset();
    };
  }, [pair]);

  return (
    <div class="meet">
      <p class="line">
        {pair[0] === pair[1]
          ? <>Both grew up on <b>{from.info.name}</b>. They understand each other.</>
          : <>A Scout from <b>{from.info.name}</b> meets an Explorer from <b>{to.info.name}</b>. Same game, different language, so they do about as well as guessing (20%).</>}
      </p>
      <div class="cols">
        <table>
          <caption class="k-sr">Games won by each pairing</caption>
          <thead><tr><td /> {planets.map((p) => <th key={p.info.id} scope="col">{p.info.name} Explorer</th>)}</tr></thead>
          <tbody>
            {planets.map((s, i) => (
              <tr key={s.info.id}>
                <th scope="row">{s.info.name} Scout</th>
                {planets.map((e, j) => (
                  <td key={e.info.id}>
                    <button type="button" aria-pressed={pair[0] === i && pair[1] === j} onClick={() => setPair([i, j])}
                      aria-label={`${s.info.name} Scout with ${e.info.name} Explorer: ${percent(rates[i]![j]!)} won`}>
                      {percent(rates[i]![j]!)}
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <dl aria-live="polite">
          <div><dt>Said</dt><dd>{last ? <Words message={last.said} small /> : "…"}</dd></div>
          <div><dt>Scout means</dt><dd>{last?.meant ?? "…"}</dd></div>
          <div><dt>Explorer hears</dt><dd class={last && last.heard !== last.meant ? "bad" : ""}>{last?.heard ?? "…"}</dd></div>
        </dl>
      </div>
    </div>
  );
}
