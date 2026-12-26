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
   * One applied round, read-only, as its own tab (CONTEXT.md: Round sheet): the same per-hero
   * hours paid, modifiers and landed dice the live sheet shows, read straight off the round's
   * `memory`/`progress`. One grid for every row, so names, dice and values line up.
   */
  let {
    past,
    marginalLines,
    cardWillpowerGain = 0,
  }: {
    /** Card 1's gain, for printing a past round's card in the creature's own number. */
    cardWillpowerGain?: number;
    past: FrozenRound;
    /** The sheet's own marginal lines for a round (spec §10.12), so both render them alike. */
    marginalLines: Snippet<[number]>;
  } = $props();

  const heroesValue = $derived(committedHeroesValue(past.rows, past.progress.allyBonus));
  const creatureValue = $derived(creatureRowValue(past.progress));
</script>

<div class="flex flex-col gap-2">
  <h3 class="text-sm">
    {m.round_sheet_log_round_summary({
      round: past.round,
      heroes: heroesValue === null ? '—' : String(heroesValue),
      creature: creatureValue === null ? '—' : String(creatureValue),
    })}
  </h3>
  <div class="grid grid-cols-[auto_auto_1fr_auto] items-center gap-x-3 gap-y-1 text-sm [&>*]:py-1">
    {#each past.rows as row (row.hero)}
      {const heroState = $derived(past.heroes.find((h) => h.kind === row.hero))}
      {const mods = $derived(
        heroState === undefined ? null : modifierText(heroState, past.progress),
      )}
      {const dice = $derived(dieTrainReveal(past.progress, row.hero, []))}
      <span>{HERO_EMOJI[row.hero]} {heroLabel(row.hero)}</span>
      <span class="nums text-xs">{dice === null ? '' : dice.map((d) => d.natural).join(', ')}</span>
      <span class="text-xs text-(--color-ink-soft)">
        {#if past.memory.overtimePaid.has(row.hero)}
          {m.round_sheet_head_overtime_paid()}
        {:else if past.memory.hoursPaid.has(row.hero)}
          {m.round_sheet_head_hour_paid()}
        {/if}
        {#if past.policyHeroes.has(row.hero)}{m.round_sheet_policy_chose()}{/if}
        {#if mods !== null}<span class="nums">{mods}</span>{/if}
      </span>
      <span class="nums text-right">{rowStateLabel(row)}</span>
    {/each}
    <span class="text-(--color-ink-soft)">{PANEL_EMOJI.creature} {m.panel_creature()}</span>
    <span class="nums text-xs">{past.progress.creature.diceFaces.join(', ')}</span>
    <span></span>
    <span class="nums text-right text-(--color-ink-soft)">
      {creatureValue === null ? m.round_sheet_not_started() : String(creatureValue)}
    </span>
  </div>
  {#if past.card}
    <DragonCardSummary card={past.card} {cardWillpowerGain} />
  {/if}
  {@render marginalLines(past.round)}
</div>
