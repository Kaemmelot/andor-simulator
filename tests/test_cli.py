import argparse
import contextlib
import io
import unittest

from andor_sim.cli import apply_legend_table, main, parse_creature, parse_hero
from andor_sim.dice import BLACK_DIE


class ParsingTest(unittest.TestCase):
    def test_hero_defaults(self):
        hero = parse_hero("warrior")
        self.assertEqual((hero.strength, hero.willpower, hero.items), (1, 7, ()))
        self.assertEqual((hero.hours, hero.overtime), (7, 3))
        self.assertEqual(hero.dice_count, 3)

    def test_hero_options(self):
        hero = parse_hero("dwarf,str=4,wp=15,items=helm+brew,hours=5,overtime=0,retreat=4")
        self.assertEqual((hero.strength, hero.willpower), (4, 15))
        self.assertEqual((hero.hours, hero.overtime, hero.retreat_at), (5, 0, 4))
        self.assertEqual(hero.items, ("helm", "brew"))
        self.assertEqual(hero.dice_count, 3)
        self.assertEqual((hero.brews_left, hero.herbs_left), (2, 0))

    def test_allies_are_flags(self):
        hero = parse_hero("dwarf,str=3,prince,dwarves")
        self.assertTrue(hero.prince)
        self.assertTrue(hero.shield_dwarves)
        self.assertEqual(hero.total_strength, 11)

    def test_a_shield_may_have_one_use_left(self):
        self.assertEqual(parse_hero("warrior,items=shield").shields_left, 2)
        hero = parse_hero("warrior,shield=1")
        self.assertEqual(hero.shields_left, 1)
        self.assertIn("shield", hero.items)

    def test_rune_stones_switch_to_the_black_die(self):
        hero = parse_hero("wizard,items=runestones")
        self.assertIs(hero.die, BLACK_DIE)

    def test_the_archer_and_the_wizard_cannot_use_a_helm(self):
        for spec in ["archer,items=helm", "wizard,items=helm"]:
            with self.assertRaises(argparse.ArgumentTypeError, msg=spec):
                parse_hero(spec)

    def test_strength_beyond_the_hero_board_is_refused(self):
        parse_hero("warrior,str=14")
        with self.assertRaises(argparse.ArgumentTypeError):
            parse_hero("warrior,str=15")
        # Allies still add their bonus on top of the maximum.
        self.assertEqual(parse_hero("warrior,str=14,prince,dwarves").total_strength, 22)

    def test_willpower_beyond_the_hero_board_is_refused(self):
        parse_hero("warrior,wp=20")
        for spec in ["warrior,wp=21", "warrior,wp=0"]:
            with self.assertRaises(argparse.ArgumentTypeError, msg=spec):
                parse_hero(spec)

    def test_creature_options(self):
        creature = parse_creature("troll,wp=15,dice=2")
        self.assertEqual(
            (creature.strength, creature.willpower, creature.dice_count), (14, 15, 2)
        )

    def test_creature_strength_must_exist_on_the_display(self):
        parse_creature("gor,str=20")
        with self.assertRaises(argparse.ArgumentTypeError):
            parse_creature("gor,str=21")

    def test_legend_tables(self):
        for players, difficulty, strength in [(2, "easy", 20), (3, "normal", 44), (4, "easy", 40)]:
            dragon = parse_creature("dragon")
            apply_legend_table(dragon, players, difficulty)
            self.assertEqual(dragon.strength, strength)
        for players, difficulty, strength in [(2, "easy", 10), (4, "normal", 40)]:
            skral = parse_creature("tower-skral")
            apply_legend_table(skral, players, difficulty)
            self.assertEqual(skral.strength, strength)
        # An explicit strength wins over the legend card.
        given = parse_creature("dragon,str=58")
        apply_legend_table(given, 2, "easy")
        self.assertEqual(given.strength, 58)

    def test_bad_specs(self):
        for spec in ["", "elf", "warrior,str", "warrior,items=sword", "warrior,foo=1"]:
            with self.assertRaises(argparse.ArgumentTypeError, msg=spec):
                parse_hero(spec)
        for spec in ["basilisk", "gor,hp=3"]:
            with self.assertRaises(argparse.ArgumentTypeError, msg=spec):
                parse_creature(spec)


class MainTest(unittest.TestCase):
    def run_cli(self, argv):
        buffer = io.StringIO()
        with contextlib.redirect_stdout(buffer):
            exit_code = main(argv)
        self.assertEqual(exit_code, 0)
        return buffer.getvalue()

    def test_solo_report(self):
        output = self.run_cli(
            ["--hero", "warrior,str=4,wp=10", "--creature", "gor", "--games", "200", "--seed", "1"]
        )
        self.assertIn("Successful fights:", output)
        self.assertIn("200 simulated fights (seed 1)", output)
        self.assertIn("Warrior", output)
        self.assertIn("Gor", output)

    def test_group_report_lists_every_hero(self):
        output = self.run_cli(
            [
                "--hero", "warrior,str=5,wp=12,items=helm",
                "--hero", "wizard,str=3,wp=9,items=herb",
                "--creature", "troll",
                "--games", "200", "--seed", "2", "--verbose",
            ]
        )
        self.assertIn("Heroes (in rolling order)", output)
        self.assertIn("Warrior", output)
        self.assertIn("Wizard", output)
        self.assertIn("knocked out", output)
        self.assertIn("Example fight:", output)

    def test_rune_stone_choice_is_reported(self):
        output = self.run_cli(
            ["--hero", "wizard,str=5,wp=10,items=runestones", "--creature", "skral",
             "--games", "200", "--seed", "1"]
        )
        self.assertIn("Rune stones", output)
        self.assertIn("probe:", output)

    def test_dragon_report_counts_lives(self):
        output = self.run_cli(
            ["--hero", "warrior,str=14,wp=20", "--hero", "archer,str=14,wp=20",
             "--creature", "dragon", "--players", "2", "--difficulty", "normal",
             "--games", "100", "--seed", "1"]
        )
        self.assertIn("lives", output)
        self.assertIn("strength 30", output)  # normal, 2 players

    def test_dragon_cards_show_up_in_the_example_fight(self):
        argv = ["--hero", "warrior,str=14,wp=20", "--hero", "archer,str=14,wp=20",
                "--creature", "dragon", "--players", "2", "--difficulty", "easy",
                "--games", "50", "--seed", "3", "--verbose"]
        self.assertIn("dragon card", self.run_cli(argv))
        self.assertNotIn("dragon card", self.run_cli(argv + ["--no-dragon-cards"]))

    def test_same_seed_gives_identical_output(self):
        argv = ["--creature", "skral", "--games", "300", "--seed", "5"]
        self.assertEqual(self.run_cli(argv), self.run_cli(argv))

    def test_items_policy_choice(self):
        output = self.run_cli(
            ["--hero", "dwarf,str=4,wp=9,items=brew", "--games", "100", "--seed", "1",
             "--items-policy", "never"]
        )
        self.assertIn("Successful fights:", output)

    def test_shield_threshold_option(self):
        output = self.run_cli(
            ["--hero", "warrior,str=4,wp=12,items=shield", "--creature", "skral",
             "--games", "200", "--seed", "1", "--shield-threshold", "1"]
        )
        self.assertIn("shields used", output)


if __name__ == "__main__":
    unittest.main()
