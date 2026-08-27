"""The five dragon cards of Legend 5.

The dragon does not have willpower points but five cards, one per life.  The
cards are shuffled face down at the start of the fight; each battle round the
top card is turned over and the section matching the outcome of that round is
carried out.  A card the heroes won against is removed from the stack (that is
the life the dragon loses), a card that ended in a draw or that the heroes lost
against goes back to the bottom of the stack.

The cards carry no number; the numbering used here is only a handle so that the
code, the tests and GAME_RULES.md talk about the same card.
"""

from __future__ import annotations

import random
from dataclasses import dataclass
from typing import Callable

from .data import BREW_USES, DRAGON_WILLPOWER_GAIN, MAX_HERO_WILLPOWER
from .heroes import Hero

#: Number of cards -- the dragon's lives.
DRAGON_CARD_COUNT = 5

#: Willpower a hero is raised to by card 3.
CARD3_DRAW_WILLPOWER = 14
CARD3_LOSE_WILLPOWER = 10
#: Brews card 3 refills at most.
CARD3_MAX_BREWS = 2


@dataclass
class CardContext:
    """Everything a card effect needs: the heroes it applies to and the dice."""

    #: The heroes that took part in the round and are still standing.
    heroes: list[Hero]
    rng: random.Random
    #: Number of players, for the cards whose effect depends on it.
    players: int


# -- helpers ---------------------------------------------------------------
def _without_wizard(heroes: list[Hero]) -> list[Hero]:
    """The wizard is never the one to be handed willpower points."""
    others = [hero for hero in heroes if hero.template.key != "wizard"]
    return others or list(heroes)


def _lowest_willpower(
    heroes: list[Hero], rng: random.Random, minimum: int = 1
) -> Hero | None:
    """One of the heroes with the least willpower, ties broken at random."""
    pool = [hero for hero in heroes if hero.willpower >= minimum]
    if not pool:
        return None
    least = min(hero.willpower for hero in pool)
    tied = [hero for hero in pool if hero.willpower == least]
    return tied[0] if len(tied) == 1 else rng.choice(tied)


def _gain_willpower(hero: Hero, amount: int) -> int:
    """Willpower points actually gained -- the track ends at 20."""
    gained = min(amount, MAX_HERO_WILLPOWER - hero.willpower)
    hero.willpower += max(0, gained)
    return max(0, gained)


def _raise_willpower_to(heroes: list[Hero], rng: random.Random, target: int) -> str:
    """A hero below `target` willpower points is raised to `target`."""
    below = [hero for hero in _without_wizard(heroes) if hero.willpower < target]
    hero = _lowest_willpower(below, rng)
    if hero is None:
        return f"no hero below {target} willpower"
    hero.willpower = target
    return f"{hero.name} goes up to {target} willpower"


def _lose_strength_total(heroes: list[Hero], total: int) -> str:
    """Take `total` strength points off the group, always from the strongest.

    One point at a time, so a single strongest hero pays all of it while two
    equally strong heroes end up sharing it.  The strength track starts at 1, so
    a hero is never taken below one strength point.
    """
    losses: dict[str, int] = {}
    for _ in range(total):
        pool = [hero for hero in heroes if hero.strength > 1]
        if not pool:
            break
        strongest = max(hero.total_strength for hero in pool)
        victim = next(hero for hero in pool if hero.total_strength == strongest)
        victim.strength -= 1
        losses[victim.name] = losses.get(victim.name, 0) + 1
    if not losses:
        return "no strength points left to lose"
    return ", ".join(f"{name} loses {count} strength" for name, count in losses.items())


def _lose_willpower_total(heroes: list[Hero], total: int) -> str:
    """Spread `total` willpower points over the group, always the highest first.

    Used as the fall-back when no single hero can pay the full price alone.  No
    hero is taken below one willpower point.
    """
    losses: dict[str, int] = {}
    for _ in range(total):
        pool = [hero for hero in heroes if hero.willpower > 1]
        if not pool:
            break
        most = max(hero.willpower for hero in pool)
        victim = next(hero for hero in pool if hero.willpower == most)
        victim.willpower -= 1
        losses[victim.name] = losses.get(victim.name, 0) + 1
    if not losses:
        return "no willpower points left to lose"
    return ", ".join(f"{name} loses {count} willpower" for name, count in losses.items())


def _lose_willpower_single(
    heroes: list[Hero], rng: random.Random, single: int, spread: int
) -> str:
    """One hero pays `single` willpower points, or the group pays `spread`.

    The hero chosen is the one with the least willpower who can still pay
    without being knocked out; if there is none, the group option is used.
    """
    hero = _lowest_willpower(heroes, rng, minimum=single + 1)
    if hero is None:
        return _lose_willpower_total(heroes, spread)
    hero.willpower -= single
    return f"{hero.name} loses {single} willpower"


# -- the cards -------------------------------------------------------------
def _card1_win(context: CardContext) -> str:
    return _lose_strength_total(context.heroes, 2)


def _card1_draw(context: CardContext) -> str:
    amount = DRAGON_WILLPOWER_GAIN.get(context.players, DRAGON_WILLPOWER_GAIN[2])
    hero = _lowest_willpower(_without_wizard(context.heroes), context.rng)
    if hero is None:
        return "nobody left to heal"
    gained = _gain_willpower(hero, amount)
    return f"{hero.name} gains {gained} willpower"


def _card2_win(context: CardContext) -> str:
    return _lose_willpower_single(context.heroes, context.rng, single=4, spread=6)


def _card2_draw(context: CardContext) -> str:
    return _lose_strength_total(context.heroes, 2)


def _card3_win(context: CardContext) -> str:
    """Up to two half-filled witch's brews are refilled."""
    half_filled = [
        hero
        for hero in context.heroes
        if "brew" in hero.items and 0 < hero.brews_left < BREW_USES
    ]
    if not half_filled:
        return "no half-filled witch's brew"
    if len(half_filled) > CARD3_MAX_BREWS:
        half_filled = context.rng.sample(half_filled, CARD3_MAX_BREWS)
    for hero in half_filled:
        hero.brews_left = BREW_USES
    return "witch's brew refilled for " + ", ".join(hero.name for hero in half_filled)


def _card3_draw(context: CardContext) -> str:
    return _raise_willpower_to(context.heroes, context.rng, CARD3_DRAW_WILLPOWER)


def _card3_lose(context: CardContext) -> str:
    return _raise_willpower_to(context.heroes, context.rng, CARD3_LOSE_WILLPOWER)


def _nothing(context: CardContext) -> str:
    return "nothing happens"


def _card5_win(context: CardContext) -> str:
    return _lose_willpower_single(context.heroes, context.rng, single=3, spread=5)


def _card5_draw(context: CardContext) -> str:
    return _lose_strength_total(context.heroes, 1)


def _card5_lose(context: CardContext) -> str:
    return _lose_strength_total(context.heroes, 2)


Effect = Callable[[CardContext], str]


@dataclass(frozen=True)
class DragonCard:
    """One of the dragon's five cards, with its three sections."""

    number: int
    name: str
    win: Effect
    draw: Effect
    lose: Effect

    def effect_for(self, outcome: str) -> Effect:
        return {"win": self.win, "draw": self.draw, "lose": self.lose}[outcome]


#: The five cards.  Draw and loss are identical on every card except card 3 and
#: card 5, where the loss section is the harsher variant of the draw.
DRAGON_CARDS: tuple[DragonCard, ...] = (
    DragonCard(1, "strength of the group", win=_card1_win, draw=_card1_draw, lose=_card1_draw),
    DragonCard(2, "willpower toll", win=_card2_win, draw=_card2_draw, lose=_card2_draw),
    DragonCard(3, "witch's brew", win=_card3_win, draw=_card3_draw, lose=_card3_lose),
    DragonCard(4, "no effect", win=_nothing, draw=_nothing, lose=_nothing),
    DragonCard(5, "blood toll", win=_card5_win, draw=_card5_draw, lose=_card5_lose),
)


class DragonDeck:
    """The shuffled stack of dragon cards, one card per life."""

    def __init__(self, rng: random.Random, players: int, size: int = DRAGON_CARD_COUNT):
        self.players = players
        #: Used to shuffle the stack and to break the ties inside the effects.
        self.rng = rng
        cards: list[DragonCard] = []
        while len(cards) < size:
            batch = list(DRAGON_CARDS)
            rng.shuffle(batch)
            cards += batch
        self.cards = cards[:size]

    def __len__(self) -> int:
        return len(self.cards)

    def resolve(self, outcome: str, heroes: list[Hero]) -> tuple[DragonCard | None, str]:
        """Turn over the top card and carry out the section for `outcome`.

        A card the heroes won against is removed (the dragon loses that life);
        after a draw or a lost round the card goes to the bottom of the stack.
        """
        if not self.cards:
            return None, ""
        card = self.cards.pop(0)
        context = CardContext(
            heroes=[hero for hero in heroes if hero.willpower > 0],
            rng=self.rng,
            players=self.players,
        )
        description = card.effect_for(outcome)(context)
        if outcome != "win":
            self.cards.append(card)
        return card, description
