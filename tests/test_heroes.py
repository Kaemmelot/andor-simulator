import unittest

from andor_sim.data import OVERTIME_WILLPOWER_COST
from andor_sim.dice import BLACK_DIE, D6
from andor_sim.heroes import Hero

from .support import ScriptedRandom


class HeroDiceTest(unittest.TestCase):
    def test_dice_follow_the_willpower_rows(self):
        # Every hero gains a die at 7 and at 14 willpower points.
        for hero, expected in [
            ("warrior", (2, 3, 4)),
            ("archer", (3, 4, 5)),
            ("dwarf", (1, 2, 3)),
            ("wizard", (1, 1, 1)),
        ]:
            for willpower, count in zip((6, 7, 14), expected):
                self.assertEqual(Hero(hero, willpower=willpower).dice_count, count, hero)

    def test_rune_stones_replace_the_hero_dice(self):
        hero = Hero("warrior", willpower=14, items=("runestones",))
        self.assertEqual(hero.dice_count, 1)
        self.assertIs(hero.die, BLACK_DIE)
        # The hero may also fight with his own dice instead.
        hero.use_black_die = False
        self.assertEqual(hero.dice_count, 4)
        self.assertIs(hero.die, D6)

    def test_allies_add_four_strength_points_each(self):
        self.assertEqual(Hero("dwarf", strength=3).total_strength, 3)
        self.assertEqual(Hero("dwarf", strength=3, prince=True).total_strength, 7)
        self.assertEqual(
            Hero("dwarf", strength=3, prince=True, shield_dwarves=True).total_strength, 11
        )


class HeroRollTest(unittest.TestCase):
    def test_battle_value_example_from_the_rulebook(self):
        # Warrior with 9 willpower rolls 3 dice (4, 3, 3) and has 5 strength.
        hero = Hero("warrior", strength=5, willpower=9)
        roll = hero.roll(ScriptedRandom([4, 3, 3]))
        self.assertEqual(roll.value + hero.total_strength, 9)
        self.assertFalse(roll.helm_used)

    def test_helm_lets_the_hero_add_identical_dice(self):
        hero = Hero("warrior", strength=5, willpower=9, items=("helm",))
        roll = hero.roll(ScriptedRandom([4, 3, 3]))
        self.assertEqual(roll.value + hero.total_strength, 11)
        self.assertTrue(roll.helm_used)

    def test_archer_stops_at_the_expected_value_of_his_die(self):
        archer = Hero("archer", willpower=10)  # 4 dice, threshold 3.5
        self.assertEqual(archer.dice_count, 4)
        self.assertEqual(archer.roll(ScriptedRandom([4, 1, 1, 1])).dice, [4])
        # Below the expected value he rolls on; the last die has to be kept.
        self.assertEqual(archer.roll(ScriptedRandom([3, 2, 1, 1])).dice, [1])

    def test_archer_expected_value(self):
        self.assertAlmostEqual(Hero("archer", willpower=14).expected_value, 4.906, places=3)


class HeroTimeTest(unittest.TestCase):
    def test_seven_hours_then_overtime_at_two_willpower_each(self):
        hero = Hero("warrior", willpower=9)
        self.assertEqual((hero.hours, hero.overtime), (7, 3))
        for _ in range(7):
            self.assertTrue(hero.can_fight)
            hero.spend_hour()
        self.assertEqual(hero.willpower, 9)
        self.assertTrue(hero.in_overtime)
        hero.spend_hour()
        self.assertEqual(hero.willpower, 9 - OVERTIME_WILLPOWER_COST)

    def test_overtime_may_not_take_a_hero_to_zero(self):
        hero = Hero("warrior", willpower=2, hours=0)
        self.assertFalse(hero.can_fight)  # 2 - 2 = 0 is not allowed
        hero = Hero("warrior", willpower=3, hours=0)
        self.assertTrue(hero.can_fight)

    def test_overtime_is_limited_to_three_hours(self):
        hero = Hero("warrior", willpower=20, hours=1, overtime=3)
        for _ in range(4):
            self.assertTrue(hero.can_fight)
            hero.spend_hour()
        self.assertFalse(hero.can_fight)
        self.assertEqual(hero.willpower, 20 - 3 * OVERTIME_WILLPOWER_COST)

    def test_a_hero_can_stop_before_the_next_round(self):
        hero = Hero("warrior", willpower=6, retreat_at=6)
        self.assertFalse(hero.can_fight)
        self.assertTrue(Hero("warrior", willpower=7, retreat_at=6).can_fight)


class HeroStateTest(unittest.TestCase):
    def test_knock_out_costs_a_strength_point_and_gives_three_willpower(self):
        hero = Hero("dwarf", strength=4, willpower=2)
        hero.take_damage(5)
        self.assertFalse(hero.alive)
        hero.knock_out()
        self.assertEqual((hero.strength, hero.willpower), (3, 3))
        self.assertTrue(hero.retired)
        self.assertFalse(hero.can_fight)

    def test_strength_never_drops_below_one(self):
        hero = Hero("dwarf", strength=1, willpower=1)
        hero.take_damage(3)
        hero.knock_out()
        self.assertEqual(hero.strength, 1)

    def test_shield_prevents_a_knock_out(self):
        hero = Hero("warrior", willpower=4, items=("shield",))
        self.assertEqual(hero.shields_left, 2)
        self.assertTrue(hero.take_damage(9))  # would be fatal -> shield
        self.assertEqual((hero.willpower, hero.shields_left), (4, 1))

    def test_shield_is_saved_for_a_hit_that_hurts(self):
        hero = Hero("warrior", willpower=20, items=("shield",))
        hero.shield_threshold = 5
        self.assertFalse(hero.take_damage(2))
        self.assertEqual((hero.willpower, hero.shields_left), (18, 2))
        self.assertTrue(hero.take_damage(5))
        self.assertEqual((hero.willpower, hero.shields_left), (18, 1))

    def test_a_hero_may_start_a_fight_with_one_shield_use_left(self):
        hero = Hero("warrior", willpower=20, items=("shield",), shield_uses=1)
        self.assertTrue(hero.take_damage(9))
        self.assertFalse(hero.take_damage(9))
        self.assertEqual(hero.willpower, 11)

    def test_copy_is_independent(self):
        hero = Hero("warrior", strength=3, willpower=9, items=("brew", "shield"))
        clone = hero.copy()
        clone.take_damage(4)
        clone.brews_left = 0
        self.assertEqual(hero.willpower, 9)
        self.assertEqual(hero.brews_left, 2)
        self.assertEqual(hero.shields_left, 2)


if __name__ == "__main__":
    unittest.main()
