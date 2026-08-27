"""Command line interface of the battle simulator."""

from __future__ import annotations

import argparse
import random

from .battle import ItemPolicy, simulate_battle
from .creatures import Creature
from .data import (
    CREATURE_STRENGTH_FIELDS,
    CREATURE_TEMPLATES,
    DEFAULT_HERO_STRENGTH,
    DEFAULT_HERO_WILLPOWER,
    DEFAULT_HOURS,
    DEFAULT_OVERTIME_HOURS,
    DIFFICULTIES,
    HELM_FORBIDDEN_FOR,
    HERO_TEMPLATES,
    ITEMS,
    MAX_HERO_STRENGTH,
    MAX_HERO_WILLPOWER,
    SHIELD_USES,
    STRENGTH_TABLES,
)
from .heroes import Hero
from .simulate import RunestoneChoice, SimulationStats, choose_runestone_dice, run_simulation

DEFAULT_GAMES = 10_000
DEFAULT_SHIELD_THRESHOLD = 5

EPILOG = """\
hero spec:     name[,str=N][,wp=N][,items=helm+brew+herb+shield+runestones]
               [,hours=N][,overtime=N][,retreat=N][,shield=N][,prince][,dwarves]
creature spec: name[,str=N][,wp=N][,dice=N]

Repeat --hero to simulate a group fight ("fighting together").  The heroes roll
in the order they are given, which matters for the wizard's flip:

  %(prog)s --hero warrior,str=4,wp=12,items=helm --hero wizard,str=3,wp=9 \\
           --creature troll

Scenario creatures take their strength from the legend card:

  %(prog)s --hero warrior,str=8,wp=14 --hero archer,str=8,wp=14 \\
           --creature dragon --players 2 --difficulty easy
"""


def _parse_spec(spec: str, what: str) -> tuple[str, dict[str, str]]:
    parts = [part.strip() for part in spec.split(",") if part.strip()]
    if not parts:
        raise argparse.ArgumentTypeError(f"empty {what} spec")
    name, options = parts[0].lower(), {}
    for part in parts[1:]:
        if "=" in part:
            key, value = part.split("=", 1)
            options[key.strip().lower()] = value.strip()
        else:
            options[part.lower()] = "yes"  # flags such as "prince"
    return name, options


def _int_option(options: dict[str, str], key: str, default: int, what: str) -> int:
    if key not in options:
        return default
    try:
        return int(options[key])
    except ValueError:
        raise argparse.ArgumentTypeError(
            f"{what} option {key}={options[key]!r} is not a number"
        ) from None


def _check_options(options: dict[str, str], allowed: set[str], what: str) -> None:
    unknown = set(options) - allowed
    if unknown:
        raise argparse.ArgumentTypeError(
            f"unknown {what} options: {', '.join(sorted(unknown))}"
        )


def parse_hero(spec: str) -> Hero:
    name, options = _parse_spec(spec, "hero")
    if name not in HERO_TEMPLATES:
        raise argparse.ArgumentTypeError(
            f"unknown hero {name!r}, choose from {', '.join(HERO_TEMPLATES)}"
        )
    _check_options(
        options,
        {"str", "wp", "items", "hours", "overtime", "retreat", "shield", "prince", "dwarves"},
        "hero",
    )
    items = tuple(
        item.strip().lower()
        for item in options.get("items", "").replace(",", "+").split("+")
        if item.strip()
    )
    for item in items:
        if item not in ITEMS:
            raise argparse.ArgumentTypeError(
                f"unknown item {item!r}, choose from {', '.join(ITEMS)}"
            )
    if "helm" in items and name in HELM_FORBIDDEN_FOR:
        raise argparse.ArgumentTypeError(f"the {name} cannot use a helm")
    strength = _int_option(options, "str", DEFAULT_HERO_STRENGTH, "hero")
    if not 1 <= strength <= MAX_HERO_STRENGTH:
        raise argparse.ArgumentTypeError(
            f"the hero board only tracks 1 to {MAX_HERO_STRENGTH} strength points "
            "(Prince Thorald and the shield dwarves come on top)"
        )
    willpower = _int_option(options, "wp", DEFAULT_HERO_WILLPOWER, "hero")
    if not 1 <= willpower <= MAX_HERO_WILLPOWER:
        raise argparse.ArgumentTypeError(
            f"the hero board only tracks 1 to {MAX_HERO_WILLPOWER} willpower points"
        )
    shield_uses = _int_option(options, "shield", SHIELD_USES if "shield" in items else 0, "hero")
    if shield_uses and "shield" not in items:
        items = items + ("shield",)
    if shield_uses > SHIELD_USES:
        raise argparse.ArgumentTypeError(f"a shield has at most {SHIELD_USES} uses")
    return Hero(
        HERO_TEMPLATES[name],
        strength=strength,
        willpower=willpower,
        items=items,
        hours=_int_option(options, "hours", DEFAULT_HOURS, "hero"),
        overtime=_int_option(options, "overtime", DEFAULT_OVERTIME_HOURS, "hero"),
        retreat_at=_int_option(options, "retreat", 0, "hero"),
        shield_uses=shield_uses,
        prince="prince" in options,
        shield_dwarves="dwarves" in options,
    )


def parse_creature(spec: str) -> Creature:
    name, options = _parse_spec(spec, "creature")
    if name not in CREATURE_TEMPLATES:
        raise argparse.ArgumentTypeError(
            f"unknown creature {name!r}, choose from {', '.join(CREATURE_TEMPLATES)}"
        )
    _check_options(options, {"str", "wp", "dice"}, "creature")
    template = CREATURE_TEMPLATES[name]
    strength = _int_option(options, "str", template.strength, "creature")
    if strength not in CREATURE_STRENGTH_FIELDS:
        raise argparse.ArgumentTypeError(
            "the creature display only has strength fields for "
            f"{', '.join(str(value) for value in CREATURE_STRENGTH_FIELDS)}"
        )
    creature = Creature(
        template,
        strength=strength,
        willpower=_int_option(options, "wp", template.willpower, "creature"),
        dice=int(options["dice"]) if "dice" in options else None,
    )
    if "dice" not in options:
        try:
            creature.dice_count
        except ValueError as exc:
            raise argparse.ArgumentTypeError(str(exc)) from None
    #: Remember whether the strength came from the spec or from a legend table.
    creature.strength_given = "str" in options
    return creature


def apply_legend_table(creature: Creature, players: int, difficulty: str) -> None:
    """Scenario creatures take their strength from the legend card."""
    creature.players = players
    table = STRENGTH_TABLES.get(creature.template.strength_table)
    if table is None or getattr(creature, "strength_given", False):
        return
    creature.strength = table[(difficulty, players)]


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="andor-sim",
        description="Monte-Carlo battle simulator for Legends of Andor.",
        epilog=EPILOG,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument(
        "--hero", dest="heroes", action="append", type=parse_hero, metavar="SPEC",
        help="a fighting hero; repeat for a group fight (default: warrior)",
    )
    parser.add_argument(
        "--creature", type=parse_creature, default=None, metavar="SPEC",
        help="the creature to fight (default: gor)",
    )
    parser.add_argument(
        "--games", type=int, default=DEFAULT_GAMES,
        help=f"number of fights to simulate (default: {DEFAULT_GAMES})",
    )
    parser.add_argument(
        "--players", type=int, default=None, choices=(2, 3, 4),
        help="number of players, for creatures whose strength comes from a "
             "legend card (default: the number of heroes given)",
    )
    parser.add_argument(
        "--difficulty", default="easy", choices=DIFFICULTIES,
        help="legend difficulty: easy = green cards, normal = brown cards",
    )
    parser.add_argument(
        "--items-policy", type=ItemPolicy, default=ItemPolicy.AUTO,
        choices=list(ItemPolicy), metavar="{auto,always,never}",
        help="when heroes drink a witch's brew or use a medicinal herb "
             "(default: auto)",
    )
    parser.add_argument(
        "--shield-threshold", type=int, default=DEFAULT_SHIELD_THRESHOLD, metavar="N",
        help="a shield is used against a hit of at least this many willpower "
             f"points, and always to prevent a knock-out (default: {DEFAULT_SHIELD_THRESHOLD})",
    )
    parser.add_argument(
        "--no-dragon-cards", dest="dragon_cards", action="store_false",
        help="do not play out the five dragon cards of Legend 5, only count "
             "the life the dragon loses per lost round",
    )
    parser.add_argument("--seed", type=int, default=None, help="random seed")
    parser.add_argument(
        "--verbose", action="store_true", help="also print one example fight"
    )
    return parser


def _percent(count: int, total: int) -> str:
    return f"{100 * count / total:5.1f}%" if total else "  n/a"


def format_setup(heroes: list[Hero], creature: Creature) -> list[str]:
    lines = ["Heroes (in rolling order):"]
    for hero in heroes:
        details = []
        if hero.items:
            details.append("items: " + "+".join(hero.items))
        if hero.prince:
            details.append("Prince Thorald")
        if hero.shield_dwarves:
            details.append("shield dwarves")
        if hero.retreat_at:
            details.append(f"retreats at {hero.retreat_at} WP")
        lines.append(
            f"  {hero.name:<8} strength {hero.total_strength:<3} "
            f"willpower {hero.willpower:<3} dice {hero.dice_count} ({hero.die.name})  "
            f"hours {hero.hours}+{hero.overtime}  {'  '.join(details)}".rstrip()
        )
    unit = "lives" if creature.lives else "willpower"
    reward = "-" if creature.template.reward is None else creature.template.reward
    lines += [
        "Creature:",
        f"  {creature.name:<8} strength {creature.strength:<3} {unit} "
        f"{creature.willpower:<3} dice {creature.dice_count} "
        f"({creature.template.die.name})  reward {reward}",
    ]
    return lines


def format_report(
    heroes: list[Hero],
    creature: Creature,
    stats: SimulationStats,
    seed: int,
    runestones: list[RunestoneChoice] | None = None,
) -> str:
    lines = [f"Legends of Andor - {stats.games} simulated fights (seed {seed})", ""]
    lines += format_setup(heroes, creature)
    if runestones:
        lines.append("Rune stones (better choice was simulated):")
        lines += [choice.describe() for choice in runestones]
    low, high = stats.confidence_interval()
    lines += [
        "",
        f"Successful fights: {100 * stats.win_share:.1f}%  "
        f"(95% CI {100 * low:.1f}% - {100 * high:.1f}%)",
        "",
        f"  creature defeated  {stats.wins:>7}  {_percent(stats.wins, stats.games)}",
        f"  heroes defeated    {stats.defeats:>7}  {_percent(stats.defeats, stats.games)}",
        f"  heroes withdrew    {stats.withdrawn:>7}  {_percent(stats.withdrawn, stats.games)}",
        f"  average rounds     {stats.mean_rounds:>7.2f}",
        f"  creature {'lives' if creature.lives else 'willpower'} left (avg) "
        f"{stats.creature_willpower_left / stats.games:.2f}",
        "",
        "Per hero:",
    ]
    for hero_stats in stats.heroes:
        survived = stats.games - hero_stats.knock_outs
        lines.append(
            f"  {hero_stats.name:<8} knocked out {_percent(hero_stats.knock_outs, stats.games)}"
            f"  willpower left (avg) "
            f"{hero_stats.willpower_left / survived if survived else 0:5.2f}"
            f"  hours (avg) {hero_stats.hours_used / stats.games:4.1f}"
            f"  shields used (avg) {hero_stats.shields_used / stats.games:4.2f}"
        )
    return "\n".join(lines)


def format_example(heroes: list[Hero], creature: Creature, rng: random.Random) -> str:
    fighters = [hero.copy() for hero in heroes]
    target = creature.copy()
    result = simulate_battle(fighters, target, rng, keep_log=True)
    lines = ["", "Example fight:"]
    for number, round_result in enumerate(result.log, start=1):
        lines.append(f" Round {number}:")
        lines.append(round_result.describe(target.name))
    lines.append(f" Result: {result.outcome.value} after {result.rounds} rounds")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    heroes = args.heroes or [parse_hero("warrior")]
    creature = args.creature or parse_creature("gor")
    if args.games < 1:
        parser.error("--games must be at least 1")
    players = args.players or min(4, max(2, len(heroes)))
    creature.use_cards = args.dragon_cards
    apply_legend_table(creature, players, args.difficulty)
    for hero in heroes:
        hero.shield_threshold = args.shield_threshold

    seed = args.seed if args.seed is not None else random.randrange(2**32)
    runestones = choose_runestone_dice(heroes, creature, seed, args.items_policy)
    stats = run_simulation(
        heroes, creature, args.games, random.Random(seed), args.items_policy
    )

    print(format_report(heroes, creature, stats, seed, runestones))
    if args.verbose:
        print(format_example(heroes, creature, random.Random(seed + 1)))
    return 0
