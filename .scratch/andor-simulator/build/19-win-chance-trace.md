# 19: The win-chance trace

**What to build:** the story of a fight in ten dots. Under the win chance, a sparkline shows what the
odds were at each round boundary of the line of play currently on the sheet, with each dot's weight
carrying how precise that reading was.

Spec: §8.7, §14.3's `live` record, §14.4's `TracePoint`.

**Blocked by:** 18.

**Status:** ready-for-agent

- [ ] One win-chance reading per round — the estimate from the run that finished at that boundary —
      carried on the live state and drawn as a **sparkline under tier 1**.
- [ ] **Both modes that have rounds keep a trace**: `play` on exactly the same terms as `autopilot`.
      Only `odds` leaves it empty.
- [ ] **A round contributes a point only when a run actually completed at that boundary.** Superseded
      and user-stopped runs record nothing, so the trace has gaps and is drawn as **points against round
      number**, never as a dense series. **A manual run contributes a point exactly as an auto-run
      does** — otherwise switching auto-runs off leaves an empty chart on the device where the trace is
      most informative.
- [ ] **Keyed by round, not appended to**: a completed run at round `r` writes point `r`, replacing any
      existing one, and **stepping back to round `r` drops every point with `round > r`.**
- [ ] **Round 0 is a point** — the configured position, the baseline, and the same number `odds` reports
      for that configuration. Point `r` is the reading after `r` completed rounds.
- [ ] **A mode switch mid-fight does not start a new trace**, and `TracePoint` gains **no `mode` tag** —
      a point measures the position, not the player. No handover marker is built.
- [ ] **Rendered from two points onward**; below that the space collapses entirely rather than showing
      an empty axis.
- [ ] **Each point stores its own half-width**, rendered as a dot sized or shaded by its width. Imprecise
      points are never discarded.
- [ ] Non-visually it is **one `role="img"` with a generated label** — *"Gewinnchance über 4 Runden:
      62 %, 55 %, 41 %, aktuell 38 %."* — not a data table. **Precision appears in the label only by
      exception**, when some point's half-width exceeds the auto-run's target. The label is an
      interpolated Paraglide message, not a string in the chart component.
- [ ] One `?` help modal covers what the dots are and why some are heavier.
