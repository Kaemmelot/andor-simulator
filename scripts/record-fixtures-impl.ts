// Records the committed golden fights of spec §16.2 — never Vitest snapshots. Run with
// `pnpm fixtures:record` (which loads this via scripts/record-fixtures.ts), then read and
// approve the diff by hand.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SCHEMA_VERSION } from '../src/config';
import {
  type Answer,
  type BattleState,
  type CreatureState,
  type DecisionPoint,
  type HeroState,
  CREATURE_PRESETS,
  type HeroKind,
  reseed,
  step,
} from '../src/engine';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = join(__dirname, '..', 'src', 'engine', '__fixtures__');

// ---------------------------------------------------------------------------
// Config builders — a fixture's `state` is a round-0 configuration (spec §4.3).
// ---------------------------------------------------------------------------

function hero(kind: HeroKind, overrides: Partial<HeroState> = {}): HeroState {
  return {
    kind,
    participating: true,
    // GAME_RULES.md §5: heroes start the game with 1 strength point and 7 willpower points.
    currentWillpower: 7,
    strength: 1,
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

function creatureFromPreset(
  presetKind: keyof typeof CREATURE_PRESETS,
  overrides: Partial<CreatureState> = {},
): CreatureState {
  const preset = CREATURE_PRESETS[presetKind];
  if (preset.health.unit !== 'willpower') {
    throw new Error(`${presetKind} is not a willpower creature — out of scope until ticket 21`);
  }
  return {
    presetKind,
    name: null,
    note: '',
    strength: preset.strength ?? 0,
    health: { unit: 'willpower', current: preset.health.startingValue },
    dice: preset.dice,
    wpModifier: 0,
    strModifier: 0,
    dragonCards: [],
    dragonCardsPinned: false,
    cardWillpowerGain: 0,
    ...overrides,
  };
}

/**
 * Builds a round-0 configuration. There is no `start(config)` (spec §4.3): a placeholder
 * seed/prngState is filled in and then immediately replaced by `reseed`, the one function that
 * owns "draw a fresh seed and PRNG state" — the same pattern a composition root reaches for.
 */
function config(seed: number, heroes: HeroState[], creature: CreatureState): BattleState {
  const placeholder: BattleState = {
    schemaVersion: SCHEMA_VERSION,
    seed: 0,
    prngState: 0,
    round: 0,
    outcome: null,
    dieTrainWaits: false,
    heroes,
    allies: { thorald: false, dwarves: false },
    creature,
    setup: { difficulty: 'normal', playerCountOverride: null },
    policy: { itemsPolicy: 'auto', shieldThreshold: 5, brewThreshold: 3, strengthThreshold: 1 },
    log: [],
    roundAnswers: [],
    roundDieOverrides: [],
  };
  return reseed(placeholder, seed);
}

// ---------------------------------------------------------------------------
// A recording driver — deliberately not `policy` (ticket 05): every decision point takes its
// first legal option, or a fixture-specific override, so the recorded fight stays a legible,
// reviewable trace of the round loop rather than a claim about good play.
// ---------------------------------------------------------------------------

type Pick = (dp: DecisionPoint) => Answer['value'];

const firstLegal: Pick = (dp) => {
  const [option] = dp.legalOptions;
  if (option === undefined) throw new Error(`${dp.id} offered no legal options`);
  return option;
};

function record(state: BattleState, pick: Pick = firstLegal): BattleState {
  let result = step(state);
  for (let guard = 0; guard < 2000; guard += 1) {
    if (result.kind === 'done') return result.state;
    if (result.kind === 'ready') {
      result = step(result.state);
      continue;
    }
    const answer: Answer = {
      id: result.at.id,
      value: pick(result.at),
      answerer: 'human',
      rationale: { kind: 'human' },
    } as Answer;
    result = step(result.state, answer);
  }
  throw new Error('record: exceeded the recording guard without reaching an outcome');
}

interface Fixture {
  description: string;
  state: BattleState;
  seed: number;
  expectedLog: BattleState['log'];
  expectedOutcome: BattleState['outcome'];
}

function recordFixture(
  filename: string,
  description: string,
  initial: BattleState,
  pick?: Pick,
): void {
  const finished = record(initial, pick);
  const fixture: Fixture = {
    description,
    state: initial,
    seed: initial.seed,
    expectedLog: finished.log,
    expectedOutcome: finished.outcome,
  };
  writeFileSync(join(FIXTURES_DIR, filename), `${JSON.stringify(fixture, null, 2)}\n`, 'utf-8');
  console.log(`wrote ${filename}: ${finished.outcome} in ${finished.round} round(s)`);
}

// ---------------------------------------------------------------------------
// The fixtures
// ---------------------------------------------------------------------------

mkdirSync(FIXTURES_DIR, { recursive: true });

recordFixture(
  'solo-warrior-vs-gor.json',
  'A lone starting warrior against the weakest willpower creature — the shortest realistic fight.',
  config(1, [hero('warrior')], creatureFromPreset('gor')),
);

recordFixture(
  'full-party-vs-troll.json',
  'All four hero kinds, well equipped, against the strongest non-dragon creature — exercises the ' +
    'rune stones, the archer stop, the wizard flip, the brew and the herb in one fight. The party ' +
    'wins outright, so DP-SHIELD never fires here (spec §5.4 R5b: it is offered only on a round ' +
    'the heroes lose) — see the shield fixture below for that branch.',
  config(
    2,
    [
      hero('warrior', {
        items: {
          helm: true,
          runeStones: false,
          brewPortions: 0,
          shieldUses: 1,
          herbs: [{ bonus: 4, locked: false }],
        },
      }),
      hero('archer', {
        // No rune stone: a rune-stone archer has no stop decision (spec §5.4), and this fixture
        // wants DP-ARCHER-STOP to actually fire.
        items: { helm: false, runeStones: false, brewPortions: 0, shieldUses: 0, herbs: [] },
      }),
      hero('dwarf', {
        items: {
          helm: true,
          runeStones: true,
          brewPortions: 1,
          shieldUses: 0,
          herbs: [{ bonus: 3, locked: false }],
        },
      }),
      hero('wizard', {
        items: { helm: false, runeStones: false, brewPortions: 0, shieldUses: 1, herbs: [] },
      }),
    ],
    creatureFromPreset('troll'),
  ),
  (dp) => {
    // Exercise the interesting branch of each decision point at least once, deterministically.
    if (dp.id === 'DP-RUNESTONE') return 'black-die';
    if (dp.id === 'DP-ARCHER-STOP') return dp.diceRemaining === 0 ? 'stop' : 'continue';
    if (dp.id === 'DP-WIZARD-FLIP') {
      const [, flipFirst] = dp.legalOptions;
      return flipFirst ?? dp.legalOptions[0]!;
    }
    if (dp.id === 'DP-BREW') return 'drink';
    if (dp.id === 'DP-HERB') {
      const useOption = dp.legalOptions.find((o) => o.decision === 'use');
      return useOption ?? dp.legalOptions[0]!;
    }
    if (dp.id === 'DP-SHIELD') return 'shield';
    return firstLegal(dp);
  },
);

recordFixture(
  'pre-round-withdrawal.json',
  'A single hero chooses to leave at DP-RETREAT before paying an hour — withdrawal, no knock-out.',
  config(3, [hero('warrior')], creatureFromPreset('wardrak')),
  (dp) => (dp.id === 'DP-RETREAT' ? 'leave' : firstLegal(dp)),
);

recordFixture(
  'forced-leave-from-a-spent-buffer.json',
  'A hero whose effective willpower is driven to 0 by a temporary modifier: a leave, not a ' +
    'knock-out (spec §5.6).',
  config(
    4,
    [hero('warrior', { currentWillpower: 4, wpModifier: -4 })],
    creatureFromPreset('skral'),
  ),
);

recordFixture(
  'shielded-loss.json',
  'A single, badly outmatched hero raises the shield reactively at DP-SHIELD (spec §5.4 R5b): the ' +
    "round's whole willpower loss is prevented, resolving before the knock-out check ever runs.",
  config(
    5,
    [
      hero('warrior', {
        currentWillpower: 3,
        strength: 1,
        items: { helm: false, runeStones: false, brewPortions: 0, shieldUses: 1, herbs: [] },
      }),
    ],
    creatureFromPreset('troll'),
  ),
  (dp) => (dp.id === 'DP-SHIELD' ? 'shield' : firstLegal(dp)),
);

console.log('done.');
