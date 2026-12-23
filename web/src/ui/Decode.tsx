import { useEffect, useMemo, useState } from "preact/hooks";
import { ALL, crystalName, FEATURES, FEATURE_NAMES, OFFSETS, type Deal } from "../game";
import { GLYPHS } from "../glyphs";
import type { Message } from "../net";
import { fullNotebook, hint, key, MEANINGS, winRate, type Notes } from "../notebook";
import type { Planet } from "../planets";
import type { Stage } from "../scene/stage";
import { GlyphIcon, percent, randomDeal, Words } from "./parts";

const ORDER = ["First", "Second", "Third"];
const EXAM = 5;

function load(id: string): Notes {
  try {
    return JSON.parse(localStorage.getItem(`first-contact:${id}`) ?? "{}") as Notes;
  } catch {
    return {};
  }
}

export function Decode({ stage, planet }: { stage: Stage; planet: Planet }) {
  const { scout } = planet.at(planet.last);
  const lexicon = useMemo(() => ALL.map((id) => scout.say(id)), [planet]);
  const ceiling = useMemo(() => winRate(fullNotebook(lexicon), lexicon), [lexicon]);
  const [notes, setNotes] = useState<Notes>(() => load(planet.info.id));
  const [position, setPosition] = useState(0);
  const [heard, setHeard] = useState<number[]>([]);
  const [round, setRound] = useState(0);
  const [exam, setExam] = useState<{ won: number; played: number; game: Deal; answered: boolean } | null>(null);
  const [busy, setBusy] = useState(true);
  const alone = useMemo(() => winRate(notes, lexicon), [notes, lexicon]);

  useEffect(() => {
    try {
      localStorage.setItem(`first-contact:${planet.info.id}`, JSON.stringify(notes));
    } catch {
      // Private browsing: the notebook simply lasts as long as the page.
    }
  }, [notes]);

  // Field work: every crystal you touch, the Scout names.
  useEffect(() => {
    if (exam) return;
    void (async () => {
      setBusy(true);
      const { scene } = randomDeal();
      await stage.deal(scene, true);
      setBusy(false);
      const listen = () => {
        stage.onPick = async (index) => {
          stage.onPick = null;
          const id = scene[index]!;
          stage.show(id, crystalName(id));
          setHeard((h) => [id, ...h.filter((x) => x !== id)]);
          await stage.send(lexicon[id]!);
          stage.robot.feel("calm");
          listen();
        };
      };
      listen();
    })();
    return () => stage.reset();
  }, [round, planet, exam === null]);

  const ask = (score: { won: number; played: number }) =>
    setExam({ won: score.won, played: score.played, game: randomDeal(), answered: false });

  // The exam: the Scout names one crystal and only your notes can help.
  useEffect(() => {
    if (!exam) return;
    const { game, won: before, played } = exam;
    void (async () => {
      setBusy(true);
      await stage.deal(game.scene, true);
      await stage.send(lexicon[game.scene[game.target]!]!);
      setBusy(false);
      stage.onPick = async (index) => {
        stage.onPick = null;
        stage.enable(false);
        setBusy(true);
        await stage.walk(index);
        const won = index === game.target;
        setExam({ won: before + Number(won), played: played + 1, game, answered: true });
        stage.show(game.scene[game.target]!, "The Scout meant this");
        await stage.react(won, index, game.target);
        setBusy(false);
      };
    })();
    return () => stage.reset();
  }, [exam?.game]);

  const write = (token: number, value: string) => {
    const next = { ...notes };
    if (value === "") delete next[key(position, token)];
    else next[key(position, token)] = Number(value);
    setNotes(next);
  };
  const free = GLYPHS.map((_, i) => i + 1).filter((t) => notes[key(position, t)] === undefined && hint(lexicon, position, t));
  const [tip, setTip] = useState("");

  function reveal() {
    const token = free[0];
    if (!token) return;
    const h = hint(lexicon, position, token)!;
    setNotes({ ...notes, [key(position, token)]: h.meaning });
    setTip(`“${GLYPHS[token - 1]!.name}” here: ${MEANINGS[h.meaning]}, ${h.hits} times in ${h.uses}.`);
  }

  const message = exam ? lexicon[exam.game.scene[exam.game.target]!]! : null;
  return (
    <div class="decode">
      {exam ? (
        <div class="exam">
          <div class="bar">
            <p class="line" aria-live="polite">
              {exam.played === EXAM && exam.answered
                ? <><b class={exam.won > 2 ? "good" : "bad"}>{exam.won} of {EXAM}.</b> {exam.won > 2 ? "You speak a little of it." : "Blind guessing gets 1. Take more notes."}</>
                : <>Crystal {exam.played + Number(!exam.answered)} of {EXAM}. <b>{exam.answered ? "See what it meant." : "Which one does the Scout mean? Tap it."}</b></>}
            </p>
            <span class="score">{exam.won} right</span>
          </div>
          <div class="send">
            <Words message={message!} />
            <span class="gloss">{message!.map((t, i) => (t ? MEANINGS[notes[key(i, t)] ?? -1] ?? "?" : null)).filter(Boolean).join(" · ")}</span>
            {exam.answered && !busy && (exam.played < EXAM
              ? <button type="button" class="k-btn primary" onClick={() => ask(exam)}>Next</button>
              : <button type="button" class="k-btn primary" onClick={() => setExam(null)}>Back to my notes</button>)}
          </div>
        </div>
      ) : (
        <>
          <div class="bar">
            <p class="line"><b>Tap a crystal</b> to hear its name.<span class="wide"> Then note what each glyph might mean.</span></p>
            <button type="button" class="quiet" disabled={busy} onClick={() => setRound(round + 1)}>New crystals</button>
          </div>
          {heard.length > 0 && (
            <ul class="heard" aria-label="Recordings">
              {heard.map((id) => <li key={id}><Words message={lexicon[id] as Message} small /> {crystalName(id)}</li>)}
            </ul>
          )}
          <div class="bar">
            <div class="choice" role="group" aria-label="Glyph position">
              {ORDER.map((name, i) => (
                <button key={name} type="button" aria-pressed={i === position} onClick={() => setPosition(i)}>{name}<span class="wide"> glyph</span></button>
              ))}
            </div>
            <button type="button" class="quiet" disabled={!free.length} onClick={reveal}>Give me a hint</button>
          </div>
          <div class="notes">
            {GLYPHS.map((g, i) => {
              const used = lexicon.some((m) => m[position] === i + 1);
              return (
                <label key={g.name} class={used ? "" : "unused"}>
                  <GlyphIcon token={i + 1} />
                  <select value={notes[key(position, i + 1)] ?? ""} onChange={(e) => write(i + 1, e.currentTarget.value)}
                    aria-label={`${ORDER[position]} glyph, ${g.name}, means`}>
                    <option value="">?</option>
                    {FEATURES.map((values, d) => (
                      <optgroup key={d} label={FEATURE_NAMES[d]}>
                        {values.map((v, k) => <option key={v} value={OFFSETS[d]! + k}>{v}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </label>
              );
            })}
          </div>
          <div class="bar">
            <span class="aside" aria-live="polite">
              {tip ? `${tip} ` : ""}Your notes would win <b>{percent(alone)}</b> of games. Guessing wins 20%, all hints {percent(ceiling)}.
            </span>
            <button type="button" class="k-btn primary" disabled={busy} onClick={() => ask({ won: 0, played: 0 })}>Test me</button>
          </div>
        </>
      )}
    </div>
  );
}
