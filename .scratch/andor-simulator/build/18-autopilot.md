# 18: `autopilot`

**What to build:** the third mode, which is the second one with a different decision provider. The
same round sheet fills itself in from the auto-policy, one round at a time or straight to the end,
and re-reports the odds from where the battle now stands — including the answers already given this
round.

Spec: §1's mode table, §5.1's driver, §10.11, §11.6, §8.1's rounds-remaining labelling.

**Blocked by:** 17.

**Status:** ready-for-agent

- [ ] **`autopilot` and `play` differ only in the decision provider.** The thin driver (~20 lines) that
      loops `step` and routes each suspension to either `policy` or the UI is **the only place the three
      modes differ**.
- [ ] **`autopilot` uses the same round sheet**, filled in by the policy instead of the user, every
      affordance inert, **each answered row noting that the policy chose it** — so "what did it do while
      I wasn't deciding" is answerable without leaving the mode.
- [ ] **The mode toggle is the whole mechanism.** No play-local "let the policy take this round" button.
- [ ] `autopilot` gains **Advance one round** and **Advance to the end**, sitting where `play`'s `Next`
      sits.
- [ ] **An `autopilot` run starts from the live state *including this round's answers*** — the run
      message carries exactly the persisted live-state shape and the worker replays this round's answers
      before simulating forward. Not from the top of the round, and not waiting for the round boundary.
- [ ] The round-count distribution is relabelled *rounds remaining* rather than *rounds to resolve*.
      **No second accumulator, no second code path.**
- [ ] Holding down step through several rounds fires **one** run at the end, not several cancelled ones.
