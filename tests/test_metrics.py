import torch

from firstcontact.game import ATTRIBUTES, CHANCE, SEEN, sample_scenes
from firstcontact.metrics import (
    bag_disentanglement,
    phrasebook_by_luck,
    phrasebook_table,
    play,
    positional_disentanglement,
    topographic_similarity,
)

PERFECT = ATTRIBUTES + 1  # first glyph names the colour, second the shape, third the size


def shuffled_names():
    return PERFECT[torch.randperm(75, generator=torch.Generator().manual_seed(0))]


def test_a_perfect_code_scores_one_and_arbitrary_names_score_zero():
    assert topographic_similarity(PERFECT) > 0.999
    assert positional_disentanglement(PERFECT) > 0.999
    assert abs(topographic_similarity(shuffled_names())) < 0.1
    assert positional_disentanglement(shuffled_names()) < 0.1


def test_glyph_counts_can_carry_meaning_without_order():
    offsets = torch.tensor([1, 6, 11])
    distinct = ATTRIBUTES + offsets  # 13 glyphs, one per feature value
    assert bag_disentanglement(distinct, 13) > 0.999
    assert bag_disentanglement(PERFECT, 5) < 0.5


def test_saying_nothing_is_not_a_language():
    silent = torch.zeros(75, 3, dtype=torch.long)
    assert topographic_similarity(silent) == positional_disentanglement(silent) == 0.0


def test_a_phrasebook_reads_a_perfect_code_and_fails_on_arbitrary_names():
    games = sample_scenes(5_000, SEEN, torch.Generator().manual_seed(1))
    assert play(phrasebook_table(PERFECT, 9), *games).float().mean() > 0.99
    assert play(phrasebook_table(shuffled_names(), 9), *games).float().mean() < 0.75


def test_shuffling_the_messages_removes_structure_and_nothing_else():
    by_luck = phrasebook_by_luck(PERFECT, 9, games=5_000, deals=3)
    assert 0.2 < by_luck < 0.75
    assert abs(phrasebook_by_luck(shuffled_names(), 9, games=5_000, deals=3) - by_luck) < 0.05


def test_controls_on_a_perfect_pair():
    """An Explorer that understands everything falls to chance when the wire is tampered with."""
    gen = torch.Generator().manual_seed(2)
    scenes, target = sample_scenes(20_000, SEEN, gen)
    table = torch.cat([torch.eye(75), torch.zeros(1, 75)])
    assert play(table, scenes, target).all()
    for channel in ("silent", "shuffled"):
        rate = play(table, scenes, target, channel, gen).float().mean()
        assert abs(rate - CHANCE) < 0.02
