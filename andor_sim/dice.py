"""Dice used in Legends of Andor.

The hero dice and the red creature dice are ordinary six-sided dice.  The
"large black dice" are *not* 1-6: they carry 6, 6, 8, 10, 10, 12, so a 6 and a
10 each come up twice as often as an 8 or a 12 -- which matters for the rule
that identical dice are added together.  Opposite faces (used by the wizard's
flip) are 6-10, 6-10 and 8-12.  All values read off the physical dice.
"""

from __future__ import annotations

import random
from collections import Counter
from dataclasses import dataclass


@dataclass(frozen=True)
class Die:
    """A die described by its faces and by which face lies opposite each face."""

    name: str
    faces: tuple[int, ...]
    opposites: tuple[tuple[int, int], ...]

    def roll(self, rng: random.Random) -> int:
        return rng.choice(self.faces)

    def opposite(self, face: int) -> int:
        for a, b in self.opposites:
            if a == face:
                return b
            if b == face:
                return a
        raise ValueError(f"{face} is not a face of the {self.name}")


#: Standard six-sided die -- hero dice and the red creature dice.
D6 = Die("d6", (1, 2, 3, 4, 5, 6), ((1, 6), (2, 5), (3, 4)))

#: Large black die (wardraks, and heroes carrying three rune stones).
#: Two faces show a 6 and two show a 10; the mean is 52 / 6 = 8.67.
BLACK_DIE = Die("black die", (6, 6, 8, 10, 10, 12), ((6, 10), (8, 12)))


def roll_dice(die: Die, count: int, rng: random.Random) -> list[int]:
    return [die.roll(rng) for _ in range(count)]


def highest(values: list[int]) -> int:
    """Plain rule: only the highest single die counts."""
    return max(values)


def best_with_doubles(values: list[int]) -> int:
    """Highest single die, or the sum of identical dice if that is higher.

    This is how creatures always fight, and how a hero with a helm may fight.
    Rulebook example: 3, 3, 5 -> 6 (the two threes beat the single five).
    """
    best = max(values)
    for value, count in Counter(values).items():
        if count > 1:
            best = max(best, value * count)
    return best
