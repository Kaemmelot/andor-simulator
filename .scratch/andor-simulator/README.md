# Andor Simulator — planning

This folder holds the planning work for the simulator, produced with the `wayfinder` skill (see
the main [README](../../README.md)). Wayfinder charts a big chunk of work as a **map** of
**decision tickets** on an issue tracker; this project uses the local-markdown tracker, so the map
and its tickets are files here rather than issues on a hosted tracker.

## Files and folders

- **`map.md`** — the map itself: the destination this planning effort is finding its way to, the
  standing notes and decisions for the effort, and an index of decisions made so far.
- **`issues/`** — the map's **tickets**: each file is a decision or investigation the map needed to
  resolve (research, prototype, grilling, or task) in order to reach its destination. These are
  the *design* tickets.
- **`research/`** — findings files produced by research tickets, linked from the corresponding
  ticket in `issues/`.
- **`prototype/`** — throwaway prototypes produced by prototype tickets, linked from the
  corresponding ticket in `issues/`.

The map's destination, the implementation spec, lives in its own feature directory,
[`../andor-simulator-build/`](../andor-simulator-build/): `spec.md` plus `issues/`, the build
tickets broken out of it, one tracer-bullet vertical slice per file.
