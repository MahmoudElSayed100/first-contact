"""The Scout and the Explorer. Token 0 means "stop talking"; tokens 1..V are glyphs."""

from __future__ import annotations

import torch
import torch.nn.functional as F
from torch import nn

from .game import N_FEATURES

STOP = 0


class Scout(nn.Module):
    """Sees the target crystal, emits up to `length` glyphs one at a time."""

    def __init__(self, glyphs: int = 8, length: int = 3, hidden: int = 40):
        super().__init__()
        self.tokens, self.length = glyphs + 1, length
        self.see = nn.Linear(N_FEATURES, hidden)
        self.cell = nn.GRUCell(hidden, hidden)
        self.say = nn.Linear(hidden, self.tokens)
        self.hear = nn.Linear(self.tokens, hidden, bias=False)
        self.start = nn.Parameter(torch.zeros(hidden))

    def forward(self, target, mode: str = "greedy", tau: float = 1.0):
        """Return (message, log_prob, entropy). message is one-hot, (batch, length, tokens).

        greedy    the only mode used outside training: plain argmax, fully discrete
        gumbel    straight-through Gumbel-softmax: discrete forward, soft gradient backward
        sample    an ordinary random sample, for REINFORCE
        """
        h = torch.tanh(self.see(target))
        x = self.start.expand_as(h)
        stop = F.one_hot(torch.tensor(STOP), self.tokens).to(h.dtype)
        alive = h.new_ones(len(h), 1)
        words, log_prob, entropy = [], h.new_zeros(len(h)), h.new_zeros(len(h))
        for _ in range(self.length):
            h = self.cell(x, h)
            logits = self.say(h)
            if mode == "gumbel":
                word = F.gumbel_softmax(logits, tau=tau, hard=True)
            else:
                dist = torch.distributions.Categorical(logits=logits)
                index = logits.argmax(-1) if mode == "greedy" else dist.sample()
                word = F.one_hot(index, self.tokens).to(h.dtype)
                log_prob = log_prob + dist.log_prob(index) * alive.squeeze(-1)
                entropy = entropy + dist.entropy() * alive.squeeze(-1)
            word = alive * word + (1 - alive) * stop  # silence after a stop
            alive = alive * (1 - word[:, STOP : STOP + 1])
            words.append(word)
            x = self.hear(word)
        return torch.stack(words, 1), log_prob, entropy


class Explorer(nn.Module):
    """Sees every crystal in the scene and a message, but not which crystal is the target."""

    def __init__(self, glyphs: int = 8, hidden: int = 40):
        super().__init__()
        self.hear = nn.Linear(glyphs + 1, hidden, bias=False)
        self.cell = nn.GRUCell(hidden, hidden)
        self.want = nn.Linear(hidden, hidden)
        self.look = nn.Linear(N_FEATURES, hidden)
        self.judge = nn.Linear(hidden, hidden)

    def forward(self, message, crystals):
        """message (batch, length, tokens), crystals (batch, scene, features) -> scores."""
        h = message.new_zeros(len(message), self.cell.hidden_size)
        for t in range(message.shape[1]):
            h = self.cell(self.hear(message[:, t]), h)
        keys = self.judge(torch.relu(self.look(crystals)))
        return torch.einsum("bh,bsh->bs", self.want(h), keys)


def silence(message: torch.Tensor) -> torch.Tensor:
    """The same shape with nothing said."""
    out = torch.zeros_like(message)
    out[..., STOP] = 1
    return out


def spell(message: torch.Tensor) -> torch.Tensor:
    return message.argmax(-1)
