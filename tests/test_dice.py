import itertools
import unittest

from andor_sim.dice import BLACK_DIE, D6, best_with_doubles, highest, roll_dice

from .support import ScriptedRandom


class DiceTest(unittest.TestCase):
    def test_doubles_rule_from_the_rulebook(self):
        # Troll example: 3, 3, 5 -> the two threes beat the single five.
        self.assertEqual(best_with_doubles([3, 3, 5]), 6)
        # Helm example: 4, 3, 3 -> 6 instead of 4.
        self.assertEqual(best_with_doubles([4, 3, 3]), 6)
        # Identical dice only count if they are actually better.
        self.assertEqual(best_with_doubles([2, 2, 6]), 6)
        self.assertEqual(best_with_doubles([3, 3, 3]), 9)
        self.assertEqual(best_with_doubles([4]), 4)

    def test_highest_ignores_doubles(self):
        self.assertEqual(highest([3, 3, 5]), 5)

    def test_black_die_is_not_a_normal_die(self):
        # The large black die shows 6, 6, 8, 10, 10, 12.
        self.assertEqual(BLACK_DIE.faces, (6, 6, 8, 10, 10, 12))
        self.assertAlmostEqual(sum(BLACK_DIE.faces) / 6, 8.67, places=2)

    def test_black_dice_reproduce_the_published_average(self):
        # Two black dice with the doubles rule average 12.22.
        combinations = list(itertools.product(BLACK_DIE.faces, repeat=2))
        mean = sum(best_with_doubles(list(dice)) for dice in combinations) / len(combinations)
        self.assertAlmostEqual(mean, 12.22, places=2)

    def test_opposite_faces(self):
        self.assertEqual(D6.opposite(1), 6)
        self.assertEqual(D6.opposite(4), 3)
        # Black die: 6 lies opposite 10 (on both pairs of faces), 8 opposite 12.
        self.assertEqual(BLACK_DIE.opposite(6), 10)
        self.assertEqual(BLACK_DIE.opposite(10), 6)
        self.assertEqual(BLACK_DIE.opposite(8), 12)
        self.assertEqual(BLACK_DIE.opposite(12), 8)
        with self.assertRaises(ValueError):
            D6.opposite(7)
        with self.assertRaises(ValueError):
            BLACK_DIE.opposite(9)

    def test_roll_dice_uses_the_rng(self):
        rng = ScriptedRandom([2, 5, 5])
        self.assertEqual(roll_dice(D6, 3, rng), [2, 5, 5])
        self.assertTrue(rng.exhausted)


if __name__ == "__main__":
    unittest.main()
