<script lang="ts">
  import { untrack } from 'svelte';
  import {
    type CardAllocation,
    type CardAnswer,
    type CardId,
    type Effect,
    type HeroKind,
    allocationProgress,
    capacityOf,
    heldItems,
  } from '../engine';
  import { heroLabel, m } from '../i18n';
  import {
    CARD_OUTCOMES,
    type CardPoint,
    DRAGON_EMOJI,
    EFFECT_EMOJI,
    bumpAmount,
    cardSignature,
    draftAnswer,
    draftIssue,
    effectText,
    initialDraft,
    outcomeLabel,
    pickItem,
    raiseShield,
    sectionLines,
    selectOption,
    toggleTarget,
  } from './dragon-card';
  import { HERO_EMOJI, ITEM_EMOJI } from './emoji';

  /**
   * The dragon's card as a row of the round sheet (spec §9.4, §10.2): the card turned face up, a
   * *different card* picker beside it (a card draw is an override on the same terms as a die), then
   * the group's decision — raise one shield, or take the effect with the option and allocation the
   * section offers. Nothing here is a second rule: what is legal is `checkCardAnswer`, the same
   * code the engine rejects an answer with, and "2 of 2 allocated" is `allocationProgress`.
   */
  let {
    point,
    stack,
    cardWillpowerGain,
    onPickCard,
    onResolve,
  }: {
    point: CardPoint;
    /** The remaining cards, top first — what the picker offers. */
    stack: readonly CardId[];
    cardWillpowerGain: number;
    onPickCard: (card: CardId) => void;
    onResolve: (answer: CardAnswer) => void;
  } = $props();

  // A new card (or a different round) is a new decision: the parent keys this component on it.
  let draft = $state(untrack(() => initialDraft(point)));

  const issue = $derived(draftIssue(point, draft));
  const effect = $derived<Effect | undefined>(point.effects[draft.option]);
  const progress = $derived(
    effect === undefined ? null : allocationProgress(effect, point.participants, draft.allocation),
  );
  const isSplit = $derived(
    effect !== undefined &&
      (effect.kind === 'loseStrength' ||
        effect.kind === 'loseWillpower' ||
        effect.kind === 'gainWillpower') &&
      effect.scope === 'group',
  );

  function amountOf(hero: HeroKind): number {
    return draft.allocation.find((entry) => entry.hero === hero)?.amount ?? 0;
  }

  function chosen(hero: HeroKind): boolean {
    return draft.allocation.some((entry) => entry.hero === hero);
  }

  /** Heroes a single-target effect may land on: for a raise, only those below the value. */
  function targets(e: Effect) {
    return e.kind === 'raiseWillpower'
      ? point.participants.filter((hero) => hero.currentWillpower < e.to)
      : e.kind === 'refillBrew'
        ? point.participants.filter((hero) => hero.items.brewPortions === 1)
        : point.participants;
  }

  const ITEM_NAME = {
    helm: () => m.item_helm(),
    runeStones: () => m.item_rune_stones(),
    brew: (count: number) => m.dragon_card_item_brew({ count }),
    shield: (count: number) => m.dragon_card_item_shield({ count }),
    herb: (bonus: number) => m.dragon_card_item_herb({ bonus }),
  };

  function itemLabel(pair: { hero: HeroKind; item: CardAllocation['item']; tokenIndex?: number }) {
    const hero = point.participants.find((h) => h.kind === pair.hero);
    if (hero === undefined || pair.item === undefined) return '';
    const name =
      pair.item === 'brew'
        ? ITEM_NAME.brew(hero.items.brewPortions)
        : pair.item === 'shield'
          ? ITEM_NAME.shield(hero.items.shieldUses)
          : pair.item === 'herb'
            ? ITEM_NAME.herb(hero.items.herbs[pair.tokenIndex ?? 0]?.bonus ?? 0)
            : ITEM_NAME[pair.item]();
    return `${HERO_EMOJI[pair.hero]} ${heroLabel(pair.hero)} · ${ITEM_EMOJI[pair.item]} ${name}`;
  }

  function sameItem(a: CardAllocation | undefined, b: CardAllocation): boolean {
    return (
      a !== undefined &&
      a.hero === b.hero &&
      a.item === b.item &&
      (a.tokenIndex ?? 0) === (b.tokenIndex ?? 0)
    );
  }
</script>

<section class="flex flex-col gap-2 py-2" aria-labelledby="dragon-card-heading">
  <h3 id="dragon-card-heading" class="text-base font-normal">
    {DRAGON_EMOJI}
    {m.dragon_card_heading()}
  </h3>

  <!-- The card, identified by all of its effects (spec §9.9); the section the round selected is bold. -->
  <div class="flex flex-col gap-1 text-sm">
    {#each CARD_OUTCOMES as outcome (outcome)}
      <p class:font-bold={outcome === point.outcome}>
        <span class="text-(--color-ink-soft)">{outcomeLabel(outcome)}:</span>
        {#each sectionLines(point.card, outcome, cardWillpowerGain) as line, i (i)}
          {#if i > 0}<span class="text-(--color-ink-soft)"> {m.card_effect_or()} </span>{/if}
          <span>{line.emoji} {line.text}</span>
        {/each}
      </p>
    {/each}
  </div>

  <label class="flex flex-wrap items-center gap-2 text-sm">
    <span>{m.dragon_card_different()}</span>
    <select
      class="native-select"
      aria-label={m.dragon_card_picker_label()}
      value={point.card}
      onchange={(e) => onPickCard(e.currentTarget.value as CardId)}
    >
      {#each stack as card (card)}
        <option value={card}>{cardSignature(card, cardWillpowerGain)}</option>
      {/each}
    </select>
  </label>

  {#if point.blockable && point.shielders.length > 0}
    <fieldset class="flex flex-wrap items-center gap-2 text-sm">
      <legend class="sr-only">{m.dragon_card_shield_heading()}</legend>
      {#each point.shielders as hero (hero)}
        <button
          type="button"
          class="selector-tab"
          aria-pressed={draft.shield === hero}
          onclick={() => (draft = raiseShield(draft, draft.shield === hero ? null : hero))}
        >
          {ITEM_EMOJI.shield}
          {m.dragon_card_shield_raise({ hero: heroLabel(hero) })}
        </button>
      {/each}
      <button
        type="button"
        class="selector-tab"
        aria-pressed={draft.shield === null}
        onclick={() => (draft = raiseShield(draft, null))}
      >
        {m.dragon_card_take_effect()}
      </button>
    </fieldset>
  {/if}

  {#if draft.shield === null}
    {#if point.effects.length > 1}
      <div
        role="radiogroup"
        class="flex flex-col gap-1 text-sm"
        aria-label={m.dragon_card_heading()}
      >
        {#each point.effects as branch, index (index)}
          {const forced = $derived(point.forcedOption === index)}
          <label class="flex items-center gap-2">
            <input
              type="radio"
              name="dragon-card-option"
              checked={draft.option === index}
              disabled={point.forcedOption !== null && point.forcedOption !== index}
              onchange={() => (draft = selectOption(point, draft, index as 0 | 1))}
            />
            <span>{EFFECT_EMOJI[branch.kind]} {effectText(branch)}</span>
            {#if forced}<span class="text-xs text-(--color-ink-soft)">
                ({m.dragon_card_forced()})
              </span>{/if}
          </label>
        {/each}
      </div>
    {/if}

    {#if effect !== undefined}
      <div class="flex flex-col gap-1 text-sm">
        {#if isSplit}
          {#each point.participants as hero (hero.kind)}
            <div class="flex items-center gap-2">
              <span class="min-w-24">{HERO_EMOJI[hero.kind]} {heroLabel(hero.kind)}</span>
              <button
                type="button"
                class="selector-tab"
                aria-label={m.dragon_card_amount_less({ hero: heroLabel(hero.kind) })}
                disabled={amountOf(hero.kind) === 0}
                onclick={() => (draft = bumpAmount(draft, hero.kind, -1))}
              >
                -
              </button>
              <span class="nums" aria-live="polite">{amountOf(hero.kind)}</span>
              <button
                type="button"
                class="selector-tab"
                aria-label={m.dragon_card_amount_more({ hero: heroLabel(hero.kind) })}
                disabled={amountOf(hero.kind) >= capacityOf(effect, hero) ||
                  (progress !== null && progress.have >= (progress.need ?? 0))}
                onclick={() => (draft = bumpAmount(draft, hero.kind, 1))}
              >
                +
              </button>
            </div>
          {/each}
        {:else if effect.kind === 'loseItem' || effect.kind === 'exchangeItemForStrength'}
          <div class="flex flex-wrap gap-2">
            {#each heldItems(point.participants) as pair, i (i)}
              <button
                type="button"
                class="selector-tab"
                aria-pressed={sameItem(draft.allocation[0], pair)}
                onclick={() => (draft = pickItem(draft, pair))}
              >
                {itemLabel(pair)}
              </button>
            {/each}
            {#if effect.kind === 'exchangeItemForStrength'}
              <button
                type="button"
                class="selector-tab"
                aria-pressed={draft.allocation.length === 0}
                onclick={() => (draft = pickItem(draft, null))}
              >
                {m.dragon_card_decline_trade()}
              </button>
            {/if}
          </div>
        {:else if effect.kind === 'nothing'}
          <p class="text-(--color-ink-soft)">{m.dragon_card_nothing_to_choose()}</p>
        {:else}
          <div class="flex flex-wrap gap-2">
            {#each targets(effect) as hero (hero.kind)}
              <button
                type="button"
                class="selector-tab"
                aria-pressed={chosen(hero.kind)}
                onclick={() =>
                  (draft = toggleTarget(
                    draft,
                    hero.kind,
                    effect.kind === 'refillBrew' ? effect.upTo : 1,
                  ))}
              >
                {HERO_EMOJI[hero.kind]}
                {heroLabel(hero.kind)}
              </button>
            {/each}
          </div>
        {/if}
        {#if progress !== null && progress.need !== null && progress.need > 0}
          <p class="nums text-xs text-(--color-ink-soft)">
            {m.dragon_card_allocated({ have: progress.have, need: progress.need })}
          </p>
        {/if}
      </div>
    {/if}
  {/if}

  <div class="flex flex-wrap items-center gap-2">
    <button
      type="button"
      class="selector-tab"
      disabled={issue !== null}
      onclick={() => onResolve(draftAnswer(point, draft))}
    >
      {m.dragon_card_resolve()}
    </button>
  </div>
</section>
