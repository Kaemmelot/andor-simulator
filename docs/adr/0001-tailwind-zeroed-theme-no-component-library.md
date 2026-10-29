# Tailwind v4 with a zeroed theme, and no component library

Parchment is a visual language, not a skin: the panels, headings and the track are each bespoke. Styling therefore uses Tailwind v4 with its default theme cleared (`@theme { --*: initial }`) and re-declared as parchment tokens. Every control skin, the `NumberField` and the track widget are hand-written in scoped Svelte styles. The only runtime dependency is `svelte-dnd-action`, for reordering heroes; `bits-ui` was evaluated and dropped.

## Considered options

- **Bespoke CSS on a hand-written token layer**: the close runner-up. It lost on breakpoint ergonomics and enforced discipline, not on capability.
- **DaisyUI**: rejected because a component-theme layer would have to be overridden everywhere it applied.
- **Skeleton**: rejected on weight.
- **Melt UI**: rejected as stalled.
- **Pico.css**: rejected because its global element rules fight a bespoke widget.
- **Open Props**: rejected because it offers about 500 tokens when the app uses about 25.

Source: [Styling approach](../../.scratch/andor-simulator/issues/09-styling-approach.md)
