# First Contact

**Two small AIs had to work together and shared no language, so they made one up. Watch it appear, decode it, then join the conversation.**

### [▶ Play it in your browser](https://elsayed.engineer/first-contact/)

![A robot on an alien planet follows glyphs sent by a ship, first at random and later correctly](docs/demo.gif)

The **Scout** is in orbit. It can see which crystal is the right one, but it cannot reach it. The **Explorer** is on the ground. It can walk to any crystal, but it does not know which one is right. All that passes between them is up to three glyphs from an alphabet of eight, and nobody ever says what a glyph means.

They win or lose together. After each game the Scout learns only whether they won, and the Explorer is shown which crystal was right. At first they win one game in five, by luck. After enough practice they win nearly all of them, because the glyphs have come to mean something.

## What you can do

| | |
|---|---|
| **Watch** | Drag through training, from nonsense to fluent. Cut or scramble the signal and see them fall back to guessing. |
| **Decode** | Tap crystals, hear their names, and note what each glyph might mean. The notebook tells you how far your guesses would get you. |
| **Talk** | Send glyphs to the real Explorer, or be the Explorer and follow the real Scout. |
| **Collide** | Pair a Scout and an Explorer that grew up apart. Each is fluent at home. Together they do about as well as guessing. |
| **Grow** | Train a new pair from random weights in your own tab, in about a minute. Nobody has seen its language before. |

Everything on screen is the real trained networks, running in the browser. There is no server and no recording.

## Is it really a language?

That is the question worth asking, because agents like these can cheat. If anything besides the message hints at the answer, they will use it. So the wire gets cut.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/proof-dark.svg">
  <img alt="Games won by each trained pair. Pairs that talk win nearly every game. With messages scrambled, cut, or never available, every pair sits at the 20 percent of a blind guess." src="docs/proof-light.svg">
</picture>

Ten pairs, trained from ten different random starts, win 98% of their games. Swap or cut their messages and every one of them drops to a blind guess. Pairs that never had a signal never got off the ground.

They are clearly weaker with a crystal whose combination of colour, shape and size they never met in training: 76% when it is hidden among four familiar ones. That is the fair test. When all five are new they win 80%, but those fifteen crystals happen to be easier to tell apart, so that number flatters them. And their messages have parts, but messy ones: a reader who only knows glyph by glyph meanings wins 86%, where arbitrary names would have given 67%.

<!-- results -->
| | Games won | Messages cut | Scrambled | One new crystal among familiar ones | Five new ones | Read glyph by glyph | Same, messages dealt at random | Topographic similarity |
|---|---|---|---|---|---|---|---|---|
| Pairs that talk, 10 runs | 98% (96 to 99) | 20% (20 to 20) | 20% (20 to 21) | 76% (61 to 85) | 80% (72 to 91) | 86% (80 to 93) | 67% (60 to 72) | 0.26 |
| Same, trained with Gumbel-softmax, 10 runs | 96% (83 to 99) | 20% (20 to 21) | 20% (19 to 21) | 70% (53 to 93) | 75% (56 to 87) | 80% (66 to 86) | 61% (47 to 68) | 0.28 |
| Same, with newborn Explorers, 10 runs | 97% (92 to 99) | 20% (20 to 20) | 20% (20 to 21) | 81% (68 to 92) | 84% (71 to 100) | 90% (85 to 95) | 66% (55 to 72) | 0.30 |
| Never had a signal, 5 runs | 20% (20 to 20) | 20% (20 to 20) | 20% (20 to 20) | 21% (16 to 26) | 20% (19 to 20) | 45% (27 to 65) | 35% (24 to 49) | 0.11 |
| 2 glyphs from 8, 5 runs | 91% (87 to 97) | 20% (20 to 21) | 20% (20 to 20) | 83% (74 to 90) | 86% (73 to 97) | 85% (78 to 88) | 58% (53 to 61) | 0.30 |
| 1 glyph from 8, 5 runs | 65% (56 to 69) | 20% (20 to 21) | 20% (20 to 20) | 60% (50 to 70) | 66% (56 to 76) | 62% (57 to 66) | 42% (39 to 44) | 0.32 |
| 3 glyphs from 16, 5 runs | 99% (98 to 99) | 20% (19 to 20) | 20% (20 to 20) | 77% (69 to 84) | 83% (79 to 85) | 92% (88 to 94) | 83% (81 to 86) | 0.18 |
| 3 glyphs from 4, 5 runs | 96% (92 to 99) | 20% (20 to 20) | 20% (20 to 20) | 78% (66 to 84) | 81% (73 to 90) | 82% (78 to 86) | 53% (52 to 55) | 0.25 |
| 3 glyphs from 2, 5 runs | 81% (75 to 87) | 20% (20 to 20) | 20% (20 to 20) | 73% (69 to 76) | 78% (71 to 89) | 69% (63 to 72) | 41% (40 to 43) | 0.35 |
<!-- /results -->

Each cell is the mean over separately trained pairs, with the lowest and highest in brackets. A blind guess wins 20%. The raw log of every run is in [`runs/`](runs).

- **One new crystal among familiar ones**: 15 of the 75 crystals never appear in training. Here the right one is new and the other four are familiar.
- **Five new ones**: games using only those 15. Easier than it sounds: among them, colour and shape alone already single out every crystal.
- **Read glyph by glyph**: how often you would win with a perfect phrasebook that knows what each glyph in each position tends to go with, but nothing about whole messages.
- **Same, messages dealt at random**: the same phrasebook after shuffling which crystal has which message. Even arbitrary names can partly be learned by heart, so this, not 20%, is the bar to beat. The part above it comes from structure.
- **Topographic similarity**: do similar crystals get similar messages? 0 is no relation, 1 is a perfect one.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/learning-dark.svg">
  <img alt="Success during training for every pair. Pairs that can talk climb from 20 percent to nearly 100. Pairs without a signal stay at 20." src="docs/learning-light.svg">
</picture>

## How it works

```mermaid
flowchart LR
  T["Right crystal<br/>colour, shape, size"] --> S["<b>Scout</b><br/>GRU, 40 units"]
  S -- "up to 3 glyphs<br/>from 8" --> E["<b>Explorer</b><br/>GRU, 40 units"]
  C["Five crystals"] --> E
  E --> P["Picks one"] --> R{{"Won or lost?"}}
  R -. "trial and error" .-> S
  T -. "shown after the game" .-> E
```

1. **A scene** holds five of 75 crystals (5 colours, 5 shapes, 3 sizes). Many scenes contain near-twins, so a vague message fails.
2. **The Scout** looks at the right crystal and writes one glyph at a time. It may stop early.
3. **The Explorer** reads the glyphs, compares them with each crystal, and walks to the best match.
4. **Learning** nudges both networks after each batch of 256 games. The Scout is only told whether they won. The Explorer is told which crystal was right.

A pair has 25,209 weights. It trains on one CPU core in about a minute.

## Run it

```bash
git clone https://github.com/MahmoudElSayed100/first-contact && cd first-contact/web
npm ci
npm run dev
```

To retrain everything, about half an hour on four cores:

```bash
pip install -e ".[dev]"
python -m firstcontact.experiments --force   # all 108 runs, seeds fixed
python -m firstcontact.experiments report    # charts and the table above
python -m firstcontact.export                # weights for the website
```

`pytest` checks the science and `cd web && npm test` checks the browser side. `npm run build && npm run play` plays every mode in a real Chrome.

## Decisions worth explaining

**The target is chosen last.** The obvious way to make hard scenes is to take the right crystal and alter it to get the others. That quietly puts the right crystal in the middle of its scene, where an Explorer can find it without listening. Here the five crystals are drawn first and the target is picked among them at random. A [test](tests/test_game.py) looks for the leak, and pairs trained with a dead wire confirm there is none.

**REINFORCE or Gumbel-softmax?** A glyph is a hard choice, and gradients do not flow through hard choices. REINFORCE treats it as trial and error. Gumbel-softmax sends a hard glyph but learns as if it had been a soft blend. That lets the Explorer's mistakes teach the Scout directly. Each got the same tuning budget: eight settings, three seeds each. Gumbel-softmax gets going sooner: after 245 rounds of practice its pairs win 70% of games against 52%. But its finished pairs are less dependable, from 83% to nearly 100%, where REINFORCE gives 96% to 99%. So REINFORCE is the main method here, and *Grow* uses Gumbel-softmax, because there somebody is waiting.

**The browser has to be right.** The site runs its own small TypeScript version of the networks. Tests check every message at every saved moment of training against PyTorch, and the hand-written gradients behind *Grow* against PyTorch's autograd.

**Which planets you see.** The two on the site are the two of the ten main runs that won most often. All ten are in the table.

## Limits

- These are tiny networks trained to win one small game. They do not understand, want or intend anything. "Language" is shorthand for a code that works.
- The code is messy. Glyphs rarely have one clean meaning, and what one suggests depends on where it stands.
- New combinations are clearly harder than familiar ones, and the gap varies a lot from pair to pair.
- The Scout sees a tidy list of colour, shape and size, not a picture. Making sense of raw images is a harder problem, and not attempted here.
- An untrained Scout is not random from game to game. It says the same arbitrary thing each time, which is why its first messages look more orderly than you might expect.

## Credits

The project is inspired by **[Multi-Agent Cooperation and the Emergence of (Natural) Language](https://arxiv.org/abs/1612.07182)** by Angeliki Lazaridou, Alexander Peysakhovich and Marco Baroni.

| | The paper | First Contact |
|---|---|---|
| **The same** | Two separate networks that win or lose together, one can only help by sending symbols, no human words | Same |
| How they learn | Both by REINFORCE, from win or lose alone | The Scout by REINFORCE, from win or lose. The Explorer is shown the right answer after each game |
| What they look at | Photos, through a pretrained vision network | Crystals described by colour, shape and size, nothing pretrained |
| Choices | 2 | 5 |
| Message | 1 symbol from 10 or 100 | Up to 3 glyphs from 8 |
| What the sender sees | The target and the distractor | The target only |
| Tie to human language | Yes, by mixing in image labels | None |

Other work it leans on:

- [Havrylov and Titov, 2017](https://arxiv.org/abs/1705.11192): messages of several symbols, and the Gumbel-softmax channel.
- [Kottur et al., 2017](https://arxiv.org/abs/1706.08502): why a language that wins is not automatically a tidy one.
- [Lazaridou et al., 2018](https://arxiv.org/abs/1804.03984): the game with symbolic inputs, and topographic similarity as a measure.
- [Li and Bowling, 2019](https://arxiv.org/abs/1906.02403): replacing listeners so that the language has to be teachable.
- [Chaabouni et al., 2020](https://arxiv.org/abs/2004.09124): positional and bag-of-symbols disentanglement, and generalisation to new combinations.

None of the science is new. What this adds is a small, carefully checked version that anyone can walk into.

## Licence

[MIT](LICENSE). Fonts: Space Grotesk and JetBrains Mono, under the Open Font License.
