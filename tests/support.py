"""Test helper: a scripted "random" source with pre-determined dice results."""

from __future__ import annotations


class ScriptedRandom:
    """Stands in for random.Random and hands out the dice values given to it."""

    def __init__(self, values):
        self.values = list(values)

    def choice(self, sequence):
        if not self.values:
            raise AssertionError("scripted dice exhausted")
        value = self.values.pop(0)
        if value not in sequence:
            raise AssertionError(f"{value} is not a face of {sequence}")
        return value

    @property
    def exhausted(self) -> bool:
        return not self.values
