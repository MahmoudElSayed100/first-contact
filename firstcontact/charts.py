"""Draw docs/*.svg from the raw logs in runs/. Every dot is one training run."""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("svg")
import matplotlib.pyplot as plt  # noqa: E402

from .experiments import whole  # noqa: E402

THEMES = {
    "dark": {"bg": "#0c0c16", "text": "#e9e9f2", "muted": "#8e8ea8", "grid": "#26263a",
             "main": "#8b7ff5", "second": "#39d6e0"},
    "light": {"bg": "#ffffff", "text": "#17152b", "muted": "#5e5a78", "grid": "#e4e1f2",
              "main": "#5a49d0", "second": "#08727e"},
}  # fmt: skip
ROWS = [
    ("They talk", "reinforce", "success"),
    ("Messages scrambled", "reinforce", "shuffled"),
    ("Messages cut", "reinforce", "silent"),
    ("Never had a signal", "cut", "success"),
    ("They talk about a new crystal", "reinforce", "unseen_among_seen"),
]


def _axes(theme: dict, width: float, height: float):
    plt.rcParams.update({"font.family": "sans-serif", "font.size": 11, "svg.hashsalt": "fc"})
    fig, ax = plt.subplots(figsize=(width, height), facecolor=theme["bg"])
    ax.set_facecolor(theme["bg"])
    ax.tick_params(colors=theme["muted"], length=0)
    for side in ax.spines.values():
        side.set_visible(False)
    return fig, ax


def _save(fig, path: Path) -> None:
    fig.savefig(path, bbox_inches="tight", pad_inches=0.25, metadata={"Date": None})
    plt.close(fig)


def proof(summary: dict, theme: dict, path: Path) -> None:
    fig, ax = _axes(theme, 8.2, 3.2)
    ax.axvline(20, color=theme["muted"], lw=1, ls=(0, (3, 4)), zorder=1)
    ax.text(20, -0.85, "blind guess", color=theme["muted"], ha="center", fontsize=9.5)
    for y, (_, group, key) in enumerate(ROWS):
        cell = summary[group][key]
        ax.scatter([v * 100 for v in cell["runs"]], [y] * cell["n"], s=62, color=theme["main"],
                   alpha=0.75, edgecolor=theme["bg"], linewidth=1, zorder=3)  # fmt: skip
        ax.text(
            106,
            y,
            f"{whole(cell['mean'])}%",
            color=theme["text"],
            va="center",
            weight="bold",
        )
    ax.set_yticks(range(len(ROWS)), [r[0] for r in ROWS], color=theme["text"])
    ax.set_xticks([0, 50, 100], ["0", "50", "100% won"])
    ax.set_xlim(0, 113)
    ax.set_ylim(len(ROWS) - 0.4, -1.1)
    ax.grid(axis="x", color=theme["grid"], lw=0.8)
    ax.set_axisbelow(True)
    _save(fig, path)


def learning(runs: Path, theme: dict, path: Path) -> None:
    fig, ax = _axes(theme, 8.2, 3.4)
    for group, colour, label in (("reinforce", "main", "can talk"), ("cut", "second", "no signal")):
        logs = [json.loads(p.read_text()) for p in sorted((runs / group).glob("seed*.json"))]
        for log in logs:
            batch = log["config"]["batch"]
            points = [(r["step"] * batch, r["success"] * 100) for r in log["log"] if r["step"]]
            ax.plot(*zip(*points, strict=True), color=theme[colour], lw=1.4, alpha=0.6)
        ax.text(1.75e6, points[-1][1], label, color=theme["text"], va="center")
    ax.set_xscale("log")
    ax.set_xlim(2500, 1.6e6)
    ax.set_ylim(0, 103)
    ax.set_yticks([0, 20, 50, 100], ["0", "20", "50", "100%"])
    ax.set_xticks([1e4, 1e5, 1e6], ["10 thousand", "100 thousand", "1 million games"])
    ax.minorticks_off()
    ax.grid(axis="y", color=theme["grid"], lw=0.8)
    _save(fig, path)


def draw(runs: Path) -> None:
    docs = runs.parent / "docs"
    docs.mkdir(exist_ok=True)
    summary = json.loads((runs / "summary.json").read_text())
    for name, theme in THEMES.items():
        proof(summary, theme, docs / f"proof-{name}.svg")
        learning(runs, theme, docs / f"learning-{name}.svg")
