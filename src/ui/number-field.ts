/**
 * Pure logic behind `NumberField.svelte` (spec §13.3, §13.10) — the `(− value +)` control that
 * replaces `input type="number"` everywhere. Split out for the same reason as `track.ts`: the
 * bounds arithmetic and text-buffer parsing are testable without mounting Svelte.
 */

export function clampToField(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** One `−`/`+` press, or an `↑`/`↓` key (spec §13.3, §13.10): steps by `step`, clamped. */
export function stepField(
  value: number,
  delta: number,
  step: number,
  min: number,
  max: number,
): number {
  return clampToField(value + delta * step, min, max);
}

/**
 * Parses the text the user has typed into the field's `<input type="text" inputmode="numeric">`.
 * `null` means "not a committable number yet" (empty, a bare minus sign while typing a negative
 * value, …) — the caller keeps showing the raw text and does not call `onchange` until this
 * returns a number.
 */
export function parseFieldText(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '' || trimmed === '-') return null;
  if (!/^-?\d+$/.test(trimmed)) return null;
  return Number(trimmed);
}
