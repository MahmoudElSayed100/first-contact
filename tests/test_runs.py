"""The committed logs, the published summary and the code have to agree."""

import json

import pytest

from firstcontact.experiments import GROUPS, RUNS, results_table, summarise, whole
from firstcontact.train import Config, snapshot_steps, train


def test_same_seed_same_agents():
    a, b = (train(Config(seed=5, steps=30, batch=64)) for _ in range(2))
    assert a["lexicon"] == b["lexicon"] and a["final"] == b["final"]


def test_snapshots_cover_the_whole_of_training():
    steps = snapshot_steps(6000, 24)
    assert steps[0] == 0 and steps[-1] == 6000 and len(steps) == 24


@pytest.mark.parametrize("channel", ["gumbel", "reinforce"])
def test_a_little_practice_beats_guessing_and_a_cut_wire_does_not(channel):
    talked = train(Config(channel=channel, steps=400, batch=128))["final"]
    assert talked["success"] > 0.35
    assert abs(talked["silent"] - 0.2) < 0.02


def test_every_planned_run_is_committed_and_summarised():
    for group, (_, seeds) in GROUPS.items():
        for seed in seeds:
            log = json.loads((RUNS / group / f"seed{seed}.json").read_text())
            assert log["config"]["seed"] == seed
    summary = summarise()
    published = json.loads((RUNS / "summary.json").read_text())
    table = results_table(published)
    # Computed here and not read from a log, so near-ties can fall differently on another CPU.
    for group in summary:
        ours, theirs = (s[group].pop("phrasebook_by_luck") for s in (published, summary))
        assert ours["runs"] == pytest.approx(theirs["runs"], abs=0.02)
    assert published == summary
    assert table in (RUNS.parent / "README.md").read_text()


def test_no_pair_wins_without_its_messages():
    """The claim the whole project rests on, checked on every reported run."""
    for group in GROUPS:
        for path in (RUNS / group).glob("seed*.json"):
            final = json.loads(path.read_text())["final"]
            assert abs(final["silent"] - 0.2) < 0.02, path
            assert abs(final["shuffled"] - 0.2) < 0.02, path


def test_the_website_runs_the_logged_planets():
    """Rounding the weights for the web must not change a single word."""
    root = RUNS.parent
    fixtures = json.loads((root / "web/tests/fixtures/pytorch.json").read_text())
    for planet in json.loads((root / "firstcontact/planets.json").read_text()):
        log = json.loads((RUNS / planet["group"] / f"seed{planet['seed']}.json").read_text())
        assert fixtures[planet["id"]][-1]["lexicon"] == log["lexicon"]


def test_only_a_perfect_record_is_called_100():
    assert [whole(x) for x in (0.665, 0.9955, 0.99999, 1)] == [67, 99, 99, 100]
