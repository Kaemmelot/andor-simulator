# Why every number carries an interval

The win chance is not calculated, it is **estimated**: the simulator plays a very
large number of fights and counts how often the heroes win. Two runs with the
same settings therefore give slightly different numbers.

The interval says how precise that estimate is. If it reads *62.4 % (61.4–63.4)*,
the true chance lies in that range with 95 % probability. More fights make the
interval narrower.

- **Expectations** — the average of a die, say — are computed exactly and
  therefore carry **no** interval.
- **Estimates** come from simulated fights and **always** carry one.

The presence of the interval is what tells you which kind of number you are
looking at.

The seed is held steady between automatic runs. That lets two configurations be
compared directly: the difference between the numbers then really comes from the
change you made, and not from chance.
