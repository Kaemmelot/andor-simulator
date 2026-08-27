"""Creatures: fixed strength, willpower-dependent dice, doubles always count."""

from __future__ import annotations

import random
from dataclasses import dataclass

from .data import CREATURE_DICE_BY_ROW, CREATURE_TEMPLATES, CreatureTemplate, willpower_row
from .dice import best_with_doubles, roll_dice


@dataclass
class CreatureRoll:
    dice: list[int]
    value: int

    def describe(self, name: str) -> str:
        return f"{name} rolled {self.dice} -> {self.value}"


class Creature:
    def __init__(
        self,
        template: CreatureTemplate | str,
        strength: int | None = None,
        willpower: int | None = None,
        dice: int | None = None,
        players: int = 2,
        use_cards: bool = True,
    ) -> None:
        if isinstance(template, str):
            template = CREATURE_TEMPLATES[template]
        self.template = template
        self.name = template.name
        self.strength = template.strength if strength is None else strength
        self.willpower = template.willpower if willpower is None else willpower
        #: Override for the number of dice; disables the willpower rows.
        self.dice_override = dice
        #: Number of players -- one dragon card's effect depends on it.
        self.players = players
        #: Whether the dragon's five cards are played out (see andor_sim.dragon).
        self.use_cards = use_cards

    def copy(self) -> "Creature":
        return Creature(
            self.template,
            self.strength,
            self.willpower,
            self.dice_override,
            self.players,
            self.use_cards,
        )

    @property
    def alive(self) -> bool:
        return self.willpower > 0

    @property
    def lives(self) -> bool:
        """The dragon has lives instead of willpower points."""
        return self.template.lives

    @property
    def dice_count(self) -> int:
        """Dice by willpower row -- 2/3/3 red dice, or 1/2/2 black dice."""
        if self.dice_override is not None:
            return self.dice_override
        if self.template.fixed_dice is not None:
            return self.template.fixed_dice
        count = CREATURE_DICE_BY_ROW[self.template.die.name][willpower_row(self.willpower)]
        if count is None:
            raise ValueError(
                f"the creature display has no {self.template.die.name} field for "
                f"{self.willpower} willpower points -- pass an explicit dice count"
            )
        return count

    def roll(self, rng: random.Random) -> CreatureRoll:
        dice = roll_dice(self.template.die, self.dice_count, rng)
        # For creatures, identical dice are always added together if that
        # yields a higher total.
        return CreatureRoll(dice=dice, value=best_with_doubles(dice) + self.strength)

    def damage_for(self, difference: int) -> int:
        """Willpower lost for a lost round -- the dragon loses exactly 1 life."""
        return 1 if self.lives else difference

    def take_damage(self, amount: int) -> None:
        self.willpower -= amount

    def __repr__(self) -> str:
        unit = "lives" if self.lives else "willpower"
        return (
            f"Creature({self.name}, strength={self.strength}, "
            f"{unit}={self.willpower}, dice={self.dice_count})"
        )
