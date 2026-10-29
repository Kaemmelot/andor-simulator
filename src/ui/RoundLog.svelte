<script lang="ts">
  import type { Snippet } from 'svelte';
  import { heroLabel, m } from '../i18n';
  import DragonCardSummary from './DragonCardSummary.svelte';
  import { HERO_EMOJI, PANEL_EMOJI } from './emoji';
  import {
    committedHeroesValue,
    creatureRowValue,
    dieTrainReveal,
    modifierText,
    rowStateLabel,
    type FrozenRound,
  } from './round-sheet';

  /**
   * The decision log (spec §10.12): every applied round sheet, frozen below the current sheet in
   * the same scroll — no second rendering and nothing bespoke for focus or announcement. Each entry
   * is the full sheet, not a thinner summary: the same hours line, per-hero modifiers and landed
   * dice the live sheet shows, all read straight off the round's `memory`/`progress`.
   */
  let {
    pastRounds,
    marginalLines,
    cardWillpowerGain = 0,
  }: {
    /** Card 1's gain, for printing a past round's card in the creature's own number. */
    cardWillpowerGain?: number;
    /** Descending, so the most recently applied round sits closest to the current sheet. */
    pastRounds: FrozenRound[];
    /** The sheet's own marginal lines for a round (spec §10.12), so both render them alike. */
    marginalLines: Snippet<[number]>;
  } = $props();
</script>

{#if pastRounds.length > 0}
  <div class="flex flex-col gap-2 border-t border-(--color-rule) pt-3">
    <h3 class="text-sm text-(--color-ink-soft)">{m.round_sheet_log_heading()}</h3>
    {#each pastRounds as past (past.round)}
      {@const pastHeroesValue = committedHeroesValue(past.rows, past.progress.allyBonus)}
      {@const pastCreatureValue = creatureRowValue(past.progress)}
      <details>
        <summary class="cursor-pointer text-sm">
          {m.round_sheet_log_round_summary({
            round: past.round,
            heroes: pastHeroesValue === null ? '—' : String(pastHeroesValue),
            creature: pastCreatureValue === null ? '—' : String(pastCreatureValue),
          })}
        </summary>
        <p class="pl-4 text-xs text-(--color-ink-soft)">
          {m.round_sheet_head_hours_line({
            hours: past.memory.hoursPaid.size,
            overtime: past.memory.overtimePaid.size,
          })}
        </p>
        <div class="flex flex-col divide-y divide-(--color-rule) pl-4 text-sm">
          {#each past.rows as row (row.hero)}
            {@const heroState = past.heroes.find((h) => h.kind === row.hero)}
            {@const mods = heroState === undefined ? null : modifierText(heroState, past.progress)}
            {@const dice = dieTrainReveal(past.progress, row.hero, [])}
            <div class="flex flex-wrap items-center justify-between gap-2 py-1">
              <span>{HERO_EMOJI[row.hero]} {heroLabel(row.hero)}</span>
              <span class="flex flex-wrap items-center gap-2 text-xs text-(--color-ink-soft)">
                {#if past.policyHeroes.has(row.hero)}
                  <span>{m.round_sheet_policy_chose()}</span>
                {/if}
                {#if dice !== null && dice.length > 0}
                  <span class="nums">{dice.map((die) => die.natural).join(', ')}</span>
                {/if}
                {#if mods !== null}
                  <span class="nums">{mods}</span>
                {/if}
              </span>
              <span class="nums">{rowStateLabel(row)}</span>
            </div>
          {/each}
          <div
            class="flex flex-wrap items-center justify-between gap-2 py-1 text-(--color-ink-soft)"
          >
            <span>{PANEL_EMOJI.creature} {m.panel_creature()}</span>
            <span class="nums">
              {pastCreatureValue === null ? m.round_sheet_not_started() : String(pastCreatureValue)}
            </span>
          </div>
        </div>
        {#if past.card}
          <DragonCardSummary card={past.card} {cardWillpowerGain} />
        {/if}
        {@render marginalLines(past.round)}
      </details>
    {/each}
  </div>
{/if}
