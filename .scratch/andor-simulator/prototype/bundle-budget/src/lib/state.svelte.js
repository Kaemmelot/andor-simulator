/* THROWAWAY — enough reactive state to render the real surface. No engine
   behind it beyond the worker call; every number below is fake. */

export const HERO_KINDS = ['warrior', 'archer', 'dwarf', 'wizard'];

export const EMOJI = {
  warrior: '🗡️', archer: '🏹', dwarf: '⛏️', wizard: '🪄',
  helm: '⛑️', brew: '🧪', herb: '🌿', shield: '🛡️', runeStones: '🪨',
  creature: '👹', dragon: '🐉', ally: '🤝', hours: '⏳', lock: '🔒'
};

function hero(kind, str, wp) {
  return {
    kind, str, wp, wpModifier: 0, strModifier: 0,
    participating: true, hours: 7, overtime: 3, retreatThreshold: 0,
    items: { helm: false, runeStones: false, brewPortions: 0, shieldUses: 0, herbs: [] },
    locks: { brew: false, herb: false, shield: false }
  };
}

export const app = $state({
  mode: 'odds',
  locale: 'de',
  theme: 'parchment',
  textSize: 18,
  selected: 'warrior',
  historyOpen: false,
  helpTopic: null,
  running: false,
  stale: false,
  fights: 10000,
  autoRunDelay: 400,
  seed: 'k3f9zq',
  difficulty: 'normal',
  playerCountOverride: null,
  order: ['warrior', 'archer', 'dwarf', 'wizard'],
  heroes: {
    warrior: hero('warrior', 5, 7),
    archer: hero('archer', 4, 7),
    dwarf: hero('dwarf', 5, 7),
    wizard: hero('wizard', 3, 7)
  },
  allies: { thorald: false, dwarves: false },
  creature: {
    presetKind: 'troll', name: null, note: '', str: 14,
    health: { unit: 'willpower', current: 12 },
    wpModifier: 0, strModifier: 0,
    dragonCards: [], dragonCardsPinned: false
  },
  policy: { itemsPolicy: 'auto', shieldThreshold: 5, brewThreshold: 3, strengthThreshold: 1 },
  result: {
    fightsRun: 10000,
    win: { p: 0.624, lo: 0.614, hi: 0.634 },
    defeated: { p: 0.291, lo: 0.282, hi: 0.300 },
    withdrawal: { p: 0.081, lo: 0.076, hi: 0.087 },
    aborted: { p: 0.004, lo: 0.003, hi: 0.006 },
    itemLoss: { p: 0.117, lo: 0.111, hi: 0.123 },
    rounds: [0, 12, 240, 980, 1840, 2110, 1720, 1240, 820, 480, 260, 140, 80, 40, 20, 10, 5, 2, 1, 0, 0],
    heroes: {
      warrior: { ko: 0.183, wp: 4.6, wpLo: 4.5, wpHi: 4.7, str: 0.19 },
      archer: { ko: 0.241, wp: 3.9, wpLo: 3.8, wpHi: 4.0, str: 0.25 },
      dwarf: { ko: 0.176, wp: 4.8, wpLo: 4.7, wpHi: 4.9, str: 0.18 },
      wizard: { ko: 0.352, wp: 3.1, wpLo: 3.0, wpHi: 3.2, str: 0.37 }
    }
  },
  play: {
    round: 3,
    rows: [
      { kind: 'warrior', dice: [4, 3, 3], item: 'helm', value: 11, waiting: false },
      { kind: 'archer', dice: [5], item: null, value: 9, waiting: false },
      { kind: 'dwarf', dice: [6, 2], item: 'herb', value: 11, waiting: true },
      { kind: 'wizard', dice: [], item: null, value: 0, waiting: false }
    ],
    creatureDice: [3, 3, 5],
    battleValue: 31
  },
  history: [
    { id: 7, name: 'Troll, 4 Helden', mode: 'odds', savedAt: '2026-08-30 18:02', origin: 'user' },
    { id: 6, name: null, mode: 'play', savedAt: '2026-08-30 17:44', origin: 'auto' },
    { id: 5, name: 'Drache, Stapel bekannt', mode: 'autopilot', savedAt: '2026-08-29 21:10', origin: 'user' }
  ],
  updateReady: true
});

export const pct = (x) => (100 * x).toFixed(1).replace('.', ',') + ' %';
export const iv = (o) => `${pct(o.p)} (${(100 * o.lo).toFixed(1)}–${(100 * o.hi).toFixed(1)})`;
export const band = (wp) => (wp >= 14 ? 2 : wp >= 7 ? 1 : 0);

const ROWS = { warrior: [2, 3, 4], archer: [3, 4, 5], dwarf: [1, 2, 3], wizard: [1, 1, 1] };
export const dieCount = (h) => ROWS[h.kind][band(h.wp + h.wpModifier)];
