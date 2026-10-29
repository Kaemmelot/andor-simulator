<script lang="ts">
  import HelpButton from './HelpButton.svelte';
  import HelpLabel from './HelpLabel.svelte';
  import type { HeroState, Issue, SetupInputs } from '../engine';
  import { m } from '../i18n';
  import { effectivePlayerCount } from './creature-presets';
  import { fieldIssue, issueText } from './issue-text';

  /**
   * The Group card (spec §13.5): allies and player count only. Difficulty deliberately lives in
   * Settings instead, despite both filling the legend-card strength — see the spec note there.
   * The only two `kind: 'group'` issues `validate()` ever emits — no participating hero, too many
   * herb tokens of one bonus — render here, since this is the closest thing either has to "the
   * field" (spec §6): neither names a single hero or a creature field.
   */
  let {
    allies,
    setup,
    heroes,
    issues,
    onUpdateAllies,
    onUpdateSetup,
  }: {
    allies: { thorald: boolean; dwarves: boolean };
    setup: SetupInputs;
    heroes: readonly HeroState[];
    issues: readonly Issue[];
    onUpdateAllies: (
      updater: (allies: { thorald: boolean; dwarves: boolean }) => {
        thorald: boolean;
        dwarves: boolean;
      },
    ) => void;
    onUpdateSetup: (value: number | null) => void;
  } = $props();

  const effective = $derived(effectivePlayerCount(heroes, setup.playerCountOverride));
  const noParticipatingHeroIssue = $derived(fieldIssue(issues, { kind: 'group', field: 'heroes' }));
  const herbTokenIssue = $derived(fieldIssue(issues, { kind: 'group', field: 'herbs' }));
</script>

<div class="flex flex-col gap-4">
  {#if noParticipatingHeroIssue}
    <p class="text-sm text-(--color-wax)">{issueText(noParticipatingHeroIssue)}</p>
  {/if}

  <div class="flex flex-col gap-2">
    <div class="flex items-center gap-2">
      <h3 class="text-sm text-(--color-ink-soft)">{m.group_panel_allies_heading()}</h3>
      <HelpButton topic="allies" label={m.group_panel_allies_heading()} />
    </div>
    <label class="flex items-center gap-2">
      <input
        type="checkbox"
        checked={allies.thorald}
        onchange={(e) => {
          const checked = e.currentTarget.checked;
          onUpdateAllies((a) => ({ ...a, thorald: checked }));
        }}
      />
      {m.ally_thorald()}
    </label>
    <label class="flex items-center gap-2">
      <input
        type="checkbox"
        checked={allies.dwarves}
        onchange={(e) => {
          const checked = e.currentTarget.checked;
          onUpdateAllies((a) => ({ ...a, dwarves: checked }));
        }}
      />
      {m.ally_dwarves()}
    </label>
  </div>

  <div class="flex flex-col gap-1">
    <HelpLabel
      for="group-player-count"
      label={m.group_panel_player_count_label()}
      topic="players"
    />
    <select
      id="group-player-count"
      class="native-select"
      value={setup.playerCountOverride === null ? 'auto' : String(setup.playerCountOverride)}
      onchange={(e) => {
        const v = e.currentTarget.value;
        onUpdateSetup(v === 'auto' ? null : Number(v));
      }}
    >
      <option value="auto">{m.group_panel_player_count_auto()} ({effective})</option>
      <option value="2">2</option>
      <option value="3">3</option>
      <option value="4">4</option>
    </select>
  </div>

  {#if herbTokenIssue}
    <p class="text-sm text-(--color-wax)">{issueText(herbTokenIssue)}</p>
  {/if}
</div>
