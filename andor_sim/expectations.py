"""Exact dice distributions behind the in-fight decisions.

The rules force the heroes to decide immediately after a die is rolled -- before
the creature rolls, and (for the wizard's flip) before the other heroes have
rolled at all.  A hero can therefore only compare his roll against what he
*expects* to happen, which is what this module computes exactly by enumerating
all dice combinations.
"""

from __future__ import annotations

import itertools
from functools import lru_cache

from .dice import Die, best_with_doubles, highest

#: Dice setup of one hero: (die, number of dice, helm?, rolls one by one?).
RollSpec = tuple[Die, int, bool, bool]


def combine(dice: list[int], helm: bool) -> int:
    return best_with_doubles(dice) if helm else highest(dice)


@lru_cache(maxsize=None)
def _face_distribution(die: Die) -> tuple[tuple[int, float], ...]:
    weight = 1 / len(die.faces)
    counts: dict[int, float] = {}
    for face in die.faces:
        counts[face] = counts.get(face, 0.0) + weight
    return tuple(sorted(counts.items()))


@lru_cache(maxsize=None)
def value_distribution(spec: RollSpec) -> tuple[tuple[int, float], ...]:
    """Distribution of the value a hero contributes, before strength points."""
    die, count, helm, sequential = spec
    if sequential:
        return _sequential_distribution(die, count)
    weight = 1 / len(die.faces) ** count
    values: dict[int, float] = {}
    for dice in itertools.product(die.faces, repeat=count):
        value = combine(list(dice), helm)
        values[value] = values.get(value, 0.0) + weight
    return tuple(sorted(values.items()))


def _sequential_distribution(die: Die, count: int) -> tuple[tuple[int, float], ...]:
    """Archer: he stops at the die's expected value, the last die always counts."""
    faces = _face_distribution(die)
    threshold = sum(face * probability for face, probability in faces)
    distribution = dict(faces)
    for _ in range(count - 1):
        rolled_on = sum(p for face, p in faces if face < threshold)
        new: dict[int, float] = {}
        for face, probability in faces:
            if face >= threshold:
                new[face] = new.get(face, 0.0) + probability
        for value, probability in distribution.items():
            new[value] = new.get(value, 0.0) + rolled_on * probability
        distribution = new
    return tuple(sorted(distribution.items()))


@lru_cache(maxsize=None)
def expected_value(spec: RollSpec) -> float:
    return sum(value * probability for value, probability in value_distribution(spec))


@lru_cache(maxsize=None)
def flip_gain_distribution(spec: RollSpec) -> tuple[tuple[int, float], ...]:
    """Distribution of what the wizard's flip would gain on such a roll."""
    die, count, helm, sequential = spec
    gains: dict[int, float] = {}
    if sequential:
        for value, probability in value_distribution(spec):
            gain = max(0, die.opposite(value) - value)
            gains[gain] = gains.get(gain, 0.0) + probability
        return tuple(sorted(gains.items()))
    weight = 1 / len(die.faces) ** count
    for dice in itertools.product(die.faces, repeat=count):
        base = combine(list(dice), helm)
        best = 0
        for index, value in enumerate(dice):
            candidate = list(dice)
            candidate[index] = die.opposite(value)
            best = max(best, combine(candidate, helm) - base)
        gains[best] = gains.get(best, 0.0) + weight
    return tuple(sorted(gains.items()))


@lru_cache(maxsize=None)
def expected_max_gain(specs: tuple[RollSpec, ...]) -> float:
    """Expected best flip gain still to come among the heroes who have not rolled.

    This is what the wizard gives up by flipping the die in front of him.
    """
    if not specs:
        return 0.0
    distributions = [flip_gain_distribution(spec) for spec in specs]
    gains = sorted({gain for distribution in distributions for gain, _ in distribution})
    expected, previous_cumulative = 0.0, 0.0
    for gain in gains:
        cumulative = 1.0
        for distribution in distributions:
            cumulative *= sum(p for value, p in distribution if value <= gain)
        expected += gain * (cumulative - previous_cumulative)
        previous_cumulative = cumulative
    return expected


@lru_cache(maxsize=None)
def expected_creature_value(die: Die, count: int, strength: int) -> float:
    """Exact expected battle value of a creature (identical dice are added)."""
    combinations = list(itertools.product(die.faces, repeat=count))
    total = sum(best_with_doubles(list(dice)) for dice in combinations)
    return total / len(combinations) + strength
