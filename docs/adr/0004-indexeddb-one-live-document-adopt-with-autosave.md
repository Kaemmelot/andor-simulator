# IndexedDB with one live document; viewing never overwrites it

There is exactly one configured battle, the live state. `odds` runs from its round-0 snapshot, so switching modes cannot lose a configuration. The live document persists every round snapshot and the full decision log, untrimmed, so step back survives a reload. Opening a history entry is a sandbox. The first act that changes it **adopts** it as the live state, and the outgoing live state is written to history as an autosave first. No sequence of clicks can lose a fight.

Old entries are migrated lazily on read and never written back unless adopted. Every stored set of numbers carries the **app version** that computed it. This is deliberately separate from the state's schema version, which versions only the shape of a state and would not change when a rules fix moves the numbers. Catching that case is the reason the app version exists.

## Considered options

- **A separate configuration document**: rejected because there would be two things to keep in sync, and users would edit the one they are not looking at.
- **A read-only history viewer**: rejected because it makes "what if I had shielded here" impossible.
- **Silent adoption**: rejected because it discards the previous live state.
- **A hand-bumped results version**: rejected in favour of the actual app version, which needs no discipline to stay honest.

Source: [Persistence](../../.scratch/andor-simulator/issues/08-persistence.md), [Statistics](../../.scratch/andor-simulator/issues/06-statistics-and-reporting.md)
