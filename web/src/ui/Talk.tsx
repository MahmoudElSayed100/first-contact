import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { crystalName, type Deal } from "../game";
import { GLYPHS } from "../glyphs";
import { argmax, type Message } from "../net";
import type { Pair } from "../planets";
import type { Stage } from "../scene/stage";
import { Choice, GlyphIcon, percent, randomDeal, Words } from "./parts";

type Role = "scout" | "explorer";
type Phase = "dealing" | "turn" | "acting" | "over";

export function Talk({ stage, pair }: { stage: Stage; pair: Pair }) {
  const { scout, explorer } = pair;
  const [role, setRole] = useState<Role>("scout");
  const [round, setRound] = useState(0);
  const [game, setGame] = useState<Deal | null>(null);
  const [phase, setPhase] = useState<Phase>("dealing");
  const [draft, setDraft] = useState<number[]>([]);
  const [hush, setHush] = useState(false); // some Scouts have a crystal they name by staying silent
  const [heard, setHeard] = useState<Message | null>(null);
  const [result, setResult] = useState<{ won: boolean; picked: number } | null>(null);
  const [score, setScore] = useState({ won: 0, played: 0 });
  const next = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const borrowed = useRef(false);
  const ready = useRef<HTMLButtonElement>(null);
  const goal = game ? game.scene[game.target]! : 0;

  useEffect(() => {
    let live = true;
    const dealt = randomDeal();
    setGame(dealt);
    setDraft([]);
    setHush(false);
    setHeard(null);
    setResult(null);
    setPhase("dealing");
    void (async () => {
      await stage.deal(dealt.scene, role === "explorer");
      const secret = dealt.scene[dealt.target]!;
      if (role === "scout") stage.show(secret, "Only you see this");
      else {
        const message = scout.say(secret);
        await stage.send(message);
        if (live) setHeard(message);
        stage.onPick = (index) => void finish(dealt, index);
      }
      if (live) setPhase("turn");
    })();
    return () => {
      live = false;
      stage.reset();
    };
  }, [round, role, pair]);

  async function finish(dealt: Deal, index: number) {
    stage.onPick = null;
    stage.enable(false);
    setPhase("acting");
    await stage.walk(index);
    const won = index === dealt.target;
    setResult({ won, picked: index });
    setScore((s) => ({ won: s.won + Number(won), played: s.played + 1 }));
    if (role === "explorer") stage.show(dealt.scene[dealt.target]!, "The Scout meant this");
    await stage.react(won, index, dealt.target);
    setPhase("over");
  }

  async function send() {
    if (phase !== "turn" || !game || !(draft.length || hush)) return;
    const message = [...draft, 0, 0].slice(0, 3);
    setPhase("acting");
    await stage.send(message);
    stage.annotate(explorer.confidence(message, game.scene).map((p) => (p < 0.01 ? "" : `${percent(p)} sure`)));
    await stage.think();
    await finish(game, explorer.pick(message, game.scene));
  }

  useEffect(() => {
    if (phase === "over") next.current?.focus({ preventScroll: true });
    // The button that was pressed is gone. Keep the keyboard in the game.
    if (phase === "dealing" && document.activeElement === document.body) root.current?.focus({ preventScroll: true });
  }, [phase]);

  // A full or borrowed message only has to be sent, so Enter should send it.
  useEffect(() => {
    if ((draft.length === 3 || borrowed.current) && phase === "turn") ready.current?.focus({ preventScroll: true });
    borrowed.current = false;
  }, [draft, phase]);

  // Before the next key press, not after the next paint: fast typists would lose glyphs.
  useLayoutEffect(() => {
    if (role !== "scout") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if ((event.target as HTMLElement).closest("input, select, textarea, dialog")) return;
      const n = Number(event.key);
      if (phase !== "turn") return;
      if (n >= 1 && n <= 8) {
        setHush(false);
        setDraft((d) => (d.length < 3 ? [...d, n] : d));
      }
      else if (event.key === "Backspace") setDraft((d) => d.slice(0, -1));
      else if (event.key === "Enter" && !(event.target as HTMLElement).closest("button, a")) void send();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  const sounds = heard ?? [...draft, 0, 0].slice(0, 3);
  return (
    <div class="talk" ref={root} tabIndex={-1}>
      <div class="bar">
        <Choice
          label="Your part"
          value={role}
          onChange={(r) => {
            setRole(r);
            setScore({ won: 0, played: 0 });
          }}
          options={[
            { value: "scout", label: "I speak" },
            { value: "explorer", label: "I listen" },
          ]}
        />
        <span class="score" aria-live="polite">
          {score.played ? `Understood ${score.won} of ${score.played}` : "First try"}
        </span>
      </div>

      <p class="line" aria-live="polite">
        {result ? (
          result.won ? (
            <><b class="good">It worked!</b> {role === "scout" ? "The Explorer understood you." : "You understood the Scout."}</>
          ) : role === "scout" ? (
            <><b class="bad">Lost in translation.</b> To the Explorer, that sounds most like a {crystalName(argmax(explorer.scores(sounds)))}.</>
          ) : (
            <><b class="bad">Not that one.</b> The Scout meant the {crystalName(goal)}.</>
          )
        ) : phase === "dealing" && role === "explorer" ? (
          <>The Scout is describing one crystal. Listen.</>
        ) : role === "scout" ? (
          <>Get the robot to the <b>{game && crystalName(goal)}</b>. It can’t see your hologram. Pick up to 3 glyphs.</>
        ) : (
          <>Which crystal does the Scout mean? <b>Tap it.</b></>
        )}
      </p>

      {role === "scout" ? (
        <div class="speak">
          <div class="keys" role="group" aria-label="Glyphs">
            {GLYPHS.map((g, i) => (
              <button key={g.name} type="button" class="key" aria-label={g.name} title={`${g.name} (${i + 1})`}
                disabled={phase !== "turn" || draft.length >= 3} onClick={(e) => {
                  setHush(false);
                  setDraft([...draft, i + 1]);
                  // After a mouse click, Enter means "send", not "this glyph again".
                  if (e.detail) root.current?.focus({ preventScroll: true });
                }}>
                <GlyphIcon token={i + 1} />
              </button>
            ))}
          </div>
          <div class="send">
            <button type="button" class="slots" onClick={() => setDraft(draft.slice(0, -1))} disabled={phase !== "turn" || !draft.length}
              aria-label="Remove the last glyph" title="Remove the last glyph">
              <Words message={[...draft, 0, 0, 0].slice(0, 3)} slots />
            </button>
            {phase === "over" ? (
              <button ref={next} type="button" class="k-btn primary" onClick={() => setRound(round + 1)}>Next crystal</button>
            ) : (
              <button ref={ready} type="button" class="k-btn primary" onClick={() => void send()} disabled={phase !== "turn" || !(draft.length || hush)}>{hush ? "Send silence" : "Send"}</button>
            )}
            {result ? (
              <span class="aside">The Scout says <Words message={scout.say(goal)} small /></span>
            ) : (
              <button type="button" class="quiet" disabled={phase !== "turn"} onClick={() => {
                borrowed.current = true;
                const words = scout.say(goal).filter((t) => t > 0);
                setHush(!words.length);
                setDraft(words);
              }}>
                Stuck? Use the Scout’s words
              </button>
            )}
          </div>
        </div>
      ) : (
        <div class="send">
          {heard ? <Words message={heard} /> : <Words message={[0, 0, 0]} slots />}
          {phase === "over" && (
            <button ref={next} type="button" class="k-btn primary" onClick={() => setRound(round + 1)}>Next message</button>
          )}
        </div>
      )}
    </div>
  );
}
