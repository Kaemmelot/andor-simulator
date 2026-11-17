// The composition root (spec §10): the one module that ties the engine, the worker client and
// storage into a single live battle, with Svelte 5 runes as its reactivity layer. Every mutating
// entry point funnels through the same handful of private choke points — `beforeMutate` (adopt,
// spec §14.2), `afterMutation` (persist + invalidate, spec §11.8, §14.6) — so "one invalidation
// rule, stated once" is a fact about the code, not just the spec prose.

import {
  APP_VERSION,
  DEFAULT_DEBOUNCE_MS,
  STORAGE_OPEN_TIMEOUT_MS,
  UPDATED_ELSEWHERE_NOTE_MS,
} from '../config';
import {
  type Answer,
  type BattleState,
  type DieOverride,
  type Issue,
  type StepResult,
  answersForRound,
  deriveFightSeed,
  hasBlockingError as computeHasBlockingError,
  playRound,
  reseed,
  step as engineStep,
  validate,
} from '../engine';
// `policy` is deliberately reached past `engine/index.ts` (spec §2.3 does not gate `state`'s
// engine access the way it gates `ui`'s) — the same seam `worker/sim.worker.ts` uses to drive
// `autopilot`'s auto-answered rounds.
import { policy } from '../engine/policy';
import { isLocale, setLocale } from '../i18n';
import type { CancelReason, DoneReason, Stopping, WorkerToMainMessage } from '../protocol';
import type { Aggregate } from '../stats';
import {
  type AndorStorage,
  type BattleMode,
  type HistoryEntry,
  type HistorySummary,
  type LiveRecord,
  type MarginalNote,
  type RunRecord,
  type SettingKey,
  type StoredAggregate,
  type TracePoint,
  createMemoryStorage,
  openStorage,
} from '../storage';
import { type WorkerClient, createWorkerClient } from '../worker/client';
import { createDefaultBattleState } from './bootstrap';
import { nextBattleHeroes } from './next-battle';
import {
  autoRunStopping,
  manualStopping,
  toStoredAggregate,
  toTracePoint,
  upsertTracePoint,
} from './run';
import { DEFAULT_SETTINGS, type Settings, hydrateSettings } from './settings';

export type { Settings, Theme } from './settings';

export interface RunStatus {
  kind: 'idle' | 'running' | 'done';
  runId: number | null;
  isManual: boolean;
  fightsCompleted: number;
  reason: DoneReason | 'user-stopped' | null;
}

export interface WorkerError {
  message: string;
  fightIndex: number;
  fightSeed: number;
}

const EMPTY_RUN: RunStatus = {
  kind: 'idle',
  runId: null,
  isManual: false,
  fightsCompleted: 0,
  reason: null,
};

/** A round-boundary snapshot as a state to continue from. A committed round's die overrides stay
 *  on its snapshot only so the log can replay that round (`AppState.step`); `snapshots[0]` doubles
 *  as the round-0 document, and neither an odds run nor a step back may start from the table's dice. */
function asLiveState(snapshot: BattleState): BattleState {
  return snapshot.roundDieOverrides.length === 0
    ? snapshot
    : { ...snapshot, roundDieOverrides: [] };
}

/** The one reactive object every UI component reads from. Every getter is a read-only view; every
 *  mutation goes through a method. Built only by `createAppState`. */
export type AppState = AppStateImpl;

/** Who takes part, as a comparable key: a mid-round change to it reorders the round's decisions. */
function participationKey(state: BattleState): string {
  return state.heroes.map((h) => `${h.kind}:${h.participating}`).join(',');
}

/** A round in progress whose recorded answers no longer fit its decisions (an edit took away a
 *  decision already answered) cannot be played on until reverted or reset to its start. */
function roundCannotReplay(state: BattleState | undefined): boolean {
  if (state === undefined || state.roundAnswers.length === 0) return false;
  try {
    engineStep(state);
    return false;
  } catch {
    return true;
  }
}

class AppStateImpl {
  #storage: AndorStorage;
  #workerClient: WorkerClient;
  #now: () => number;
  #drawSeed: () => number;
  #unsubscribeWorker: () => void;

  // `$state.raw`, not `$state`, throughout: every one of these is always *replaced* wholesale,
  // never mutated through a nested property (spec §5.3's "no invariants outside the state object"
  // extends here — `battle`'s own functions already return fresh objects). Svelte's deep-reactive
  // `$state` wraps objects/arrays in a Proxy, and a `BattleState` behind that Proxy fails
  // `structuredClone` — both the engine's own `reseed`/`step` and a real `IndexedDB.put` use it.
  #mode = $state.raw<BattleMode>('odds');
  // Always assigned by the constructor before anything else can read it — there is no legal
  // "no battle yet" state (`createAppState` bootstraps one on a first-ever open).
  #battleState = $state.raw<BattleState>(undefined as unknown as BattleState);
  #snapshots = $state.raw<BattleState[]>([]);
  #winChanceTrace = $state.raw<TracePoint[]>([]);
  #marginalNotes = $state.raw<MarginalNote[]>([]);
  #roundBroken = $derived(roundCannotReplay(this.#battleState));
  /** The live state from just before the edit that broke the round; memory only (never saved). */
  #revertState = $state.raw<BattleState | null>(null);
  #aggregate = $state.raw<StoredAggregate | null>(null);
  #lastRun = $state.raw<RunRecord | null>(null);
  #settings = $state.raw<Settings>(DEFAULT_SETTINGS);
  #viewingEntryId = $state.raw<number | null>(null);
  #viewingEntry = $state.raw<HistoryEntry | null>(null);
  #viewingWarnings = $state.raw<string[]>([]);
  #viewingReadOnly = $state(false);
  #historyEntries = $state.raw<HistorySummary[]>([]);
  #historyRefreshSeq = 0;
  #run = $state.raw<RunStatus>(EMPTY_RUN);
  #workerAvailable = $state(true);
  #lastError = $state.raw<WorkerError | null>(null);
  #readOnly = $state(false);
  #storageAvailable = $state(true);
  #lastAutosaveId = $state.raw<number | null>(null);
  #saveFailed = $state(false);
  #updatedInAnotherTab = $state(false);
  #updatedNoteHandle: ReturnType<typeof setTimeout> | null = null;
  #unsubscribeStorage: () => void;

  #outgoingLiveDraft: Omit<HistoryEntry, 'id'> | null = null;
  #debounceHandle: ReturnType<typeof setTimeout> | null = null;
  #autoRunDelayHandle: ReturnType<typeof setTimeout> | null = null;
  #currentStopping: Stopping | null = null;
  #currentRunSeed = 0;
  #currentRunRound = 0;
  #currentRunAtBoundary = true;
  #runStartedAt = 0;

  constructor(init: {
    storage: AndorStorage;
    workerClient: WorkerClient;
    now: () => number;
    drawSeed: () => number;
    initialRecord: LiveRecord;
    settings: Settings;
    readOnly: boolean;
    storageAvailable: boolean;
  }) {
    this.#storage = init.storage;
    this.#workerClient = init.workerClient;
    this.#now = init.now;
    this.#drawSeed = init.drawSeed;
    this.#settings = init.settings;
    this.#readOnly = init.readOnly;
    this.#storageAvailable = init.storageAvailable;

    this.#loadRecord(init.initialRecord);
    // A stale aggregate can be persisted (edit, then the tab closed before the debounce fired);
    // nothing else would ever recompute it. Read-only records are never run.
    if (this.#aggregate?.staleness === 'stale' && !this.#readOnly) this.#scheduleDebounce();

    this.#unsubscribeWorker = this.#workerClient.subscribe((message) => {
      this.#handleWorkerMessage(message);
    });
    const unsubscribeRemote = this.#storage.live.onRemoteUpdate(() => {
      void this.#reloadFromOtherTab();
    });
    const unsubscribeSaveFailed = this.#storage.live.onSaveFailed(() => {
      this.#saveFailed = true;
    });
    void this.refreshHistory();
    this.#unsubscribeStorage = () => {
      unsubscribeRemote();
      unsubscribeSaveFailed();
    };
  }

  get mode(): BattleMode {
    return this.#mode;
  }
  /** The current live battle — mid-round progress included (spec §11.6). */
  get battleState(): BattleState {
    return this.#battleState;
  }
  /** Per round-boundary, for step-back; `[]` while the live battle is still at round 0. */
  get snapshots(): BattleState[] {
    return this.#snapshots;
  }
  get winChanceTrace(): TracePoint[] {
    return this.#winChanceTrace;
  }
  /** Rewinds and mid-round config edits (spec §10.12, ticket 17), rendered as marginal lines
   *  inside whichever round they happened in. */
  get marginalNotes(): MarginalNote[] {
    return this.#marginalNotes;
  }
  get aggregate(): StoredAggregate | null {
    return this.#aggregate;
  }
  get lastRun(): RunRecord | null {
    return this.#lastRun;
  }
  /** `odds`'s working document (spec §14.1) — the round-0 snapshot, or `battleState` itself while
   *  the live battle has not yet left round 0. */
  get configState(): BattleState {
    const first = this.#snapshots[0];
    return first === undefined ? this.#battleState : asLiveState(first);
  }
  /** The one document in play (spec §14.1): `configState` in `odds`, the live `battleState`
   *  otherwise. What a run starts from, what `validate` checks, and what the config cards edit. */
  get workingState(): BattleState {
    return this.#mode === 'odds' ? this.configState : this.#battleState;
  }
  /** A **new battle** only means something once the live one has left round 0. */
  get canStartNewBattle(): boolean {
    return this.#snapshots.length > 0 || this.#battleState.roundAnswers.length > 0;
  }
  /** The fight being run from has an outcome: nothing is left to simulate, and the engine refuses
   *  to step it, so no run may start (the rail shows the outcome instead of a chance). */
  get battleEnded(): boolean {
    return this.workingState.outcome !== null;
  }
  get issues(): Issue[] {
    return validate(this.workingState);
  }
  get hasBlockingError(): boolean {
    return this.#roundBroken || computeHasBlockingError(this.issues);
  }
  /** An edit left this round's answers unplayable (see `roundCannotReplay`). */
  get roundBroken(): boolean {
    return this.#roundBroken;
  }
  get canRevertEdit(): boolean {
    return this.#roundBroken && this.#revertState !== null;
  }
  /** Something has been answered or overridden in the round now being played. */
  get roundInProgress(): boolean {
    const s = this.#battleState;
    return s.roundAnswers.length > 0 || s.roundDieOverrides.some((o) => o !== null);
  }
  /** Who takes part can only change at a round boundary. */
  get canChangeParticipation(): boolean {
    return this.#mode === 'odds' || !this.roundInProgress;
  }
  get settings(): Settings {
    return this.#settings;
  }
  /** The entry currently being previewed (spec §14.2); `null` when showing the live battle. */
  get viewingEntry(): HistoryEntry | null {
    return this.#viewingEntry;
  }
  /** What the lenient reader dropped or defaulted loading the previewed entry (spec §14.8) —
   *  in memory only, never persisted. */
  get viewingWarnings(): string[] {
    return this.#viewingWarnings;
  }
  /** The previewed entry was saved by a higher-major build (spec §5.9). */
  get viewingReadOnly(): boolean {
    return this.#viewingReadOnly;
  }
  /** Every saved entry, newest first (spec §13.7); the live state is prepended by the UI. */
  get historyEntries(): HistorySummary[] {
    return this.#historyEntries;
  }
  get run(): RunStatus {
    return this.#run;
  }
  get workerAvailable(): boolean {
    return this.#workerAvailable;
  }
  get lastError(): WorkerError | null {
    return this.#lastError;
  }
  /** A higher-major-`schemaVersion` live record was loaded read-only (spec §5.9, §14.8) — every
   *  mutating method is still callable, but nothing about that is safe; callers should gate on it. */
  get readOnly(): boolean {
    return this.#readOnly || this.#viewingReadOnly;
  }

  /** `false` when IndexedDB could not be opened and the session is running on an in-memory store
   *  (spec §14.10): everything works, nothing survives a reload, and the UI has to say so. */
  get storageAvailable(): boolean {
    return this.#storageAvailable;
  }
  /** The `history` id of the autosave `#autosaveOnBattleEnd` just wrote (spec §14.7's second
   *  trigger); `null` once anything else has mutated the session, or before any battle has ended.
   *  What `nameFinishedFight` promotes. */
  get finishedFightAutosaveId(): number | null {
    return this.#lastAutosaveId;
  }
  /** A save failed this session — the live document or a history entry (spec §14.7). Stays set:
   *  a full disk rarely frees itself, and the user has to know recent changes may be gone. */
  get saveFailed(): boolean {
    return this.#saveFailed;
  }
  /** Another tab just wrote the live document and this tab re-read it (spec §14.8); true for
   *  `UPDATED_ELSEWHERE_NOTE_MS`, long enough for a brief note. */
  get updatedInAnotherTab(): boolean {
    return this.#updatedInAnotherTab;
  }

  /** Loads a `LiveRecord` (the constructor's initial one, or a viewed history entry's) into the
   *  displayed instance fields — the one place that assignment happens, shared by the constructor,
   *  `openHistoryEntry` and `returnToLive`. */
  #loadRecord(record: LiveRecord): void {
    this.#mode = record.mode;
    this.#battleState = record.state;
    this.#revertState = null;
    this.#snapshots = record.snapshots;
    this.#winChanceTrace = record.winChanceTrace;
    this.#marginalNotes = record.marginalNotes;
    this.#aggregate = record.aggregate;
    this.#lastAutosaveId = null;
  }

  // -------------------------------------------------------------------------
  // View versus adopt (spec §14.2)
  // -------------------------------------------------------------------------

  #snapshotLiveRecord(): LiveRecord {
    return {
      appVersion: APP_VERSION,
      mode: this.#mode,
      state: this.#battleState,
      snapshots: this.#snapshots,
      winChanceTrace: this.#winChanceTrace,
      aggregate: this.#aggregate,
      marginalNotes: this.#marginalNotes,
    };
  }

  #buildHistoryDraft(origin: 'auto' | 'manual', name: string | null): Omit<HistoryEntry, 'id'> {
    return {
      ...this.#snapshotLiveRecord(),
      savedAt: this.#now(),
      name,
      origin,
      run: this.#lastRun,
    };
  }

  /** Called at the top of every mutating method. If a history entry is being previewed, the
   *  outgoing live state is autosaved and the preview is adopted as live *before* the caller's own
   *  change is applied — adoption is otherwise a non-event (spec §14.2). */
  #beforeMutate(): void {
    // A higher-major entry is never adopted: writing it back would drop what this build cannot
    // represent (spec §5.9). Edits stay in the preview, which never persists.
    if (this.#viewingEntryId === null || this.#viewingReadOnly) return;
    const draft = this.#outgoingLiveDraft;
    this.#outgoingLiveDraft = null;
    this.#clearViewing();
    if (draft !== null) {
      this.#storage.history
        .save(draft)
        .then(() => this.refreshHistory())
        .catch((error: unknown) => {
          console.error('history: saving the outgoing live draft failed', error);
          this.#saveFailed = true;
        });
    }
  }

  #clearViewing(): void {
    this.#viewingEntryId = null;
    this.#viewingEntry = null;
    this.#viewingWarnings = [];
    this.#viewingReadOnly = false;
  }

  /** Opens a history entry as a preview; the live state is untouched until the first edit or step
   *  (spec §14.2). */
  async openHistoryEntry(id: number): Promise<void> {
    const loaded = await this.#storage.history.get(id);
    if (loaded === undefined) return;

    // Captured only on the *first* open (spec §14.2's "no sequence of clicks can lose a fight"):
    // previewing entry B while already previewing A must not overwrite the still-outstanding
    // reference to the real live state L with a draft of A — that would make L unrecoverable the
    // moment B is adopted. Browsing straight from A to B without adopting or returning just swaps
    // which entry is on screen; L stays exactly what `#outgoingLiveDraft` already points to.
    if (this.#viewingEntryId === null) {
      this.#outgoingLiveDraft = this.#buildHistoryDraft('auto', null);
    }
    this.#viewingEntryId = id;
    this.#viewingEntry = loaded.record;
    this.#viewingWarnings = loaded.warnings;
    this.#viewingReadOnly = loaded.readOnly;
    this.#loadRecord(loaded.record);

    this.#supersedeCurrentRun();
    this.#scheduleDebounce();
  }

  /** Leaves the preview without adopting it — the live state was never touched, so there is
   *  nothing to undo. */
  returnToLive(): void {
    if (this.#viewingEntryId === null) return;
    const draft = this.#outgoingLiveDraft;
    this.#outgoingLiveDraft = null;
    this.#clearViewing();
    if (draft !== null) this.#loadRecord(draft);
    this.#supersedeCurrentRun();
    this.#scheduleDebounce();
  }

  /** Another tab wrote the live document (spec §14.8): re-read it rather than let this tab's next
   *  write silently replace it. While a history entry is being previewed the preview stays on
   *  screen and only the parked live draft is swapped, so "return to live" brings back the other
   *  tab's fight rather than this tab's older copy. */
  async #reloadFromOtherTab(): Promise<void> {
    const loaded = await this.#storage.live.read();
    if (loaded === undefined) return;
    this.#readOnly = loaded.readOnly;
    if (this.#viewingEntryId !== null) {
      this.#outgoingLiveDraft = {
        ...loaded.record,
        savedAt: this.#now(),
        name: null,
        origin: 'auto',
        run: this.#lastRun,
      };
    } else {
      this.#loadRecord(loaded.record);
      this.#supersedeCurrentRun();
      // Numbers the other tab already brought up to date (or is streaming right now) are not
      // re-run here: two tabs re-running each other's results would ping-pong forever.
      if (this.#aggregate?.staleness !== 'current') this.#scheduleDebounce();
      else this.#clearTimers();
    }

    this.#updatedInAnotherTab = true;
    if (this.#updatedNoteHandle !== null) clearTimeout(this.#updatedNoteHandle);
    this.#updatedNoteHandle = setTimeout(() => {
      this.#updatedNoteHandle = null;
      this.#updatedInAnotherTab = false;
    }, UPDATED_ELSEWHERE_NOTE_MS);
  }

  // -------------------------------------------------------------------------
  // Persistence + invalidation (spec §11.8, §14.6) — the two choke points every mutation shares.
  // -------------------------------------------------------------------------

  #writeLiveDoc(): void {
    // A read-only record came from a newer build: writing it back would drop whatever this build
    // cannot represent (spec §5.9).
    if (this.#viewingEntryId !== null || this.#readOnly) return;
    this.#storage.live.write(this.#snapshotLiveRecord());
  }

  #markAggregateStale(): void {
    if (this.#aggregate !== null && this.#aggregate.staleness === 'current') {
      this.#aggregate = { ...this.#aggregate, staleness: 'stale' };
    }
  }

  #supersedeCurrentRun(): void {
    if (this.#run.kind === 'running' && this.#run.runId !== null) {
      this.#workerClient.cancel(this.#run.runId, 'superseded' satisfies CancelReason);
    }
    this.#run = EMPTY_RUN;
  }

  /** One invalidation rule, stated once (spec §11.8): every mutating entry point ends here.
   *  `#lastAutosaveId` is cleared here too — "Name this fight" only promotes the autosave a
   *  battle's own end just wrote (spec §10.13), never one left over from before some other
   *  mutation happened. `step()`/`autopilotStep()` call `#autosaveOnBattleEnd()` *after* this, so
   *  the id it sets survives. */
  #afterMutation(): void {
    this.#markAggregateStale();
    this.#writeLiveDoc();
    this.#supersedeCurrentRun();
    this.#scheduleDebounce();
    this.#lastAutosaveId = null;
    if (!this.#roundBroken) this.#revertState = null;
  }

  // Backgrounding deliberately does *not* cancel (spec §11.8): there is no `visibilitychange` /
  // `pagehide` listener here at all. A throttled tab still finishes a worker's tight loop, and the
  // 100 ms progress cadence simply coalesces while hidden — storage's own flush-on-hide (spec
  // §14.6) is unrelated and already wired into `live.write`.
  #scheduleDebounce(): void {
    this.#clearTimers();
    this.#debounceHandle = setTimeout(() => {
      this.#debounceHandle = null;
      const delay = this.#settings.autoRunDelayMs;
      if (delay === null) return; // auto-run off (spec §12.5) — manual Run only
      if (delay === 0) {
        this.#triggerAutoRun();
      } else {
        this.#autoRunDelayHandle = setTimeout(() => {
          this.#autoRunDelayHandle = null;
          this.#triggerAutoRun();
        }, delay);
      }
    }, DEFAULT_DEBOUNCE_MS);
  }

  #triggerAutoRun(): void {
    if (this.hasBlockingError || this.battleEnded) return;
    this.#startRun(false);
  }

  #clearTimers(): void {
    if (this.#debounceHandle !== null) clearTimeout(this.#debounceHandle);
    if (this.#autoRunDelayHandle !== null) clearTimeout(this.#autoRunDelayHandle);
    this.#debounceHandle = null;
    this.#autoRunDelayHandle = null;
  }

  // -------------------------------------------------------------------------
  // Editing (spec §14.1)
  // -------------------------------------------------------------------------

  #applyConfigUpdate(updater: (state: BattleState) => BattleState): void {
    if (this.#snapshots.length === 0) {
      this.#battleState = updater(this.#battleState);
    } else {
      const next = [...this.#snapshots];
      next[0] = updater(next[0]!);
      this.#snapshots = next;
    }
  }

  setMode(mode: BattleMode): void {
    this.#beforeMutate();
    const enteringOddsFresh = mode === 'odds' && this.#mode !== 'odds';
    // The current `odds` numbers are the round-0 baseline of the fight being started (spec §8.7).
    const odds = this.#aggregate;
    if (this.#mode === 'odds' && mode !== 'odds' && odds?.staleness === 'current') {
      this.#winChanceTrace = upsertTracePoint(
        this.#winChanceTrace,
        toTracePoint(0, { outcomeCounts: odds.outcomeCounts, fights: odds.fightsRun }),
      );
    }
    this.#mode = mode;
    if (enteringOddsFresh) {
      this.#applyConfigUpdate((state) => reseed(state, this.#drawSeed()));
    }
    this.#afterMutation();
  }

  /** Edits `configState` in place (spec §14.1's "editing in `odds` at round 0 edits the live state
   *  directly", generalised to "whichever object is currently the round-0 document"). */
  editConfig(updater: (state: BattleState) => BattleState): void {
    this.#beforeMutate();
    this.#applyConfigUpdate(updater);
    this.#afterMutation();
  }

  /** Edits the live, mid-fight `battleState` (round-sheet edits in `play` / `autopilot`); falls
   *  back to `editConfig` in `odds`, which has no separate mid-fight document.
   *
   *  `configEvent: true` (spec §10.4, §10.12) marks this as a config event — a temporary modifier,
   *  an edit to willpower/strength/hours/participation, or an item's remaining uses, as opposed to
   *  the round sheet's own raw-field edits (the round number, the die train toggle, a die
   *  override) which are not decisions and never marginal lines. Recorded only once the fight has
   *  actually started (round > 0 or a round already in progress) — editing round-0 configuration
   *  is ordinary setup, not a correction worth annotating. */
  editBattleState(
    updater: (state: BattleState) => BattleState,
    options?: { configEvent?: boolean },
  ): void {
    if (this.#mode === 'odds') {
      this.editConfig(updater);
      return;
    }
    // Mid-round, who takes part is fixed: the round's answers were given to this set of heroes.
    if (
      !this.canChangeParticipation &&
      participationKey(updater(this.#battleState)) !== participationKey(this.#battleState)
    ) {
      console.warn('state: participation cannot change mid-round; edit ignored');
      return;
    }
    const wasBroken = this.#roundBroken;
    this.#beforeMutate();
    const before = this.#battleState;
    const after = updater(before);
    const fightStarted = this.#battleState.round > 0 || this.#battleState.roundAnswers.length > 0;
    if (options?.configEvent && fightStarted) {
      // Whichever round is in progress (if `roundAnswers` is non-empty, that round has not yet
      // committed and `round` still names the *previous* one) or about to start.
      const round =
        this.#battleState.roundAnswers.length > 0
          ? this.#battleState.round + 1
          : this.#battleState.round;
      this.#marginalNotes = [...this.#marginalNotes, { round, kind: 'config', at: this.#now() }];
    }
    this.#battleState = after;
    if (!wasBroken && this.#roundBroken) this.#revertState = before;
    this.#afterMutation();
  }

  /** Undoes every edit since the one that broke the round (`canRevertEdit`). */
  revertEdit(): void {
    const restored = this.#revertState;
    if (restored === null) return;
    this.#beforeMutate();
    this.#battleState = restored;
    this.#afterMutation();
  }

  /** An edit to the **starting values**: before the battle has started that is setup; after, it
   *  starts a **new battle** from the edited values. */
  editStartingValues(updater: (state: BattleState) => BattleState): void {
    if (this.#mode === 'odds' || !this.canStartNewBattle) this.editConfig(updater);
    else this.newBattle(updater);
  }

  /** Reopens the round just applied, with every answer and override it was played with, so one of
   *  them can be changed before the sheet is put away (CONTEXT.md: Round sheet). The caller steps
   *  it straight on — re-answering one decision, or with a changed die. */
  reopenLastRound(): void {
    if (this.#mode === 'odds') return;
    const start = this.#snapshots.at(-1);
    if (start === undefined || this.#battleState.outcome !== null) return;
    if (this.#battleState.roundAnswers.length > 0 || start.round + 1 !== this.#battleState.round)
      return;
    this.#beforeMutate();
    const answers = answersForRound(this.#battleState.log, this.#battleState.round);
    // The snapshot stays: it is the start of the round being reopened, as it is mid-round.
    this.#winChanceTrace = this.#winChanceTrace.filter((p) => p.round <= start.round);
    this.#battleState = { ...start, roundAnswers: answers };
    this.#afterMutation();
  }

  // -------------------------------------------------------------------------
  // Stepping (spec §5, §14.7's second autosave trigger)
  // -------------------------------------------------------------------------

  /** Advances the round by one decision, human-driven. Throws in `odds`, which never steps.
   *
   *  `at`, given, re-answers a decision already answered earlier in the round currently in
   *  progress rather than the next pending one — index into `roundAnswers`
   *  (spec §10.3/§10.4's within-round replay: "the round is recomputed, never mutated"). Whatever
   *  was answered after `at` is discarded, not reapplied — `battle.ts`'s own replay always
   *  recomputes purely from round-start plus the answer sequence, so a change partway through
   *  invalidates everything after it (spec §10.3's "a retroactive archer stop makes his later
   *  dice cease to exist"). The caller (`play`'s round sheet) is responsible for resuming its own
   *  auto-advance past whatever this reopens. */
  step(answer?: Answer, at?: number): StepResult {
    if (this.#mode === 'odds') {
      throw new Error('state: step() is not valid in odds mode — odds never steps (spec §5.2)');
    }
    this.#beforeMutate();

    // A re-answer replays from a *shorter* `roundAnswers` (spec §10.3/§10.4) rather than from
    // `this.#battleState` as-is — `engineStep` always recomputes the round purely from round-start
    // plus whichever answer sequence it is handed, so truncating is the entire mechanism; nothing
    // downstream needs to know this call is a correction rather than the next pending decision.
    let baseState = this.#battleState;
    if (at !== undefined) {
      if (at < 0 || at >= this.#battleState.roundAnswers.length) {
        throw new Error('state: step() got an `at` out of range for this round');
      }
      baseState = { ...baseState, roundAnswers: baseState.roundAnswers.slice(0, at) };
    }

    const result = engineStep(baseState, answer);
    // Only once the engine has accepted the step, so a step that throws leaves nothing behind.
    this.#snapshotRoundStart();

    this.#battleState = result.state;

    return this.#finishStep(result, baseState.roundDieOverrides);
  }

  /** Plays the current round to its end, auto-answering every decision with the auto-policy.
   *  Valid only in `autopilot`. */
  autopilotStep(): StepResult {
    if (this.#mode !== 'autopilot') {
      throw new Error('state: autopilotStep() is only valid in autopilot mode');
    }
    this.#beforeMutate();

    const roundDieOverrides = this.#battleState.roundDieOverrides;
    const result = playRound(this.#battleState, policy);

    this.#snapshotRoundStart();
    this.#battleState = result.state;

    return this.#finishStep(result, roundDieOverrides);
  }

  /** `autopilotStep()` until the battle ends (spec §10.11's "Advance to the end"). */
  autopilotToEnd(): StepResult {
    let result = this.autopilotStep();
    while (result.kind !== 'done') result = this.autopilotStep();
    return result;
  }

  /** Records the live state as the snapshot of the round it is about to play, unless that round
   *  has started already: answers given this round, or a step taken without one (`play` peeks
   *  the first decision before answering it), which leaves `round` matching the last snapshot. */
  #snapshotRoundStart(): void {
    if (this.#battleState.roundAnswers.length > 0) return;
    if (this.#snapshots.at(-1)?.round === this.#battleState.round) return;
    this.#snapshots = [...this.#snapshots, this.#battleState];
  }

  /** The tail `step()` and `autopilotStep()` share (spec §14.7's second autosave trigger):
   *  invalidate, then — only *after* that invalidation, which clears `#lastAutosaveId` as part
   *  of its general sweep (spec §11.8) — autosave a battle that just ended, so the id it sets is
   *  the one still standing once this call returns.
   *
   *  `roundDieOverrides` are the ones the round was played with. A commit wipes them, and the
   *  round's snapshot predates them: keep them on the snapshot, or the log's replay of this round
   *  (`frozenRoundFrom`) rolls the app's dice instead of the table's. Only the replay reads them
   *  there — see `asLiveState`. */
  #finishStep(result: StepResult, roundDieOverrides: (DieOverride | null)[]): StepResult {
    if (result.kind !== 'awaiting' && roundDieOverrides.length > 0) {
      const last = this.#snapshots.length - 1;
      const next = [...this.#snapshots];
      next[last] = { ...next[last]!, roundDieOverrides };
      this.#snapshots = next;
    }
    this.#afterMutation();
    if (result.kind === 'done') this.#autosaveOnBattleEnd();
    return result;
  }

  /** Step back (CONTEXT.md), unbounded: mid-round it resets the current round to its start,
   *  keeping any config event made meanwhile; at a round boundary it pops the last round-boundary
   *  snapshot and restores it. A no-op at round 0. Valid only in `play` and `autopilot`. */
  stepBack(): void {
    if (this.#mode === 'odds') {
      throw new Error('state: stepBack() is not valid in odds mode — odds has no rounds');
    }
    if (this.roundInProgress) {
      this.#beforeMutate();
      this.#battleState = { ...this.#battleState, roundAnswers: [], roundDieOverrides: [] };
      this.#afterMutation();
      return;
    }
    // A round stepped into without an answer yet already has its snapshot; it is not a round back.
    const snapshots =
      this.#snapshots.at(-1)?.round === this.#battleState.round
        ? this.#snapshots.slice(0, -1)
        : this.#snapshots;
    if (snapshots.length === 0) return;
    this.#beforeMutate();
    this.#snapshots = snapshots;

    const restored = this.#snapshots[this.#snapshots.length - 1]!;
    this.#snapshots = this.#snapshots.slice(0, -1);
    this.#battleState = asLiveState(restored);
    this.#winChanceTrace = this.#winChanceTrace.filter((p) => p.round <= restored.round);

    this.#afterMutation();
  }

  /** New battle (CONTEXT.md): the round-0 configuration under a freshly drawn seed, so the dice
   *  differ. The outgoing battle is autosaved first — unless its own end already saved it. No-op
   *  while the live battle has not left round 0. Valid only in `play` and `autopilot`. */
  newBattle(updater: (state: BattleState) => BattleState = (state) => state): void {
    if (this.#mode === 'odds') {
      throw new Error('state: newBattle() not valid in odds mode — odds never leaves round 0');
    }
    if (!this.canStartNewBattle) return;
    // A previewed entry is already in history as it stands; adopting it autosaves the live one.
    const alreadySaved = this.#viewingEntryId !== null || this.#lastAutosaveId !== null;
    this.#beforeMutate();
    if (!alreadySaved && !this.#viewingReadOnly) {
      this.#storage.history
        .save(this.#buildHistoryDraft('auto', null))
        .then(() => this.refreshHistory())
        .catch((error: unknown) => {
          console.error('history: autosaving the outgoing battle failed', error);
          this.#saveFailed = true;
        });
    }
    this.#battleState = updater(reseed(this.configState, this.#drawSeed()));
    this.#snapshots = [];
    this.#winChanceTrace = this.#winChanceTrace.filter((p) => p.round === 0);
    this.#marginalNotes = [];
    this.#afterMutation();
  }

  /** Next battle (CONTEXT.md): once the live battle has ended, a new battle that starts where
   *  this one left the heroes — the creature and everything else from the starting values. The
   *  win-chance trace goes with the old fight: even its round-0 point was for other heroes. */
  nextBattle(): void {
    if (this.#mode === 'odds' || this.#battleState.outcome === null) return;
    const ended = this.#battleState.heroes;
    this.newBattle((state) => ({ ...state, heroes: nextBattleHeroes(state.heroes, ended) }));
    this.#winChanceTrace = [];
    this.#writeLiveDoc();
  }

  #autosaveOnBattleEnd(): void {
    // The preview of a higher-major entry is a lenient, degraded copy; saving it would plant that
    // copy in history as if it were a fight (spec §5.9).
    if (this.#viewingReadOnly) return;
    const draft = this.#buildHistoryDraft('auto', null);
    this.#storage.history
      .save(draft)
      .then((id) => {
        this.#lastAutosaveId = id;
        return this.refreshHistory();
      })
      .catch((error: unknown) => {
        console.error('history: autosave failed', error);
        this.#saveFailed = true;
      });
  }

  /** Promotes the autosave `finishedFightAutosaveId` points at (spec §10.13, §14.7) — a rename,
   *  not a second entry. No-op once nothing is pointed at (the id is cleared by any further
   *  mutation). Resolves to whether the rename was saved; a failure sets `saveFailed` and keeps
   *  the entry promotable, so the user can try again. */
  async nameFinishedFight(name: string): Promise<boolean> {
    const id = this.#lastAutosaveId;
    if (id === null) return false;
    try {
      await this.#storage.history.rename(id, name);
    } catch (error) {
      console.error('history: naming the finished fight failed', error);
      this.#saveFailed = true;
      return false;
    }
    this.#lastAutosaveId = null;
    void this.refreshHistory();
    return true;
  }

  async refreshHistory(): Promise<void> {
    // Only the newest request may land: an older, slower read must not overwrite a newer list.
    const seq = ++this.#historyRefreshSeq;
    try {
      const summaries = await this.#storage.history.summaries();
      if (seq === this.#historyRefreshSeq) this.#historyEntries = summaries;
    } catch (error) {
      // A list that cannot be read leaves the last one on screen; nothing is lost.
      console.warn('history: reading the list failed', error);
    }
  }

  /** Renaming an autosave is the "keep this" gesture (spec §14.7); a blank name is ignored rather
   *  than silently un-keeping an entry. */
  renameHistoryEntry(id: number, name: string): Promise<void> {
    const trimmed = name.trim();
    if (trimmed === '') return Promise.resolve();
    return this.#editHistory(async () => {
      await this.#storage.history.rename(id, trimmed);
      if (this.#viewingEntry?.id === id)
        this.#viewingEntry = { ...this.#viewingEntry, name: trimmed };
    });
  }
  deleteHistoryEntry(id: number): Promise<void> {
    return this.#editHistory(() => this.#storage.history.remove(id));
  }
  /** Every `auto` and unnamed entry; named autosaves stay (spec §14.7). */
  removeAutosaves(): Promise<void> {
    return this.#editHistory(() => this.#storage.history.removeAutosaves());
  }
  /** Everything except the live state. */
  clearHistory(): Promise<void> {
    return this.#editHistory(() => this.#storage.history.clearAll());
  }

  async #editHistory(edit: () => Promise<void>): Promise<void> {
    try {
      await edit();
    } catch (error) {
      console.error('history: edit failed', error);
      this.#saveFailed = true;
    }
    await this.refreshHistory();
    // The entry on screen is gone from history: leave the preview rather than show a banner for
    // something that no longer exists (adopting it later would silently re-save it).
    const viewing = this.#viewingEntryId;
    if (viewing !== null && !this.#historyEntries.some((e) => e.id === viewing))
      this.returnToLive();
  }

  /** Opens fight `fightIndex` of the last run in `play` (spec §8.4): exactly the fight the worker
   *  played, i.e. the run's template reseeded from `runSeed + index`. No-op while a run is going or
   *  once its numbers are stale — the index would then point into a different run or setup. */
  openExampleFight(fightIndex: number): void {
    const lastRun = this.#lastRun;
    if (lastRun === null || this.#run.kind === 'running') return;
    if (this.#aggregate?.staleness !== 'current') return;
    this.#beforeMutate();
    const fight = reseed(this.workingState, deriveFightSeed(lastRun.runSeed, fightIndex));
    // `odds` ran from the round-0 document, so the example is a fresh fight and whatever earlier
    // fight the snapshots still hold goes. A live fight's run continued from where it stood, so
    // its past rounds stay.
    if (this.#mode === 'odds') {
      this.#snapshots = [];
      this.#winChanceTrace = [];
      this.#marginalNotes = [];
    }
    this.#battleState = fight;
    this.#mode = 'play';
    this.#afterMutation();
  }

  // -------------------------------------------------------------------------
  // Running (spec §11.7, §12)
  // -------------------------------------------------------------------------

  #startRun(isManual: boolean): void {
    const sourceState = this.workingState;
    const stopping = isManual ? manualStopping(this.#settings) : autoRunStopping(this.#settings);
    this.#currentStopping = stopping;
    this.#currentRunSeed = sourceState.seed;
    this.#currentRunRound = sourceState.round;
    this.#currentRunAtBoundary = sourceState.roundAnswers.length === 0;
    this.#runStartedAt = this.#now();
    const runId = this.#workerClient.run(sourceState, { stopping });
    console.info(`run: started #${runId}`, { seed: sourceState.seed, stopping: stopping.kind });
    this.#run = { kind: 'running', runId, isManual, fightsCompleted: 0, reason: null };
  }

  /** Draws a fresh run seed and starts a manual run (spec §11.7, §12.1) — the only user action
   *  that ever draws one mid-session. No-op while `hasBlockingError`. */
  runManual(): void {
    if (this.hasBlockingError || this.battleEnded) return;
    this.#beforeMutate();
    this.#clearTimers();
    this.#supersedeCurrentRun();

    // Run is the only way to draw an independent sample (spec §11.7): `odds`'s inert config gets a
    // full reseed (also re-deals an unpinned dragon stack); a live `play` / `autopilot` fight only
    // gets a fresh run-seed baseline for the simulated continuation — its `prngState` (the actual
    // dice already rolled) must never be touched by a stats button.
    const seed = this.#drawSeed();
    if (this.#mode === 'odds') {
      this.#applyConfigUpdate((state) => reseed(state, seed));
    } else {
      this.#battleState = { ...this.#battleState, seed };
    }
    this.#markAggregateStale();
    this.#writeLiveDoc();
    this.#startRun(true);
  }

  /** Asks the current run to stop, keeping its partial numbers (spec §11.9). */
  cancelRun(): void {
    if (this.#run.kind !== 'running' || this.#run.runId === null) return;
    this.#workerClient.cancel(this.#run.runId, 'user-stopped' satisfies CancelReason);
  }

  #finishRun(
    aggregate: Aggregate,
    fightsRun: number,
    reason: DoneReason | 'user-stopped',
    runSeed: number,
    elapsedMs: number,
  ): void {
    this.#aggregate = toStoredAggregate(aggregate, APP_VERSION, 'current');
    this.#lastRun = {
      runSeed,
      fightsRun,
      elapsedMs,
      reason,
      stopping: this.#currentStopping ?? manualStopping(this.#settings),
    };
    this.#run = {
      kind: 'done',
      runId: this.#run.runId,
      isManual: this.#run.isManual,
      fightsCompleted: fightsRun,
      reason,
    };
    this.#writeLiveDoc();
  }

  #handleWorkerMessage(message: WorkerToMainMessage): void {
    switch (message.type) {
      case 'progress': {
        if (this.#run.kind !== 'running') return;
        this.#aggregate = toStoredAggregate(message.aggregate, APP_VERSION, 'current');
        this.#run = { ...this.#run, fightsCompleted: message.fightsCompleted };
        // Every step writes the whole live document (spec §14.7's "every step"; here, a streamed
        // progress tick) — a crash mid-run should lose at most the write queue's one trailing
        // write, not the whole run's worth of numbers.
        this.#writeLiveDoc();
        return;
      }
      case 'done': {
        if (this.#run.kind !== 'running') return;
        console.info(`run: finished #${message.runId} (${message.reason})`, {
          fights: message.fightsRun,
          elapsedMs: Math.round(message.elapsedMs),
        });
        // Completed runs only, manual or auto (spec §8.7); `odds` has no rounds, so no trace. A
        // half-played round is not "the position after round r", so it must not overwrite point r.
        if (this.#mode !== 'odds' && this.#currentRunAtBoundary && message.fightsRun > 0) {
          this.#winChanceTrace = upsertTracePoint(
            this.#winChanceTrace,
            toTracePoint(this.#currentRunRound, message.aggregate),
          );
        }
        this.#finishRun(
          message.aggregate,
          message.fightsRun,
          message.reason,
          message.runSeed,
          message.elapsedMs,
        );
        return;
      }
      case 'cancelled': {
        if (this.#run.kind !== 'running') return;
        if (message.reason === 'user-stopped') {
          this.#finishRun(
            message.aggregate,
            message.fightsRun,
            'user-stopped',
            this.#currentRunSeed,
            this.#now() - this.#runStartedAt,
          );
        } else {
          this.#run = EMPTY_RUN;
        }
        return;
      }
      case 'error': {
        this.#lastError = {
          message: message.message,
          fightIndex: message.fightIndex,
          fightSeed: message.fightSeed,
        };
        this.#run = EMPTY_RUN;
        return;
      }
      case 'unavailable': {
        this.#workerAvailable = false;
        this.#lastError = { message: message.message, fightIndex: -1, fightSeed: -1 };
        return;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Settings (spec §14.9)
  // -------------------------------------------------------------------------

  setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
    this.#settings = { ...this.#settings, [key]: value };
    this.#storage.settings.set(key as SettingKey, value).catch((error: unknown) => {
      console.error(`storage: saving setting "${key}" failed`, error);
    });
    if (key === 'locale' && typeof value === 'string' && isLocale(value)) {
      setLocale(value);
    }
  }

  /**
   * Flushes the pending live write and closes the database — what an app update must do before
   * the page reloads (spec §15.3, §14.8). Nothing may be written through this state afterwards.
   */
  flushForReload(): Promise<void> {
    return this.#storage.close();
  }

  /** Unsubscribes from the worker and clears pending timers. */
  destroy(): void {
    this.#unsubscribeWorker();
    this.#unsubscribeStorage();
    this.#clearTimers();
    if (this.#updatedNoteHandle !== null) clearTimeout(this.#updatedNoteHandle);
  }
}

export interface AppStateOptions {
  /** Overridable for tests; defaults to a freshly opened `andor` database. */
  storage?: AndorStorage;
  /** Skip IndexedDB entirely and run on `createMemoryStorage()` (spec §14.10, §13.9). The render
   *  harness asks for this: booting *through* the 3 s timeout leaves a wide window in which a
   *  screenshot can catch the app before it has mounted, which is how a wax button came back
   *  measured against the parchment behind it. Reported as unavailable storage, because that is
   *  what it is — the session genuinely will not persist. */
  inMemoryStorage?: boolean;
  /** Overridable for tests; defaults to a freshly spawned worker client. */
  workerClient?: WorkerClient;
  /** Overridable for tests, so a fresh install's first battle is deterministic. */
  createDefaultState?: (seed: number) => BattleState;
  now?: () => number;
  /** Overridable for tests; must return a value in `[0, 1)`, mirroring `Math.random`. */
  random?: () => number;
}

/**
 * `openStorage()`, but bounded (spec §14.10). Firefox's private windows *throw* from
 * `indexedDB.open`, and `createAppState` is awaited before the app renders anything, so without a
 * bound that is a permanent "Wird geladen ..." rather than a degraded app.
 *
 * The second case this was written for — headless Chromium under `--virtual-time-budget`, the
 * render harness — is not a browser refusing IndexedDB, and an earlier comment here said so
 * wrongly. IDB opens fine there over http. The virtual clock simply fast-forwards once the main
 * thread idles, so the open gets no real time to settle in, and the timeout fires. The harness
 * passes `storage=memory` to skip the whole question.
 *
 * A timeout races a real slow open on a real device, which is why it is generous: the cost of
 * losing the race is a session that does not persist, and the cost of not having it is an app that
 * never starts.
 */
async function openStorageOrMemory(): Promise<{ storage: AndorStorage; available: boolean }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // shortcut: no `onVersionChange`/`onBlocked` handlers yet — `DB_VERSION` has never been bumped,
    // and a tab whose connection a newer build closes already surfaces every failed save through
    // `saveFailed`. Wire spec §14.8's reload panel in the release that first bumps `DB_VERSION`.
    const opened = await Promise.race([
      openStorage(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), STORAGE_OPEN_TIMEOUT_MS);
      }),
    ]);
    if (opened === null) {
      // Warned, not swallowed: "storage is unavailable" is a conclusion, and the two ways of
      // reaching it are different bugs. A timeout means the open never settled; the catch below
      // means it refused outright, which is Firefox's private window. Without this the UI notice
      // is the only evidence, and it cannot tell you which.
      console.warn(
        `storage: indexedDB.open did not settle within ${STORAGE_OPEN_TIMEOUT_MS}ms — ` +
          'running in memory, nothing will be saved',
      );
      return { storage: createMemoryStorage(), available: false };
    }
    return { storage: opened, available: true };
  } catch (error) {
    console.warn(
      'storage: indexedDB refused to open — running in memory, nothing will be saved',
      error,
    );
    return { storage: createMemoryStorage(), available: false };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** Wires up spec §10's composition root: opens (or reuses) storage, spawns (or reuses) the
 *  worker client, loads the live document — bootstrapping a fresh one on a first-ever open — and
 *  returns the one reactive object every future UI component reads from. */
export async function createAppState(options: AppStateOptions = {}): Promise<AppState> {
  // An injected storage is a caller who has already decided (the tests): it is available by
  // definition, and nothing here should race it.
  const opened = options.inMemoryStorage
    ? { storage: createMemoryStorage(), available: false }
    : options.storage === undefined
      ? await openStorageOrMemory()
      : { storage: options.storage, available: true };
  const storage = opened.storage;
  const workerClient = options.workerClient ?? createWorkerClient();
  const now = options.now ?? (() => Date.now());
  const random = options.random ?? Math.random;
  const makeDefaultState = options.createDefaultState ?? createDefaultBattleState;
  const drawSeed = () => Math.floor(random() * 0x1_0000_0000) >>> 0;

  const [loadedLive, rawSettings] = await Promise.all([
    storage.live.read(),
    storage.settings.getAll(),
  ]);
  const settings = hydrateSettings(rawSettings);
  if (isLocale(settings.locale)) setLocale(settings.locale);

  const initialRecord: LiveRecord = loadedLive?.record ?? {
    appVersion: APP_VERSION,
    mode: 'odds',
    state: makeDefaultState(drawSeed()),
    snapshots: [],
    winChanceTrace: [],
    aggregate: null,
    marginalNotes: [],
  };

  return new AppStateImpl({
    storage,
    workerClient,
    now,
    drawSeed,
    initialRecord,
    settings,
    readOnly: loadedLive?.readOnly ?? false,
    storageAvailable: opened.available,
  });
}
