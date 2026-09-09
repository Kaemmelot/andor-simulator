// The entire public surface of the engine (§2.2, §5.11). Everything outside `engine/` — including
// `ui/*`, per the dependency matrix (§2.3) — imports the engine only through this file. `battle`,
// `dice`, `domain`, `rng`, `validate` and `policy` internals stay unreachable (enforced by
// eslint's `no-restricted-imports` zones).

export type {
  Answer,
  Answerer,
  ArcherStopValue,
  BattleOutcome,
  BattleState,
  BrewValue,
  CreatureState,
  DecisionPoint,
  DecisionPointId,
  DieOverride,
  HealthState,
  HerbToken,
  HerbValue,
  HeroItems,
  HeroState,
  LoadResult,
  LogEntry,
  OvertimeValue,
  PolicySettings,
  Rationale,
  RetreatValue,
  RoundProgress,
  RoundProgressCreature,
  RoundProgressHero,
  RunestoneValue,
  SetupInputs,
  ShieldValue,
  StepResult,
  WizardFlipValue,
} from './battle';
export {
  effectiveCreatureWillpower,
  effectiveWillpower,
  loadBattleState,
  reseed,
  step,
} from './battle';

export type {
  CardId,
  CardSection,
  CreaturePreset,
  CreaturePresetData,
  Difficulty,
  Die,
  DiceTable,
  DragonCard,
  Effect,
  HealthShape,
  HeroBoard,
  HeroKind,
  LegendCardStrengthTable,
  PlayerCount,
} from './domain';
export {
  CARD1_WILLPOWER_GAIN,
  CREATURE_PRESETS,
  DRAGON_CARDS,
  DRAGON_STRENGTH,
  HERO_BOARDS,
  TOWER_SKRAL_STRENGTH,
} from './domain';

export { deriveFightSeed } from './rng';
export type { PrngState } from './rng';

export { diceCountForWillpower } from './dice';

export {
  ARCHER_OPTIMAL_STOPPING,
  BLACK_DIE_EXPECTED_VALUE,
  RUNE_STONE_ROWS,
  archerOptimalStopping,
  blackDieWinsEveryShippedRow,
  expectedValue,
} from './expectations';
export type { ArcherStoppingRow } from './expectations';

// `validate` is UI-facing and is re-exported here because `ui/*` may reach the engine through this
// file only (spec §2.3, §5.11). This is a barrel re-export and not a dependency: no engine module
// imports `validate`, so nothing the engine does can ever wait on a verdict from it (spec §6).
export { hasBlockingError, validate } from './validate';
export type { Issue, IssueCode, IssueSeverity, IssueTarget } from './validate';
