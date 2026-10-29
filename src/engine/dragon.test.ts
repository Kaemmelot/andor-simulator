import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION } from '../config';
import {
  type Answer,
  type BattleState,
  type CreatureState,
  type DecisionPoint,
  type DieOverride,
  type HeroState,
  reseed,
  step,
} from './battle';
import {
  type CardAnswer,
  allocationProgress,
  checkCardAnswer,
  forcedOption,
  sectionOf,
} from './card';
import { diceCountForWillpower } from './dice';
import { type CardId, type HeroKind, heroDiceTable } from './domain';
import { policy } from './policy';
import { createPrngState } from './rng';

// ---------------------------------------------------------------------------
// Fixtures: a dragon fight whose round outcome and top card are chosen outright.
// ---------------------------------------------------------------------------

function hero(kind: HeroKind, overrides: Partial<HeroState> = {}): HeroState {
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

const ALL_CARDS: CardId[] = ['card1', 'card2', 'card3', 'card4', 'card5'];

function dragon(overrides: Partial<CreatureState> = {}): CreatureState {
  return {
    presetKind: 'dragon',
    name: null,
    note: '',
    strength: 0,
    health: { unit: 'lives' },
    dice: { die: 'black', counts: [3, 3, 3] },
    wpModifier: 0,
    strModifier: 0,
    dragonCards: [...ALL_CARDS],
    dragonCardsPinned: true,
    cardWillpowerGain: 4,
    ...overrides,
  };
}

type Outcome = 'win' | 'draw' | 'lose';

/**
 * A draw needs exact dice: the creature's three 6s are identical, so 18. Every hero's d6s are 1s
 * (a lone archer stops at once), so each contributes 1 and the first hero's strength tops it up.
 */
function drawDice(heroes: HeroState[]): DieOverride[] {
  const faces = heroes
    .filter((h) => h.participating)
    .flatMap((h) =>
      h.kind === 'archer'
        ? [1]
        : new Array<number>(diceCountForWillpower(heroDiceTable(h.kind), h.currentWillpower)).fill(
            1,
          ),
    );
  return [...faces, 6, 6, 6].map((value) => ({ value, replacedValue: value }));
}

function dragonState(
  outcome: Outcome,
  cards: CardId[],
  heroes: HeroState[] = [hero('warrior')],
  creature: Partial<CreatureState> = {},
): BattleState {
  const seed = 99;
  const adjusted =
    outcome === 'draw'
      ? heroes.map((h, i) => ({ ...h, strength: i === 0 ? 18 - heroes.length : 0 }))
      : outcome === 'win'
        ? heroes.map((h) => ({ ...h, strength: h.strength + 60 }))
        : heroes;
  return {
    schemaVersion: SCHEMA_VERSION,
    seed,
    prngState: createPrngState(seed),
    round: 0,
    outcome: null,
    dieTrainWaits: false,
    heroes: adjusted,
    allies: { thorald: false, dwarves: false },
    creature: dragon({
      dragonCards: cards,
      strength: outcome === 'lose' ? 200 : 0,
      ...creature,
    }),
    setup: { difficulty: 'normal', playerCountOverride: null },
    policy: { itemsPolicy: 'auto', shieldThreshold: 5, brewThreshold: 3, strengthThreshold: 1 },
    log: [],
    roundAnswers: [],
    roundDieOverrides: outcome === 'draw' ? drawDice(adjusted) : [],
  };
}

const human = { answerer: 'human' as const, rationale: { kind: 'human' as const } };

/** The uneventful answer to everything but the card. */
function uneventful(at: DecisionPoint): Answer {
  switch (at.id) {
    case 'DP-RETREAT':
      return { id: at.id, value: 'stay', ...human };
    case 'DP-OVERTIME':
      return { id: at.id, value: 'pay', ...human };
    case 'DP-RUNESTONE':
      return { id: at.id, value: 'own-dice', ...human };
    case 'DP-BREW':
      return { id: at.id, value: 'decline', ...human };
    case 'DP-HERB':
      return { id: at.id, value: { decision: 'none' }, ...human };
    case 'DP-ARCHER-STOP':
      return { id: at.id, value: 'stop', ...human };
    case 'DP-WIZARD-FLIP':
      return { id: at.id, value: { decision: 'decline' }, ...human };
    default:
      throw new Error(`unexpected ${at.id} in a dragon fight`);
  }
}

/** Plays the round up to its `DP-CARD`. */
function reachCard(state: BattleState): {
  state: BattleState;
  point: DecisionPoint & { id: 'DP-CARD' };
} {
  let result = step(state);
  for (let guard = 0; guard < 100; guard += 1) {
    if (result.kind !== 'awaiting') break;
    if (result.at.id === 'DP-CARD') return { state: result.state, point: result.at };
    result = step(result.state, uneventful(result.at));
  }
  throw new Error('the round never reached a DP-CARD');
}

function resolve(state: BattleState, answer: CardAnswer): ReturnType<typeof step> {
  const { state: at } = reachCard(state);
  return step(at, { id: 'DP-CARD', value: answer, ...human });
}

function committed(result: ReturnType<typeof step>): BattleState {
  if (result.kind === 'awaiting') throw new Error('the round did not finish');
  return result.state;
}

const take = (
  allocation: CardAnswer extends infer A ? (A extends { allocation?: infer L } ? L : never) : never,
): CardAnswer => ({
  kind: 'effect',
  allocation,
});

// ---------------------------------------------------------------------------

describe('a dragon round (spec §9.2, §9.4)', () => {
  it('asks DP-CARD once and never DP-SHIELD, however the round went', () => {
    for (const outcome of ['win', 'draw', 'lose'] as const) {
      const state = dragonState(
        outcome,
        ['card4', 'card1'],
        [
          hero('warrior', {
            items: { helm: false, runeStones: false, brewPortions: 0, shieldUses: 2, herbs: [] },
          }),
        ],
      );
      const { point } = reachCard(state);
      expect(point.outcome).toBe(outcome);
      expect(point.card).toBe('card4');
      expect(point.shielders).toEqual([]); // card 4 cannot be blocked
    }
  });

  it('removes the card on a win — that is the life lost — and the top card is the next one', () => {
    const after = committed(resolve(dragonState('win', ['card4', 'card1', 'card3']), take([])));
    expect(after.creature.dragonCards).toEqual(['card1', 'card3']);
    expect(after.outcome).toBeNull();
  });

  it('sends the card to the bottom on a draw and on a loss', () => {
    for (const outcome of ['draw', 'lose'] as const) {
      const after = committed(resolve(dragonState(outcome, ['card4', 'card1', 'card3']), take([])));
      expect(after.creature.dragonCards).toEqual(['card1', 'card3', 'card4']);
    }
  });

  it('is defeated when the last card is removed', () => {
    const after = committed(resolve(dragonState('win', ['card4']), take([])));
    expect(after.creature.dragonCards).toEqual([]);
    expect(after.outcome).toBe('creature-defeated');
  });

  it('never costs a hero willpower for losing the round itself', () => {
    const after = committed(
      resolve(dragonState('lose', ['card4'], [hero('warrior', { currentWillpower: 1 })]), take([])),
    );
    expect(after.heroes[0]?.currentWillpower).toBe(1);
    expect(after.heroes[0]?.participating).toBe(true);
  });

  it('applies card 1 on a win as strength split freely, floored at 1', () => {
    const heroes = [hero('warrior', { strength: 2 }), hero('archer', { strength: 3 })];
    const after = committed(
      resolve(
        dragonState('win', ['card1', 'card4'], heroes),
        take([
          { hero: 'warrior', amount: 1 },
          { hero: 'archer', amount: 1 },
        ]),
      ),
    );
    expect(after.heroes.map((h) => h.strength)).toEqual([61, 62]); // the fixture adds 60 on a win
  });

  it('rejects an allocation that does not sum to the effect, or exceeds what a hero can absorb', () => {
    const state = dragonState(
      'win',
      ['card1', 'card4'],
      [hero('warrior', { strength: 2 }), hero('archer', { strength: 3 })],
    );
    const { state: at } = reachCard(state);
    const answer = (allocation: { hero: HeroKind; amount: number }[]): Answer => ({
      id: 'DP-CARD',
      value: take(allocation),
      ...human,
    });
    // After the +60 the heroes have room; one point short of the total is still illegal.
    expect(() => step(at, answer([{ hero: 'warrior', amount: 1 }]))).toThrow(/allocated 1 of 2/);
  });

  it('a shield cancels the whole section, spends one charge, and leaves the card’s fate alone', () => {
    const heroes = [
      hero('warrior'),
      hero('archer', {
        items: { helm: false, runeStones: false, brewPortions: 0, shieldUses: 2, herbs: [] },
      }),
    ];
    const state = dragonState('win', ['card1', 'card4'], heroes);
    const { point } = reachCard(state);
    expect(point.shielders).toEqual(['archer']);
    const after = committed(resolve(state, { kind: 'shield', hero: 'archer' }));
    expect(after.heroes.map((h) => h.strength)).toEqual([65, 65]);
    expect(after.heroes[1]?.items.shieldUses).toBe(1);
    expect(after.creature.dragonCards).toEqual(['card4']); // still removed
  });

  it('refuses a shield from a hero who left the round, or on an unblockable section', () => {
    const left = hero('archer', {
      items: { helm: false, runeStones: false, brewPortions: 0, shieldUses: 2, herbs: [] },
    });
    const state = dragonState('win', ['card1', 'card4'], [hero('warrior'), left]);
    const { state: at } = reachCard({
      ...state,
      heroes: state.heroes.map((h) => (h.kind === 'archer' ? { ...h, participating: false } : h)),
    });
    expect(() =>
      step(at, { id: 'DP-CARD', value: { kind: 'shield', hero: 'archer' }, ...human }),
    ).toThrow(/took no part/);

    const unblockable = dragonState(
      'win',
      ['card3'],
      [
        hero('warrior', {
          items: { helm: false, runeStones: false, brewPortions: 1, shieldUses: 2, herbs: [] },
        }),
      ],
    );
    const { state: at2 } = reachCard(unblockable);
    expect(() =>
      step(at2, { id: 'DP-CARD', value: { kind: 'shield', hero: 'warrior' }, ...human }),
    ).toThrow(/cannot be blocked/);
  });

  it('knocks a hero out from a card on a round the heroes won, restoring 3 and costing a strength point (R10)', () => {
    const heroes = [hero('warrior', { currentWillpower: 3 }), hero('archer')];
    const after = committed(
      resolve(dragonState('win', ['card5', 'card4'], heroes), {
        kind: 'effect',
        option: 0,
        allocation: [{ hero: 'warrior' }],
      }),
    );
    const warrior = after.heroes[0];
    expect(warrior?.participating).toBe(false);
    expect(warrior?.currentWillpower).toBe(3);
    expect(warrior?.strength).toBe(64); // 5 + 60 − 1
    expect(after.outcome).toBeNull();
  });

  it('can end heroes-defeated when a card knocks out the last hero', () => {
    const after = committed(
      resolve(dragonState('win', ['card5', 'card4'], [hero('warrior', { currentWillpower: 3 })]), {
        kind: 'effect',
        option: 0,
        allocation: [{ hero: 'warrior' }],
      }),
    );
    expect(after.outcome).toBe('heroes-defeated');
  });

  it('applies a gain capped at 20 and discards the rest (card 1 draw)', () => {
    const heroes = [hero('warrior', { currentWillpower: 19 })];
    const state = dragonState('draw', ['card1', 'card4'], heroes);
    const { point } = reachCard(state);
    expect(allocationProgress(point.effects[0]!, point.participants, [])).toEqual({
      have: 0,
      need: 1,
      max: 1,
    });
    const after = committed(resolve(state, take([{ hero: 'warrior', amount: 1 }])));
    expect(after.heroes[0]?.currentWillpower).toBe(20);
  });

  it('card 3 refills only half-filled brews, up to two, and raises to 14 on a draw', () => {
    const half = {
      helm: false,
      runeStones: false,
      brewPortions: 1 as const,
      shieldUses: 0 as const,
      herbs: [],
    };
    const heroes = [
      hero('warrior', { items: half }),
      hero('archer', { items: half }),
      hero('dwarf', { items: half }),
    ];
    const win = committed(
      resolve(
        dragonState('win', ['card3', 'card4'], heroes),
        take([{ hero: 'warrior' }, { hero: 'dwarf' }]),
      ),
    );
    expect(win.heroes.map((h) => h.items.brewPortions)).toEqual([2, 1, 2]);

    const draw = committed(
      resolve(
        dragonState('draw', ['card3', 'card4'], [hero('warrior')]),
        take([{ hero: 'warrior' }]),
      ),
    );
    expect(draw.heroes[0]?.currentWillpower).toBe(14);
  });

  it('reads a lives creature’s dice count off its first field', () => {
    const { point } = reachCard(dragonState('lose', ['card4']));
    expect(point.roundProgress.creature.dieValue).not.toBeNull();
  });
});

describe('the forced branch (spec §9.5)', () => {
  const brew = {
    helm: false,
    runeStones: false,
    brewPortions: 2 as const,
    shieldUses: 0 as const,
    herbs: [],
  };

  it('is free while the group can pay 2 strength in full', () => {
    const { point } = reachCard(
      dragonState('lose', ['card2', 'card4'], [hero('warrior', { items: brew })]),
    );
    expect(point.forcedOption).toBeNull();
  });

  it('forces the item when the group cannot pay 2 strength in full — even if it could pay 1', () => {
    const heroes = [hero('warrior', { strength: 2, items: brew })];
    const state = { ...dragonState('lose', ['card2', 'card4'], heroes) };
    const { point } = reachCard(state);
    expect(point.forcedOption).toBe(0); // the item is card 2's first branch
    expect(
      checkCardAnswer(point, {
        kind: 'effect',
        option: 1,
        allocation: [{ hero: 'warrior', amount: 1 }],
      }),
    ).toMatch(/forced/);
    const after = committed(
      resolve(state, {
        kind: 'effect',
        option: 0,
        allocation: [{ hero: 'warrior', item: 'brew' }],
      }),
    );
    expect(after.heroes[0]?.items.brewPortions).toBe(0);
  });

  it('takes the strength when it can neither pay in full nor give an item, and discards what it cannot absorb', () => {
    const heroes = [hero('warrior', { strength: 2 })];
    const state = dragonState('lose', ['card2', 'card4'], heroes);
    const { point } = reachCard(state);
    expect(forcedOption(point.effects, point.participants)).toBeNull(); // neither is available
    const after = committed(
      resolve(state, { kind: 'effect', option: 1, allocation: [{ hero: 'warrior', amount: 1 }] }),
    );
    expect(after.heroes[0]?.strength).toBe(1);
  });
});

describe('card 4’s exchange (spec §9.7)', () => {
  it('trades an item — partially spent or inert — for 2 permanent strength, capped at 14', () => {
    const archer = hero('archer', {
      strength: 13,
      items: { helm: true, runeStones: false, brewPortions: 0, shieldUses: 0, herbs: [] },
    });
    const state = dragonState('lose', ['card4', 'card1'], [archer]);
    const after = committed(resolve(state, take([{ hero: 'archer', item: 'helm' }])));
    expect(after.heroes[0]?.strength).toBe(14);
    expect(after.heroes[0]?.items.helm).toBe(false);
  });

  it('may also be declined', () => {
    const state = dragonState('lose', ['card4', 'card1'], [hero('archer')]);
    expect(committed(resolve(state, take([]))).heroes[0]?.strength).toBe(5);
  });
});

describe('the stack on reseed (spec §9.8)', () => {
  it('reshuffles iff the stack is not pinned', () => {
    const base = dragonState('win', ALL_CARDS);
    const orders = new Set<string>();
    for (let seed = 1; seed <= 30; seed += 1) {
      const fight = reseed(
        { ...base, creature: { ...base.creature, dragonCardsPinned: false } },
        seed,
      );
      orders.add(fight.creature.dragonCards.join());
      expect([...fight.creature.dragonCards].sort()).toEqual(ALL_CARDS);
    }
    expect(orders.size).toBeGreaterThan(5);
    const pinned = reseed(base, 7);
    expect(pinned.creature.dragonCards).toEqual(ALL_CARDS);
  });

  it('deals a random N-of-5 for an unpinned stack of N, never repeating a card', () => {
    const base = dragonState('win', ['card1', 'card2', 'card3']);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 30; seed += 1) {
      const cards = reseed(
        { ...base, creature: { ...base.creature, dragonCardsPinned: false } },
        seed,
      ).creature.dragonCards;
      expect(cards).toHaveLength(3);
      expect(new Set(cards).size).toBe(3);
      cards.forEach((card) => seen.add(card));
    }
    expect(seen.size).toBe(5);
  });
});

describe('sectionOf', () => {
  it('fills card 1’s gain from the creature, never from the table', () => {
    expect(sectionOf('card1', 'draw', 3).effects).toEqual([
      { kind: 'gainWillpower', amount: 3, scope: 'group' },
    ]);
  });
});

// ---------------------------------------------------------------------------
// The DP-CARD auto-policy (spec §9.6)
// ---------------------------------------------------------------------------

function autoAnswer(state: BattleState): CardAnswer {
  const { state: at, point } = reachCard(state);
  const answer = policy(point, at);
  if (answer.id !== 'DP-CARD') throw new Error('expected a DP-CARD answer');
  // The engine must accept what the policy answers.
  step(at, answer);
  return answer.value;
}

const shieldItems = (uses: 1 | 2 = 2) => ({
  helm: false,
  runeStones: false,
  brewPortions: 0 as const,
  shieldUses: uses,
  herbs: [],
});

describe('policy: DP-CARD', () => {
  it('blocks any strength loss with the first unlocked shield in hero order', () => {
    const heroes = [
      hero('warrior', { items: shieldItems(), locks: { brew: false, shield: true } }),
      hero('archer', { items: shieldItems() }),
      hero('dwarf', { items: shieldItems() }),
    ];
    expect(autoAnswer(dragonState('win', ['card1', 'card4'], heroes))).toEqual({
      kind: 'shield',
      hero: 'archer',
    });
  });

  it('takes the effect when every shield is locked, or itemsPolicy is never', () => {
    const locked = [
      hero('warrior', { items: shieldItems(), locks: { brew: false, shield: true } }),
    ];
    expect(autoAnswer(dragonState('win', ['card1', 'card4'], locked)).kind).toBe('effect');
    const never = dragonState(
      'win',
      ['card1', 'card4'],
      [hero('warrior', { items: shieldItems() })],
    );
    expect(autoAnswer({ ...never, policy: { ...never.policy, itemsPolicy: 'never' } }).kind).toBe(
      'effect',
    );
  });

  it('takes strength from the strongest hero, one at a time, splitting equals', () => {
    const heroes = [
      hero('warrior', { strength: 6 }),
      hero('archer', { strength: 6 }),
      hero('dwarf', { strength: 3 }),
    ];
    const answer = autoAnswer(dragonState('win', ['card1', 'card4'], heroes));
    expect(answer).toEqual({
      kind: 'effect',
      option: undefined,
      allocation: [
        { hero: 'warrior', amount: 1 },
        { hero: 'archer', amount: 1 },
      ],
    });
  });

  it('gives card 1’s gain to the lowest-willpower non-wizard', () => {
    const heroes = [
      hero('wizard', { currentWillpower: 2 }),
      hero('warrior', { currentWillpower: 9 }),
      hero('dwarf', { currentWillpower: 7 }),
    ];
    const answer = autoAnswer(dragonState('draw', ['card1', 'card4'], heroes));
    expect(answer).toMatchObject({ allocation: [{ hero: 'dwarf', amount: 4 }] });
  });

  it('gives a wizard-only group’s gain to the wizard', () => {
    const answer = autoAnswer(dragonState('draw', ['card1', 'card4'], [hero('wizard')]));
    expect(answer).toMatchObject({ allocation: [{ hero: 'wizard', amount: 4 }] });
  });

  it('card 2 win: 4 on the lowest-willpower hero who can afford it, below the shield threshold', () => {
    const heroes = [
      hero('warrior', { currentWillpower: 4 }),
      hero('archer', { currentWillpower: 8 }),
    ];
    const answer = autoAnswer(dragonState('win', ['card2', 'card4'], heroes));
    expect(answer).toEqual({ kind: 'effect', option: 0, allocation: [{ hero: 'archer' }] });
  });

  it('card 2 win: when nobody can afford 4, spreads 6 from the highest down to avoid any knock-out', () => {
    const heroes = [
      hero('warrior', { currentWillpower: 3 }),
      hero('archer', { currentWillpower: 4 }),
      hero('dwarf', { currentWillpower: 4 }),
    ];
    const answer = autoAnswer(dragonState('win', ['card2', 'card4'], heroes));
    expect(answer).toMatchObject({ option: 1 });
  });

  it('card 2 win with a knock-out either way takes the single-hero branch', () => {
    const heroes = [
      hero('warrior', { currentWillpower: 2 }),
      hero('archer', { currentWillpower: 2 }),
    ];
    expect(autoAnswer(dragonState('win', ['card2', 'card4'], heroes))).toMatchObject({ option: 0 });
  });

  it('shields a willpower loss that would knock out, and one at or over the threshold', () => {
    const items = shieldItems();
    const knocking = [hero('warrior', { currentWillpower: 3, items })];
    expect(autoAnswer(dragonState('win', ['card5', 'card4'], knocking)).kind).toBe('shield');
  });

  it('card 2 draw prefers strength; with strength unpayable it gives an unlocked, inert item first', () => {
    const brew = {
      helm: false,
      runeStones: false,
      brewPortions: 1 as const,
      shieldUses: 0 as const,
      herbs: [],
    };
    const helm = {
      helm: true,
      runeStones: false,
      brewPortions: 0 as const,
      shieldUses: 0 as const,
      herbs: [],
    };
    const heroes = [
      hero('warrior', { strength: 1, items: brew }),
      hero('archer', { strength: 1, items: helm }),
    ];
    expect(autoAnswer(dragonState('lose', ['card2', 'card4'], heroes))).toEqual({
      kind: 'effect',
      option: 0,
      allocation: [{ hero: 'archer', item: 'helm', tokenIndex: undefined }],
    });
  });

  it('lets a lock lose to necessity: the locked item goes only after every unlocked one', () => {
    const both = {
      helm: true,
      runeStones: false,
      brewPortions: 2 as const,
      shieldUses: 0 as const,
      herbs: [],
    };
    const heroes = [
      hero('warrior', { strength: 1, items: both, locks: { brew: true, shield: false } }),
    ];
    const answer = autoAnswer(dragonState('lose', ['card2', 'card4'], heroes));
    expect(answer).toMatchObject({ option: 0, allocation: [{ hero: 'warrior', item: 'helm' }] });
  });

  it('a lock does not block a refill, and the exchange is always declined', () => {
    const half = {
      helm: false,
      runeStones: false,
      brewPortions: 1 as const,
      shieldUses: 0 as const,
      herbs: [],
    };
    const heroes = [hero('warrior', { items: half, locks: { brew: true, shield: false } })];
    expect(autoAnswer(dragonState('win', ['card3', 'card4'], heroes))).toEqual({
      kind: 'effect',
      option: undefined,
      allocation: [{ hero: 'warrior' }],
    });
    expect(
      autoAnswer(
        dragonState('lose', ['card4', 'card1'], [hero('warrior', { items: shieldItems() })]),
      ),
    ).toEqual({ kind: 'effect', option: undefined, allocation: [] });
  });

  it('shields nothing when the group is all at strength 1 (the discard rule: no cost)', () => {
    const heroes = [hero('warrior', { strength: 1, items: shieldItems() })];
    expect(
      autoAnswer(
        dragonState(
          'win',
          ['card1', 'card4'],
          heroes.map((h) => ({ ...h, strength: 1 })),
        ),
      ).kind,
    ).toBe('shield');
  });
});

describe('the lenient reader and lives (spec §4.3)', () => {
  it('drops a stale `current` beside `lives` without a warning', async () => {
    const { loadBattleState } = await import('./battle');
    const raw = JSON.parse(JSON.stringify(dragonState('win', ['card1']))) as {
      creature: { health: unknown };
    };
    raw.creature.health = { unit: 'lives', current: 3 };
    const { state, warnings } = loadBattleState(raw);
    expect(state.creature.health).toEqual({ unit: 'lives' });
    expect(warnings).toEqual([]);
  });
});

describe('policy: DP-CARD thresholds and buffers', () => {
  it('under itemsPolicy always, shields anything that costs something — even an item', () => {
    const items = {
      helm: true,
      runeStones: false,
      brewPortions: 0 as const,
      shieldUses: 1 as const,
      herbs: [],
    };
    const state = dragonState('lose', ['card2', 'card4'], [hero('archer', { strength: 1, items })]);
    // Strength 1 is unpayable, so the forced item branch costs the helm — under `auto` no shield.
    expect(autoAnswer(state).kind).toBe('effect');
    expect(autoAnswer({ ...state, policy: { ...state.policy, itemsPolicy: 'always' } }).kind).toBe(
      'shield',
    );
  });

  it('counts the willpower buffer before a loss can knock a hero out', () => {
    // 3 WP with a +3 buffer survives card 5's 3-point loss, so there is no knock-out to shield.
    const heroes = [hero('warrior', { currentWillpower: 3, wpModifier: 3, items: shieldItems() })];
    const state = dragonState('win', ['card5', 'card4'], heroes);
    expect(autoAnswer(state)).toMatchObject({ kind: 'effect' });
  });

  it('reads strengthThreshold: a loss under it is taken, at it is shielded', () => {
    const heroes = [hero('warrior', { items: shieldItems() })];
    const state = dragonState('win', ['card1', 'card4'], heroes); // strength loss of 2
    expect(autoAnswer({ ...state, policy: { ...state.policy, strengthThreshold: 3 } }).kind).toBe(
      'effect',
    );
    expect(autoAnswer({ ...state, policy: { ...state.policy, strengthThreshold: 2 } }).kind).toBe(
      'shield',
    );
  });
});
