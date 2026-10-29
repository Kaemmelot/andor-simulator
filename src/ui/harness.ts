// The render harness's URL parameters (spec §13.9). The harness cannot click, so every surface it
// photographs that only exists after an interaction — an open panel, a finished run, a stepped
// round sheet — is reached through a parameter here instead. Absent parameters change nothing:
// the real app takes every path through this file with all of them unset.

import type { CreaturePreset } from '../engine';
import type { AppState } from '../state';
import { applyCreaturePreset, effectivePlayerCount } from './creature-presets';

export interface HarnessParams {
  /** `theme=leather|parchment` — wins over the user's own setting. */
  theme: string | null;
  /** `size=<px>` — a text size off `TEXT_SIZE_LADDER` is ignored by the caller. */
  size: number;
  /** `panel=hero:warrior` / `panel=creature` … — the initially open panel. */
  panel: string | null;
  /** `run=2000` — start a manual run of this many fights. A count, not a flag: the harness wants a
   *  few thousand fights that finish immediately, not the 10 000 a user would ask for. */
  run: number;
  /** `sheet=2` — switch to `play`, show the round sheet, and press `Next` this many times. */
  sheetSteps: number;
  /** `sheetHead=open` — start with the sheet's head expanded. */
  sheetHeadOpen: boolean;
  /** `creature=troll` — any willpower preset by name. The default Gor dies in round 1, so `Apply`
   *  (a round that ended without the fight ending) needs a sturdier creature. */
  creature: string | null;
  /** `creatureHealth=60` — no willpower preset survives a well-rolled four-hero round. */
  creatureHealth: number;
  /** `storage=memory` — skip IndexedDB instead of booting through its timeout, which headless
   *  Chromium always spends anyway. */
  inMemoryStorage: boolean;
}

export function readHarnessParams(search: string): HarnessParams {
  const params = new URLSearchParams(search);
  const sheetSteps = Number(params.get('sheet'));
  return {
    theme: params.get('theme'),
    size: Number(params.get('size')),
    panel: params.get('panel'),
    run: Number(params.get('run')),
    sheetSteps: Number.isFinite(sheetSteps) && sheetSteps > 0 ? sheetSteps : 0,
    sheetHeadOpen: params.get('sheetHead') === 'open',
    creature: params.get('creature'),
    creatureHealth: Number(params.get('creatureHealth')),
    inMemoryStorage: params.get('storage') === 'memory',
  };
}

/** Applies the one-shot parameters once the app state exists. Returns whether the round sheet
 *  should be shown. */
export function applyHarnessParams(state: AppState, params: HarnessParams): boolean {
  if (Number.isFinite(params.run) && params.run > 0) {
    state.setSetting('manualFightCount', params.run);
    state.runManual();
  }
  if (params.sheetSteps === 0) return false;
  // The dragon is ticket 21's and the engine refuses it.
  if (params.creature !== null && params.creature !== 'dragon') {
    const preset = params.creature as CreaturePreset;
    state.editConfig((config) => ({
      ...config,
      creature: applyCreaturePreset(
        config.creature,
        preset,
        config.setup.difficulty,
        effectivePlayerCount(config.heroes, config.setup.playerCountOverride),
      ),
    }));
  }
  if (Number.isFinite(params.creatureHealth) && params.creatureHealth > 0) {
    state.editConfig((config) => ({
      ...config,
      creature: {
        ...config.creature,
        health: { unit: 'willpower', current: params.creatureHealth },
      },
    }));
  }
  state.setMode('play');
  return true;
}

/**
 * The harness's readiness signals, set on `<html>`. `data-app-ready`: `createAppState` is async, so
 * "the page loaded" and "the app rendered" are different moments, and a harness that guessed at the
 * gap measured the loading paragraph. `data-run-complete`: set only once a run has finished *and*
 * produced an aggregate, so a `run=` screenshot taken mid-run, or after a run that never started,
 * fails rather than quietly photographing an empty rail.
 */
export function markHarnessReadiness(state: AppState): void {
  document.documentElement.dataset.appReady = 'true';
  if (state.run.kind === 'done' && state.aggregate !== null) {
    document.documentElement.dataset.runComplete = 'true';
  }
}
