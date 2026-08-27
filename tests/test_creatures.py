import unittest

from andor_sim.creatures import Creature

from .support import ScriptedRandom


class CreatureTest(unittest.TestCase):
    def test_base_game_values(self):
        for key, strength, willpower, dice, reward in [
            ("gor", 2, 4, 2, 2),
            ("skral", 6, 6, 2, 4),
            ("wardrak", 10, 7, 2, 6),
            ("troll", 14, 12, 3, 6),
        ]:
            creature = Creature(key)
            self.assertEqual(
                (creature.strength, creature.willpower, creature.dice_count), 
                (strength, willpower, dice),
                key,
            )
            self.assertEqual(creature.template.reward, reward, key)

    def test_dice_follow_the_willpower_rows(self):
        # Red dice: 2 / 3 / 3 -- black dice: 1 / 2 / (no such field).
        for willpower, red, black in [(6, 2, 1), (7, 3, 2)]:
            self.assertEqual(Creature("troll", willpower=willpower).dice_count, red)
            self.assertEqual(Creature("wardrak", willpower=willpower).dice_count, black)
        self.assertEqual(Creature("troll", willpower=14).dice_count, 3)

    def test_the_top_row_has_no_black_dice_field(self):
        # No creature with black dice ever gets that far, so the number of
        # dice is undefined and has to be given explicitly.
        with self.assertRaises(ValueError):
            Creature("wardrak", willpower=14).dice_count
        self.assertEqual(Creature("wardrak", willpower=14, dice=3).dice_count, 3)

    def test_troll_battle_value_example_from_the_rulebook(self):
        # The troll rolls 3, 3, 5: its highest value is 6 (3 + 3) plus 14.
        self.assertEqual(Creature("troll").roll(ScriptedRandom([3, 3, 5])).value, 20)

    def test_wardrak_rolls_black_dice(self):
        wardrak = Creature("wardrak")
        # Two 10s on the black dice are added together: 20 + 10 strength.
        self.assertEqual(wardrak.roll(ScriptedRandom([10, 10])).value, 30)
        # A 12 and a 6 are not identical, so only the 12 counts.
        self.assertEqual(wardrak.roll(ScriptedRandom([12, 6])).value, 22)

    def test_dragon_has_lives_and_always_three_black_dice(self):
        dragon = Creature("dragon")
        self.assertTrue(dragon.lives)
        self.assertEqual(dragon.willpower, 5)
        self.assertEqual(dragon.dice_count, 3)
        dragon.take_damage(dragon.damage_for(30))  # a huge win is still one life
        self.assertEqual(dragon.willpower, 4)
        # Even with 4 lives left it keeps its three dice.
        self.assertEqual(dragon.dice_count, 3)
        self.assertEqual(dragon.roll(ScriptedRandom([10, 10, 6])).value, 40)

    def test_normal_creatures_lose_the_full_difference(self):
        self.assertEqual(Creature("gor").damage_for(3), 3)

    def test_overrides_and_copy(self):
        custom = Creature("skral", strength=10, willpower=10, dice=3)
        self.assertEqual(
            (custom.strength, custom.willpower, custom.dice_count), (10, 10, 3)
        )
        clone = custom.copy()
        clone.take_damage(5)
        self.assertEqual(custom.willpower, 10)
        self.assertEqual(clone.willpower, 5)


if __name__ == "__main__":
    unittest.main()
