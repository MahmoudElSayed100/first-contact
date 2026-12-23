"""Pack trained planets for the browser, plus the PyTorch answers the browser must reproduce.

    python -m firstcontact.export

Weights are rounded to 16-bit floats. The reference answers are computed by PyTorch from those
same rounded weights, so web/tests/parity.test.ts compares like with like.
"""

from __future__ import annotations

import json
from pathlib import Path
from unittest import mock

import numpy as np
import torch
import torch.nn.functional as F

from .agents import Explorer, Scout
from .experiments import RUNS
from .game import CRYSTALS, SEEN, sample_scenes
from .metrics import evaluate, lexicon, score_table

WEB = RUNS.parent / "web"
PLANETS = json.loads((Path(__file__).parent / "planets.json").read_text())


def load(group: str, seed: int) -> tuple[dict, dict[int, tuple[Scout, Explorer]]]:
    saved = torch.load(RUNS / group / f"seed{seed}.pt", weights_only=True)
    cfg, pairs = saved["config"], {}
    for step, states in saved["snapshots"].items():
        scout = Scout(cfg["glyphs"], cfg["length"], cfg["hidden"])
        explorer = Explorer(cfg["glyphs"], cfg["hidden"])
        for net, state in ((scout, states["scout"]), (explorer, states["explorer"])):
            net.load_state_dict({k: v.half().float() for k, v in state.items()})
        pairs[step] = (scout, explorer)
    return cfg, pairs


def pack(nets) -> bytes:
    return b"".join(
        p.detach().numpy().astype("<f2").tobytes()
        for net in nets
        for p in net.state_dict().values()
    )


def gradient_reference() -> dict:
    """A small batch through PyTorch's autograd, for the hand-written gradients in learn.ts."""
    torch.manual_seed(7)
    scout, explorer = Scout(hidden=8), Explorer(hidden=8)
    with torch.no_grad():
        scout.say.bias[0] += 0.3  # make early stops common, so that path is tested too
    scenes, target = sample_scenes(12, SEEN, torch.Generator().manual_seed(7))
    noise = -torch.log(-torch.log(torch.rand(3, 12, 9)))

    def noisy_softmax(logits, tau, hard, calls=iter(range(3))):  # noqa: B008
        soft = ((logits + noise[next(calls)]) / tau).softmax(-1)
        return F.one_hot(soft.argmax(-1), 9).float() - soft.detach() + soft

    with mock.patch.object(F, "gumbel_softmax", noisy_softmax):
        message = scout(CRYSTALS[scenes[torch.arange(12), target]], "gumbel", 2.0)[0]
    loss = F.cross_entropy(explorer(message, CRYSTALS[scenes]), target)
    loss.backward()
    nets = {"scout": scout, "explorer": explorer}
    return {
        "scenes": scenes.tolist(),
        "target": target.tolist(),
        "noise": noise.permute(1, 0, 2).flatten().tolist(),
        "stops": int((message.argmax(-1) == 0).any(-1).sum()),
        "loss": loss.item(),
        "weights": {
            k: {n: p.flatten().tolist() for n, p in net.named_parameters()}
            for k, net in nets.items()
        },
        "grads": {
            k: {n: p.grad.flatten().tolist() for n, p in net.named_parameters()}
            for k, net in nets.items()
        },
    }


def main() -> None:
    (WEB / "public/planets").mkdir(parents=True, exist_ok=True)
    (WEB / "tests/fixtures").mkdir(parents=True, exist_ok=True)
    index, answers = [], {}
    for planet in PLANETS:
        cfg, pairs = load(planet["group"], planet["seed"])
        blob, snapshots, answers[planet["id"]] = b"", [], []
        for step, pair in pairs.items():
            stats = evaluate(*pair)
            keep = ("success", "silent", "shuffled", "unseen", "topsim", "phrasebook")
            snapshots.append(
                {"step": step, "games": step * cfg["batch"]} | {k: round(stats[k], 4) for k in keep}
            )
            blob += pack(pair)
            table = score_table(*pair)
            answers[planet["id"]].append(
                {
                    "step": step,
                    "lexicon": lexicon(pair[0]).tolist(),
                    "picks": table.argmax(-1).tolist(),
                    # a spread of raw scores; the full table is 5,700 numbers per snapshot
                    "scores": [round(x, 5) for x in table.flatten()[::61].tolist()],
                }
            )
        shapes = [
            [who, name, list(tensor.shape)]
            for who, net in zip(("scout", "explorer"), pair, strict=True)
            for name, tensor in net.state_dict().items()
        ]
        (WEB / f"public/planets/{planet['id']}.bin").write_bytes(blob)
        index.append(
            planet
            | {
                "hidden": cfg["hidden"],
                "glyphs": cfg["glyphs"],
                "length": cfg["length"],
                "floats": sum(int(np.prod(s)) for *_, s in shapes),
                "shapes": shapes,
                "snapshots": snapshots,
            }
        )
    (WEB / "public/planets/index.json").write_text(json.dumps(index) + "\n")
    (WEB / "tests/fixtures/gradients.json").write_text(json.dumps(gradient_reference()) + "\n")
    (WEB / "tests/fixtures/pytorch.json").write_text(json.dumps(answers) + "\n")


if __name__ == "__main__":
    main()
