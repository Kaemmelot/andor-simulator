"""The five dragon cards of Legend 5."""

from __future__ import annotations

import random
import unittest

from andor_sim.battle import ItemPolicy, battle_round
from andor_sim.creatures import Creature
from andor_sim.dragon import DRAGON_CARDS, CardContext, DragonDeck
from andor_sim.heroes import Hero

from .support import ScriptedRandom

CARD1, CARD2, CARD3, CARD4, CARD5 = DRAGON_CARDS


def context(heroes, players=2, seed=0):
    return CardContext(heroes=heroes, rng=random.Random(seed), players=players)


class DeckTest(unittest.TestCase):
    def test_the_deck_holds_one_card_per_life(self):
        deck = DragonDeck(random.Random(1), players=2)
        self.assertEqual(len(deck), 5)
        self.assertEqual({card.number for card in deck.cards}, {1, 2, 3, 4, 5})

    def test_a_won_card_is_removed_and_the_others_go_to_the_bottom(self):
        deck = DragonDeck(random.Random(1), players=2)
        order = list(deck.cards)
        heroes = [Hero("warrior", strength=8, willpower=15)]

        card, _ = deck.resolve("draw", heroes)
        self.assertIs(card, order[0])
        self.assertEqual(deck.cards, order[1:] + order[:1])

        card, _ = deck.resolve("win", heroes)
        self.assertIs(card, order[1])
        self.assertEqual(len(deck), 4)
        self.assertNotIn(order[1], deck.cards)

    def test_the_stack_is_shuffled_per_fight(self):
        orders = {
            tuple(card.number for card in DragonDeck(random.Random(seed), 2).cards)
            for seed in range(30)
        }
        self.assertGreater(len(orders), 1)


class Card1Test(unittest.TestCase):
    def test_win_takes_two_strength_from_the_single_strongest_hero(self):
        strong = Hero("warrior", strength=8, willpower=12)
        weak = Hero("dwarf", strength=5, willpower=12)
        CARD1.win(context([strong, weak]))
        self.assertEqual((strong.strength, weak.strength), (6, 5))

    def test_win_splits_between_two_equally_strong_heroes(self):
        first = Hero("warrior", strength=8, willpower=12)
        second = Hero("dwarf", strength=8, willpower=12)
        CARD1.win(context([first, second]))
        self.assertEqual((first.strength, second.strength), (7, 7))

    def test_win_counts_prince_thorald_towards_the_strength(self):
        plain = Hero("warrior", strength=8, willpower=12)
        escorted = Hero("dwarf", strength=6, willpower=12, prince=True)  # 6 + 4 = 10
        CARD1.win(context([plain, escorted]))
        self.assertEqual((plain.strength, escorted.strength), (8, 4))

    def test_win_never_takes_a_hero_below_one_strength(self):
        hero = Hero("warrior", strength=1, willpower=12)
        CARD1.win(context([hero]))
        self.assertEqual(hero.strength, 1)

    def test_draw_gives_the_group_willpower_by_player_count(self):
        for players, gain in ((2, 4), (3, 3), (4, 2)):
            with self.subTest(players=players):
                hero = Hero("warrior", strength=8, willpower=10)
                CARD1.draw(context([hero], players=players))
                self.assertEqual(hero.willpower, 10 + gain)

    def test_draw_and_loss_are_the_same_section(self):
        self.assertIs(CARD1.draw, CARD1.lose)

    def test_draw_skips_the_wizard_and_takes_the_weakest_of_the_rest(self):
        wizard = Hero("wizard", strength=4, willpower=3)
        warrior = Hero("warrior", strength=8, willpower=9)
        archer = Hero("archer", strength=8, willpower=5)
        CARD1.draw(context([wizard, warrior, archer]))
        self.assertEqual(wizard.willpower, 3)
        self.assertEqual(warrior.willpower, 9)
        self.assertEqual(archer.willpower, 9)

    def test_draw_stops_at_the_end_of_the_willpower_track(self):
        hero = Hero("warrior", strength=8, willpower=18)
        CARD1.draw(context([hero]))
        self.assertEqual(hero.willpower, 20)


class Card2Test(unittest.TestCase):
    def test_win_takes_four_willpower_from_the_weakest_hero_who_can_pay(self):
        weak = Hero("warrior", strength=8, willpower=4)  # would be knocked out
        payer = Hero("dwarf", strength=8, willpower=6)
        rich = Hero("archer", strength=8, willpower=15)
        CARD2.win(context([weak, payer, rich]))
        self.assertEqual((weak.willpower, payer.willpower, rich.willpower), (4, 2, 15))

    def test_win_falls_back_to_six_willpower_off_the_whole_group(self):
        first = Hero("warrior", strength=8, willpower=4)
        second = Hero("dwarf", strength=8, willpower=4)
        CARD2.win(context([first, second]))
        self.assertEqual(first.willpower + second.willpower, 2)
        self.assertEqual({first.willpower, second.willpower}, {1})

    def test_draw_takes_two_strength_off_the_group(self):
        strong = Hero("warrior", strength=9, willpower=12)
        weak = Hero("dwarf", strength=4, willpower=12)
        CARD2.draw(context([strong, weak]))
        self.assertEqual((strong.strength, weak.strength), (7, 4))

    def test_draw_and_loss_are_the_same_section(self):
        self.assertIs(CARD2.draw, CARD2.lose)


class Card3Test(unittest.TestCase):
    def test_win_refills_at_most_two_half_filled_brews(self):
        heroes = [
            Hero(name, willpower=12, items=("brew",))
            for name in ("warrior", "dwarf", "archer")
        ]
        for hero in heroes:
            hero.brews_left = 1
        CARD3.win(context(heroes))
        self.assertEqual(sorted(hero.brews_left for hero in heroes), [1, 2, 2])

    def test_win_leaves_full_and_empty_brews_alone(self):
        full = Hero("warrior", willpower=12, items=("brew",))
        empty = Hero("dwarf", willpower=12, items=("brew",))
        empty.brews_left = 0
        CARD3.win(context([full, empty]))
        self.assertEqual((full.brews_left, empty.brews_left), (2, 0))

    def test_draw_raises_the_weakest_non_wizard_to_fourteen(self):
        wizard = Hero("wizard", willpower=2)
        warrior = Hero("warrior", willpower=5)
        archer = Hero("archer", willpower=16)
        CARD3.draw(context([wizard, warrior, archer]))
        self.assertEqual((wizard.willpower, warrior.willpower, archer.willpower), (2, 14, 16))

    def test_loss_raises_only_to_ten(self):
        hero = Hero("warrior", willpower=5)
        CARD3.lose(context([hero]))
        self.assertEqual(hero.willpower, 10)

    def test_a_hero_is_never_pushed_down_to_the_card_value(self):
        hero = Hero("warrior", willpower=15)
        CARD3.draw(context([hero]))
        self.assertEqual(hero.willpower, 15)


class Card4Test(unittest.TestCase):
    def test_the_card_does_nothing_at_all(self):
        hero = Hero("warrior", strength=8, willpower=12, items=("brew",))
        for section in (CARD4.win, CARD4.draw, CARD4.lose):
            section(context([hero]))
        self.assertEqual((hero.strength, hero.willpower, hero.brews_left), (8, 12, 2))


class Card5Test(unittest.TestCase):
    def test_win_takes_three_willpower_from_the_weakest_hero_above_three(self):
        too_weak = Hero("warrior", willpower=3)
        payer = Hero("dwarf", willpower=4)
        rich = Hero("archer", willpower=12)
        CARD5.win(context([too_weak, payer, rich]))
        self.assertEqual((too_weak.willpower, payer.willpower, rich.willpower), (3, 1, 12))

    def test_win_falls_back_to_five_willpower_off_the_whole_group(self):
        first = Hero("warrior", willpower=3)
        second = Hero("dwarf", willpower=3)
        CARD5.win(context([first, second]))
        self.assertEqual(sorted((first.willpower, second.willpower)), [1, 1])

    def test_draw_takes_one_strength_from_the_strongest_hero(self):
        strong = Hero("warrior", strength=7, willpower=12)
        weak = Hero("dwarf", strength=3, willpower=12)
        CARD5.draw(context([strong, weak]))
        self.assertEqual((strong.strength, weak.strength), (6, 3))

    def test_loss_takes_two_strength_and_splits_them_if_needed(self):
        strong = Hero("warrior", strength=2, willpower=12)
        weak = Hero("dwarf", strength=2, willpower=12)
        CARD5.lose(context([strong, weak]))
        self.assertEqual((strong.strength, weak.strength), (1, 1))


class CardsInBattleTest(unittest.TestCase):
    def test_the_card_is_played_after_the_round_is_settled(self):
        hero = Hero("warrior", strength=40, willpower=20)
        dragon = Creature("dragon", strength=20)
        deck = DragonDeck(random.Random(0), players=2)
        deck.cards = [CARD1, CARD2, CARD3, CARD4, CARD5]
        # 40 + 6 beats 20 + 12: the heroes win the round and card 1 is played.
        rng = ScriptedRandom([6, 6, 6, 6, 12, 12, 6])
        result = battle_round([hero], dragon, rng, ItemPolicy.NEVER, deck)
        self.assertEqual(result.damage_to_creature, 1)
        self.assertEqual(result.card, "1")
        self.assertEqual(hero.strength, 38)
        self.assertEqual(len(deck), 4)

    def test_a_knocked_out_hero_is_no_longer_part_of_the_group(self):
        # The dragon's hit takes the warrior to 0; the card that follows must
        # not hand him willpower points any more.
        doomed = Hero("warrior", strength=1, willpower=6)  # 2 dice
        survivor = Hero("dwarf", strength=1, willpower=20)  # 3 dice
        dragon = Creature("dragon", strength=10)
        deck = DragonDeck(random.Random(0), players=2)
        deck.cards = [CARD1]
        # heroes 2 + 1 + 1 = 4 against 10 + 12 = 22, so each of them loses 18.
        rng = ScriptedRandom([1, 1, 1, 1, 1, 6, 8, 12])
        battle_round([doomed, survivor], dragon, rng, ItemPolicy.NEVER, deck)
        self.assertEqual(doomed.willpower, 6 - 18)
        # Card 1 hands its 4 willpower points to the survivor, not to the
        # hero who has just gone down.
        self.assertEqual(survivor.willpower, 20 - 18 + 4)

    def test_cards_can_be_switched_off(self):
        hero = Hero("warrior", strength=40, willpower=20)
        dragon = Creature("dragon", strength=20, use_cards=False)
        rng = ScriptedRandom([6, 6, 6, 6, 12, 12, 6])
        result = battle_round([hero], dragon, rng, ItemPolicy.NEVER, None)
        self.assertEqual(result.card, "")
        self.assertEqual(hero.strength, 40)


if __name__ == "__main__":
    unittest.main()
