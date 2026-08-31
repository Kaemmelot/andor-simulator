// The entire public surface of `stats` (spec §8) — everything outside this directory imports
// `stats` only through this file; `aggregate`, `report` and `interval` internals stay
// unreachable (enforced by eslint's `no-restricted-imports` zones, mirroring `engine/index.ts`).

export type { Aggregate, FightResult, HeroAggregate, HeroFightResult } from './aggregate';
export { OUTCOMES, addFight, createAggregate } from './aggregate';

// `wilsonInterval`'s raw `{ lower, upper }` bracket pair stays internal: spec §8.2 says a
// proportion is rendered as `value ± halfWidth`, never as a bracket pair, so only `wilsonEstimate`
// — which already does that reshaping — is part of the public surface.
export type { Estimate, WelfordState } from './interval';
export { EMPTY_WELFORD, meanEstimate, updateWelford, wilsonEstimate } from './interval';

export type { HeroReport, Report } from './report';
export { summarize } from './report';
