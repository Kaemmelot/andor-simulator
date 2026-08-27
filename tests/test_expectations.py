import unittest

from andor_sim.dice import BLACK_DIE, D6
from andor_sim.expectations import (
    expected_creature_value,
    expected_max_gain,
    expected_value,
    flip_gain_distribution,
    value_distribution,
)


class ExpectationTest(unittest.TestCase):
    def test_published_hero_averages(self):
        # Community statistics: 2/3/4 dice without a helm, and with a helm.
        for count, plain, helmed in [(2, 4.47, 5.06), (3, 4.96, 6.31), (4, 5.24, 7.53)]:
            self.assertAlmostEqual(expected_value((D6, count, False, False)), plain, places=2)
            self.assertAlmostEqual(expected_value((D6, count, True, False)), helmed, places=2)

    def test_published_creature_averages(self):
        self.assertAlmostEqual(expected_creature_value(D6, 2, 2), 7.06, places=2)  # gor
        self.assertAlmostEqual(expected_creature_value(D6, 3, 14), 20.31, places=2)  # troll
        self.assertAlmostEqual(
            expected_creature_value(BLACK_DIE, 2, 10), 22.22, places=2
        )  # wardrak

    def test_archer_expectations(self):
        # He stops at the expected value of his die, the last die counts.
        for count, expected in [(1, 3.5), (2, 4.25), (3, 4.625), (5, 4.906)]:
            self.assertAlmostEqual(expected_value((D6, count, False, True)), expected, places=3)

    def test_distributions_are_probability_distributions(self):
        for spec in [(D6, 3, False, False), (D6, 5, False, True), (BLACK_DIE, 2, True, False)]:
            for distribution in (value_distribution(spec), flip_gain_distribution(spec)):
                self.assertAlmostEqual(sum(p for _, p in distribution), 1.0)
                self.assertTrue(all(p > 0 for _, p in distribution))

    def test_flip_gain_of_a_single_die(self):
        # 1 -> 6 gains 5, 2 -> 5 gains 3, 3 -> 4 gains 1, higher dice gain 0.
        self.assertEqual(
            dict(flip_gain_distribution((D6, 1, False, False))),
            {0: 0.5, 1: 1 / 6, 3: 1 / 6, 5: 1 / 6},
        )

    def test_waiting_for_more_heroes_is_worth_more(self):
        one = expected_max_gain(((D6, 3, False, False),))
        two = expected_max_gain(((D6, 3, False, False), (D6, 3, True, False)))
        self.assertGreater(two, one)
        self.assertEqual(expected_max_gain(()), 0.0)


if __name__ == "__main__":
    unittest.main()
