import { mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Answer, type BattleState, step } from '../engine';
import { m } from '../i18n';
import { createDefaultBattleState } from '../state';
import RoundSheet from './RoundSheet.svelte';

// The dragon's card is a blocking row of the sheet (spec §9.2, §10.2): Next must stop on it, the
// Resolve button must close the round, and the held sheet must say what the card did.
const mounted: object[] = [];
afterEach(() => {
  for (const component of mounted.splice(0)) void unmount(component);
  document.body.innerHTML = '';
});

function dragonBattle(): BattleState {
  const base = createDefaultBattleState(1);
  return {
    ...base,
    heroes: base.heroes.slice(0, 1).map((hero) => ({ ...hero, participating: true, strength: 60 })),
    creature: {
      ...base.creature,
      presetKind: 'dragon',
      strength: 0,
      health: { unit: 'lives' },
      dice: { die: 'black', counts: [3, 3, 3] },
      dragonCards: ['card4', 'card1'], // a win on card 4 has nothing to choose
      dragonCardsPinned: true,
    },
  };
}

const buttons = () => [...document.body.querySelectorAll('button')];
const buttonNamed = (name: string) => buttons().find((b) => b.textContent?.trim() === name);

describe('RoundSheet on a dragon (ticket 21)', () => {
  it('stops on the card, resolves it, and holds the finished round with its card', async () => {
    const state = $state({ battle: dragonBattle(), snapshots: [] as BattleState[] });
    mounted.push(
      mount(RoundSheet, {
        target: document.body,
        props: {
          get battleState() {
            return state.battle;
          },
          get snapshots() {
            return state.snapshots;
          },
          marginalNotes: [],
          finishedFightAutosaveId: null,
          onStep: (answer?: Answer) => {
            // The app snapshots each round boundary; the held sheet is rebuilt from that snapshot.
            if (state.snapshots.length === 0) state.snapshots = [state.battle];
            const result = step(state.battle, answer);
            state.battle = result.state;
            return result;
          },
          onEditBattleState: vi.fn(),
          onStepBack: vi.fn(),
          onReopenRound: vi.fn(),
          onRevertEdit: vi.fn(),
          onNewBattle: vi.fn(),
          onNextBattle: vi.fn(),
          onNameFight: vi.fn(),
          onAdvance: vi.fn(),
          onAdvanceToEnd: vi.fn(),
        },
      }),
    );

    buttonNamed(m.round_sheet_next())!.click(); // the hero's row
    await tick();
    expect(buttonNamed(m.dragon_card_resolve())).toBeUndefined();
    buttonNamed(m.round_sheet_next())!.click(); // the creature's roll, a step of its own
    await tick();
    expect(buttonNamed(m.dragon_card_resolve())).toBeDefined();
    expect(buttonNamed(m.round_sheet_next())?.disabled).toBe(true);
    expect(state.battle.round).toBe(0); // the card has not closed the round yet

    buttonNamed(m.dragon_card_resolve())!.click();
    await tick();
    expect(state.battle.round).toBe(1);
    expect(state.battle.creature.dragonCards).toEqual(['card1']); // the win removed the card
    expect(buttonNamed(m.round_sheet_apply())).toBeDefined();
    expect(document.body.textContent).toContain(m.dragon_card_resolved_effect());
  });
});
