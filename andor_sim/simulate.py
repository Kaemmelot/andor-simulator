"""Monte-Carlo runner: fight the same matchup many times and aggregate."""

from __future__ import annotations

import itertools
import math
import random
from dataclasses import dataclass, field

from .battle import BattleResult, ItemPolicy, Outcome, simulate_battle
from .creatures import Creature
from .heroes import Hero

#: Fights used to decide the rune stone question before the real run.
RUNESTONE_PROBE_GAMES = 2000


@dataclass
class HeroStats:
    name: str
    knock_outs: int = 0
    withdrawals: int = 0
    willpower_left: int = 0
    strength_left: int = 0
    hours_used: int = 0
    shields_used: int = 0


@dataclass
class SimulationStats:
    games: int = 0
    wins: int = 0
    defeats: int = 0
    withdrawn: int = 0
    rounds: int = 0
    creature_willpower_left: int = 0
    heroes: list[HeroStats] = field(default_factory=list)

    @property
    def win_share(self) -> float:
        return self.wins / self.games if self.games else 0.0

    @property
    def mean_rounds(self) -> float:
        return self.rounds / self.games if self.games else 0.0

    def confidence_interval(self, z: float = 1.96) -> tuple[float, float]:
        """Wilson score interval for the share of successful fights."""
        if not self.games:
            return (0.0, 0.0)
        n, p = self.games, self.win_share
        denominator = 1 + z**2 / n
        center = (p + z**2 / (2 * n)) / denominator
        margin = z * math.sqrt(p * (1 - p) / n + z**2 / (4 * n**2)) / denominator
        return (max(0.0, center - margin), min(1.0, center + margin))


def run_simulation(
    heroes: list[Hero],
    creature: Creature,
    games: int,
    rng: random.Random,
    policy: ItemPolicy = ItemPolicy.AUTO,
) -> SimulationStats:
    """Fight `games` independent battles, starting from the same setup."""
    stats = SimulationStats(heroes=[HeroStats(hero.name) for hero in heroes])
    for _ in range(games):
        fighters = [hero.copy() for hero in heroes]
        result = simulate_battle(fighters, creature.copy(), rng, policy)
        _record(stats, result, fighters)
    return stats


def _record(stats: SimulationStats, result: BattleResult, fighters: list[Hero]) -> None:
    stats.games += 1
    stats.rounds += result.rounds
    if result.outcome is Outcome.WIN:
        stats.wins += 1
    elif result.outcome is Outcome.HEROES_DEFEATED:
        stats.defeats += 1
    else:
        stats.withdrawn += 1
    stats.creature_willpower_left += max(0, result.creature.willpower)
    for hero_stats, hero in zip(stats.heroes, fighters):
        if hero.knocked_out:
            # A knocked-out hero ends the fight at 0 willpower (the +3 he is
            # given afterwards says nothing about how the fight went).
            hero_stats.knock_outs += 1
        else:
            hero_stats.willpower_left += max(0, hero.willpower)
            if hero.retired:
                hero_stats.withdrawals += 1
        hero_stats.strength_left += hero.strength
        hero_stats.hours_used += hero.hours_used
        hero_stats.shields_used += hero.shields_spent


@dataclass
class RunestoneChoice:
    """Which dice a hero with three rune stones should roll."""

    hero: str
    black_die: bool
    win_share_black: float
    win_share_own: float

    def describe(self) -> str:
        chosen = "the black die" if self.black_die else "his own dice"
        return (
            f"  {self.hero}: {chosen} "
            f"(probe: black {100 * self.win_share_black:.1f}% vs "
            f"own dice {100 * self.win_share_own:.1f}%)"
        )


def choose_runestone_dice(
    heroes: list[Hero],
    creature: Creature,
    seed: int,
    policy: ItemPolicy = ItemPolicy.AUTO,
    probe_games: int = RUNESTONE_PROBE_GAMES,
) -> list[RunestoneChoice]:
    """Try both dice for every hero with rune stones and keep the better one.

    The hero may choose freely, so the simulator plays the choice that wins more
    often; the losing alternative is reported as well.
    """
    carriers = [hero for hero in heroes if "runestones" in hero.items]
    if not carriers:
        return []

    def win_share(combination: tuple[bool, ...]) -> float:
        for hero, black in zip(carriers, combination):
            hero.use_black_die = black
        stats = run_simulation(heroes, creature, probe_games, random.Random(seed), policy)
        return stats.win_share

    best_combination, best_share = None, -1.0
    shares: dict[tuple[bool, ...], float] = {}
    for combination in itertools.product((False, True), repeat=len(carriers)):
        share = win_share(combination)
        shares[combination] = share
        if share > best_share:
            best_combination, best_share = combination, share

    for hero, black in zip(carriers, best_combination):
        hero.use_black_die = black

    choices = []
    for index, hero in enumerate(carriers):
        with_black = list(best_combination)
        with_black[index] = True
        without_black = list(best_combination)
        without_black[index] = False
        choices.append(
            RunestoneChoice(
                hero=hero.name,
                black_die=best_combination[index],
                win_share_black=shares[tuple(with_black)],
                win_share_own=shares[tuple(without_black)],
            )
        )
    return choices
