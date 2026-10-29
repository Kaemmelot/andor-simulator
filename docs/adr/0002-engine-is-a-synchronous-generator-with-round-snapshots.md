# One synchronous generator engine with a snapshot at every round boundary

The engine is written as the nested loops the rules describe (per hero, per die, the wizard's flip after every die) inside one synchronous generator. It **asks by returning**: `step()` returns done, ready or awaiting a decision point, and there is no `async` anywhere. The auto-policy lives outside the engine, and a small driver is the only place the three modes differ. A plain-data snapshot of the whole battle state, including the position of the random sequence, is taken at every round boundary. A reload therefore replays at most one round.

## Considered options

- **An explicit cursor state machine**: rejected because it turns the rules' control flow into cursor arithmetic, which is the easiest place to misread them.
- **Full replay from seed plus decision log**: rejected because it makes the log a load-bearing format that every engine change would hold hostage.

Source: [Engine architecture](../../.scratch/andor-simulator/issues/03-engine-architecture.md)
