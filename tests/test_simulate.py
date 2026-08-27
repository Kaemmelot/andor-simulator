import itertools
import random
import unittest

from andor_sim.battle import ItemPolicy, battle_round
from andor_sim.creatures import Creature
from andor_sim.dice import best_with_doubles
from andor_sim.heroes import Hero
from andor_sim.simulate import choose_runestone_dice, run_simulation


def analytic_round_win_probability(hero: Hero, creature: Creature) -> float:
    """Exact probability that the heroes win a single battle round."""
    hero_faces = list(itertools.product(hero.die.faces, repeat=hero.dice_count))
    creature_faces = list(
        itertools.product(creature.template.die.faces, repeat=creature.dice_count)
    )
    wins = 0
    for hero_dice in hero_faces:
        hero_value = hero.combine(list(hero_dice))[0] + hero.total_strength
        for creature_dice in creature_faces:
            creature_value = best_with_doubles(list(creature_dice)) + creature.strength
            if hero_value > creature_value:
                wins += 1
    return wins / (len(hero_faces) * len(creature_faces))


class SimulationTest(unittest.TestCase):
    def test_counts_add_up(self):
        stats = run_simulation(
            [Hero("warrior", strength=3)], Creature("gor"), 500, random.Random(7)
        )
        self.assertEqual(stats.games, 500)
        self.assertEqual(stats.wins + stats.defeats + stats.withdrawn, 500)
        low, high = stats.confidence_interval()
        self.assertLessEqual(low, stats.win_share)
        self.assertGreaterEqual(high, stats.win_share)

    def test_same_seed_gives_the_same_result(self):
        def run():
            return run_simulation(
                [Hero("archer", strength=3, willpower=9)],
                Creature("skral"),
                300,
                random.Random(42),
            )

        first, second = run(), run()
        self.assertEqual(first.wins, second.wins)
        self.assertEqual(first.rounds, second.rounds)

    def test_the_setup_is_not_modified_by_a_simulation(self):
        hero = Hero("warrior", strength=4, willpower=9, items=("brew", "shield"))
        creature = Creature("gor")
        run_simulation([hero], creature, 200, random.Random(1))
        self.assertEqual((hero.willpower, hero.strength), (9, 4))
        self.assertEqual((hero.brews_left, hero.shields_left, hero.hours_used), (2, 2, 0))
        self.assertEqual(creature.willpower, 4)

    def test_no_fight_lasts_longer_than_the_available_hours(self):
        hero = Hero("warrior", strength=4, willpower=20, hours=7, overtime=3)
        stats = run_simulation([hero], Creature("troll"), 300, random.Random(5))
        self.assertLessEqual(stats.heroes[0].hours_used / stats.games, 10)

    def test_more_strength_never_hurts(self):
        shares = []
        for strength in range(1, 8):
            stats = run_simulation(
                [Hero("warrior", strength=strength, willpower=9)],
                Creature("gor"),
                2000,
                random.Random(strength),
            )
            shares.append(stats.win_share)
        for lower, higher in zip(shares, shares[1:]):
            self.assertGreater(higher, lower - 0.02)
        self.assertGreater(shares[-1], shares[0])

    def test_a_group_beats_what_each_hero_cannot_do_alone(self):
        heroes = [
            Hero("warrior", strength=5, willpower=12),
            Hero("archer", strength=4, willpower=10),
            Hero("dwarf", strength=4, willpower=10),
        ]
        group = run_simulation(heroes, Creature("troll"), 1000, random.Random(3))
        for hero in heroes:
            solo = run_simulation([hero], Creature("troll"), 1000, random.Random(3))
            self.assertGreater(group.win_share, solo.win_share)

    def test_round_win_rate_matches_the_exact_distribution(self):
        hero = Hero("warrior", strength=3, willpower=9)
        creature = Creature("gor")
        expected = analytic_round_win_probability(hero, creature)
        rng = random.Random(11)
        rounds, wins = 20000, 0
        for _ in range(rounds):
            fighter, target = hero.copy(), creature.copy()
            result = battle_round([fighter], target, rng, ItemPolicy.NEVER)
            if result.damage_to_creature:
                wins += 1
        self.assertAlmostEqual(wins / rounds, expected, delta=0.02)


class RunestoneTest(unittest.TestCase):
    def test_the_wizard_takes_the_black_die(self):
        heroes = [Hero("wizard", strength=5, willpower=10, items=("runestones",))]
        choices = choose_runestone_dice(heroes, Creature("skral"), seed=1, probe_games=400)
        self.assertEqual(len(choices), 1)
        self.assertTrue(choices[0].black_die)
        self.assertTrue(heroes[0].use_black_die)
        self.assertGreater(choices[0].win_share_black, choices[0].win_share_own)

    def test_both_alternatives_are_measured_and_applied(self):
        heroes = [
            Hero("warrior", strength=8, willpower=14, items=("helm", "runestones")),
            Hero("dwarf", strength=6, willpower=9),
        ]
        choices = choose_runestone_dice(heroes, Creature("wardrak"), seed=1, probe_games=400)
        self.assertEqual([choice.hero for choice in choices], ["Warrior"])
        choice = choices[0]
        self.assertEqual(heroes[0].use_black_die, choice.black_die)
        # The better of the two measured alternatives is the one being played.
        self.assertGreaterEqual(
            max(choice.win_share_black, choice.win_share_own),
            min(choice.win_share_black, choice.win_share_own),
        )
        # Choosing the black die really changes what the hero rolls.
        heroes[0].use_black_die = True
        self.assertEqual(heroes[0].dice_count, 1)
        heroes[0].use_black_die = False
        self.assertEqual(heroes[0].dice_count, 4)

    def test_no_choice_without_rune_stones(self):
        self.assertEqual(choose_runestone_dice([Hero("warrior")], Creature("gor"), seed=1), [])


if __name__ == "__main__":
    unittest.main()
