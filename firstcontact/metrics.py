"""Does the channel carry anything, and does what it carries have structure?"""

from __future__ import annotations

import math
from collections import Counter

import torch

from .agents import STOP, Explorer, Scout, silence, spell
from .game import ATTRIBUTES, CRYSTALS, HELD_OUT, SEEN, sample_mixed_scenes, sample_scenes


@torch.no_grad()
def score_table(scout: Scout, explorer: Explorer) -> torch.Tensor:
    """(76, 75) scores the Explorer gives crystal j after the Scout described crystal i.

    There are only 75 things to describe, so every possible game is a lookup in this table.
    The last row is the Explorer's reaction to silence.
    """
    messages = scout(CRYSTALS)[0]
    messages = torch.cat([messages, silence(messages[:1])])
    return explorer(messages, CRYSTALS.expand(len(messages), -1, -1))


def play(table: torch.Tensor, scenes, target, channel: str = "open", gen=None) -> torch.Tensor:
    """Greedy play. Returns a boolean tensor of wins."""
    described = scenes[torch.arange(len(scenes)), target]
    if channel == "silent":
        described = torch.full_like(described, len(table) - 1)
    elif channel == "shuffled":  # real messages, delivered to the wrong games
        described = described[torch.randperm(len(described), generator=gen)]
    return table[described[:, None], scenes].argmax(-1) == target


@torch.no_grad()
def lexicon(scout: Scout) -> torch.Tensor:
    """What the Scout says for each of the 75 crystals, as token ids (75, length)."""
    return spell(scout(CRYSTALS)[0])


def _ranks(x: torch.Tensor) -> torch.Tensor:
    """Average ranks, so ties are handled as Spearman expects."""
    values, inverse, counts = torch.unique(x, return_inverse=True, return_counts=True)
    end = counts.cumsum(0).double()
    return (end - (counts.double() - 1) / 2)[inverse]


def topographic_similarity(words: torch.Tensor) -> float:
    """Spearman correlation between crystal distance and message distance over all pairs.

    Distances count differing features and differing positions. 0 is no relation, 1 is perfect.
    """
    i, j = torch.triu_indices(len(words), len(words), 1)
    meaning = (ATTRIBUTES[i] != ATTRIBUTES[j]).sum(-1)
    form = (words[i] != words[j]).sum(-1)
    a, b = _ranks(meaning), _ranks(form)
    a, b = a - a.mean(), b - b.mean()
    scale = (a.norm() * b.norm()).item()
    return (a @ b).item() / scale if scale else 0.0


def _entropy(items: list) -> float:
    n = len(items)
    return -sum(c / n * math.log2(c / n) for c in Counter(items).values())


def mutual_information(a: list, b: list) -> float:
    return _entropy(a) + _entropy(b) - _entropy(list(zip(a, b, strict=True)))


def _gap(symbols: list) -> tuple[float, list[float]] | None:
    """(best feature minus runner-up) / symbol entropy, and the three information values."""
    h = _entropy(symbols)
    if h < 1e-9:
        return None
    info = [mutual_information(symbols, ATTRIBUTES[:, d].tolist()) for d in range(3)]
    top = sorted(info, reverse=True)
    return (top[0] - top[1]) / h, info


def positional_disentanglement(words: torch.Tensor) -> float:
    """1 if every position is about exactly one feature (Chaabouni et al., 2020)."""
    gaps = [_gap(words[:, t].tolist()) for t in range(words.shape[1])]
    gaps = [g[0] for g in gaps if g]
    return sum(gaps) / len(gaps) if gaps else 0.0


def bag_disentanglement(words: torch.Tensor, glyphs: int) -> float:
    """1 if every glyph's count is about exactly one feature, wherever it stands."""
    gaps = [_gap((words == g).sum(-1).tolist()) for g in range(1, glyphs + 1)]
    gaps = [g[0] for g in gaps if g]
    return sum(gaps) / len(gaps) if gaps else 0.0


def position_information(words: torch.Tensor) -> list[list[float]]:
    """Share of each feature's entropy that each position reveals. rows: position, cols: feature."""
    return [
        [
            mutual_information(words[:, t].tolist(), ATTRIBUTES[:, d].tolist())
            / _entropy(ATTRIBUTES[:, d].tolist())
            for d in range(3)
        ]
        for t in range(words.shape[1])
    ]


def phrasebook_table(words: torch.Tensor, tokens: int, smooth: float = 0.1) -> torch.Tensor:
    """(75, 75) scores from the best notebook a word-by-word reader could keep.

    The reader knows how often each glyph in each position goes with each single colour, shape
    and size, and nothing about combinations (naive Bayes). If this notebook wins, the language
    has parts that can be learned one at a time. If it loses while the real Explorer wins,
    messages behave like whole names.
    """
    score = torch.zeros(len(words), len(ATTRIBUTES))
    for t in range(words.shape[1]):
        said = torch.nn.functional.one_hot(words[:, t], tokens).float()
        counts = CRYSTALS.T @ said + smooth  # (13 feature values, tokens)
        log_p = (counts / counts.sum(1, keepdim=True)).log()
        score += (CRYSTALS @ log_p)[:, words[:, t]].T
    return score


def phrasebook_by_luck(
    words: torch.Tensor, tokens: int, games: int = 20_000, deals: int = 10
) -> float:
    """What the same notebook scores once the messages are dealt out to the crystals at random.

    Even arbitrary names can be learned by heart to some extent, so 20% is the wrong yardstick
    for the phrasebook. Only what it wins beyond this comes from structure in the language.
    """
    gen = torch.Generator().manual_seed(9_999)
    scenes = sample_scenes(games, SEEN, gen)
    wins = 0.0
    for _ in range(deals):
        dealt = words[torch.randperm(len(words), generator=gen)]
        wins += play(phrasebook_table(dealt, tokens), *scenes).float().mean().item()
    return wins / deals


def evaluate(scout: Scout, explorer: Explorer, games: int = 20_000, seed: int = 9_999) -> dict:
    """Every number reported about a trained pair, on scenes from a fixed test seed."""
    gen = torch.Generator().manual_seed(seed)
    seen = sample_scenes(games, SEEN, gen)
    unseen = sample_scenes(games, HELD_OUT, gen)
    mixed = sample_mixed_scenes(games, gen)

    table = score_table(scout, explorer)

    def rate(scenes, channel="open"):
        return play(table, *scenes, channel, gen).float().mean().item()

    words = lexicon(scout)
    return {
        "success": rate(seen),
        "silent": rate(seen, "silent"),
        "shuffled": rate(seen, "shuffled"),
        "unseen": rate(unseen),
        "unseen_shuffled": rate(unseen, "shuffled"),
        "unseen_among_seen": rate(mixed),
        "unseen_among_seen_shuffled": rate(mixed, "shuffled"),
        "topsim": topographic_similarity(words),
        "posdis": positional_disentanglement(words),
        "bosdis": bag_disentanglement(words, scout.tokens - 1),
        "phrasebook": play(phrasebook_table(words, scout.tokens), *seen).float().mean().item(),
        "distinct_messages": len({tuple(w) for w in words.tolist()}),
        "mean_length": (words != STOP).sum(-1).float().mean().item(),
        "position_information": position_information(words),
    }
