<script lang="ts">
  import { untrack } from 'svelte';
  import type { BattleOutcome, BattleState } from '../engine';
  import { heroLabel, m } from '../i18n';
  import { HERO_EMOJI } from './emoji';
  import { summarizeOutcome } from './outcome-block';

  /**
   * The outcome block (spec §10.13, ticket 17): what happened, each hero's final willpower and
   * strength — a knocked-out hero shown *as* one, not as numbers nobody recognises — and the
   * party's hours and overtime spent. Replaces the round sheet at the foot of the log the moment
   * a fight ends (`RoundSheet.svelte`'s own `outcomeEnded` branch).
   *
   * The name field is deliberately not focused on mount (spec §10.13): on a phone the keyboard
   * would hide the very summary this block exists to show. *Name this fight* promotes the
   * autosave the battle's end already wrote rather than writing a second entry — this component
   * only calls `onNameFight`; `AppState.nameFinishedFight` does the actual rename.
   */
  let {
    finalState,
    fightStartState,
    autosaveId,
    onNameFight,
  }: {
    finalState: BattleState;
    fightStartState: BattleState;
    autosaveId: number | null;
    /** Resolves to whether the name was saved. */
    onNameFight: (name: string) => Promise<boolean>;
  } = $props();

  const summary = $derived(summarizeOutcome(finalState, fightStartState));

  const outcomeLabel: Record<BattleOutcome, () => string> = {
    'creature-defeated': m.rail_outcome_creature_defeated,
    'heroes-defeated': m.rail_outcome_heroes_defeated,
    withdrawal: m.rail_outcome_withdrawal,
    aborted: m.rail_outcome_aborted,
  };

  // A fresh autosave id (a new fight ending) reopens the name field rather than leaving a
  // previous fight's "saved" confirmation on screen. The id going to `null` is not one: that is
  // the rename itself succeeding, and the confirmation must stay.
  let name = $state('');
  let named = $state(false);
  let lastAutosaveId = $state(untrack(() => autosaveId));
  $effect(() => {
    if (autosaveId !== null && autosaveId !== lastAutosaveId) {
      lastAutosaveId = autosaveId;
      name = '';
      named = false;
    }
  });

  async function submitName(): Promise<void> {
    if (name.trim() === '') return;
    named = await onNameFight(name.trim());
  }
</script>

<div class="flex flex-col gap-3">
  <h2 class="text-lg">{outcomeLabel[summary.outcome]()}</h2>

  <div class="flex flex-col divide-y divide-(--color-rule) text-sm">
    {#each summary.heroes as row (row.hero)}
      <div class="flex flex-wrap items-center justify-between gap-2 py-1">
        <span>{HERO_EMOJI[row.hero]} {heroLabel(row.hero)}</span>
        <span class="nums">
          {row.knockedOut
            ? m.outcome_block_hero_knocked_out({
                willpower: row.willpower,
                strength: row.strength,
              })
            : m.outcome_block_hero_final({ willpower: row.willpower, strength: row.strength })}
        </span>
      </div>
    {/each}
  </div>

  <p class="nums text-sm text-(--color-ink-soft)">
    {m.outcome_block_hours_line({ hours: summary.hoursSpent, overtime: summary.overtimeSpent })}
  </p>

  {#if autosaveId !== null && !named}
    <form
      class="flex flex-wrap gap-2"
      onsubmit={(e) => {
        e.preventDefault();
        void submitName();
      }}
    >
      <label class="flex flex-1 flex-col gap-1">
        <span class="text-sm">{m.outcome_block_name_label()}</span>
        <input type="text" class="rounded border border-(--color-rule) p-1" bind:value={name} />
      </label>
      <button type="submit" class="selector-tab self-end">{m.outcome_block_name_action()}</button>
    </form>
  {:else if named}
    <p class="text-sm text-(--color-ink-soft)">
      {m.outcome_block_named_confirmation({ name })}
    </p>
  {/if}
</div>
