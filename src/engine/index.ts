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
  creatureDiceCount,
  effectiveCreatureWillpower,
  effectiveWillpower,
  loadBattleState,
  playRound,
  reseed,
  roundDecisions,
  answersForRound,
  step,
} from './battle';

export type { CardAllocation, CardAnswer, CardOutcome, CardSituation, ItemKind } from './card';
export {
  allocationProgress,
  branchAvailable,
  capacityOf,
  checkCardAnswer,
  forcedOption,
  heldItems,
  requiredTotal,
  sectionOf,
} from './card';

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

export { diceCountForWillpower, willpowerBand } from './dice';

// `validate` is UI-facing and is re-exported here because `ui/*` may reach the engine through this
// file only (spec §2.3, §5.11). This is a barrel re-export and not a dependency: no engine module
// imports `validate`, so nothing the engine does can ever wait on a verdict from it (spec §6).
export { hasBlockingError, validate } from './validate';
export type { Issue, IssueCode, IssueSeverity, IssueTarget } from './validate';

// The two `play` advisories show the policy's own arithmetic, not a second calculation (§10.9).
export { POLICY_ASSUMPTIONS, project, wizardFlipThreshold } from './policy';
export type { PolicyAssumption } from './policy';
export type { Projection } from './policy';
