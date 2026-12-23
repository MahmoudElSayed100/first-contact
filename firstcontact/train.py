"""Train one pair from random weights."""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from pathlib import Path

import torch
import torch.nn.functional as F

from .agents import Explorer, Scout, silence
from .game import CRYSTALS, SEEN, sample_scenes
from .metrics import evaluate, lexicon


@dataclass
class Config:
    seed: int = 0
    channel: str = "reinforce"  # how the Scout learns: reinforce | gumbel
    wire: bool = True  # False: messages never arrive, even in training
    glyphs: int = 8
    length: int = 3
    hidden: int = 40
    similarity: float = 1.0
    steps: int = 6000
    batch: int = 256
    lr: float = 3e-3
    decay: bool = False  # let the learning rate fall linearly to zero
    tau: float = 2.0  # Gumbel only
    entropy: float = 0.02  # REINFORCE only
    reset_every: int = 0  # replace the Explorer with a newborn every N steps ...
    reset_until: float = 0.6  # ... but only this far in, so the last one has time to grow up
    checkpoints: int = 0  # save this many snapshots, spaced evenly in log(step)


def snapshot_steps(total: int, count: int) -> list[int]:
    """0, then roughly even on a log scale from 10 to `total`."""
    if count <= 1:
        return [total]
    ratio = (total / 10) ** (1 / (count - 2))
    return sorted({0, total, *(round(10 * ratio**i) for i in range(count - 1))})


def train(cfg: Config, out: Path | None = None) -> dict:
    torch.manual_seed(cfg.seed)
    scenes_rng = torch.Generator().manual_seed(cfg.seed + 10_000)
    scout = Scout(cfg.glyphs, cfg.length, cfg.hidden)
    explorer = Explorer(cfg.glyphs, cfg.hidden)
    opt_s = torch.optim.Adam(scout.parameters(), lr=cfg.lr)
    opt_e = torch.optim.Adam(explorer.parameters(), lr=cfg.lr)
    marks = set(snapshot_steps(cfg.steps, cfg.checkpoints)) if cfg.checkpoints else set()
    log_marks = set(snapshot_steps(cfg.steps, 40)) | set(range(0, cfg.steps + 1, 250))
    baseline, log, saved = 0.0, [], {}
    rows = torch.arange(cfg.batch)

    for step in range(cfg.steps + 1):
        if step in log_marks:
            quick = evaluate(scout, explorer, games=4000)
            log.append(
                {"step": step}
                | {k: round(quick[k], 4) for k in ("success", "silent", "unseen", "topsim")}
            )
        if step in marks:
            saved[step] = {
                "scout": {k: v.clone() for k, v in scout.state_dict().items()},
                "explorer": {k: v.clone() for k, v in explorer.state_dict().items()},
            }
        if step == cfg.steps:
            break
        young = step <= cfg.steps * cfg.reset_until
        if cfg.reset_every and step and young and step % cfg.reset_every == 0:
            explorer = Explorer(cfg.glyphs, cfg.hidden)
            opt_e = torch.optim.Adam(explorer.parameters(), lr=cfg.lr)

        if cfg.decay:
            for opt in (opt_s, opt_e):
                opt.param_groups[0]["lr"] = cfg.lr * (1 - step / cfg.steps)
        scenes, target = sample_scenes(cfg.batch, SEEN, scenes_rng, cfg.similarity)
        seen_by_scout = CRYSTALS[scenes[rows, target]]
        mode = "sample" if cfg.channel == "reinforce" else "gumbel"
        message, log_prob, entropy = scout(seen_by_scout, mode, cfg.tau)
        if not cfg.wire:
            message = silence(message)
        scores = explorer(message, CRYSTALS[scenes])
        loss = F.cross_entropy(scores, target)
        if cfg.channel == "reinforce":
            # The Scout only ever hears "won" or "lost", never why.
            pick = torch.distributions.Categorical(logits=scores.detach()).sample()
            reward = (pick == target).float()
            policy = -((reward - baseline) * log_prob).mean() - cfg.entropy * entropy.mean()
            baseline = 0.95 * baseline + 0.05 * reward.mean().item()
            loss = loss + policy
        opt_s.zero_grad()
        opt_e.zero_grad()
        loss.backward()
        opt_s.step()
        opt_e.step()

    result = {
        "config": asdict(cfg),
        "final": evaluate(scout, explorer),
        "log": log,
        "lexicon": lexicon(scout).tolist(),
    }
    if out:
        out.mkdir(parents=True, exist_ok=True)
        name = f"seed{cfg.seed}"
        (out / f"{name}.json").write_text(dump(result))
        if saved:
            torch.save({"config": asdict(cfg), "snapshots": saved}, out / f"{name}.pt")
    result["agents"] = (scout, explorer)
    return result


def dump(result: dict) -> str:
    """JSON with one log line per row, so diffs of raw logs stay readable."""
    head = {k: v for k, v in result.items() if k not in ("log", "lexicon")}
    body = json.dumps(head, indent=1)[:-2]
    log = ",\n  ".join(json.dumps(r) for r in result["log"])
    return f'{body},\n "log": [\n  {log}\n ],\n "lexicon": {json.dumps(result["lexicon"])}\n}}\n'
