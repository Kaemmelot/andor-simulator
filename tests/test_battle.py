import unittest

from andor_sim.battle import ItemPolicy, Outcome, battle_round, flip_gain, simulate_battle
from andor_sim.creatures import Creature
from andor_sim.heroes import Hero

from .support import ScriptedRandom


class BattleRoundTest(unittest.TestCase):
    def test_solo_round_damages_the_creature(self):
        hero = Hero("warrior", strength=5, willpower=9)
        gor = Creature("gor")
        # Hero rolls 4, 3, 3 -> 4 + 5 = 9; gor rolls 2, 1 -> 2 + 2 = 4.
        result = battle_round([hero], gor, ScriptedRandom([4, 3, 3, 2, 1]), ItemPolicy.NEVER)
        self.assertEqual((result.heroes_value, result.creature_value), (9, 4))
        self.assertEqual(gor.willpower, 4 - 5)
        self.assertEqual(hero.willpower, 9)
        self.assertEqual(hero.hours_used, 1)

    def test_a_draw_does_nothing(self):
        hero = Hero("warrior", strength=5, willpower=9)
        gor = Creature("gor")
        # Hero 2 + 5 = 7; gor 5, 1 -> 5 + 2 = 7.
        result = battle_round([hero], gor, ScriptedRandom([2, 1, 1, 5, 1]), ItemPolicy.NEVER)
        self.assertEqual(result.heroes_value, result.creature_value)
        self.assertEqual((hero.willpower, gor.willpower), (9, 4))

    def test_every_hero_loses_the_full_difference(self):
        heroes = [
            Hero("warrior", strength=1, willpower=9),
            Hero("dwarf", strength=1, willpower=9),
        ]
        troll = Creature("troll")
        # Heroes: strengths 2 + warrior (3 dice) 1 + dwarf (2 dice) 1 -> 4.
        # Troll: 2, 2, 2 -> 6 + 14 = 20.  Difference 16 for *each* hero.
        rng = ScriptedRandom([1, 1, 1, 1, 1, 2, 2, 2])
        result = battle_round(heroes, troll, rng, ItemPolicy.NEVER)
        self.assertEqual((result.heroes_value, result.creature_value), (4, 20))
        self.assertEqual([hero.willpower for hero in heroes], [-7, -7])

    def test_collective_battle_example_from_the_rulebook(self):
        # Dwarf (3 dice) rolls 5 and doubles it with half a witch's brew,
        # the wizard rolls 4 and adds 3 with a medicinal herb, the archer
        # rolls 5; the strength points add up to 7 -> battle value 29.
        dwarf = Hero("dwarf", strength=3, willpower=14, items=("brew",))
        wizard = Hero("wizard", strength=2, willpower=9, items=("herb",))
        archer = Hero("archer", strength=2, willpower=10)
        skral = Creature("skral")
        rng = ScriptedRandom([5, 4, 3, 4, 5, 5, 5])
        result = battle_round([dwarf, wizard, archer], skral, rng, ItemPolicy.ALWAYS)
        self.assertEqual(result.heroes_value, 29)
        # The skral rolls two 5s -> 10 + 6 strength = 16.
        self.assertEqual(result.creature_value, 16)
        self.assertEqual(result.damage_to_creature, 13)
        self.assertLessEqual(skral.willpower, 0)

    def test_helm_and_brew_cannot_be_combined(self):
        hero = Hero("warrior", strength=1, willpower=9, items=("helm", "brew"))
        gor = Creature("gor")
        # 3, 3, 5: the helm gives 6, but the brew doubles the single 5 to 10.
        rng = ScriptedRandom([3, 3, 5, 1, 1])
        result = battle_round([hero], gor, rng, ItemPolicy.ALWAYS)
        roll = result.rolls[0]
        self.assertEqual(roll.value, 10)
        self.assertFalse(roll.helm_used)
        self.assertEqual(roll.items_used, ["brew"])

    def test_the_brew_does_not_double_the_herb(self):
        hero = Hero("wizard", strength=1, willpower=9, items=("brew", "herb"))
        gor = Creature("gor")
        rng = ScriptedRandom([2, 1, 1])
        result = battle_round([hero], gor, rng, ItemPolicy.ALWAYS)
        roll = result.rolls[0]
        # The wizard flips the 2 to a 5, the brew doubles it, the herb adds 3.
        self.assertEqual(roll.dice, [5])
        self.assertEqual(roll.value, 5 * 2 + 3)

    def test_each_token_is_used_at_most_once_per_round(self):
        hero = Hero("warrior", strength=1, willpower=9, items=("brew", "herb"))
        gor = Creature("gor")
        battle_round([hero], gor, ScriptedRandom([1, 1, 1, 1, 1]), ItemPolicy.ALWAYS)
        self.assertEqual((hero.brews_left, hero.herbs_left), (1, 1))
        battle_round([hero], gor, ScriptedRandom([1, 1, 1, 1, 1]), ItemPolicy.ALWAYS)
        self.assertEqual((hero.brews_left, hero.herbs_left), (0, 0))

    def test_auto_policy_saves_items_when_the_roll_is_good_enough(self):
        hero = Hero("warrior", strength=6, willpower=9, items=("brew", "herb"))
        gor = Creature("gor")
        result = battle_round([hero], gor, ScriptedRandom([6, 2, 2, 1, 1]), ItemPolicy.AUTO)
        self.assertEqual(result.rolls[0].items_used, [])
        self.assertEqual((hero.brews_left, hero.herbs_left), (2, 2))

    def test_auto_policy_spends_items_on_a_weak_roll(self):
        hero = Hero("warrior", strength=1, willpower=9, items=("brew", "herb"))
        troll = Creature("troll")
        result = battle_round([hero], troll, ScriptedRandom([2, 1, 1, 1, 1, 1]), ItemPolicy.AUTO)
        self.assertEqual(sorted(result.rolls[0].items_used), ["brew", "herb"])
        self.assertEqual(result.heroes_value, 1 + 2 * 2 + 3)

    def test_a_shield_prevents_the_willpower_loss_of_one_round(self):
        hero = Hero("warrior", strength=1, willpower=20, items=("shield",))
        troll = Creature("troll")
        rng = ScriptedRandom([1, 1, 1, 1, 6, 6, 6])
        result = battle_round([hero], troll, rng, ItemPolicy.NEVER)
        self.assertGreater(result.damage_to_heroes, 5)
        self.assertEqual(result.shielded, ["Warrior"])
        self.assertEqual((hero.willpower, hero.shields_left), (20, 1))

    def test_the_dragon_loses_one_life_per_lost_round(self):
        heroes = [Hero("warrior", strength=40, willpower=20)]
        dragon = Creature("dragon", strength=20)
        rng = ScriptedRandom([6, 6, 6, 6, 6, 6, 6])
        result = battle_round(heroes, dragon, rng, ItemPolicy.NEVER)
        self.assertGreater(result.heroes_value, result.creature_value)
        self.assertEqual(result.damage_to_creature, 1)
        self.assertEqual(dragon.willpower, 4)


class WizardFlipTest(unittest.TestCase):
    def test_the_wizard_flips_his_own_die_when_nothing_better_follows(self):
        wizard = Hero("wizard", strength=1, willpower=9)
        result = battle_round([wizard], Creature("gor"), ScriptedRandom([2, 1, 1]), ItemPolicy.NEVER)
        self.assertTrue(result.rolls[0].flipped)
        self.assertEqual(result.rolls[0].dice, [5])

    def test_the_wizard_waits_for_a_companion_with_better_prospects(self):
        # He has to decide immediately, so he compares his own small gain
        # against what the heroes still to roll are expected to offer.
        wizard = Hero("wizard", strength=1, willpower=9)
        warrior = Hero("warrior", strength=1, willpower=9, items=("helm",))
        rng = ScriptedRandom([3, 2, 2, 5, 1, 1])
        result = battle_round([wizard, warrior], Creature("gor"), rng, ItemPolicy.NEVER)
        wizard_roll, warrior_roll = result.rolls
        self.assertFalse(wizard_roll.flipped)
        self.assertEqual(wizard_roll.value, 3)
        # 2, 2, 5 -> flipping a 2 to a 5 gives 5 + 5 = 10 with the helm.
        self.assertTrue(warrior_roll.flipped)
        self.assertEqual(warrior_roll.value, 10)

    def test_flip_gain_is_zero_for_a_good_roll(self):
        hero = Hero("warrior", willpower=9)
        roll = hero.roll(ScriptedRandom([6, 5, 4]))
        self.assertEqual(flip_gain(roll)[0], 0)


class BattleTest(unittest.TestCase):
    def test_hero_wins_and_creature_is_dead(self):
        hero = Hero("warrior", strength=20, willpower=9)
        result = simulate_battle([hero], Creature("gor"), ScriptedRandom([1, 1, 1, 1, 1]))
        self.assertIs(result.outcome, Outcome.WIN)
        self.assertEqual(result.rounds, 1)
        self.assertTrue(result.won)

    def test_heroes_defeated(self):
        hero = Hero("dwarf", strength=1, willpower=2)
        result = simulate_battle([hero], Creature("troll"), ScriptedRandom([1, 6, 6, 6]))
        self.assertIs(result.outcome, Outcome.HEROES_DEFEATED)
        self.assertTrue(hero.knocked_out)

    def test_running_out_of_hours_ends_the_fight(self):
        hero = Hero("warrior", strength=3, willpower=20, hours=2, overtime=0)
        creature = Creature("gor", willpower=20)
        rng = ScriptedRandom([2, 2, 2, 2, 1, 1, 1] * 2)
        result = simulate_battle([hero], creature, rng, ItemPolicy.NEVER)
        self.assertIs(result.outcome, Outcome.WITHDRAWN)
        self.assertEqual(result.rounds, 2)
        self.assertTrue(hero.alive)
        self.assertFalse(hero.knocked_out)

    def test_a_hero_stops_at_his_retreat_threshold(self):
        hero = Hero("warrior", strength=1, willpower=9, retreat_at=8)
        # A gor with 20 willpower points is in the top row and rolls 3 dice.
        creature = Creature("gor", willpower=20)
        # One lost round takes him to 7 willpower, below his threshold.
        rng = ScriptedRandom([1, 1, 1, 2, 1, 1])
        result = simulate_battle([hero], creature, rng, ItemPolicy.NEVER)
        self.assertIs(result.outcome, Outcome.WITHDRAWN)
        self.assertEqual(result.rounds, 1)
        self.assertTrue(hero.retired)
        self.assertFalse(hero.knocked_out)

    def test_remaining_heroes_fight_on_after_a_knock_out(self):
        weak = Hero("dwarf", strength=1, willpower=1)
        strong = Hero("warrior", strength=10, willpower=30)
        gor = Creature("gor")
        # Round 1: heroes 11 + 1 + 1 = 13 vs gor 6 + 6 + 2 = 14, so both lose
        # 1 willpower and the dwarf is knocked out.
        # Round 2: the warrior alone (10 + 6 = 16 vs 4) finishes the gor off.
        rng = ScriptedRandom([1, 1, 1, 1, 1, 6, 6] + [6, 1, 1, 1, 1, 1])
        result = simulate_battle([weak, strong], gor, rng, ItemPolicy.NEVER)
        self.assertIs(result.outcome, Outcome.WIN)
        self.assertEqual(result.rounds, 2)
        self.assertTrue(weak.knocked_out)
        self.assertFalse(strong.knocked_out)

    def test_the_dragon_needs_five_won_rounds(self):
        hero = Hero("warrior", strength=40, willpower=20)
        dragon = Creature("dragon", strength=20, use_cards=False)
        rng = ScriptedRandom([6, 6, 6, 6, 6, 6, 6] * 5)
        result = simulate_battle([hero], dragon, rng, ItemPolicy.NEVER)
        self.assertIs(result.outcome, Outcome.WIN)
        self.assertEqual(result.rounds, 5)


if __name__ == "__main__":
    unittest.main()
