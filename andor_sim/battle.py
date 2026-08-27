"""One fight: a group of one or more heroes against a single creature.

A solo fight is the one-hero case of a collective battle, so there is only one
code path.  Collective battle value = strength points of all participating
heroes + the highest die value of every participating hero.  If the heroes lose
a round, *each* of them loses the full difference.

The heroes roll one after the other in the order they are listed, and every
decision -- the wizard's flip, a witch's brew, a medicinal herb -- has to be
made immediately after that roll, without knowing the dice still to come and
without knowing the creature's roll.  The policies below therefore compare a
roll against what the heroes *expect* (see andor_sim.expectations).
"""

from __future__ import annotations

import random
from dataclasses import dataclass, field
from enum import Enum

from .creatures import Creature, CreatureRoll
from .data import HERB_BONUS
from .dragon import DragonDeck
from .expectations import expected_creature_value, expected_max_gain
from .heroes import Hero, RollResult

#: Guard against a pathological endless fight.
SAFETY_ROUND_LIMIT = 10_000


class Outcome(Enum):
    WIN = "creature defeated"
    HEROES_DEFEATED = "heroes defeated"
    WITHDRAWN = "heroes withdrew"


class ItemPolicy(Enum):
    #: Use a brew/herb only when the roll looks too weak to beat the creature.
    AUTO = "auto"
    #: Use everything as early as possible.
    ALWAYS = "always"
    NEVER = "never"


def flip_gain(roll: RollResult) -> tuple[int, int]:
    """Best (gain, die index) from turning one die onto its opposite face."""
    best_gain, best_index = 0, -1
    for index, value in enumerate(roll.dice):
        candidate = list(roll.dice)
        candidate[index] = roll.die.opposite(value)
        gain = roll.hero.combine(candidate)[0] - roll.die_value
        if gain > best_gain:
            best_gain, best_index = gain, index
    return best_gain, best_index


@dataclass
class RoundResult:
    heroes_value: int
    creature_value: int
    rolls: list[RollResult]
    creature_roll: CreatureRoll
    damage_to_creature: int = 0
    damage_to_heroes: int = 0
    shielded: list[str] = field(default_factory=list)
    #: "willpower" -- or "lives" for the dragon.
    damage_unit: str = "willpower"
    #: Dragon card turned over this round and what its effect did.
    card: str = ""
    card_effect: str = ""

    def describe(self, creature_name: str) -> str:
        lines = [f"  {roll.describe()}" for roll in self.rolls]
        lines.append(f"  {self.creature_roll.describe(creature_name)}")
        lines.append(
            f"  heroes {self.heroes_value} vs {creature_name} {self.creature_value}"
        )
        if self.damage_to_creature:
            unit = self.damage_unit
            if self.damage_to_creature == 1 and unit == "lives":
                unit = "life"
            lines.append(f"  -> {creature_name} loses {self.damage_to_creature} {unit}")
        elif self.damage_to_heroes:
            lines.append(f"  -> each hero loses {self.damage_to_heroes} willpower")
            if self.shielded:
                lines.append(f"  -> shield used by {', '.join(self.shielded)}")
        else:
            lines.append("  -> draw, nothing happens")
        if self.card:
            lines.append(f"  -> dragon card {self.card}: {self.card_effect}")
        return "\n".join(lines)


@dataclass
class BattleResult:
    outcome: Outcome
    rounds: int
    heroes: list[Hero]
    creature: Creature
    log: list[RoundResult] = field(default_factory=list)

    @property
    def won(self) -> bool:
        return self.outcome is Outcome.WIN


def _maybe_flip(roll: RollResult, heroes: list[Hero], index: int, flipped: set[int]) -> None:
    """Every wizard may turn one die per round -- his own or a companion's.

    He has to decide right away, so he flips when the gain is at least as big as
    the best gain he can still expect from the heroes who have not rolled yet.
    """
    wizards = [
        hero
        for hero in heroes
        if hero.template.ability == "flip" and id(hero) not in flipped
    ]
    if not wizards:
        return
    gain, die_index = flip_gain(roll)
    if gain <= 0:
        return
    waiting = expected_max_gain(tuple(hero.roll_spec for hero in heroes[index + 1 :]))
    if gain < waiting:
        return
    roll.dice[die_index] = roll.die.opposite(roll.dice[die_index])
    roll.die_value, roll.helm_used = roll.hero.combine(roll.dice)
    roll.flipped = True
    flipped.add(id(wizards[0]))


def _brew_gain(roll: RollResult) -> int:
    """What doubling the die value would add.

    A helm and a witch's brew cannot be combined, so a hero who used the helm
    has to fall back on his highest single die when he drinks.
    """
    if roll.helm_used:
        return 2 * max(roll.dice) - roll.die_value
    return roll.die_value


def _maybe_use_items(
    roll: RollResult,
    heroes: list[Hero],
    index: int,
    rolls: list[RollResult],
    strength: int,
    creature_expected: float,
    policy: ItemPolicy,
) -> None:
    """Witch's brew and medicinal herb, decided immediately after the roll."""
    if policy is ItemPolicy.NEVER:
        return
    hero = roll.hero
    expected_rest = sum(other.expected_value for other in heroes[index + 1 :])
    rolled = sum(other.value for other in rolls)

    while True:
        if policy is ItemPolicy.AUTO:
            projected = strength + rolled + roll.value + expected_rest
            if projected >= creature_expected:
                return
        options = []
        if hero.brews_left and "brew" not in roll.items_used:
            options.append((_brew_gain(roll), "brew"))
        if hero.herbs_left and "herb" not in roll.items_used:
            options.append((HERB_BONUS, "herb"))
        options = [option for option in options if option[0] > 0]
        if not options:
            return
        gain, item = max(options)
        if item == "brew":
            hero.brews_left -= 1
            if roll.helm_used:
                # Doubling the highest single die beats the helm's sum.
                roll.helm_used = False
            roll.die_value += gain
        else:
            hero.herbs_left -= 1
            roll.bonus += HERB_BONUS
        roll.items_used.append(item)


def battle_round(
    heroes: list[Hero],
    creature: Creature,
    rng: random.Random,
    policy: ItemPolicy = ItemPolicy.AUTO,
    cards: DragonDeck | None = None,
) -> RoundResult:
    """Fight a single battle round; costs each participating hero 1 hour."""
    for hero in heroes:
        hero.spend_hour()

    strength = sum(hero.total_strength for hero in heroes)
    creature_expected = expected_creature_value(
        creature.template.die, creature.dice_count, creature.strength
    )
    rolls: list[RollResult] = []
    flipped: set[int] = set()
    for index, hero in enumerate(heroes):
        roll = hero.roll(rng)
        _maybe_flip(roll, heroes, index, flipped)
        _maybe_use_items(roll, heroes, index, rolls, strength, creature_expected, policy)
        rolls.append(roll)

    heroes_value = strength + sum(roll.value for roll in rolls)
    creature_roll = creature.roll(rng)
    result = RoundResult(
        heroes_value=heroes_value,
        creature_value=creature_roll.value,
        rolls=rolls,
        creature_roll=creature_roll,
        damage_unit="lives" if creature.lives else "willpower",
    )

    if heroes_value > creature_roll.value:
        outcome = "win"
        result.damage_to_creature = creature.damage_for(heroes_value - creature_roll.value)
        creature.take_damage(result.damage_to_creature)
    elif creature_roll.value > heroes_value:
        outcome = "lose"
        result.damage_to_heroes = creature_roll.value - heroes_value
        for hero in heroes:
            if hero.take_damage(result.damage_to_heroes):
                result.shielded.append(hero.name)
    else:
        outcome = "draw"

    if cards is not None:
        # The dragon's card is turned over after the round has been settled, so
        # the willpower it hands out or takes is on top of the round's damage.
        card, description = cards.resolve(outcome, heroes)
        if card is not None:
            result.card = str(card.number)
            result.card_effect = description
    return result


def simulate_battle(
    heroes: list[Hero],
    creature: Creature,
    rng: random.Random,
    policy: ItemPolicy = ItemPolicy.AUTO,
    keep_log: bool = False,
) -> BattleResult:
    """Fight until the creature is dead or no hero is left in the battle."""
    rounds = 0
    log: list[RoundResult] = []
    # The dragon's lives are five cards, shuffled anew for every fight.
    cards = (
        DragonDeck(rng, creature.players, creature.willpower)
        if creature.lives and creature.use_cards
        else None
    )
    while rounds < SAFETY_ROUND_LIMIT:
        for hero in heroes:
            if not hero.retired and not hero.can_fight and hero.alive:
                # Out of hours, or unwilling to risk another round.
                hero.retire()
        active = [hero for hero in heroes if hero.can_fight]
        if not active:
            break
        result = battle_round(active, creature, rng, policy, cards)
        rounds += 1
        if keep_log:
            log.append(result)
        for hero in active:
            if not hero.alive:
                hero.knock_out()
        if not creature.alive:
            return BattleResult(Outcome.WIN, rounds, heroes, creature, log)

    if all(hero.knocked_out for hero in heroes):
        outcome = Outcome.HEROES_DEFEATED
    else:
        outcome = Outcome.WITHDRAWN
    return BattleResult(outcome, rounds, heroes, creature, log)
