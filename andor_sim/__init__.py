"""Monte-Carlo battle simulator for the board game Legends of Andor."""

from .battle import BattleResult, ItemPolicy, Outcome, battle_round, simulate_battle
from .creatures import Creature
from .dragon import DRAGON_CARDS, DragonCard, DragonDeck
from .heroes import Hero
from .simulate import (
    RunestoneChoice,
    SimulationStats,
    choose_runestone_dice,
    run_simulation,
)

__all__ = [
    "DRAGON_CARDS",
    "BattleResult",
    "Creature",
    "DragonCard",
    "DragonDeck",
    "Hero",
    "ItemPolicy",
    "Outcome",
    "RunestoneChoice",
    "SimulationStats",
    "battle_round",
    "choose_runestone_dice",
    "run_simulation",
    "simulate_battle",
]
