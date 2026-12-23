import pytest
import torch

from firstcontact.agents import STOP, Explorer, Scout, silence, spell
from firstcontact.game import CRYSTALS


@pytest.mark.parametrize("mode", ["greedy", "sample", "gumbel"])
def test_messages_are_discrete_in_every_mode(mode):
    torch.manual_seed(0)
    message = Scout()(CRYSTALS, mode)[0]
    assert torch.allclose(message.max(-1).values, torch.ones(75, 3))
    assert torch.allclose(message.sum(-1), torch.ones(75, 3), atol=1e-5)


@pytest.mark.parametrize("mode", ["sample", "gumbel"])
def test_nothing_is_said_after_a_stop(mode):
    torch.manual_seed(1)
    words = spell(Scout()(CRYSTALS.repeat(20, 1), mode)[0])
    stopped = (words == STOP).cummax(1).values
    assert stopped.any() and (words[stopped] == STOP).all()


def test_the_scout_is_deterministic_at_test_time():
    scout = Scout()
    assert torch.equal(scout(CRYSTALS)[0], scout(CRYSTALS)[0])


def test_gumbel_gradients_reach_the_scout_through_the_channel():
    scout, explorer = Scout(), Explorer()
    explorer(scout(CRYSTALS, "gumbel")[0], CRYSTALS[:5].expand(75, -1, -1)).sum().backward()
    assert scout.see.weight.grad.abs().sum() > 0


def test_silence_carries_nothing():
    message = silence(Scout()(CRYSTALS)[0])
    assert (spell(message) == STOP).all()
    assert len(Explorer()(message, CRYSTALS.expand(75, -1, -1)).unique(dim=0)) == 1
