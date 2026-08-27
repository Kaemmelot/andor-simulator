"""Heroes: dice by willpower row, hours, special abilities, items and allies."""

from __future__ import annotations

import random
from dataclasses import dataclass, field

from .data import (
    ALLY_STRENGTH_BONUS,
    BREW_USES,
    DEFAULT_HERO_STRENGTH,
    DEFAULT_HERO_WILLPOWER,
    DEFAULT_HOURS,
    DEFAULT_OVERTIME_HOURS,
    HERB_USES,
    HERO_TEMPLATES,
    OVERTIME_WILLPOWER_COST,
    SHIELD_USES,
    HeroTemplate,
    willpower_row,
)
from .dice import BLACK_DIE, D6, Die, roll_dice
from .expectations import RollSpec, combine, expected_value


@dataclass
class RollResult:
    """One hero's contribution to a battle round, before strength is added."""

    hero: "Hero"
    die: Die
    dice: list[int]
    #: Value taken from the dice (after a flip, a helm or a witch's brew).
    die_value: int
    #: Flat bonus that is not part of the dice value, i.e. a medicinal herb.
    bonus: int = 0
    #: True while the die value comes from adding identical dice with the helm.
    helm_used: bool = False
    flipped: bool = False
    items_used: list[str] = field(default_factory=list)

    @property
    def value(self) -> int:
        return self.die_value + self.bonus

    def describe(self) -> str:
        parts = [f"{self.hero.name} rolled {self.dice}"]
        if self.flipped:
            parts.append("(flipped)")
        if self.helm_used:
            parts.append("(helm)")
        if self.items_used:
            parts.append(f"({'+'.join(self.items_used)})")
        return f"{' '.join(parts)} -> {self.value}"


class Hero:
    def __init__(
        self,
        template: HeroTemplate | str,
        strength: int = DEFAULT_HERO_STRENGTH,
        willpower: int = DEFAULT_HERO_WILLPOWER,
        items: tuple[str, ...] = (),
        hours: int = DEFAULT_HOURS,
        overtime: int = DEFAULT_OVERTIME_HOURS,
        retreat_at: int = 0,
        shield_uses: int | None = None,
        prince: bool = False,
        shield_dwarves: bool = False,
        name: str | None = None,
    ) -> None:
        if isinstance(template, str):
            template = HERO_TEMPLATES[template]
        self.template = template
        self.strength = strength
        self.willpower = willpower
        self.items = tuple(items)
        self.hours = hours
        self.overtime = overtime
        #: The hero leaves the fight before a round that would take him to this
        #: willpower value or below.
        self.retreat_at = retreat_at
        self.prince = prince
        self.shield_dwarves = shield_dwarves
        self.name = name or template.name

        self.hours_used = 0
        self.brews_left = BREW_USES if "brew" in self.items else 0
        self.herbs_left = HERB_USES if "herb" in self.items else 0
        if shield_uses is None:
            shield_uses = SHIELD_USES if "shield" in self.items else 0
        self.shields_left = shield_uses
        #: Set by the simulation for a hero carrying three rune stones.
        self.use_black_die = "runestones" in self.items
        self.retired = False
        self.knocked_out = False
        self.shields_spent = 0

    def copy(self) -> "Hero":
        clone = Hero(
            self.template,
            self.strength,
            self.willpower,
            self.items,
            self.hours,
            self.overtime,
            self.retreat_at,
            self.shields_left,
            self.prince,
            self.shield_dwarves,
            self.name,
        )
        clone.use_black_die = self.use_black_die
        clone.shield_threshold = self.shield_threshold
        return clone

    # -- state -------------------------------------------------------------
    @property
    def alive(self) -> bool:
        return self.willpower > 0

    @property
    def total_strength(self) -> int:
        """Own strength points plus Prince Thorald and the shield dwarves."""
        allies = int(self.prince) + int(self.shield_dwarves)
        return self.strength + allies * ALLY_STRENGTH_BONUS

    @property
    def hours_left(self) -> int:
        return max(0, self.hours - self.hours_used)

    @property
    def in_overtime(self) -> bool:
        return self.hours_used >= self.hours

    @property
    def can_fight(self) -> bool:
        """Whether the hero takes part in the next battle round."""
        if self.retired or not self.alive:
            return False
        if self.willpower <= self.retreat_at:
            return False
        if self.hours_used < self.hours:
            return True
        # Overtime costs 2 willpower points and may never take him to 0.
        return (
            self.hours_used < self.hours + self.overtime
            and self.willpower - OVERTIME_WILLPOWER_COST > 0
        )

    def spend_hour(self) -> None:
        """Advance the time marker; overtime hours cost 2 willpower points."""
        if self.in_overtime:
            self.willpower -= OVERTIME_WILLPOWER_COST
        self.hours_used += 1

    def retire(self) -> None:
        """Leave the fight without being knocked out (hours or own decision)."""
        self.retired = True

    def knock_out(self) -> None:
        """A hero at 0 willpower leaves the fight: -1 strength, +3 willpower."""
        if self.strength > 1:
            self.strength -= 1
        self.willpower = 3
        self.retired = True
        self.knocked_out = True

    # -- combat ------------------------------------------------------------
    @property
    def die(self) -> Die:
        # Three different rune stones let a hero roll one large black die
        # instead of his own dice -- he may choose each round.
        return BLACK_DIE if self.use_black_die else D6

    @property
    def dice_count(self) -> int:
        if self.use_black_die:
            return 1
        return self.template.dice_by_row[willpower_row(self.willpower)]

    @property
    def uses_helm(self) -> bool:
        return "helm" in self.items and not self.use_black_die

    @property
    def roll_spec(self) -> RollSpec:
        return (
            self.die,
            self.dice_count,
            self.uses_helm,
            self.template.ability == "sequential" and not self.use_black_die,
        )

    @property
    def expected_value(self) -> float:
        """Expected die value of this hero, used for his own decisions."""
        return expected_value(self.roll_spec)

    def combine(self, dice: list[int]) -> tuple[int, bool]:
        """Best value of these dice; the flag says whether the helm was needed."""
        plain = max(dice)
        if not self.uses_helm:
            return plain, False
        value = combine(dice, helm=True)
        return value, value > plain

    def roll(self, rng: random.Random) -> RollResult:
        die, count, _, sequential = self.roll_spec
        dice = self._roll_sequential(die, count, rng) if sequential else roll_dice(die, count, rng)
        value, helm_used = self.combine(dice)
        return RollResult(hero=self, die=die, dice=dice, die_value=value, helm_used=helm_used)

    def _roll_sequential(self, die: Die, count: int, rng: random.Random) -> list[int]:
        """Archer: one die at a time, only the last die rolled counts.

        He stops as soon as a die reaches the expected value of the die he is
        rolling with, and has to keep the last die whatever it shows.
        """
        threshold = sum(die.faces) / len(die.faces)
        for rolled in range(1, count + 1):
            value = die.roll(rng)
            if rolled == count or value >= threshold:
                return [value]
        raise AssertionError("unreachable")

    def take_damage(self, amount: int) -> bool:
        """Lose willpower -- or block the whole round's loss with a shield."""
        if self._should_shield(amount):
            self.shields_left -= 1
            self.shields_spent += 1
            return True
        self.willpower -= amount
        return False

    def _should_shield(self, damage: int) -> bool:
        if self.shields_left <= 0 or damage <= 0:
            return False
        # Always worth it when it saves the hero, otherwise only for a hit that
        # actually hurts (see shield_threshold).
        if damage >= self.willpower:
            return True
        return damage >= self.shield_threshold

    #: Damage from which a shield is used even though the hero would survive.
    shield_threshold = 5

    def __repr__(self) -> str:
        return (
            f"Hero({self.name}, strength={self.total_strength}, "
            f"willpower={self.willpower}, dice={self.dice_count}, "
            f"items={self.items or '-'})"
        )
