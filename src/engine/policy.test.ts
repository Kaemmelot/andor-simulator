import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION } from '../config';
import {
  type Answer,
  type BattleState,
  type CreatureState,
  type DecisionPoint,
  type HeroState,
  type RoundProgress,
  type RoundProgressHero,
  step,
} from './battle';
import { HERO_BOARDS, type HeroKind } from './domain';
import { BLACK_DIE_EXPECTED_VALUE, expectedValue } from './expectations';
import { createPrngState } from './rng';
import {
  POLICY_ASSUMPTIONS,
  bestFlipGain,
  expectedFinalDieValue,
  futureFlipGain,
  policy,
  wizardFlipThreshold,
  project,
  projectedRollShape,
  wholeRollFlipGain,
} from './policy';

/** An empty round-as-it-stands, for decision points these tests build by hand: no hero has rolled
 *  and the creature has not either (`RoundProgress.creature`, spec §10.2's last row). */
function emptyRoundProgress(heroes: RoundProgressHero[] = []): RoundProgress {
  return {
    heroes,
    allyBonus: 0,
    creature: {
      strength: 0,
      strModifier: 0,
      dieValue: null,
      diceFaces: [],
      diceFacesStartIndex: null,
    },
    drawIndex: 0,
  };
}

// ---------------------------------------------------------------------------
// Fixture builders — a config is a battle state with no holes (spec §4.3).
// ---------------------------------------------------------------------------

function makeHero(kind: HeroKind, overrides: Partial<HeroState> = {}): HeroState {
  return {
    kind,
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

function makeCreature(overrides: Partial<CreatureState> = {}): CreatureState {
  return {
    presetKind: 'gor',
    name: null,
    note: '',
    strength: 2,
    health: { unit: 'willpower', current: 4 },
    dice: { die: 'd6', counts: [2, 3, 3] },
    wpModifier: 0,
    strModifier: 0,
    dragonCards: [],
    dragonCardsPinned: false,
    cardWillpowerGain: 4,
    ...overrides,
  };
}

function makeState(overrides: Partial<BattleState> = {}): BattleState {
  const seed = overrides.seed ?? 12345;
  return {
    schemaVersion: SCHEMA_VERSION,
    seed,
    prngState: createPrngState(seed),
    round: 0,
    outcome: null,
    dieTrainWaits: false,
    heroes: [makeHero('warrior')],
    allies: { thorald: false, dwarves: false },
    creature: makeCreature(),
    setup: { difficulty: 'normal', playerCountOverride: null },
    policy: { itemsPolicy: 'auto', shieldThreshold: 5, brewThreshold: 3, strengthThreshold: 1 },
    log: [],
    roundAnswers: [],
    roundDieOverrides: [],
    ...overrides,
  };
}

function progressHero(
  kind: HeroKind,
  overrides: Partial<RoundProgressHero> = {},
): RoundProgressHero {
  return {
    hero: kind,
    strength: 5,
    strModifier: 0,
    currentWillpower: 10,
    wpModifier: 0,
    helmActive: false,
    runeStones: false,
    dieValue: null,
    diceFaces: [],
    diceFacesDie: null,
    diceFacesStartIndex: null,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// The engine does not import the policy (spec §5.1, §7)
// ---------------------------------------------------------------------------

describe('the layering', () => {
  it('is never imported by the engine itself — policy is layered on top of it', () => {
    const sources = import.meta.glob(
      ['./battle.ts', './dice.ts', './expectations.ts', './domain.ts', './rng.ts', './index.ts'],
      { query: '?raw', import: 'default', eager: true },
    ) as Record<string, string>;
    for (const source of Object.values(sources)) {
      // The barrel's two policy re-exports are the advisories' seam (spec §10.9); nothing else.
      const rest = source.replace(/^export (type )?\{[^}]*\} from '\.\/policy';$/gm, '');
      expect(rest).not.toMatch(/from '\.\/policy'/);
    }
  });

  it('names every fixed assumption of §7.10 as a stable code, never a sentence', () => {
    expect(POLICY_ASSUMPTIONS).toContain('greedy-allocation-in-hero-order');
    expect(POLICY_ASSUMPTIONS).toContain('archer-optimal-stopping-table');
    for (const assumption of POLICY_ASSUMPTIONS) {
      expect(assumption).toMatch(/^[a-z-]+$/);
    }
  });
});

// ---------------------------------------------------------------------------
// The archer — exact optimal stopping (spec §7.1)
// ---------------------------------------------------------------------------

function archerStopPoint(die: number, diceRemaining: number): DecisionPoint {
  return {
    id: 'DP-ARCHER-STOP',
    round: 1,
    hero: 'archer',
    die,
    diceRolled: 1,
    diceRemaining,
    roundProgress: emptyRoundProgress(),
    legalOptions: ['stop', 'continue'],
  };
}

describe('DP-ARCHER-STOP', () => {
  const state = makeState({ heroes: [makeHero('archer')] });

  it('keeps at 4 with one die still to come, and at 5 with two or more', () => {
    expect(policy(archerStopPoint(4, 1), state).value).toBe('stop');
    expect(policy(archerStopPoint(3, 1), state).value).toBe('continue');
    expect(policy(archerStopPoint(5, 2), state).value).toBe('stop');
    expect(policy(archerStopPoint(4, 2), state).value).toBe('continue');
  });

  it('differs from the naive expected-value rule on a 4 with three or four dice to come', () => {
    // The naive "stop at 3.5" rule would keep this 4; optimal stopping rolls on.
    expect(policy(archerStopPoint(4, 3), state).value).toBe('continue');
    expect(policy(archerStopPoint(4, 4), state).value).toBe('continue');
  });

  it('records the stopping value it was tested against', () => {
    const answer = policy(archerStopPoint(4, 3), state);
    expect(answer.answerer).toBe('auto');
    expect(answer.rationale).toEqual({
      kind: 'DP-ARCHER-STOP',
      die: 4,
      diceRemaining: 3,
      stoppingValue: 5,
    });
  });
});

// ---------------------------------------------------------------------------
// The rune stones — the comparison, not a constant (spec §7.6)
// ---------------------------------------------------------------------------

describe('DP-RUNESTONE', () => {
  it('comes out black for every row a hero can actually field', () => {
    for (const [kind, board] of Object.entries(HERO_BOARDS)) {
      const helmOptions = board.helmEffective ? [false, true] : [false];
      for (const diceCount of board.dieCounts) {
        for (const helmActive of helmOptions) {
          const state = makeState({ heroes: [makeHero(kind as HeroKind)] });
          const answer = policy(
            {
              id: 'DP-RUNESTONE',
              round: 1,
              hero: kind as HeroKind,
              diceCount,
              helmActive,
              roundProgress: emptyRoundProgress(),
              legalOptions: ['own-dice', 'black-die'],
            },
            state,
          );
          expect(answer.value).toBe('black-die');
          if (answer.rationale.kind !== 'DP-RUNESTONE') throw new Error('wrong rationale');
          expect(answer.rationale.blackDieExpectedValue).toBeCloseTo(8.667, 3);
          expect(answer.rationale.rowExpectedValue).toBeLessThan(BLACK_DIE_EXPECTED_VALUE);
        }
      }
    }
  });

  it('is a comparison: a row that beat the black die would take its own dice', () => {
    // Five dice *and* a helm — the one row that clears 8.667, and the one no hero may field.
    const state = makeState({ heroes: [makeHero('warrior')] });
    const answer = policy(
      {
        id: 'DP-RUNESTONE',
        round: 1,
        hero: 'warrior',
        diceCount: 5,
        helmActive: true,
        roundProgress: emptyRoundProgress(),
        legalOptions: ['own-dice', 'black-die'],
      },
      state,
    );
    expect(answer.value).toBe('own-dice');
  });
});

// ---------------------------------------------------------------------------
// The wizard (spec §7.2)
// ---------------------------------------------------------------------------

describe('the wizard’s exact enumerations', () => {
  it('measures the gain on the hero’s final die value, not on the die', () => {
    // §7.2's own example: flipping a 1 to a 6 gains nothing when another die already shows 6.
    expect(bestFlipGain('d6', [1, 6], 0, false).gain).toBe(0);
    // With a helm the same flip is worth 6, because 6/6 sums.
    expect(bestFlipGain('d6', [1, 6], 0, true).gain).toBe(6);
  });

  it('averages a hero’s final value over the dice he has still to roll', () => {
    // One die kept, one to come, no helm: E[max(6, x)] = 6.
    expect(expectedFinalDieValue('d6', [6], 1, false)).toBeCloseTo(6, 10);
    // E[max(1, x)] = 3.5.
    expect(expectedFinalDieValue('d6', [1], 1, false)).toBeCloseTo(3.5, 10);
  });

  it('prices a whole two-dice row at 0.972 and a three-dice archer row at 0.500', () => {
    const warrior = { die: 'd6' as const, diceCount: 2, helmActive: false, rollsOneAtATime: false };
    expect(wholeRollFlipGain(warrior)).toBeCloseTo(35 / 36, 6);
    const archer = { die: 'd6' as const, diceCount: 3, helmActive: false, rollsOneAtATime: true };
    expect(wholeRollFlipGain(archer)).toBeCloseTo(0.5, 6);
  });

  it('is worth nothing once a hero has no dice left', () => {
    expect(futureFlipGain('d6', [3], 0, false)).toBe(0);
  });
});

function wizardFlipPoint(
  ownerHero: HeroKind,
  keptDice: number[],
  laterHeroes: RoundProgressHero[],
  overrides: { diceRemaining?: number; helmActive?: boolean } = {},
): DecisionPoint {
  return {
    id: 'DP-WIZARD-FLIP',
    round: 1,
    hero: 'wizard',
    ownerHero,
    keptDice,
    die: 'd6',
    diceRemaining: overrides.diceRemaining ?? 0,
    helmActive: overrides.helmActive ?? false,
    roundProgress: emptyRoundProgress([progressHero(ownerHero), ...laterHeroes]),
    legalOptions: [
      { decision: 'decline' },
      ...keptDice.map((_, dieIndex) => ({ decision: 'flip' as const, dieIndex })),
    ],
  };
}

describe('DP-WIZARD-FLIP', () => {
  const state = makeState({ heroes: [makeHero('dwarf'), makeHero('wizard')] });

  it('flips when nothing better is left this round', () => {
    // A lone 3 on a finished row: flipping it is worth exactly 1, and no opportunity remains.
    const answer = policy(wizardFlipPoint('dwarf', [3], []), state);
    expect(answer.value).toEqual({ decision: 'flip', dieIndex: 0 });
    if (answer.rationale.kind !== 'DP-WIZARD-FLIP') throw new Error('wrong rationale');
    expect(answer.rationale.gain).toBeCloseTo(1, 10);
    expect(answer.rationale.bestGainStillExpected).toBe(0);
    expect(answer.rationale.bestGainLocation).toBe('none');
  });

  it('declines the same flip when a later hero’s whole roll is worth more', () => {
    const later = progressHero('warrior', { helmActive: true, currentWillpower: 5 });
    const answer = policy(wizardFlipPoint('dwarf', [3], [later]), state);
    expect(answer.value).toEqual({ decision: 'decline' });
    if (answer.rationale.kind !== 'DP-WIZARD-FLIP') throw new Error('wrong rationale');
    expect(answer.rationale.bestGainStillExpected).toBeGreaterThan(1);
    expect(answer.rationale.bestGainLocation).toBe('warrior');
  });

  it('exposes the threshold the decision itself used', () => {
    const later = progressHero('warrior', { helmActive: true, currentWillpower: 5 });
    const point = wizardFlipPoint('dwarf', [3], [later]);
    if (point.id !== 'DP-WIZARD-FLIP') throw new Error('wrong point');
    const answer = policy(point, state);
    if (answer.rationale.kind !== 'DP-WIZARD-FLIP') throw new Error('wrong rationale');
    expect(wizardFlipThreshold(point).threshold).toBe(answer.rationale.bestGainStillExpected);
  });

  it('never spends the flip on a hand it cannot improve', () => {
    const answer = policy(wizardFlipPoint('dwarf', [6], []), state);
    expect(answer.value).toEqual({ decision: 'decline' });
  });

  it('ignores a hero who has already rolled when looking for a better opportunity', () => {
    const rolled = progressHero('warrior', { helmActive: true, currentWillpower: 5, dieValue: 8 });
    const answer = policy(wizardFlipPoint('dwarf', [3], [rolled]), state);
    expect(answer.value).toEqual({ decision: 'flip', dieIndex: 0 });
  });
});

// ---------------------------------------------------------------------------
// The projection (spec §7.3)
// ---------------------------------------------------------------------------

describe('the projection', () => {
  it('uses resolved values where they exist and exact expectations everywhere else', () => {
    const rolled = progressHero('warrior', { dieValue: 6 });
    const unrolled = progressHero('dwarf'); // 10 willpower = band 1 = 2 dice
    const { groupValue } = project([rolled, unrolled], 4, makeCreature());
    expect(groupValue).toBeCloseTo(4 + 5 + 6 + 5 + expectedValue('d6', 2, false), 10);
  });

  it('prices the creature at strength + strModifier + E[die value], identical dice included', () => {
    const { creatureValue } = project([], 0, makeCreature());
    expect(creatureValue).toBeCloseTo(2 + expectedValue('d6', 2, true), 10);
  });

  it('projects the rune-stone carrier onto the die the policy will actually pick', () => {
    const carrier = progressHero('warrior', { runeStones: true });
    expect(projectedRollShape(carrier).die).toBe('black');
    expect(projectedRollShape(progressHero('warrior')).die).toBe('d6');
  });
});

// ---------------------------------------------------------------------------
// The brew (spec §7.3, §7.4, §7.9)
// ---------------------------------------------------------------------------

function brewPoint(
  hero: RoundProgressHero,
  values: { resolvedValue: number; doubledValue: number },
): DecisionPoint {
  return {
    id: 'DP-BREW',
    round: 1,
    hero: hero.hero,
    highestSingle: values.doubledValue / 2,
    resolvedValue: values.resolvedValue,
    doubledValue: values.doubledValue,
    roundProgress: emptyRoundProgress([hero]),
    legalOptions: ['drink', 'decline'],
  };
}

function brewState(creatureStrength: number, hero: Partial<HeroState> = {}): BattleState {
  const items = { ...makeHero('warrior').items, brewPortions: 1 as const };
  return makeState({
    heroes: [makeHero('warrior', { items, ...hero })],
    creature: makeCreature({ strength: creatureStrength }),
  });
}

describe('DP-BREW', () => {
  const roll = { resolvedValue: 6, doubledValue: 12 }; // a gain of 6

  it('declines on a round the group is already projected to win', () => {
    const point = brewPoint(progressHero('warrior'), roll);
    expect(policy(point, brewState(2)).value).toBe('decline');
  });

  it('drinks when the doubling closes the gap', () => {
    // 5 strength + a resolved 6 = 11 against 10 + 5.056; the 6-point gain more than closes it.
    const point = brewPoint(progressHero('warrior'), roll);
    expect(policy(point, brewState(10)).value).toBe('drink');
  });

  it('keeps the portion for a winnable round when the gap cannot be closed', () => {
    const survivor = progressHero('warrior', { currentWillpower: 20 });
    expect(policy(brewPoint(survivor, roll), brewState(20)).value).toBe('decline');
  });

  it('spends anyway when drinking averts the knock-out the projected shortfall would cause', () => {
    // The ~14.06 gap knocks this willpower-10 hero out; the 6-point gain drops the loss to
    // ~8.06 and the hero survives at 1.94 — the shield may not catch an unshielded knock-out.
    const fragile = progressHero('warrior', { currentWillpower: 10 });
    expect(policy(brewPoint(fragile, roll), brewState(20)).value).toBe('drink');
  });

  it('keeps the portion when drinking cannot avert the knock-out the gap would cause', () => {
    // At willpower 5 even the doubled gain (loss ~8.06) still knocks the hero out. §7.3 rejects
    // spending into a gap that stays unclosable purely for the loss-reduction it buys.
    const doomed = progressHero('warrior', { currentWillpower: 5 });
    expect(policy(brewPoint(doomed, roll), brewState(20)).value).toBe('decline');
  });

  it('refuses a doubling worth less than brewThreshold', () => {
    const point = brewPoint(progressHero('warrior'), { resolvedValue: 10, doubledValue: 12 });
    expect(policy(point, brewState(10)).value).toBe('decline');
  });

  it('records doubled value, the helm-sum alternative, the gain and the threshold', () => {
    const answer = policy(brewPoint(progressHero('warrior'), roll), brewState(10));
    expect(answer.rationale).toEqual({
      kind: 'DP-BREW',
      doubledValue: 12,
      helmSumAlternative: 6,
      gain: 6,
      brewThreshold: 3,
    });
  });

  describe('itemsPolicy', () => {
    it('always: drinks for any gain at all, ignoring brewThreshold and the gap', () => {
      const state = brewState(2);
      state.policy.itemsPolicy = 'always';
      const point = brewPoint(progressHero('warrior'), { resolvedValue: 6, doubledValue: 7 });
      expect(policy(point, state).value).toBe('drink');
    });

    it('always: still refuses a use that gains nothing', () => {
      const state = brewState(2);
      state.policy.itemsPolicy = 'always';
      const point = brewPoint(progressHero('warrior'), { resolvedValue: 8, doubledValue: 8 });
      expect(policy(point, state).value).toBe('decline');
    });

    it('never: behaves as a lock', () => {
      const state = brewState(10);
      state.policy.itemsPolicy = 'never';
      expect(policy(brewPoint(progressHero('warrior'), roll), state).value).toBe('decline');
    });

    it('a lock beats itemsPolicy, including always', () => {
      const state = brewState(10, { locks: { brew: true, shield: false } });
      state.policy.itemsPolicy = 'always';
      expect(policy(brewPoint(progressHero('warrior'), roll), state).value).toBe('decline');
    });
  });
});

// ---------------------------------------------------------------------------
// The herb (spec §7.4)
// ---------------------------------------------------------------------------

const THREE_TOKENS = [
  { tokenIndex: 0, bonus: 3 as const },
  { tokenIndex: 1, bonus: 4 as const },
  { tokenIndex: 2, bonus: 4 as const },
];

function herbPoint(dieValue: number, currentWillpower = 10, tokens = THREE_TOKENS): DecisionPoint {
  return {
    id: 'DP-HERB',
    round: 1,
    hero: 'warrior',
    availableTokens: tokens,
    roundProgress: emptyRoundProgress([progressHero('warrior', { dieValue, currentWillpower })]),
    legalOptions: [
      { decision: 'none' },
      ...tokens.map((token) => ({ decision: 'use' as const, tokenIndex: token.tokenIndex })),
    ],
  };
}

function herbState(creatureStrength: number, locked: boolean[] = [false, false, false]) {
  const items = {
    ...makeHero('warrior').items,
    herbs: locked.map((isLocked, index) => ({
      bonus: (index === 0 ? 3 : 4) as 3 | 4,
      locked: isLocked,
    })),
  };
  return makeState({
    heroes: [makeHero('warrior', { items })],
    creature: makeCreature({ strength: creatureStrength }),
  });
}

describe('DP-HERB', () => {
  it('spends nothing on a round already projected to be won', () => {
    expect(policy(herbPoint(6), herbState(2)).value).toEqual({ decision: 'none' });
  });

  it('spends the smallest token that closes the gap, keeping the +4s', () => {
    // 5 + 6 = 11 against 8 + 5.056 = 13.056: a 2.06 shortfall, which the +3 closes.
    const answer = policy(herbPoint(6), herbState(8));
    expect(answer.value).toEqual({ decision: 'use', tokenIndex: 0 });
    if (answer.rationale.kind !== 'DP-HERB') throw new Error('wrong rationale');
    expect(answer.rationale.tokenBonus).toBe(3);
    expect(answer.rationale.shortfallClosed).toBeCloseTo(2.0556, 4);
    expect(answer.rationale.tokensRetained).toBe(2);
  });

  it('takes a +4 when the +3 is not enough', () => {
    // A resolved 5 instead of a 6 leaves a 3.06 shortfall: past what the +3 can close.
    expect(policy(herbPoint(5), herbState(8)).value).toEqual({ decision: 'use', tokenIndex: 1 });
  });

  it('spends none when no token can close the gap', () => {
    expect(policy(herbPoint(6, 20), herbState(20)).value).toEqual({ decision: 'none' });
  });

  it('spends the smallest token that averts the knock-out the projected shortfall would cause', () => {
    // Nothing closes the ~14.06-point gap. At willpower 11 the +3 still knocks the hero out
    // (loss ~11.06), but the +4 drops the loss to ~10.06 and the hero survives at ~0.94 — the
    // shield may not be there to catch the unshielded knock-out, so the smallest averting token
    // (not necessarily the smallest token) is spent.
    expect(policy(herbPoint(6, 11), herbState(20)).value).toEqual({
      decision: 'use',
      tokenIndex: 1,
    });
  });

  it('spends nothing when no token can avert the knock-out the gap would cause', () => {
    // The 14-point gap knocks this willpower-10 hero out even after the best token (+4 → a
    // 10-point loss lands exactly on 0). §7.3 rejects spending into a gap that stays unclosable
    // purely for the loss-reduction it buys, so nothing is spent.
    expect(policy(herbPoint(6, 10), herbState(20)).value).toEqual({ decision: 'none' });
  });

  it('skips a locked token and takes the next one that closes the gap', () => {
    expect(policy(herbPoint(6, 10), herbState(8, [true, false, false])).value).toEqual({
      decision: 'use',
      tokenIndex: 1,
    });
  });

  it('itemsPolicy never: spends nothing even with an open gap', () => {
    const state = herbState(8);
    state.policy.itemsPolicy = 'never';
    expect(policy(herbPoint(6), state).value).toEqual({ decision: 'none' });
  });

  it('itemsPolicy always: spends the smallest token, gap or no gap', () => {
    const state = herbState(2);
    state.policy.itemsPolicy = 'always';
    expect(policy(herbPoint(6), state).value).toEqual({ decision: 'use', tokenIndex: 0 });
  });
});

// ---------------------------------------------------------------------------
// The shield (spec §7.4)
// ---------------------------------------------------------------------------

function shieldPoint(lossIfUnshielded: number, wouldKnockOut: boolean): DecisionPoint {
  return {
    id: 'DP-SHIELD',
    round: 1,
    hero: 'warrior',
    lossIfUnshielded,
    wouldKnockOut,
    roundProgress: emptyRoundProgress(),
    legalOptions: ['shield', 'no-shield'],
  };
}

describe('DP-SHIELD', () => {
  const state = makeState();

  it('raises on a knock-out however small the loss', () => {
    expect(policy(shieldPoint(1, true), state).value).toBe('shield');
  });

  it('raises on a loss of at least shieldThreshold', () => {
    expect(policy(shieldPoint(5, false), state).value).toBe('shield');
    expect(policy(shieldPoint(4, false), state).value).toBe('no-shield');
  });

  it('itemsPolicy always ignores the threshold but still needs a loss to prevent', () => {
    const always = makeState();
    always.policy.itemsPolicy = 'always';
    expect(policy(shieldPoint(1, false), always).value).toBe('shield');
    expect(policy(shieldPoint(0, false), always).value).toBe('no-shield');
  });

  it('a lock beats itemsPolicy always', () => {
    const locked = makeState({
      heroes: [makeHero('warrior', { locks: { brew: false, shield: true } })],
    });
    locked.policy.itemsPolicy = 'always';
    expect(policy(shieldPoint(9, true), locked).value).toBe('no-shield');
  });
});

// ---------------------------------------------------------------------------
// Retreat and overtime (spec §7.5)
// ---------------------------------------------------------------------------

function retreatPoint(
  effectiveWillpower: number,
  overtimeCost: number,
): Extract<DecisionPoint, { id: 'DP-RETREAT' }> {
  return {
    id: 'DP-RETREAT',
    round: 1,
    hero: 'warrior',
    effectiveWillpower,
    overtimeCost,
    roundProgress: emptyRoundProgress(),
    legalOptions: ['stay', 'leave'],
  };
}

describe('DP-RETREAT', () => {
  it('0 means fight until knocked out', () => {
    const state = makeState({ heroes: [makeHero('warrior', { retreatThreshold: 0 })] });
    expect(policy(retreatPoint(1, 0), state).value).toBe('stay');
  });

  it('looks through the overtime cost it is about to pay', () => {
    const state = makeState({ heroes: [makeHero('warrior', { retreatThreshold: 2 })] });
    // A hero at 3 with an hour left stays; the same hero facing the 2-point cost leaves.
    expect(policy(retreatPoint(3, 0), state).value).toBe('stay');
    expect(policy(retreatPoint(3, 2), state).value).toBe('leave');
  });

  it('leaves when leaving is the only legal answer', () => {
    const state = makeState({ heroes: [makeHero('warrior', { retreatThreshold: 0 })] });
    const forced: DecisionPoint = { ...retreatPoint(0, 0), legalOptions: ['leave'] };
    expect(policy(forced, state).value).toBe('leave');
  });

  it('records the willpower, the cost it looked through, and the threshold', () => {
    const state = makeState({ heroes: [makeHero('warrior', { retreatThreshold: 2 })] });
    expect(policy(retreatPoint(3, 2), state).rationale).toEqual({
      kind: 'DP-RETREAT',
      effectiveWillpower: 3,
      overtimeCostLookedThrough: 2,
      threshold: 2,
    });
  });
});

describe('DP-OVERTIME', () => {
  const state = makeState();
  const point = (legalOptions: ('pay' | 'withdraw')[]): DecisionPoint => ({
    id: 'DP-OVERTIME',
    round: 1,
    hero: 'warrior',
    hoursLeft: 0,
    overtimeLeft: 2,
    willpowerAfterCost: 6,
    roundProgress: emptyRoundProgress(),
    legalOptions,
  });

  it('always pays when paying is legal', () => {
    expect(policy(point(['pay', 'withdraw']), state).value).toBe('pay');
  });

  it('withdraws when it is not', () => {
    expect(policy(point(['withdraw']), state).value).toBe('withdraw');
  });
});

// ---------------------------------------------------------------------------
// Driving a whole fight (spec §5.1 — the ~20-line driver, here as a test)
// ---------------------------------------------------------------------------

function runOnPolicy(initial: BattleState): BattleState {
  let result = step(initial);
  for (let guard = 0; guard < 5000; guard += 1) {
    if (result.kind === 'done') return result.state;
    if (result.kind === 'ready') {
      result = step(result.state);
      continue;
    }
    const answer: Answer = policy(result.at, result.state);
    result = step(result.state, answer);
  }
  throw new Error('runOnPolicy: exceeded the guard without reaching an outcome');
}

describe('a fight that plays itself', () => {
  const party = () =>
    makeState({
      seed: 4242,
      heroes: [
        makeHero('warrior', {
          items: {
            helm: true,
            runeStones: false,
            brewPortions: 2,
            shieldUses: 2,
            herbs: [{ bonus: 3, locked: false }],
          },
        }),
        makeHero('archer', { items: { ...makeHero('archer').items, runeStones: true } }),
        makeHero('dwarf', {
          items: { ...makeHero('dwarf').items, herbs: [{ bonus: 4, locked: false }] },
        }),
        makeHero('wizard'),
      ],
      allies: { thorald: true, dwarves: false },
      creature: makeCreature({
        presetKind: 'troll',
        strength: 14,
        health: { unit: 'willpower', current: 12 },
      }),
    });

  it('reaches an outcome with every answer given by the policy', () => {
    const finished = runOnPolicy(party());
    expect(finished.outcome).not.toBeNull();
    expect(finished.log.length).toBeGreaterThan(0);
    expect(finished.log.every((entry) => entry.answerer === 'auto')).toBe(true);
  });

  it('is deterministic — the policy draws no randomness at all', () => {
    expect(runOnPolicy(party()).log).toEqual(runOnPolicy(party()).log);
  });

  it('always rolls the black die for the rune-stone carrier', () => {
    const finished = runOnPolicy(party());
    const runestones = finished.log.filter((entry) => entry.id === 'DP-RUNESTONE');
    expect(runestones.length).toBeGreaterThan(0);
    expect(runestones.every((entry) => entry.answer === 'black-die')).toBe(true);
  });
});
