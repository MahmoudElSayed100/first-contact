"""The world: 75 crystals, scenes of five, one of which is the target.

A scene is drawn first and the target is then chosen uniformly inside it. That order matters.
If distractors were built by editing the target, the target would sit at the centre of its scene
and an Explorer could find it without hearing a word.
"""

from __future__ import annotations

import torch

COLOURS = ("ember", "gold", "moss", "azure", "violet")
SHAPES = ("spire", "orb", "cube", "star", "ring")
SIZES = ("small", "medium", "large")
DIMS = (len(COLOURS), len(SHAPES), len(SIZES))
N_CRYSTALS = DIMS[0] * DIMS[1] * DIMS[2]
N_FEATURES = sum(DIMS)
SCENE = 5
CHANCE = 1 / SCENE

# attributes[i] = (colour, shape, size) of crystal i
ATTRIBUTES = torch.tensor(
    [(c, s, z) for c in range(DIMS[0]) for s in range(DIMS[1]) for z in range(DIMS[2])]
)


def one_hot_crystals() -> torch.Tensor:
    """(75, 13) matrix: three one-hot blocks side by side."""
    out = torch.zeros(N_CRYSTALS, N_FEATURES)
    offset = 0
    for d, size in enumerate(DIMS):
        out[torch.arange(N_CRYSTALS), offset + ATTRIBUTES[:, d]] = 1
        offset += size
    return out


CRYSTALS = one_hot_crystals()
# shared[i, j] = how many of colour, shape and size crystals i and j have in common
SHARED = (ATTRIBUTES[:, None] == ATTRIBUTES[None]).sum(-1).float()


def held_out() -> torch.Tensor:
    """15 of the 75 combinations, never shown in training.

    One size for each colour and shape pair on three diagonals, so every colour and shape is
    missing exactly three combinations and every size exactly five. All single features are
    still seen during training; only the combinations are new.
    """
    return torch.tensor(
        sorted(
            (c * DIMS[1] + (c + k) % DIMS[1]) * DIMS[2] + (c + k) % DIMS[2]
            for c in range(DIMS[0])
            for k in range(3)
        )
    )


HELD_OUT = held_out()
SEEN = torch.tensor([i for i in range(N_CRYSTALS) if i not in set(HELD_OUT.tolist())])


def sample_scenes(
    n: int, pool: torch.Tensor, gen: torch.Generator, similarity: float = 1.0
) -> tuple[torch.Tensor, torch.Tensor]:
    """Return (scenes, target): crystal ids (n, 5), and the target's position (n,).

    Crystals are drawn without replacement around a random anchor, favouring ones that share
    features with it, so scenes hold near-twins and vague messages fail.
    """
    anchor = pool[torch.randint(len(pool), (n,), generator=gen)]
    logits = similarity * SHARED[anchor][:, pool]
    noise = -torch.log(-torch.log(torch.rand(logits.shape, generator=gen).clamp(1e-9, 1 - 1e-7)))
    scenes = pool[(logits + noise).topk(SCENE, dim=-1).indices]
    order = torch.rand(scenes.shape, generator=gen).argsort(-1)
    scenes = scenes.gather(1, order)
    target = torch.randint(SCENE, (n,), generator=gen)
    return scenes, target


def sample_mixed_scenes(n: int, gen: torch.Generator) -> tuple[torch.Tensor, torch.Tensor]:
    """An unseen target hidden among four seen crystals."""
    scenes, target = sample_scenes(n, SEEN, gen)
    unseen = HELD_OUT[torch.randint(len(HELD_OUT), (n,), generator=gen)]
    scenes[torch.arange(n), target] = unseen
    return scenes, target
