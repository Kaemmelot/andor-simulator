import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import type { HeroState } from '../engine';
import { setLocale } from '../i18n';
import { createAppState, createDefaultBattleState } from '../state';
import RoundSheet from './RoundSheet.svelte';

// The sheet wired to a real AppState, the way App.svelte wires it: what a closed round still
// lets the table change before Apply, and what the step-back button says.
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

async function mountPlay(opts: { heroes?: HeroState[]; waits?: boolean; seed?: number } = {}) {
  const base = createDefaultBattleState(opts.seed ?? 7);
  const round0 = {
    ...base,
    heroes: opts.heroes ?? [
      makeHero({
        kind: 'warrior',
        currentWillpower: 20,
        items: { ...makeHero({}).items, shieldUses: 2 },
      }),
    ],
    dieTrainWaits: opts.waits ?? false,
    // Strong enough that the hero always loses round 1 (so the shield is offered), weak enough
    // that he survives it.
    creature: {
      ...base.creature,
      strength: 12,
      health: { unit: 'willpower' as const, current: 999 },
    },
  };
  const appState = await createAppState({
    inMemoryStorage: true,
    workerClient: { run: () => 1, cancel() {}, subscribe: () => () => {} },
    createDefaultState: () => round0,
  });
  setLocale('en');
  appState.setMode('play');
  mounted.push(
    mount(RoundSheet, {
      target: document.body,
      props: {
        get battleState() {
          return appState.battleState;
        },
        get snapshots() {
          return appState.snapshots;
        },
        get marginalNotes() {
          return appState.marginalNotes;
        },
        get roundInProgress() {
          return appState.roundInProgress;
        },
        get roundBroken() {
          return appState.roundBroken;
        },
        finishedFightAutosaveId: null,
        onStep: (answer, at) => appState.step(answer, at),
        onEditBattleState: (updater) => appState.editBattleState(updater),
        onStepBack: () => appState.stepBack(),
        onReopenRound: () => appState.reopenLastRound(),
        onRevertEdit: () => appState.revertEdit(),
        onNewBattle: () => appState.newBattle(),
        onNextBattle: () => appState.nextBattle(),
        onNameFight: () => Promise.resolve(false),
        onAdvance: () => appState.autopilotStep(),
        onAdvanceToEnd: () => appState.autopilotToEnd(),
      },
    }),
  );
  return appState;
}

const buttons = () => [...document.body.querySelectorAll('button')];
const byText = (text: string) => buttons().find((b) => b.textContent?.trim() === text);

async function playRoundToApply(): Promise<void> {
  for (let i = 0; i < 10 && byText('Apply') === undefined; i += 1) {
    byText('Next')?.click();
    flushSync();
    await tick();
  }
  expect(byText('Apply')).toBeDefined();
}

describe('RoundSheet in play, wired to AppState', () => {
  it('shows the creature’s dice once the round has closed, each one editable', async () => {
    await mountPlay();
    await playRoundToApply();
    const creatureDice = buttons().filter((b) =>
      b.getAttribute('aria-label')?.startsWith('Creature'),
    );
    expect(creatureDice.length).toBeGreaterThan(0);
    expect(creatureDice.every((b) => !b.disabled)).toBe(true);
  });

  it('keeps a closed round’s item toggles live until Apply, and re-closes it after an edit', async () => {
    const appState = await mountPlay();
    await playRoundToApply();
    const shield = buttons().find((b) => b.getAttribute('aria-label') === 'Raise the shield');
    expect(shield?.disabled).toBe(false);
    expect(shield?.getAttribute('aria-pressed')).toBe('false');
    const before = appState.battleState.heroes[0]!.currentWillpower;
    shield!.click();
    flushSync();
    await tick();
    // Replayed with the shield up: the round closed again, and this time it cost no willpower.
    expect(appState.battleState.round).toBe(1);
    expect(appState.battleState.heroes[0]!.currentWillpower).toBeGreaterThan(before);
    const pressed = buttons().find((b) => b.getAttribute('aria-label') === 'Raise the shield');
    expect(pressed?.getAttribute('aria-pressed')).toBe('true');
  });

  it('labels step back by context: the round start while one is held, a round once applied', async () => {
    await mountPlay();
    await playRoundToApply();
    expect(byText('Back to the start of the round')).toBeDefined();
    byText('Apply')!.click();
    flushSync();
    await tick();
    expect(byText('Step back a round')).toBeDefined();
  });

  const party = () => [
    makeHero({ kind: 'warrior', currentWillpower: 20 }),
    makeHero({ kind: 'dwarf', currentWillpower: 20 }),
    makeHero({ kind: 'wizard', currentWillpower: 20 }),
  ];
  const rowText = () =>
    [...document.querySelectorAll('h3 button')].map((b) =>
      b.closest('div')!.textContent!.replace(/\s+/g, ' ').trim(),
    );
  const flipToggles = () =>
    buttons().filter((b) => b.getAttribute('aria-label')?.startsWith('Flip'));
  async function click(button: HTMLButtonElement | undefined) {
    button!.click();
    flushSync();
    await tick();
  }

  it('offers a hero’s flip only once his row has been reached', async () => {
    await mountPlay({ heroes: party() });
    await click(byText('Next'));
    // The engine has rolled the dwarf already (his flip is its next decision); the sheet has not.
    expect(rowText()[1]).toContain('rolling next');
    expect(flipToggles().length).toBe(4); // the warrior's four dice only
  });

  it('keeps later rows hidden after a flip lets the engine roll the rest of the round', async () => {
    await mountPlay({ heroes: party() });
    await click(byText('Next'));
    await click(flipToggles()[0]);
    expect(rowText()[1]).toContain('rolling next');
    expect(rowText()[2]).not.toMatch(/\d/);
    expect(byText('Apply')).toBeUndefined();
    expect(byText('Next')).toBeDefined();
  });

  it('clears every landed die when going back to the start of the round', async () => {
    await mountPlay({ heroes: party() });
    await click(byText('Next'));
    await click(byText('Next'));
    expect(rowText()[1]).toMatch(/Dwarf \d+/);
    await click(byText('Back to the start of the round'));
    expect(rowText()[0]).toContain('rolling next');
    expect(rowText()[1]).not.toMatch(/\d/);
    expect(buttons().some((b) => b.getAttribute('aria-label')?.includes('edit die'))).toBe(false);
  });

  it('makes every remaining hero and then the creature a step of their own after a flip', async () => {
    await mountPlay({ heroes: party() });
    await click(byText('Next'));
    await click(flipToggles()[0]);
    const creatureDice = () =>
      buttons().filter((b) => b.getAttribute('aria-label')?.startsWith('Creature'));
    await click(byText('Next')); // dwarf
    expect(rowText()[1]).toMatch(/Dwarf \d+/);
    expect(rowText()[2]).toContain('rolling next');
    await click(byText('Next')); // wizard
    expect(rowText()[2]).toMatch(/Wizard \d+/);
    expect(creatureDice()).toHaveLength(0);
    expect(byText('Apply')).toBeUndefined();
    await click(byText('Next')); // creature
    expect(creatureDice().length).toBeGreaterThan(0);
    expect(byText('Apply')).toBeDefined();
  });
});
