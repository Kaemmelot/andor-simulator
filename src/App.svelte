<script lang="ts">
  import { DEFAULT_TEXT_SIZE_PX } from './config';
  import { diceCountForWillpower, HERO_BOARDS, type DiceTable } from './engine';
  import { m } from './i18n';
  import NumberField from './ui/NumberField.svelte';
  import Track from './ui/Track.svelte';
  import type { TrackBand } from './ui/track';

  // A proof-of-legibility page (ticket 11, spec §13.8–§13.10) — not the app's real shell, which
  // ticket 13 builds on top of state's Settings. `theme` and `size` read from the URL so the
  // render harness can drive every combination without a settings store to wire up yet.
  const TEXT_SIZES = [16, 18, 21, 24] as const;

  // A live demo of the two hand-built controls (ticket 12, spec §13.2, §13.3, §13.10), so the
  // render harness's screenshots and contrast pass exercise them until ticket 14 wires the real
  // hero and creature panels. The warrior's own dice row (GAME_RULES.md §6, HERO_BOARDS.warrior)
  // stands in for "some hero's willpower track" here.
  //
  // The row grouping (7 cells) and the die-count bands are deliberately *not* the same numbers.
  // Spec §13.2's own written-key example ("1–7: 2 dice  8–14: 3  15–20: 4") uses the row-of-7
  // boundary for the bands too, but that disagrees with GAME_RULES.md §6's actual table ("1–6 WP
  // | 7–13 WP | 14–20 WP") and with `willpowerBand`/`HERO_BOARDS`, both already shipped and
  // fixture-tested (ticket 04). The die count genuinely changes at 7 and 14, not at 8 and 15, so
  // the band colours and the legend below follow the engine's boundary; only the *row* break — a
  // pure touch-target concern — lands on the 7/14 the ticket describes.
  const WILLPOWER_MIN = 1;
  const WILLPOWER_MAX = 20;
  const STRENGTH_MIN = 1;
  const STRENGTH_MAX = 14;

  const warriorTable: DiceTable = { die: 'd6', counts: HERO_BOARDS.warrior.dieCounts };
  const [lo, mid, hi] = HERO_BOARDS.warrior.dieCounts;

  const willpowerBands: TrackBand[] = [
    { upTo: 6, color: 'var(--color-band-lo)' },
    { upTo: 13, color: 'var(--color-band-mid)' },
    { upTo: 20, color: 'var(--color-band-hi)' },
  ];

  const willpowerLegend = [
    m.track_dice_legend_first({ from: 1, to: 6, count: lo }),
    m.track_dice_legend_rest({ from: 7, to: 13, count: mid }),
    m.track_dice_legend_rest({ from: 14, to: 20, count: hi }),
  ].join('  ');

  function willpowerValueText(value: number): string {
    const count = diceCountForWillpower(warriorTable, value);
    const of = m.track_value_of_max({ value, max: WILLPOWER_MAX });
    const dice = m.track_dice_note({ count });
    return `${of} — ${dice}`;
  }

  function strengthValueText(value: number): string {
    return m.track_value_of_max({ value, max: STRENGTH_MAX });
  }

  let willpower = $state(11);
  let strength = $state(7);
  let hours = $state(3);

  const params = new URLSearchParams(window.location.search);
  const requestedTheme = params.get('theme');
  const requestedSize = Number(params.get('size'));

  let theme = $state<'parchment' | 'leather'>(
    requestedTheme === 'leather' ? 'leather' : 'parchment',
  );
  let textSizePx = $state<number>(
    (TEXT_SIZES as readonly number[]).includes(requestedSize)
      ? requestedSize
      : DEFAULT_TEXT_SIZE_PX,
  );

  $effect(() => {
    document.documentElement.dataset.theme = theme === 'leather' ? 'leather' : '';
    document.documentElement.style.setProperty('--app-text-size', `${textSizePx}px`);
  });
</script>

<main class="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-6 py-10">
  <h1 class="text-2xl">Kaemmelots Andor Kampfsimulator</h1>

  <p>
    Willenskraft, Stärke und die Würfelproben lassen sich später hier prüfen — Größe, Härte und
    Überzeugungskraft der Schrift zeigen die Umlaute und das ß außerhalb des Fließtexts.
  </p>

  <div class="panel flex flex-wrap gap-4 p-4">
    <fieldset class="flex items-center gap-2">
      <legend class="text-sm">Thema</legend>
      <button
        type="button"
        onclick={() => (theme = 'parchment')}
        aria-pressed={theme === 'parchment'}
      >
        Pergament
      </button>
      <button type="button" onclick={() => (theme = 'leather')} aria-pressed={theme === 'leather'}>
        Altes Leder
      </button>
    </fieldset>

    <fieldset class="flex items-center gap-2">
      <legend class="text-sm">Schriftgröße</legend>
      {#each TEXT_SIZES as size (size)}
        <button
          type="button"
          onclick={() => (textSizePx = size)}
          aria-pressed={textSizePx === size}
        >
          {size}
        </button>
      {/each}
    </fieldset>
  </div>

  <div class="panel flex flex-col gap-5 p-4">
    <Track
      min={WILLPOWER_MIN}
      max={WILLPOWER_MAX}
      value={willpower}
      label={m.track_willpower_label()}
      bands={willpowerBands}
      legend={willpowerLegend}
      valueText={willpowerValueText}
      onchange={(next) => (willpower = next)}
    />

    <Track
      min={STRENGTH_MIN}
      max={STRENGTH_MAX}
      value={strength}
      label={m.track_strength_label()}
      valueText={strengthValueText}
      onchange={(next) => (strength = next)}
    />

    <NumberField
      value={hours}
      min={0}
      max={99}
      label={m.numberfield_hours_label()}
      decreaseLabel={m.numberfield_decrease({ field: m.numberfield_hours_label() })}
      increaseLabel={m.numberfield_increase({ field: m.numberfield_hours_label() })}
      onchange={(next) => (hours = next)}
    />
  </div>
</main>

<style>
  /* Native UA chrome (button bevels, fieldset grooves) is a default aesthetic in exactly the
     sense the zeroed Tailwind theme refuses to ship — reset it and paint every pixel from the
     token set instead. */
  fieldset {
    margin: 0;
    padding: 0;
    border: none;
  }

  legend {
    padding: 0;
  }

  button {
    appearance: none;
    border: 1px solid var(--color-rule);
    border-radius: var(--radius);
    background: var(--color-panel-2);
    padding: 0.25rem 0.6rem;
    cursor: pointer;
  }

  button[aria-pressed='true'] {
    /* Parchment-on-wax, not white-on-wax: white clears the light palette (8.25:1) but only
       3.13:1 against leather's lightened wax — the render harness's contrast pass caught this.
       Parchment clears both (6.74:1 light, 5.47:1 dark). */
    background: var(--color-wax);
    border-color: var(--color-wax);
    color: var(--color-parchment);
  }
</style>
