// The accumulator that turns a stream of finished fights into running totals — see spec §8.1,
// §8.4, §8.5. `Aggregate` is the numbers-only state that gets carried across a stream and
// eventually posted as a worker payload; nothing here is formatted (spec §8.5). `stats` never
// asks how a fight was produced — `addFight` takes exactly what it needs, decoupled from
// `BattleState` (spec §2.3: stats may see engine *types* only).

import { ROUND_HISTOGRAM_BINS } from '../config';
import type { BattleOutcome, HeroKind } from '../engine';
import { type WelfordState, EMPTY_WELFORD, updateWelford } from './interval';

/** The four outcome classes, fixed order — never conflated into a "loss" (spec §8.1). */
export const OUTCOMES: readonly BattleOutcome[] = [
  'creature-defeated',
  'heroes-defeated',
  'withdrawal',
  'aborted',
];

export interface HeroFightResult {
  kind: HeroKind;
  knockedOut: boolean;
  /** Effective willpower left at fight end; meaningless (and ignored) when `knockedOut`. */
  willpowerLeft: number;
}

/** What the accumulator needs from one finished fight — nothing more. */
export interface FightResult {
  /** This fight's position in the run; `runSeed + index` reproduces it (spec §8.4). */
  index: number;
  outcome: BattleOutcome;
  /** Rounds resolved — the same number serves `odds`' "rounds to resolve" and `autopilot`'s
   *  "rounds remaining" (spec §8.1); always in `1..SAFETY_ROUND_LIMIT`. */
  rounds: number;
  heroes: HeroFightResult[];
  /** Group lost at least one item this fight — meaningful for dragon fights only (spec §8.1.4). */
  itemLost: boolean;
}

export interface HeroAggregate {
  kind: HeroKind;
  knockOuts: number;
  /** Willpower-left samples, folded in only for fights this hero survived (spec §8.1.2). */
  willpower: WelfordState;
}

export interface Aggregate {
  fights: number;
  outcomeCounts: Record<BattleOutcome, number>;
  heroes: HeroAggregate[];
  itemLossFights: number;
  /** Index `i` counts fights resolved in round `i + 1`; bins 1…`ROUND_HISTOGRAM_BINS`, no
   *  overflow bin (spec §17.2 — `SAFETY_ROUND_LIMIT` makes overflow unreachable). */
  roundHistogram: number[];
  /** The fight index of the first fight seen in each outcome class; `null` until one is seen
   *  (spec §8.4). */
  firstFightIndex: Record<BattleOutcome, number | null>;
}

/** A fresh accumulator for a run fielding exactly `heroKinds`, in that order. */
export function createAggregate(heroKinds: readonly HeroKind[]): Aggregate {
  return {
    fights: 0,
    outcomeCounts: Object.fromEntries(OUTCOMES.map((outcome) => [outcome, 0])) as Record<
      BattleOutcome,
      number
    >,
    heroes: heroKinds.map((kind) => ({ kind, knockOuts: 0, willpower: EMPTY_WELFORD })),
    itemLossFights: 0,
    roundHistogram: new Array(ROUND_HISTOGRAM_BINS).fill(0),
    firstFightIndex: Object.fromEntries(OUTCOMES.map((outcome) => [outcome, null])) as Record<
      BattleOutcome,
      number | null
    >,
  };
}

function heroResultFor(fight: FightResult, kind: HeroKind): HeroFightResult {
  const result = fight.heroes.find((hero) => hero.kind === kind);
  if (result === undefined) {
    throw new Error(`stats: fight ${fight.index} is missing a result for hero "${kind}"`);
  }
  return result;
}

/** Folds one more finished fight into `aggregate`. Pure — `aggregate` itself is never mutated. */
export function addFight(aggregate: Aggregate, fight: FightResult): Aggregate {
  if (fight.rounds < 1 || fight.rounds > ROUND_HISTOGRAM_BINS) {
    throw new Error(
      `stats: fight ${fight.index} resolved in an out-of-range round (${fight.rounds})`,
    );
  }

  const roundHistogram = [...aggregate.roundHistogram];
  roundHistogram[fight.rounds - 1] = (roundHistogram[fight.rounds - 1] ?? 0) + 1;

  const firstFightIndex = { ...aggregate.firstFightIndex };
  if (firstFightIndex[fight.outcome] === null) {
    firstFightIndex[fight.outcome] = fight.index;
  }

  return {
    fights: aggregate.fights + 1,
    outcomeCounts: {
      ...aggregate.outcomeCounts,
      [fight.outcome]: aggregate.outcomeCounts[fight.outcome] + 1,
    },
    heroes: aggregate.heroes.map((hero) => {
      const result = heroResultFor(fight, hero.kind);
      return {
        kind: hero.kind,
        knockOuts: hero.knockOuts + (result.knockedOut ? 1 : 0),
        willpower: result.knockedOut
          ? hero.willpower
          : updateWelford(hero.willpower, result.willpowerLeft),
      };
    }),
    itemLossFights: aggregate.itemLossFights + (fight.itemLost ? 1 : 0),
    roundHistogram,
    firstFightIndex,
  };
}
