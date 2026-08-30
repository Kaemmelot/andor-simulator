# 21: The dragon

**What to build:** the `health.unit === 'lives'` fight, end to end — the round settles on the sign of
the difference alone, a card turns face up, the group either raises a shield or takes the effect, and
the card leaves the stack or goes to the bottom. Plus the stack editor that makes mid-fight dragon
odds answer the question a real table actually asks.

Spec: §9 (all), §4.2's `health.unit`, §5.4's R9/R10 branch, §8.1's item-loss statistic, §13.5's
advanced disclosure.

**Blocked by:** 19.

**Status:** ready-for-agent

**Note:** this is the largest ticket in the set. If it does not fit one context window, split it at
the natural seam — engine + policy first, then the sheet and the stack editor — rather than trimming
scope.

- [ ] **No new seam.** `domain` holds the table, `battle` resolves R9/R10 under the existing
      `health.unit === 'lives'` branch, `policy` answers `DP-CARD`, `rng` shuffles. The generalised boss
      framework stays out of scope.
- [ ] **§1 step 4 does not apply to either side**: no willpower is applied; only the **sign** of the
      difference is used. R5b, R6, R7 and R8 are skipped; knock-out evaluation moves **after** card
      application (R10).
- [ ] `health.current` for a `'lives'` creature **is not a field** — it is `dragonCards.length`, and
      the removed card **is** the life lost. The lenient reader drops a stale `current` without a
      warning.
- [ ] **The dragon can never knock a hero out.** Every knock-out in a dragon fight comes from a card, on
      a round the heroes won — counter-intuitive enough that the help copy says it.
- [ ] **`DP-SHIELD` never fires** in a dragon fight; **`DP-CARD` fires once per card resolution,
      unconditionally**, including for pure gains and sections with no choice.
- [ ] The card block: **cancels the section outright**, benefits the whole group, **one charge total per
      round**, raisable by **any hero who took part in the round** (a hero who left at R1a may not), and
      **does not change the card's fate** — the card is still removed on a hero win and the dragon still
      loses that life. Decided with the card face up.
- [ ] `CardAnswer` is the single shape of §9.4 serving all four cases; the engine's amount-sum check is
      the same code as the sheet's "2 of 2 allocated" counter.
- [ ] Applying an effect: **group-wide changes are freely splittable**; strength floors at 1 (not a
      knock-out), willpower floors at 0 (**is** a knock-out, restore to 3), gains cap at 20; the
      **discard rule**; and the **forced branch** — a branch is available only if it can be carried out
      in full, which bites on exactly card 2's draw/lose.
- [ ] The `DP-CARD` auto-policy of §9.6 in full: the two sufficient shield tests, first-in-hero-order
      unlocked shield, gains to the lowest-willpower non-wizard, strength losses from the strongest
      hero, willpower losses avoiding the knock-out then touching fewer heroes, refills never declined
      (**a lock does not block a refill**), card 4's exchange always declined, and card 2's forced item
      branch ordering — **the one place in the app where a lock is a preference rather than a veto**.
- [ ] **`play` offers both options the auto-policy declines**: card 2's *give up an item* and card 4's
      *exchange for 2 strength*. Eligible items include partially spent and **inert** ones, chosen as a
      (hero, item) pair; card 2 takes from any hero, card 4 gives the strength to the same hero, capped
      at 14 and **rendered rather than hidden** when it buys nothing.
- [ ] On the round sheet the card is a row with a *different card* picker beside its option choice; a
      **card draw is an override on the same terms as a die**, and changing a shield, option or
      allocation recomputes the round.
- [ ] The stack: **always five distinct cards at battle start**, never a multiset; duplicates are a
      validation **warning**, not unrepresentable. **The cards can never be switched off** — no toggle,
      no `null`. `dragonCards` is used as a queue, top first.
- [ ] **`dragonCardsPinned`**: `reseed` reshuffles **iff it is false**. Confirming the stack editor
      **pins**; a **Reshuffle** action unpins and re-deals; setting only "lives remaining: N" without
      opening the editor leaves it **unpinned**, dealing a random N-of-5 per fight.
- [ ] The **stack editor** sits behind an advanced disclosure, collapsed, only for `health.unit ===
      'lives'`: cards as reorderable rows (`svelte-dnd-action`), **three lines each** (win / draw /
      lose) with an emoji per effect kind, and a present/removed toggle per card. **Lives is not a
      separately editable field.**
- [ ] The **item-loss statistic** (§8.1.4) is reported for dragon fights, and `odds`/`autopilot` handle
      "an item leaves the battle permanently".
- [ ] **Copyright**: the dragon cards' text never appears in the app; a card is identified **by all of
      its effects combined**, in our own mechanical wording. `CardId` and any 1–5 numbering are internal
      handles, **never shown**. Emoji only, no other artwork.
