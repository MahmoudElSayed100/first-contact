"""Every run behind every number in this repository.

    python -m firstcontact.experiments          train whatever is missing from runs/
    python -m firstcontact.experiments report   rebuild runs/summary.json and the charts

Settings were chosen on seeds 0 to 2 (the `tune-*` groups) by the highest mean success.
Everything reported uses seeds 10 and up, which played no part in choosing anything.
"""

from __future__ import annotations

import argparse
import json
import statistics
from concurrent.futures import ProcessPoolExecutor
from dataclasses import asdict
from pathlib import Path

import torch

from .metrics import phrasebook_by_luck
from .train import Config, train

RUNS = Path(__file__).resolve().parent.parent / "runs"

GROUPS: dict[str, tuple[dict, range]] = {
    # The two ways to train through a discrete channel, each with its best tuned setting.
    "reinforce": ({"checkpoints": 24}, range(10, 20)),
    "gumbel": ({"channel": "gumbel", "lr": 1e-3}, range(10, 20)),
    # The control: the wire is cut for the whole of training.
    "cut": ({"wire": False}, range(10, 15)),
    # A pressure to be teachable: a newborn Explorer every 400 steps for the first 60%.
    "newborns": ({"reset_every": 400}, range(10, 20)),
    # How much channel does the job need? 75 crystals; the default has room for 585 messages.
    "glyphs8-length1": ({"glyphs": 8, "length": 1}, range(10, 15)),
    "glyphs8-length2": ({"glyphs": 8, "length": 2}, range(10, 15)),
    "glyphs2-length3": ({"glyphs": 2, "length": 3}, range(10, 15)),
    "glyphs4-length3": ({"glyphs": 4, "length": 3}, range(10, 15)),
    "glyphs16-length3": ({"glyphs": 16, "length": 3}, range(10, 15)),
    # Eight settings for each channel, three seeds each: the same tuning budget for both.
    **{
        f"tune-gumbel-lr{lr}-tau{tau}-{'decay' if decay else 'flat'}": (
            {"channel": "gumbel", "lr": lr, "tau": tau, "decay": decay},
            range(3),
        )
        for lr in (3e-3, 1e-3)
        for tau in (1.0, 2.0)
        for decay in (True, False)
    },
    **{
        f"tune-reinforce-lr{lr}-entropy{ent}-{'decay' if decay else 'flat'}": (
            {"lr": lr, "entropy": ent, "decay": decay},
            range(3),
        )
        for lr in (3e-3, 1e-3)
        for ent in (0.02, 0.05)
        for decay in (True, False)
    },
}


def _run(job: tuple[str, dict]) -> str:
    group, options = job
    torch.set_num_threads(1)  # one core per run, and bit-identical reruns on one machine
    torch.set_flush_denormal(True)
    final = train(Config(**options), RUNS / group)["final"]
    return f"{group} seed {options['seed']}: {final['success']:.3f}"


def spread(values: list[float]) -> dict:
    """Mean and spread, with every single run kept so nothing hides behind an average."""
    return {
        "mean": round(statistics.mean(values), 4),
        "sd": round(statistics.stdev(values), 4) if len(values) > 1 else 0.0,
        "min": round(min(values), 4),
        "max": round(max(values), 4),
        "n": len(values),
        "runs": [round(v, 4) for v in values],
    }


def summarise() -> dict:
    out = {}
    for group in GROUPS:
        runs = [json.loads(p.read_text()) for p in sorted((RUNS / group).glob("seed*.json"))]
        if runs:
            keys = [k for k, v in runs[0]["final"].items() if not isinstance(v, list)]
            out[group] = {k: spread([r["final"][k] for r in runs]) for k in keys}
            luck = [
                phrasebook_by_luck(torch.tensor(r["lexicon"]), r["config"]["glyphs"] + 1)
                for r in runs
            ]
            out[group]["phrasebook_by_luck"] = spread(luck)
    return out


TABLE = (
    ("Pairs that talk", "reinforce"),
    ("Same, trained with Gumbel-softmax", "gumbel"),
    ("Same, with newborn Explorers", "newborns"),
    ("Never had a signal", "cut"),
    ("2 glyphs from 8", "glyphs8-length2"),
    ("1 glyph from 8", "glyphs8-length1"),
    ("3 glyphs from 16", "glyphs16-length3"),
    ("3 glyphs from 4", "glyphs4-length3"),
    ("3 glyphs from 2", "glyphs2-length3"),
)


SHOWN = (
    "success",
    "silent",
    "shuffled",
    "unseen_among_seen",
    "unseen",
    "phrasebook",
    "phrasebook_by_luck",
)


def whole(share: float) -> int:
    """Percent, rounded like the website does: only a perfect record is called 100."""
    return 100 if share == 1 else min(99, int(share * 100 + 0.5))


def results_table(summary: dict) -> str:
    """The table in the README: mean over seeds, with the lowest and highest run in brackets."""
    lines = [
        "| | Games won | Messages cut | Scrambled | One new crystal among familiar ones "
        "| Five new ones | Read glyph by glyph | Same, messages dealt at random "
        "| Topographic similarity |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for label, group in TABLE:
        cells = summary[group]
        row = [f"{label}, {cells['success']['n']} runs"]
        for key in SHOWN:
            c = cells[key]
            row.append(f"{whole(c['mean'])}% ({whole(c['min'])} to {whole(c['max'])})")
        row.append(f"{cells['topsim']['mean']:.2f}")
        lines.append("| " + " | ".join(row) + " |")
    return "\n".join(lines)


def write_table(summary: dict) -> None:
    readme = RUNS.parent / "README.md"
    text = readme.read_text()
    before, rest = text.split("<!-- results -->\n")
    after = rest.split("<!-- /results -->")[1]
    table = results_table(summary)
    readme.write_text(f"{before}<!-- results -->\n{table}\n<!-- /results -->{after}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", nargs="?", default="train", choices=["train", "report"])
    parser.add_argument("--only", nargs="*", help="group names")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--force", action="store_true", help="retrain runs that already exist")
    args = parser.parse_args()
    if args.command == "train":
        jobs = [
            (group, asdict(Config(**options, seed=seed)))
            for group, (options, seeds) in GROUPS.items()
            for seed in seeds
            if (not args.only or group in args.only)
            and (args.force or not (RUNS / group / f"seed{seed}.json").exists())
        ]
        with ProcessPoolExecutor(args.workers) as pool:
            for done, line in enumerate(pool.map(_run, jobs), 1):
                print(f"[{done}/{len(jobs)}] {line}", flush=True)
    (RUNS / "summary.json").write_text(json.dumps(summarise(), indent=1) + "\n")
    if args.command == "report":
        from .charts import draw

        draw(RUNS)
        write_table(summarise())


if __name__ == "__main__":
    main()
