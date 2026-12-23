import summary from "../../../runs/summary.json";
import { fullNotebook, winRate } from "../notebook";
import { ALL } from "../game";
import type { Planet } from "../planets";
import { percent } from "./parts";

type Metric = { mean: number; min: number; max: number; n: number; runs: number[] };
const data = summary as unknown as Record<string, Record<string, Metric>>;
const cell = (group: string, metric: string) => data[group]![metric]!;

interface Row {
  label: string;
  metric: Metric;
}

/** One dot per training run, so the spread is on show and not only the average. */
function Strip({ rows, title, children }: { rows: Row[]; title: string; children: string }) {
  return (
    <figure class="k-card strip" data-k-reveal>
      <figcaption>{title}</figcaption>
      <div class="strip-rows" role="table" aria-label={title}>
        {rows.map((r) => (
          <div class="strip-row" role="row" key={r.label}>
            <span role="rowheader">{r.label}</span>
            <span class="strip-track" role="cell" aria-label={`${r.metric.n} runs, from ${percent(r.metric.min)} to ${percent(r.metric.max)}`}>
              <i class="strip-chance" />
              {r.metric.runs.map((v, i) => (
                <i key={i} class="strip-dot" style={{ left: `${v * 100}%` }} title={`Run ${i + 1}: ${(v * 100).toFixed(1)}%`} />
              ))}
            </span>
            <b role="cell">{percent(r.metric.mean)}</b>
          </div>
        ))}
      </div>
      <p>{children}</p>
    </figure>
  );
}

function Head({ tag, first, rest, icon }: { tag: string; first: string; rest: string; icon: string }) {
  return (
    <>
      <div class="k-node"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg></div>
      <p class="k-tag"><k-decode>{tag}</k-decode></p>
      <h2><k-decode>{first}</k-decode> <span class="dim"><k-decode>{rest}</k-decode></span></h2>
    </>
  );
}

export function Evidence({ planets }: { planets: Planet[] | null }) {
  const best = "reinforce";
  const home = planets?.[0];
  const lexicon = home ? ALL.map((id) => home.at(home.last).scout.say(id)) : null;
  return (
    <>
      <section class="k-stage" id="proof">
        <Head tag="01 / PROOF" first="Are they really talking?" rest="Cut the wire and see" icon="M4 12h4l2-6 4 12 2-6h4" />
        <div class="proof">
          <Strip title="Games won"
            rows={[
              { label: "They talk", metric: cell(best, "success") },
              { label: "Messages scrambled", metric: cell(best, "shuffled") },
              { label: "Messages cut", metric: cell(best, "silent") },
              { label: "Never had a signal", metric: cell("cut", "success") },
            ]}>
            Each dot is one pair, trained from scratch. The dashed line is a blind guess. Without the right message, that is all they have.
          </Strip>
          <Strip title="Crystals they had never seen"
            rows={[
              { label: "Familiar crystals", metric: cell(best, "success") },
              { label: "New among familiar", metric: cell(best, "unseen_among_seen") },
              { label: "All five new", metric: cell(best, "unseen") },
            ]}>
            Fifteen crystals were kept out of training. A new one hidden among familiar ones is the fair test: far better than luck, clearly worse than usual. Five new ones together are easier to tell apart.
          </Strip>
          <Strip title="Does it have words?"
            rows={[
              { label: "The Explorer understands", metric: cell(best, "success") },
              { label: "Read glyph by glyph", metric: cell(best, "phrasebook") },
              { label: "If names were arbitrary", metric: cell(best, "phrasebook_by_luck") },
            ]}>
            A reader who knows only what each glyph tends to go with, one at a time, does better than arbitrary names would allow. So messages have parts, but messy ones.
          </Strip>
          <Strip title="A smaller voice"
            rows={[
              { label: "3 glyphs from 8", metric: cell(best, "success") },
              { label: "2 glyphs from 8", metric: cell("glyphs8-length2", "success") },
              { label: "1 glyph from 8", metric: cell("glyphs8-length1", "success") },
              { label: "3 glyphs from 2", metric: cell("glyphs2-length3", "success") },
            ]}>
            With fewer or shorter words, the pairs still talk, but they have to be vague.
          </Strip>
        </div>
      </section>

      <section class="k-stage" id="how">
        <Head tag="02 / HOW" first="Nobody gave glyphs a meaning," rest="practice did" icon="M8 6 2 12l6 6M16 6l6 6-6 6" />
        <div class="k-grid">
          <div class="k-card" data-k-reveal>
            <h3>One knows, one acts</h3>
            <p>The Scout sees the right crystal but cannot reach it. The Explorer can walk but does not know where to go. Up to three glyphs is all that passes between them.</p>
          </div>
          <div class="k-card" data-k-reveal>
            <h3>Nonsense at first</h3>
            <p>Both start as random numbers. The glyphs mean nothing, so the Explorer is right one time in five, by luck.</p>
          </div>
          <div class="k-card" data-k-reveal>
            <h3>What works, sticks</h3>
            <p>After each game the Scout learns only whether they won. The Explorer is shown which crystal was right. Nobody ever says what a glyph means, yet after thousands of games glyphs start to stand for things.</p>
          </div>
        </div>
        <div class="k-grid facts">
          <div class="k-stat" data-k-reveal><b>{home ? home.info.floats.toLocaleString("en") : "…"}</b><span>WEIGHTS IN A PAIR</span></div>
          <div class="k-stat" data-k-reveal><b>1,536,000</b><span>PRACTICE GAMES PER PAIR</span></div>
          <div class="k-stat" data-k-reveal><b>0</b><span>HUMAN WORDS GIVEN</span></div>
          <div class="k-stat" data-k-reveal><b>0</b><span>SERVERS: IT ALL RUNS HERE</span></div>
        </div>
      </section>

      <section class="k-stage" id="limits">
        <Head tag="03 / LIMITS" first="A code that works" rest="is not a mind" icon="M12 8v5M12 16.5v.5M12 3l9.5 17h-19z" />
        <div class="k-grid">
          <div class="k-card" data-k-reveal>
            <h3>No understanding here</h3>
            <p>These are two very small networks trained to win one small game. They do not want anything or know what a crystal is. “Language” is short for a code that lets them win.</p>
          </div>
          <div class="k-card" data-k-reveal>
            <h3>The grammar is messy</h3>
            <p>
              A glyph rarely has one clean meaning.
              {lexicon && ` On ${home!.info.name}, a notebook with a single best meaning for every glyph wins only ${percent(winRate(fullNotebook(lexicon), lexicon))} of games.`}
              {" "}With a crystal they never trained on, pairs drop to {percent(cell(best, "unseen_among_seen").mean)}.
            </p>
          </div>
          <div class="k-card" data-k-reveal>
            <h3>Not a new idea</h3>
            <p>
              Built on ideas from <a href="https://arxiv.org/abs/1612.07182">Lazaridou, Peysakhovich and Baroni</a>, whose agents played a game like this with photos, and on the work that followed. None of the science here is new. This is a small version of it that you can walk into.{" "}
              <a href="https://github.com/MahmoudElSayed100/first-contact#credits">Full credits</a>
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
