import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Answer, type BattleState, type HeroState, step } from '../engine';
import { createDefaultBattleState } from '../state';
import RoundSheet from './RoundSheet.svelte';

// The sheet's `inert` flag is one derived value its guards read; this pins that `autopilot`
// really reaches every control (spec §10.11) — the repo has no other component tests.
function makeHero(overrides: Partial<HeroState>): HeroState {
  return {
    kind: 'warrior',
    participating: true,
    currentWillpower: 10,
    strength: 5,
    wpModifier: 0,
    strModifier: 0,
    hours: 7,
    overtime: 3,
    retreatThreshold: 0,
    items: { helm: false, runeStones: false, brewPortions: 0, shieldUses: 0, herbs: [] },
    locks: { brew: false, shield: false },
    ...overrides,
  };
}

const mounted: object[] = [];
afterEach(() => {
  for (const component of mounted.splice(0)) void unmount(component);
  document.body.innerHTML = '';
});

function mountSheet(props: {
  autopilot: boolean;
  dieTrainWaits?: boolean;
  showProjectedBattleValue?: boolean;
  showWizardFlipHint?: boolean;
}) {
  const base = createDefaultBattleState(1);
  const state = $state<{ autopilot: boolean; battle: BattleState }>({
    autopilot: props.autopilot,
    battle: {
      ...base,
      heroes: [makeHero({ kind: 'warrior' }), makeHero({ kind: 'wizard' })],
      dieTrainWaits: props.dieTrainWaits ?? false,
    },
  });
  const onAdvance = vi.fn();
  const onAdvanceToEnd = vi.fn();
  mounted.push(
    mount(RoundSheet, {
      target: document.body,
      props: {
        get autopilot() {
          return state.autopilot;
        },
        get battleState() {
          return state.battle;
        },
        showProjectedBattleValue: props.showProjectedBattleValue ?? false,
        showWizardFlipHint: props.showWizardFlipHint ?? false,
        snapshots: [],
        marginalNotes: [],
        finishedFightAutosaveId: null,
        onStep: (answer?: Answer) => {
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
        onAdvance,
        onAdvanceToEnd,
      },
    }),
  );
  return { state, onAdvance, onAdvanceToEnd };
}

const buttons = () => [...document.body.querySelectorAll('button')];

describe('RoundSheet in autopilot (spec §10.11, ticket 18)', () => {
  it('offers the two Advance buttons instead of Next, and every row is inert', () => {
    const { onAdvance, onAdvanceToEnd } = mountSheet({ autopilot: true });
    const labels = buttons().map((b) => b.textContent?.trim());
    expect(labels).toContain('Advance one round');
    expect(labels).toContain('Advance to the end');
    expect(labels).not.toContain('Next');
    const rowSelects = buttons().filter((b) =>
      b.getAttribute('aria-label')?.includes('current one'),
    );
    expect(rowSelects.length).toBeGreaterThan(0);
    expect(rowSelects.every((b) => b.disabled)).toBe(true);
    buttons()
      .find((b) => b.textContent?.includes('Advance one'))!
      .click();
    buttons()
      .find((b) => b.textContent?.includes('Advance to'))!
      .click();
    expect(onAdvance).toHaveBeenCalledOnce();
    expect(onAdvanceToEnd).toHaveBeenCalledOnce();
  });

  it('drops an open die-train reveal when switching to autopilot', async () => {
    const { state } = mountSheet({ autopilot: false, dieTrainWaits: true });
    buttons()
      .find((b) => b.textContent?.trim() === 'Next')!
      .click();
    await tick();
    expect(document.body.querySelector('[role="radiogroup"]')).not.toBeNull();
    state.autopilot = true;
    flushSync();
    await tick();
    expect(document.body.querySelector('[role="radiogroup"]')).toBeNull();
  });
});

describe('the projected-battle-value advisory (spec §10.8, ticket 20)', () => {
  const foot = () => document.body.textContent ?? '';
  const stepOnce = async () => {
    buttons()
      .find((b) => b.textContent?.trim() === 'Next')!
      .click();
    await tick();
  };

  it('adds an "expected" line under the committed foot only when switched on', async () => {
    mountSheet({ autopilot: false, showProjectedBattleValue: true });
    await stepOnce();
    expect(foot()).toMatch(/heroes \d+\s+·\s+creature/);
    expect(foot()).toMatch(/Expected battle value: heroes [\d.]+ · creature [\d.]+/);
  });

  it('shows no projected line by default', async () => {
    mountSheet({ autopilot: false });
    await stepOnce();
    expect(foot()).not.toMatch(/Expected battle value/);
  });

  it('puts the policy’s flip threshold beside the flip choices only when switched on', async () => {
    mountSheet({ autopilot: false, showWizardFlipHint: true });
    await stepOnce();
    expect(foot()).toMatch(/Flip only for a gain of \d+\.\d{2} or more/);
  });

  it('shows no flip hint by default', async () => {
    mountSheet({ autopilot: false });
    await stepOnce();
    expect(foot()).toMatch(/Flip \d+/);
    expect(foot()).not.toMatch(/Flip only for a gain/);
  });
});
