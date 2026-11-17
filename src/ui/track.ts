/**
 * Pure logic behind `Track.svelte` (spec §13.2, §13.10) — the printed board's willpower and
 * strength strips as a `slider`. Kept out of the component so the key model, the band lookup and
 * the digit-entry buffer are each independently testable without mounting Svelte.
 *
 * `Track` itself carries no domain knowledge: a caller supplies `min`/`max`, the coloured `bands`
 * and the `aria-valuetext` wording. That is a deliberate seam — willpower's die-count bands (spec
 * §13.2's "1–6: 2 dice …") live in `engine/domain`'s `HERO_BOARDS`, which `ui/*` may reach only
 * through `engine/index.ts`; the strength track has no bands at all. Nothing here decides which.
 */

/** A single coloured band, given by its last (inclusive) cell. Bands are supplied in ascending
 * order; the last one's `upTo` is expected to equal the track's `max`. */
export interface TrackBand {
  upTo: number;
  color: string;
}

/** The colour painted behind `cell`, or `undefined` outside every band (an unbanded track, e.g.
 * strength). */
/** The printed board's three willpower bands (spec §13.2), shared by heroes and creatures. */
export const WILLPOWER_BANDS: readonly TrackBand[] = [
  { upTo: 6, color: 'var(--color-band-lo)' },
  { upTo: 13, color: 'var(--color-band-mid)' },
  { upTo: 20, color: 'var(--color-band-hi)' },
];

export function bandColorForCell(cell: number, bands: readonly TrackBand[]): string | undefined {
  return bands.find((band) => cell <= band.upTo)?.color;
}

export function clampToTrack(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

export type TrackKeyStep =
  | { kind: 'delta'; amount: number }
  | { kind: 'bound'; to: 'min' | 'max' }
  | { kind: 'digit'; digit: string }
  | { kind: 'clear' }
  | { kind: 'none' };

/**
 * The track's key model (spec §13.2, §13.10): `←`/`↓` −1, `→`/`↑` +1, `Home`/`End` to the bounds,
 * `PageUp`/`PageDown` ±`rowSize` (a row *and* a band, since bands and the 7-cell row grouping
 * happen to share the same width), a digit starts the entry buffer, `Escape` clears it.
 */
export function trackStepForKey(key: string, rowSize: number): TrackKeyStep {
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return { kind: 'delta', amount: -1 };
    case 'ArrowRight':
    case 'ArrowUp':
      return { kind: 'delta', amount: 1 };
    case 'PageDown':
      return { kind: 'delta', amount: -rowSize };
    case 'PageUp':
      return { kind: 'delta', amount: rowSize };
    case 'Home':
      return { kind: 'bound', to: 'min' };
    case 'End':
      return { kind: 'bound', to: 'max' };
    case 'Escape':
      return { kind: 'clear' };
    default:
      if (key.length === 1 && key >= '0' && key <= '9') return { kind: 'digit', digit: key };
      return { kind: 'none' };
  }
}

/**
 * Rows of `rowSize` cells each (spec §13.2): 1…20 breaks after 7 and after 14 exactly like the
 * printed board's willpower strip, so the widget stays usable under a thumb. This grouping is
 * purely visual — it does not need to (and for willpower does not) line up with where a `bands`
 * colour changes; see the module comment.
 */
export function trackRows(min: number, max: number, rowSize: number): number[][] {
  const cells = Array.from({ length: Math.max(0, max - min + 1) }, (_, i) => min + i);
  const rows: number[][] = [];
  for (let i = 0; i < cells.length; i += rowSize) rows.push(cells.slice(i, i + rowSize));
  return rows;
}

/** Parses the ~300 ms digit-entry buffer into a clamped value, or `null` for an empty buffer. */
export function commitDigitBuffer(buffer: string, min: number, max: number): number | null {
  if (buffer === '') return null;
  return clampToTrack(Number(buffer), min, max);
}
