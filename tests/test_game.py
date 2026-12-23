import torch

from firstcontact.game import (
    ATTRIBUTES,
    CHANCE,
    CRYSTALS,
    HELD_OUT,
    N_CRYSTALS,
    SCENE,
    SEEN,
    SHARED,
    sample_mixed_scenes,
    sample_scenes,
)


def rng(seed=0):
    return torch.Generator().manual_seed(seed)


def test_crystals_are_distinct_one_hot_triples():
    assert CRYSTALS.shape == (75, 13)
    assert (CRYSTALS.sum(1) == 3).all()
    assert len(CRYSTALS.unique(dim=0)) == N_CRYSTALS


def test_held_out_combinations_hide_no_single_feature():
    assert len(HELD_OUT) == 15 and len(SEEN) == 60
    assert not set(HELD_OUT.tolist()) & set(SEEN.tolist())
    for d, size in enumerate((5, 5, 3)):
        assert set(ATTRIBUTES[SEEN][:, d].tolist()) == set(range(size))


def test_training_scenes_never_contain_a_held_out_crystal():
    scenes, _ = sample_scenes(20_000, SEEN, rng())
    assert not torch.isin(scenes, HELD_OUT).any()


def twins(similarity):
    """Share of scenes where some crystal differs from the target in a single feature."""
    scenes, target = sample_scenes(5_000, SEEN, rng(), similarity)
    assert all(len(set(s)) == SCENE for s in scenes.tolist())
    rows = torch.arange(len(scenes))
    shared = SHARED[scenes[rows, target]].gather(1, scenes)
    shared[rows, target] = 0
    return (shared.max(1).values == 2).float().mean()


def test_scenes_hold_five_different_crystals_and_more_near_twins_than_chance():
    assert twins(1.0) > twins(0.0) + 0.1


def test_nothing_in_a_scene_gives_the_target_away():
    """The classic leak: distractors built from the target make it the 'most typical' crystal."""
    scenes, target = sample_scenes(60_000, SEEN, rng())
    typical = SHARED[scenes[:, :, None], scenes[:, None, :]].sum(-1)
    for guess in (typical.argmax(1), typical.argmin(1), torch.zeros_like(target)):
        assert abs((guess == target).float().mean() - CHANCE) < 0.01


def test_mixed_scenes_hide_an_unseen_target_among_seen_crystals():
    scenes, target = sample_mixed_scenes(2_000, rng())
    unseen = torch.isin(scenes, HELD_OUT)
    assert (unseen.sum(1) == 1).all()
    assert (unseen.float().argmax(1) == target).all()


def test_five_new_crystals_are_easier_to_tell_apart_than_familiar_ones():
    """Why the README leads with one new crystal among familiar ones."""
    assert len({tuple(a) for a in ATTRIBUTES[HELD_OUT][:, :2].tolist()}) == len(HELD_OUT)
    assert len({tuple(a) for a in ATTRIBUTES[SEEN][:, :2].tolist()}) < len(SEEN)
