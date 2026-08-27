# Legends of Andor battle simulator

Monte-Carlo simulator for fights in the board game *Legends of Andor*.  It
replays the same matchup 10,000 times (by default) and reports the share of
successful fights, so you can see what a strength point, a helm or a second
hero is actually worth before you spend hours on the time track.

Solo fights and group fights ("fighting together") both work — a group fight is
what happens when you pass `--hero` more than once.  The heroes roll in the
order they are given, which matters for the wizard.

Requires Python 3.12, no dependencies.

**The rules and all the values are in [GAME_RULES.md](GAME_RULES.md)**, together
with every decision the simulator makes where the game leaves the choice to the
players.  This file only describes how to run it.

## Usage

```bash
# One hero against a gor
python3 -m andor_sim --hero warrior,str=4,wp=10 --creature gor

# A helm makes all the difference against a skral
python3 -m andor_sim --hero warrior,str=4,wp=10,items=helm --creature skral

# Group fight: three heroes take on a troll, with one example fight printed
python3 -m andor_sim \
    --hero warrior,str=6,wp=12,items=helm+shield \
    --hero archer,str=5,wp=10,items=brew \
    --hero wizard,str=4,wp=9,items=herb \
    --creature troll --seed 1 --verbose

# Legend 5: two heroes against the dragon on the green (easy) cards,
# with its five cards played out
python3 -m andor_sim \
    --hero warrior,str=12,wp=20,items=helm+shield \
    --hero archer,str=12,wp=20,items=brew+herb \
    --creature dragon --players 2 --difficulty easy
```

This is the actual output of the group-fight-vs-troll command above:

```
Legends of Andor - 10000 simulated fights (seed 1)

Heroes (in rolling order):
  Warrior  strength 6   willpower 12  dice 3 (d6)  hours 7+3  items: helm+shield
  Archer   strength 5   willpower 10  dice 4 (d6)  hours 7+3  items: brew
  Wizard   strength 4   willpower 9   dice 1 (d6)  hours 7+3  items: herb
Creature:
  Troll    strength 14  willpower 12  dice 3 (d6)  reward 6

Successful fights: 100.0%  (95% CI 100.0% - 100.0%)

  creature defeated    10000  100.0%
  heroes defeated          0    0.0%
  heroes withdrew          0    0.0%
  average rounds        1.43
  creature willpower left (avg) 0.00

Per hero:
  Warrior  knocked out   0.0%  willpower left (avg) 11.99  hours (avg)  1.4  shields used (avg) 0.00
  Archer   knocked out   0.0%  willpower left (avg)  9.99  hours (avg)  1.4  shields used (avg) 0.00
  Wizard   knocked out   0.0%  willpower left (avg)  8.99  hours (avg)  1.4  shields used (avg) 0.00

Example fight:
 Round 1:
  Warrior rolled [6, 1, 1] (flipped) -> 6
  Archer rolled [6] -> 6
  Wizard rolled [6] -> 6
  Troll rolled [3, 3, 5] -> 20
  heroes 33 vs Troll 20
  -> Troll loses 13 willpower
 Result: creature defeated after 1 rounds
```

### Options

| Option | Meaning |
| --- | --- |
| `--hero SPEC` | repeat for a group fight; the order is the rolling order (default `warrior`) |
| `--creature SPEC` | `name[,str=N][,wp=N][,dice=N]` (default `gor`) |
| `--games N` | number of fights (default 10000) |
| `--players N`, `--difficulty` | for creatures whose strength comes from a legend card (`easy` = green cards, `normal` = brown cards) |
| `--items-policy` | `auto` (default), `always` or `never` — when brews and herbs are used |
| `--shield-threshold N` | a shield is used against a hit of at least N willpower, and always against a knock-out (default 5) |
| `--no-dragon-cards` | do not play out the five dragon cards of Legend 5, only count the life the dragon loses per lost round |
| `--seed N` | reproducible runs |
| `--verbose` | additionally print one example fight round by round |

Hero spec: `name[,str=N][,wp=N][,items=...][,hours=N][,overtime=N][,retreat=N][,shield=N][,prince][,dwarves]`

* `hours` — hours still left for this fight today (default 7), `overtime` — extra
  hours at 2 willpower each (default 3)
* `retreat=N` — the hero stops fighting once he is down to N willpower
* `shield=N` — enter the fight with only N of the shield's 2 uses left
* `prince` / `dwarves` — Prince Thorald or the shield dwarves fight with this
  hero, each worth 4 strength points

Heroes: `warrior`, `archer`, `dwarf`, `wizard`.
Creatures: `gor`, `skral`, `wardrak`, `troll`, `tower-skral` (Legend 2),
`dragon` (Legend 5).
Items: `helm`, `brew`, `herb`, `shield`, `runestones`.

With `--verbose` a dragon fight also shows which card was turned over each round
and what it did:

```
 Round 4:
  Warrior rolled [5, 2, 5] (helm) -> 10
  Archer rolled [1] (herb) -> 4
  Dragon rolled [6, 8, 6] -> 32
  heroes 36 vs Dragon 32
  -> Dragon loses 1 life
  -> dragon card 5: Warrior loses 3 willpower
```

## Tests

```bash
python3 -m unittest discover -s tests -t .
```

The tests replay the rulebook's own examples (warrior 4/3/3 with 5 strength → 9,
with a helm → 11; troll 3/3/5 → 20; the collective battle example that ends at
29 against a skral's 16), check the willpower thresholds, the hour and overtime
rules, shields, the dragon's lives and the effect of each of its five cards, and
compare the simulated round win rate against an exact enumeration of all dice
combinations.  The exact expectations reproduce the published averages (helm with
3 dice 6.31, wardrak 22.22, two black dice 12.22).

## Layout

| File | Contents |
| --- | --- |
| `andor_sim/dice.py` | dice, highest-die and identical-dice rules |
| `andor_sim/data.py` | hero, creature and legend card values |
| `andor_sim/expectations.py` | exact distributions behind the in-fight decisions |
| `andor_sim/heroes.py` | hero state, dice by willpower, hours, abilities, items |
| `andor_sim/creatures.py` | creature state and rolls |
| `andor_sim/dragon.py` | the five dragon cards of Legend 5 and their stack |
| `andor_sim/battle.py` | one round and one whole fight (1..n heroes) |
| `andor_sim/simulate.py` | Monte-Carlo runner, statistics, rune stone choice |
| `andor_sim/cli.py` | command line interface and report |

All values were checked against the physical game and live in
`andor_sim/data.py` and `andor_sim/dice.py`; see
[GAME_RULES.md](GAME_RULES.md) for what they are and where they come from.
