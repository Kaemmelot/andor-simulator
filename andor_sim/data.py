"""Hero and creature values of Legends of Andor, checked against the game.

Sources: the official Reference Manual (combat, "fighting together", time
track) and the hero boards, the creature display and the legend cards of the
game itself.  Everything here can be overridden on the command line.
"""

from __future__ import annotations

from dataclasses import dataclass

from .dice import BLACK_DIE, D6, Die

#: Willpower rows of the hero board and of the creature display:
#: row 1 = 1-6, row 2 = 7-13, row 3 = 14-20 willpower points.
WILLPOWER_ROW_BOUNDS = (6, 13)


def willpower_row(willpower: int) -> int:
    """Row index (0, 1, 2) of the board for a given willpower value."""
    if willpower <= WILLPOWER_ROW_BOUNDS[0]:
        return 0
    if willpower <= WILLPOWER_ROW_BOUNDS[1]:
        return 1
    return 2


@dataclass(frozen=True)
class HeroTemplate:
    key: str
    name: str
    #: Number of dice in each willpower row.
    dice_by_row: tuple[int, int, int]
    #: Combat-relevant special ability, see andor_sim.heroes.
    ability: str = "none"


# Every hero gains a die at 7 and at 14 willpower points; the wizard always
# rolls exactly one die.
HERO_TEMPLATES: dict[str, HeroTemplate] = {
    "warrior": HeroTemplate("warrior", "Warrior", (2, 3, 4)),
    "archer": HeroTemplate("archer", "Archer", (3, 4, 5), ability="sequential"),
    "dwarf": HeroTemplate("dwarf", "Dwarf", (1, 2, 3)),
    "wizard": HeroTemplate("wizard", "Wizard", (1, 1, 1), ability="flip"),
}

#: The tracks of a hero board end at 20 willpower and 14 strength points;
#: Prince Thorald and the shield dwarves add their bonus on top of that.
MAX_HERO_WILLPOWER = 20
MAX_HERO_STRENGTH = 14

#: Heroes start with 1 strength point and 7 willpower points.
DEFAULT_HERO_STRENGTH = 1
DEFAULT_HERO_WILLPOWER = 7

#: A day has 7 hours; each battle round costs one hour.
DEFAULT_HOURS = 7
#: Up to 3 overtime hours, each costing 2 willpower points.  Overtime may never
#: take a hero down to 0 willpower points.
DEFAULT_OVERTIME_HOURS = 3
OVERTIME_WILLPOWER_COST = 2

ITEMS = ("helm", "brew", "herb", "shield", "runestones")

#: The helm only pays off with several dice -- archer and wizard cannot use it.
HELM_FORBIDDEN_FOR = ("archer", "wizard")

#: Witch's brew and medicinal herb: two uses each, at most one per round.
BREW_USES = 2
HERB_USES = 2
HERB_BONUS = 3
#: A shield prevents the willpower loss of one battle round; two uses in total,
#: but a hero may enter a fight with only one of them left.
SHIELD_USES = 2

#: Prince Thorald and the shield dwarves each add 4 strength points to one hero.
ALLY_STRENGTH_BONUS = 4


@dataclass(frozen=True)
class CreatureTemplate:
    key: str
    name: str
    strength: int
    #: Willpower points -- for the dragon this is its number of lives.
    willpower: int
    die: Die = D6
    #: Fixed number of dice, ignoring the willpower rows (dragon: 3 black dice).
    fixed_dice: int | None = None
    #: The dragon loses exactly one life per battle round it loses.
    lives: bool = False
    #: Gold or willpower points (or a mix) the heroes get for the kill; not
    #: modelled for the dragon.
    reward: int | None = 0
    #: Scenario creatures take their strength from a legend card table.
    strength_table: str = ""


#: Dice of a creature by willpower row, from the creature display.  No creature
#: with black dice ever reaches the top row, so that entry does not exist.
CREATURE_DICE_BY_ROW: dict[str, tuple[int | None, ...]] = {
    "d6": (2, 3, 3),
    "black die": (1, 2, None),
}

#: The creature display only has fields for these strength values.
CREATURE_STRENGTH_FIELDS = (0, 2, 6, 10, 14, 20, 30, 40, 44, 58)

#: Strength of the dragon of Legend 5 by difficulty and number of players.
DRAGON_STRENGTH = {
    ("easy", 2): 20, ("easy", 3): 30, ("easy", 4): 40,
    ("normal", 2): 30, ("normal", 3): 44, ("normal", 4): 58,
}

#: Strength of the skral on the tower in Legend 2 by difficulty and players.
TOWER_SKRAL_STRENGTH = {
    ("easy", 2): 10, ("easy", 3): 20, ("easy", 4): 30,
    ("normal", 2): 20, ("normal", 3): 30, ("normal", 4): 40,
}

#: Willpower the hero group gains from the dragon's first card, by players.
DRAGON_WILLPOWER_GAIN = {2: 4, 3: 3, 4: 2}

STRENGTH_TABLES = {
    "dragon": DRAGON_STRENGTH,
    "tower-skral": TOWER_SKRAL_STRENGTH,
}

DIFFICULTIES = ("easy", "normal")

CREATURE_TEMPLATES: dict[str, CreatureTemplate] = {
    "gor": CreatureTemplate("gor", "Gor", 2, 4, reward=2),
    "skral": CreatureTemplate("skral", "Skral", 6, 6, reward=4),
    "wardrak": CreatureTemplate("wardrak", "Wardrak", 10, 7, die=BLACK_DIE, reward=6),
    "troll": CreatureTemplate("troll", "Troll", 14, 12, reward=6),
    # Legend 2: the skral on the tower, 6 willpower points, strength from the
    # legend card (see TOWER_SKRAL_STRENGTH).
    "tower-skral": CreatureTemplate(
        "tower-skral", "Tower skral", 10, 6, reward=4, strength_table="tower-skral"
    ),
    # Legend 5: the dragon has 5 lives instead of willpower points and always
    # rolls 3 black dice.
    "dragon": CreatureTemplate(
        "dragon", "Dragon", 20, 5, die=BLACK_DIE, fixed_dice=3, lives=True,
        reward=None, strength_table="dragon",
    ),
}
