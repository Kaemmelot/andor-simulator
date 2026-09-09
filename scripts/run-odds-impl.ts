// Headless verification for ticket 07's worker protocol (spec §11): runs 10 000 fights of a known
// configuration through exactly the code path the worker uses — `simulateOneFight`, one fight at a
// time, folded into an `Aggregate` — and prints the numbers a human can sanity-check by hand. No
// worker, no browser: this is the pure simulation `sim.worker.ts` wraps in `postMessage`.
//
// Run with `pnpm odds:run`.

import { SCHEMA_VERSION } from '../src/config';
import { type BattleState, type HeroKind, deriveFightSeed } from '../src/engine';
import { addFight, createAggregate, summarize } from '../src/stats';
import { simulateOneFight } from '../src/worker/sim.worker';

const FIGHT_COUNT = 10_000;
const RUN_SEED = 424_242;

// A solo warrior against a gor — the same configuration as the
// `solo-warrior-vs-gor` golden fixture, at round 0 (§11.6: `odds` always runs from the round-0
// snapshot).
const template: BattleState = {
  schemaVersion: SCHEMA_VERSION,
  seed: RUN_SEED,
  prngState: 0,
  round: 0,
  outcome: null,
  dieTrainWaits: false,
  heroes: [
    {
      kind: 'warrior',
      participating: true,
      currentWillpower: 7,
      strength: 1,
      wpModifier: 0,
      strModifier: 0,
      hours: 7,
      overtime: 3,
      retreatThreshold: 0,
      items: { helm: false, runeStones: false, brewPortions: 0, shieldUses: 0, herbs: [] },
      locks: { brew: false, shield: false },
    },
  ],
  allies: { thorald: false, dwarves: false },
  creature: {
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
    cardWillpowerGain: 0,
  },
  setup: { difficulty: 'normal', playerCountOverride: null },
  policy: { itemsPolicy: 'auto', shieldThreshold: 5, brewThreshold: 3, strengthThreshold: 1 },
  log: [],
  roundAnswers: [],
  roundDieOverrides: [],
};

let aggregate = createAggregate(template.heroes.map((hero) => hero.kind));
for (let i = 0; i < FIGHT_COUNT; i += 1) {
  const fight = simulateOneFight(template, i, deriveFightSeed(RUN_SEED, i));
  aggregate = addFight(aggregate, fight);
}

const startingStrength: Record<HeroKind, number> = {
  warrior: 1,
  archer: 1,
  dwarf: 1,
  wizard: 1,
};
const report = summarize(aggregate, startingStrength);
const meanRounds =
  report.roundHistogram.reduce((sum, count, index) => sum + count * (index + 1), 0) / report.fights;

console.log(`fights: ${report.fights}`);
console.log(
  `win chance: ${(report.winChance.value * 100).toFixed(1)}% ± ${(report.winChance.halfWidth * 100).toFixed(1)}pp`,
);
console.log(`mean rounds to resolve: ${meanRounds.toFixed(2)}`);
console.log(
  `aborted share: ${(report.outcomeShares.aborted.value * 100).toFixed(2)}% ± ${(report.outcomeShares.aborted.halfWidth * 100).toFixed(2)}pp`,
);
