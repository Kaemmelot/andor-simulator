<script lang="ts">
  import { DEFAULT_TEXT_SIZE_PX } from './config';

  // A proof-of-legibility page (ticket 11, spec §13.8–§13.10) — not the app's real shell, which
  // ticket 13 builds on top of state's Settings. `theme` and `size` read from the URL so the
  // render harness can drive every combination without a settings store to wire up yet.
  const TEXT_SIZES = [16, 18, 21, 24] as const;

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
